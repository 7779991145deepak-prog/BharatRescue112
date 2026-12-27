import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { loadEnv } from './env.js'

loadEnv()

const { connectDatabase, getCollection, toObjectId } = await import('./db.js')
const { isSmsConfigured, sendSmsViaTwilio } = await import('./sms.js')
const { isEmailConfigured, sendEmailViaBrevo } = await import('./email.js')
const {
  SESSION_COOKIE_NAME,
  SESSION_DURATION_MS,
  buildSessionCookie,
  generateSessionToken,
  hashPassword,
  hashToken,
  normalizeEmail,
  parseCookies,
  validateEmail,
  validateNewPassword,
  verifyPassword,
} = await import('./auth.js')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 5000)
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173'

const ALLOWED_CATEGORIES = new Set([
  'Medical Emergency',
  'Road Accident',
  'Fire / Smoke',
  'Police / Safety',
  'Disaster / Flood',
])

const DUMMY_PHONES = new Set(['1234567890', '0123456789', '9876543210'])

const app = express()
app.use(express.json({ limit: '64kb' }))

// Minimal CORS support for separate dev origins (no extra package required)
app.use((req, res, next) => {
  const origin = req.headers.origin
  if (origin && origin === CLIENT_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    )
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }
  next()
})

let dbReady = false
let dbErrorMessage = ''

function normalizePhone(phone) {
  const cleaned = String(phone || '').replace(/[\s\-()]/g, '')
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) return cleaned
  if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`
  return cleaned
}

function validatePhone(phone) {
  const raw = String(phone || '').replace(/[\s\-()]/g, '')
  if (!raw) return 'Phone number is required.'
  if (/[^\d+]/.test(raw)) {
    return 'Phone number can contain only digits and optional leading +.'
  }

  let subscriberDigits
  if (/^\+91\d{10}$/.test(raw)) {
    subscriberDigits = raw.slice(3)
    if (!/^[6-9]/.test(subscriberDigits)) {
      return 'Indian mobile numbers must start with 6, 7, 8, or 9.'
    }
  } else if (/^91\d{10}$/.test(raw)) {
    subscriberDigits = raw.slice(2)
    if (!/^[6-9]/.test(subscriberDigits)) {
      return 'Indian mobile numbers must start with 6, 7, 8, or 9.'
    }
  } else if (/^\d{10}$/.test(raw)) {
    subscriberDigits = raw
    if (!/^[6-9]/.test(subscriberDigits)) {
      return 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.'
    }
  } else if (/^\+[1-9]\d{7,14}$/.test(raw)) {
    subscriberDigits = raw.slice(1)
  } else {
    return 'Enter a valid 10-digit Indian mobile number (e.g. 9823456789 or +919823456789).'
  }

  if (/^(\d)\1+$/.test(subscriberDigits) || DUMMY_PHONES.has(subscriberDigits)) {
    return 'Please enter a real phone number, not a dummy/repeated number.'
  }
  return ''
}

function formatContactDoc(doc) {
  return {
    id: doc._id.toString(),
    slot: doc.slot,
    name: doc.name,
    relationship: doc.relationship,
    phone: doc.phone,
    email: doc.email || '',
    updatedAt: doc.updatedAt,
  }
}

function formatNotificationDoc(doc) {
  return {
    id: doc._id.toString(),
    contactId: doc.contactId ? doc.contactId.toString() : null,
    contactName: doc.contactName,
    contactRelationship: doc.contactRelationship,
    contactPhone: doc.contactPhone,
    contactEmail: doc.contactEmail || '',
    channel: doc.channel,
    message: doc.message,
    deliveryStatus: doc.deliveryStatus,
    smsStatus: doc.smsStatus || '',
    emailStatus: doc.emailStatus || '',
    smsSid: doc.smsSid || null,
    emailMessageId: doc.emailMessageId || null,
    createdAt: doc.createdAt,
  }
}

function formatAlertTimestamp(date) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).format(date)
  } catch {
    return date.toISOString()
  }
}

function buildSosMessage({
  alertCode,
  userEmail,
  contactName,
  latitude,
  longitude,
  accuracyMeters,
  addressNote,
  mapsUrl,
  createdAt,
}) {
  const lines = [
    `SOS EMERGENCY ALERT (${alertCode}) — Bharat Rescue 112`,
    `Dear ${contactName}, ${userEmail} has triggered an urgent SOS alert and needs immediate help.`,
    `Time: ${formatAlertTimestamp(createdAt)} IST`,
  ]

  if (latitude !== null && longitude !== null) {
    const accuracyText =
      accuracyMeters !== null ? ` (±${accuracyMeters}m)` : ''
    lines.push(
      `GPS Coordinates: ${Number(latitude).toFixed(6)}, ${Number(longitude).toFixed(6)}${accuracyText}`,
    )
  }
  if (addressNote) {
    lines.push(`Location Note: ${addressNote}`)
  }
  if (mapsUrl) {
    lines.push(`Live Map Link: ${mapsUrl}`)
  }
  lines.push(
    'Please contact them immediately or call 112 if you cannot reach them.',
  )
  return lines.join('\n')
}

function formatDbError(err) {
  const msg = String(err?.message || '')
  if (msg.includes('Authentication failed') || msg.includes('bad auth')) {
    return 'MongoDB authentication failed. Check your username/password in server/.env (MONGODB_URI) and restart npm run server.'
  }
  if (msg.includes('ECONNREFUSED') || msg.includes('ServerSelectionTimeout')) {
    return 'Cannot connect to MongoDB. Start local MongoDB or put your MongoDB Atlas URI in server/.env (MONGODB_URI=mongodb+srv://...) and restart npm run server.'
  }
  if (msg.includes('Invalid scheme') || msg.includes('URI')) {
    return 'Invalid MONGODB_URI in server/.env. It must start with mongodb:// or mongodb+srv://.'
  }
  return 'MongoDB unavailable. Set a valid MONGODB_URI in server/.env and restart npm run server.'
}

async function getSetupStatus(userId, storedFlag) {
  const contactCount = await getCollection('emergency_contacts').countDocuments({
    userId,
  })
  return {
    contactCount,
    setupCompleted: Boolean(storedFlag) && contactCount >= 2,
  }
}

async function ensureDb(req, res, next) {
  if (dbReady) return next()
  try {
    await connectDatabase()
    dbReady = true
    dbErrorMessage = ''
    return next()
  } catch (err) {
    dbErrorMessage = err.message || 'Unable to connect to MongoDB.'
    return res.status(503).json({ error: formatDbError(err) })
  }
}

async function requireAuth(req, res, next) {
  try {
    const cookies = parseCookies(req.headers.cookie)
    const token = cookies[SESSION_COOKIE_NAME]
    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' })
    }

    const tokenHash = hashToken(token)
    const session = await getCollection('sessions').findOne({
      tokenHash,
      expiresAt: { $gt: new Date() },
    })

    if (!session) {
      res.setHeader('Set-Cookie', buildSessionCookie('', 0))
      return res
        .status(401)
        .json({ error: 'Session expired. Please sign in again.' })
    }

    const user = await getCollection('users').findOne({ _id: session.userId })
    if (!user) {
      res.setHeader('Set-Cookie', buildSessionCookie('', 0))
      return res
        .status(401)
        .json({ error: 'Account not found. Please sign in again.' })
    }

    const { setupCompleted, contactCount } = await getSetupStatus(
      user._id,
      user.setupCompleted,
    )

    req.userId = user._id
    req.user = {
      id: user._id.toString(),
      email: user.email,
      setupCompleted,
      contactCount,
      createdAt: user.createdAt,
    }
    req.sessionTokenHash = tokenHash
    next()
  } catch (err) {
    next(err)
  }
}

app.get('/api/health', async (_req, res) => {
  try {
    const db = await connectDatabase()
    await db.command({ ping: 1 })
    dbReady = true
    dbErrorMessage = ''
    res.json({
      status: 'ok',
      database: 'mongodb connected',
      smsConfigured: isSmsConfigured(),
      emailConfigured: isEmailConfigured(),
    })
  } catch (err) {
    dbReady = false
    dbErrorMessage = err.message || 'MongoDB connection failed.'
    res.status(503).json({
      status: 'degraded',
      database: 'disconnected',
      detail: formatDbError(err),
      raw: dbErrorMessage,
    })
  }
})

app.post('/api/auth/register', ensureDb, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body?.email)
    const password = String(req.body?.password || '')

    const emailError = validateEmail(email)
    if (emailError) return res.status(400).json({ error: emailError })

    const passwordError = validateNewPassword(password)
    if (passwordError) return res.status(400).json({ error: passwordError })

    const users = getCollection('users')
    const existing = await users.findOne({ email }, { projection: { _id: 1 } })
    if (existing) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in.',
      })
    }

    const passwordHash = await hashPassword(password)
    const now = new Date()
    const result = await users.insertOne({
      email,
      passwordHash,
      setupCompleted: false,
      createdAt: now,
    })

    res.status(201).json({
      message:
        'Registration successful. Sign in to add your 3 emergency contacts and finish setup.',
      user: {
        id: result.insertedId.toString(),
        email,
        setupCompleted: false,
      },
    })
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in.',
      })
    }
    next(err)
  }
})

app.post('/api/auth/login', ensureDb, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body?.email)
    const password = String(req.body?.password || '')

    const emailError = validateEmail(email)
    if (emailError) return res.status(400).json({ error: emailError })
    if (!password) {
      return res.status(400).json({ error: 'Please enter your password.' })
    }

    const user = await getCollection('users').findOne({ email })
    if (!user) {
      return res.status(401).json({
        error: 'No account found for this email. Please register first.',
      })
    }

    const valid = await verifyPassword(password, user.passwordHash)
    if (!valid) {
      return res.status(401).json({
        error: 'Incorrect password. Enter the password used during registration.',
      })
    }

    const token = generateSessionToken()
    const tokenHash = hashToken(token)
    const now = new Date()
    const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS)

    await getCollection('sessions').insertOne({
      userId: user._id,
      tokenHash,
      expiresAt,
      createdAt: now,
    })

    const { setupCompleted, contactCount } = await getSetupStatus(
      user._id,
      user.setupCompleted,
    )

    res.setHeader(
      'Set-Cookie',
      buildSessionCookie(token, Math.floor(SESSION_DURATION_MS / 1000)),
    )

    res.json({
      user: {
        id: user._id.toString(),
        email: user.email,
        setupCompleted,
        contactCount,
        createdAt: user.createdAt,
      },
    })
  } catch (err) {
    next(err)
  }
})

app.post('/api/auth/logout', ensureDb, async (req, res, next) => {
  try {
    const cookies = parseCookies(req.headers.cookie)
    const token = cookies[SESSION_COOKIE_NAME]
    if (token) {
      await getCollection('sessions').deleteOne({
        tokenHash: hashToken(token),
      })
    }
    res.setHeader('Set-Cookie', buildSessionCookie('', 0))
    res.json({ message: 'Signed out successfully.' })
  } catch (err) {
    next(err)
  }
})

app.get('/api/auth/me', ensureDb, requireAuth, (req, res) => {
  res.json({ user: req.user })
})

app.get('/api/contacts', ensureDb, requireAuth, async (req, res, next) => {
  try {
    const docs = await getCollection('emergency_contacts')
      .find({ userId: req.userId })
      .sort({ slot: 1 })
      .toArray()

    res.json({
      contacts: docs.map(formatContactDoc),
      setupCompleted: req.user.setupCompleted,
    })
  } catch (err) {
    next(err)
  }
})

app.put('/api/contacts', ensureDb, requireAuth, async (req, res, next) => {
  const inputContacts = req.body?.contacts
  if (
    !Array.isArray(inputContacts) ||
    inputContacts.length < 2 ||
    inputContacts.length > 3
  ) {
    return res.status(400).json({
      error: 'Please provide at least 2 emergency contacts (up to 3).',
    })
  }

  const normalized = []
  const seenPhones = new Set()

  for (let i = 0; i < inputContacts.length; i += 1) {
    const raw = inputContacts[i] || {}
    const slot = Number(raw.slot) || i + 1
    if (slot < 1 || slot > 3) continue

    const name = String(raw.name || '').trim()
    const relationship = String(raw.relationship || '').trim()
    const rawPhone = String(raw.phone || '').trim()
    const rawEmail = String(raw.email || '').trim()

    // Contact 3 is optional if completely blank
    if (slot === 3 && !name && !rawPhone && !rawEmail) {
      continue
    }

    const phone = normalizePhone(rawPhone)
    const email = rawEmail ? normalizeEmail(rawEmail) : ''

    if (name.length < 2) {
      return res.status(400).json({
        error: `Contact ${slot}: Please enter a valid full name (at least 2 characters).`,
      })
    }
    if (name.length > 120) {
      return res.status(400).json({
        error: `Contact ${slot}: Name must be 120 characters or fewer.`,
      })
    }
    if (!relationship) {
      return res.status(400).json({
        error: `Contact ${slot}: Please select or enter the relationship.`,
      })
    }
    if (relationship.length > 60) {
      return res.status(400).json({
        error: `Contact ${slot}: Relationship must be 60 characters or fewer.`,
      })
    }
    const phoneError = validatePhone(rawPhone)
    if (phoneError) {
      return res.status(400).json({
        error: `Contact ${slot}: ${phoneError}`,
      })
    }
    if (seenPhones.has(phone)) {
      return res.status(400).json({
        error: `Contact ${slot}: Phone number must be unique across your emergency contacts.`,
      })
    }
    seenPhones.add(phone)

    const emailError = validateEmail(email)
    if (emailError) {
      return res.status(400).json({
        error: `Contact ${slot}: ${emailError}`,
      })
    }

    normalized.push({
      slot,
      name,
      relationship,
      phone,
      email,
    })
  }

  if (normalized.length < 2) {
    return res.status(400).json({
      error: 'Please enter at least 2 complete emergency contacts.',
    })
  }

  try {
    const contactsCol = getCollection('emergency_contacts')
    const now = new Date()
    const savedSlots = normalized.map((c) => c.slot)

    for (const contact of normalized) {
      await contactsCol.updateOne(
        { userId: req.userId, slot: contact.slot },
        {
          $set: {
            name: contact.name,
            relationship: contact.relationship,
            phone: contact.phone,
            email: contact.email,
            updatedAt: now,
          },
          $setOnInsert: {
            userId: req.userId,
            slot: contact.slot,
            createdAt: now,
          },
        },
        { upsert: true },
      )
    }

    // Remove slot 3 if the user cleared optional Contact 3
    await contactsCol.deleteMany({
      userId: req.userId,
      slot: { $nin: savedSlots },
    })

    await getCollection('users').updateOne(
      { _id: req.userId },
      { $set: { setupCompleted: true } },
    )

    const savedDocs = await contactsCol
      .find({ userId: req.userId })
      .sort({ slot: 1 })
      .toArray()

    res.json({
      message: `${savedDocs.length} emergency contacts saved. Your account is now established.`,
      contacts: savedDocs.map(formatContactDoc),
      user: {
        ...req.user,
        setupCompleted: true,
        contactCount: savedDocs.length,
      },
    })
  } catch (err) {
    next(err)
  }
})

app.get('/api/sos', ensureDb, requireAuth, async (req, res, next) => {
  try {
    const alerts = await getCollection('sos_alerts')
      .find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray()

    if (alerts.length === 0) {
      return res.json({ alerts: [] })
    }

    const alertIds = alerts.map((a) => a._id)
    const notifications = await getCollection('sos_notifications')
      .find({ sosAlertId: { $in: alertIds } })
      .sort({ _id: 1 })
      .toArray()

    const notifByAlert = new Map()
    for (const doc of notifications) {
      const key = doc.sosAlertId.toString()
      if (!notifByAlert.has(key)) {
        notifByAlert.set(key, [])
      }
      notifByAlert.get(key).push(formatNotificationDoc(doc))
    }

    res.json({
      alerts: alerts.map((a) => ({
        id: a._id.toString(),
        alertCode: a.alertCode,
        latitude: a.latitude ?? null,
        longitude: a.longitude ?? null,
        accuracyMeters: a.accuracyMeters ?? null,
        addressNote: a.addressNote || '',
        mapsUrl: a.mapsUrl || '',
        status: a.status,
        createdAt: a.createdAt,
        resolvedAt: a.resolvedAt || null,
        notifications: notifByAlert.get(a._id.toString()) || [],
      })),
    })
  } catch (err) {
    next(err)
  }
})

async function reverseGeocode(latitude, longitude) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      latitude,
    )}&lon=${encodeURIComponent(longitude)}&zoom=18&addressdetails=1`
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'BharatRescue112/1.0 (Emergency Response Portal)',
        'Accept-Language': 'en-IN,en',
      },
      signal: AbortSignal.timeout(4500),
    })
    if (!response.ok) return ''
    const data = await response.json()
    return String(data?.display_name || '').trim().slice(0, 255)
  } catch {
    return ''
  }
}

app.get('/api/location/reverse', ensureDb, requireAuth, async (req, res) => {
  const latitude = Number(req.query?.lat)
  const longitude = Number(req.query?.lng)
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return res.status(400).json({ error: 'Invalid GPS coordinates.' })
  }
  const address = await reverseGeocode(latitude, longitude)
  res.json({ address })
})

app.get('/api/location/ip', ensureDb, requireAuth, async (_req, res) => {
  try {
    const response = await fetch('https://ipwho.is/', {
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) {
      return res
        .status(502)
        .json({ error: 'IP location fallback is temporarily unavailable.' })
    }
    const data = await response.json()
    if (!data?.success || !Number.isFinite(Number(data.latitude))) {
      return res
        .status(502)
        .json({ error: 'Unable to determine approximate network location.' })
    }
    const latitude = Number(data.latitude)
    const longitude = Number(data.longitude)
    const parts = [data.city, data.region, data.postal, data.country].filter(
      Boolean,
    )
    const address =
      parts.join(', ') || (await reverseGeocode(latitude, longitude))

    res.json({
      latitude,
      longitude,
      accuracyMeters: 5000,
      address: address ? `${address} (Approximate network location)` : '',
      source: 'Network IP',
    })
  } catch {
    res
      .status(502)
      .json({ error: 'Unable to reach IP location fallback service.' })
  }
})

app.post('/api/sos', ensureDb, requireAuth, async (req, res, next) => {
  const rawLat = req.body?.latitude
  const rawLng = req.body?.longitude
  const rawAccuracy = req.body?.accuracyMeters
  let addressNote = String(req.body?.addressNote || '').trim().slice(0, 255)

  const hasCoords =
    rawLat !== undefined &&
    rawLat !== null &&
    rawLat !== '' &&
    rawLng !== undefined &&
    rawLng !== null &&
    rawLng !== ''

  let latitude = null
  let longitude = null
  let accuracyMeters = null

  if (hasCoords) {
    latitude = Number(rawLat)
    longitude = Number(rawLng)
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return res.status(400).json({ error: 'Invalid GPS coordinates received.' })
    }
    if (rawAccuracy !== undefined && rawAccuracy !== null) {
      const acc = Math.round(Number(rawAccuracy))
      if (Number.isFinite(acc) && acc >= 0) {
        accuracyMeters = acc
      }
    }
  } else if (!addressNote) {
    return res.status(400).json({
      error:
        'Allow GPS location access or enter your current location note before sending SOS.',
    })
  }

  try {
    const contacts = await getCollection('emergency_contacts')
      .find({ userId: req.userId })
      .sort({ slot: 1 })
      .toArray()

    if (contacts.length < 2) {
      return res.status(400).json({
        error: 'Please save at least 2 emergency contacts before triggering SOS.',
      })
    }

    const alertCode = `SOS-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`
    const mapsUrl =
      latitude !== null && longitude !== null
        ? `https://www.google.com/maps?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`
        : ''
    if (!addressNote && latitude !== null && longitude !== null) {
      addressNote = await reverseGeocode(latitude, longitude)
    }
    const createdAt = new Date()

    const alertInsert = await getCollection('sos_alerts').insertOne({
      alertCode,
      userId: req.userId,
      latitude,
      longitude,
      accuracyMeters,
      addressNote: addressNote || '',
      mapsUrl,
      status: 'Active',
      createdAt,
      resolvedAt: null,
    })

    const notifDocs = await Promise.all(
      contacts.map(async (contact) => {
        const message = buildSosMessage({
          alertCode,
          userEmail: req.user.email,
          contactName: contact.name,
          latitude,
          longitude,
          accuracyMeters,
          addressNote,
          mapsUrl,
          createdAt,
        })

        const subject = `URGENT SOS Alert (${alertCode}) — Bharat Rescue 112`
        const [smsRes, emailRes] = await Promise.all([
          sendSmsViaTwilio(contact.phone, message),
          sendEmailViaBrevo({
            toEmail: contact.email,
            toName: contact.name,
            subject,
            textBody: message,
            mapsUrl,
          }),
        ])

        const statuses = []
        if (smsRes.configured) statuses.push(smsRes.status)
        if (contact.email && emailRes.configured) statuses.push(emailRes.status)

        const deliveryStatus =
          statuses.length > 0
            ? statuses.join(' · ')
            : 'Queued (Add Twilio/Brevo keys)'

        const channel = contact.email ? 'SMS + Email' : 'SMS'

        return {
          sosAlertId: alertInsert.insertedId,
          contactId: contact._id,
          contactName: contact.name,
          contactRelationship: contact.relationship,
          contactPhone: contact.phone,
          contactEmail: contact.email || null,
          channel,
          message,
          deliveryStatus,
          smsStatus: smsRes.status,
          emailStatus: emailRes.status,
          smsSid: smsRes.sid,
          emailMessageId: emailRes.messageId,
          createdAt,
        }
      }),
    )

    const notifResult = await getCollection('sos_notifications').insertMany(
      notifDocs,
    )

    const createdNotifications = notifDocs.map((doc, idx) =>
      formatNotificationDoc({
        ...doc,
        _id: notifResult.insertedIds[idx],
      }),
    )

    res.status(201).json({
      alert: {
        id: alertInsert.insertedId.toString(),
        alertCode,
        latitude,
        longitude,
        accuracyMeters,
        addressNote,
        mapsUrl,
        status: 'Active',
        createdAt: createdAt.toISOString(),
        resolvedAt: null,
        notifications: createdNotifications,
      },
    })
  } catch (err) {
    next(err)
  }
})

app.patch('/api/sos/:id/resolve', ensureDb, requireAuth, async (req, res, next) => {
  try {
    const alertId = toObjectId(req.params.id)
    if (!alertId) {
      return res.status(400).json({ error: 'Invalid SOS alert ID.' })
    }

    const result = await getCollection('sos_alerts').updateOne(
      { _id: alertId, userId: req.userId },
      { $set: { status: 'Resolved', resolvedAt: new Date() } },
    )

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'SOS alert not found.' })
    }

    res.json({ message: 'SOS alert marked as resolved.' })
  } catch (err) {
    next(err)
  }
})

app.get('/api/incidents', ensureDb, requireAuth, async (req, res, next) => {
  try {
    const docs = await getCollection('incidents')
      .find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .toArray()

    res.json({
      incidents: docs.map((doc) => ({
        id: doc._id.toString(),
        reportCode: doc.reportCode,
        category: doc.category,
        location: doc.location,
        details: doc.details,
        status: doc.status,
        createdAt: doc.createdAt,
      })),
    })
  } catch (err) {
    next(err)
  }
})

app.post('/api/incidents', ensureDb, requireAuth, async (req, res, next) => {
  try {
    const category = String(req.body?.category || '').trim()
    const location = String(req.body?.location || '').trim()
    const details = String(req.body?.details || '').trim()

    if (!ALLOWED_CATEGORIES.has(category)) {
      return res
        .status(400)
        .json({ error: 'Please select a valid incident category.' })
    }
    if (!location) {
      return res
        .status(400)
        .json({ error: 'Please provide the incident location or landmark.' })
    }
    if (location.length > 255) {
      return res
        .status(400)
        .json({ error: 'Location must be 255 characters or fewer.' })
    }
    if (details.length < 8) {
      return res.status(400).json({
        error: 'Please enter a brief description (at least 8 characters).',
      })
    }

    const reportCode = `BR-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`
    const createdAt = new Date()
    const result = await getCollection('incidents').insertOne({
      reportCode,
      userId: req.userId,
      category,
      location,
      details,
      status: 'Received',
      createdAt,
    })

    res.status(201).json({
      incident: {
        id: result.insertedId.toString(),
        reportCode,
        category,
        location,
        details,
        status: 'Received',
        createdAt: createdAt.toISOString(),
      },
    })
  } catch (err) {
    next(err)
  }
})

app.delete('/api/incidents/:id', ensureDb, requireAuth, async (req, res, next) => {
  try {
    const incidentId = toObjectId(req.params.id)
    if (!incidentId) {
      return res.status(400).json({ error: 'Invalid report ID.' })
    }

    const result = await getCollection('incidents').deleteOne({
      _id: incidentId,
      userId: req.userId,
    })
    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Report not found.' })
    }
    res.json({ message: 'Report deleted.' })
  } catch (err) {
    next(err)
  }
})

// Serve the built React app when running in production
const distDir = path.join(__dirname, '..', 'dist')
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir))
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next()
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

app.use((err, _req, res, _next) => {
  console.error('[Bharat Rescue 112 API error]', err)
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' })
  }
  res.status(500).json({ error: 'Internal server error. Please try again.' })
})

app.listen(PORT, async () => {
  console.log(`Bharat Rescue 112 API running at http://localhost:${PORT}`)
  try {
    await connectDatabase()
    dbReady = true
    console.log('MongoDB connected and indexes verified.')
  } catch (err) {
    dbReady = false
    dbErrorMessage = err.message
    console.warn(
      `MongoDB not connected yet (${err.message}). Configure MONGODB_URI in server/.env.`,
    )
  }
})
