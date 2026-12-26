import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { loadEnv } from './env.js'

loadEnv()

const { initializeDatabase, pool } = await import('./db.js')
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

const app = express()
app.use(express.json({ limit: '64kb' }))

// Minimal CORS support for separate dev origins (no extra package required)
app.use((req, res, next) => {
  const origin = req.headers.origin
  if (origin && origin === CLIENT_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS')
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }
  next()
})

let dbReady = false
let dbErrorMessage = ''

async function ensureDb(req, res, next) {
  if (dbReady) return next()
  try {
    await initializeDatabase()
    dbReady = true
    dbErrorMessage = ''
    return next()
  } catch (err) {
    dbErrorMessage = err.message || 'Unable to connect to MySQL.'
    return res.status(503).json({
      error:
        'Database unavailable. Make sure MySQL is running and server/.env has valid credentials.',
    })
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
    const [rows] = await pool.query(
      `SELECT s.id AS session_id, u.id, u.email, u.created_at
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > NOW()
       LIMIT 1`,
      [tokenHash],
    )

    if (rows.length === 0) {
      res.setHeader('Set-Cookie', buildSessionCookie('', 0))
      return res.status(401).json({ error: 'Session expired. Please sign in again.' })
    }

    req.user = {
      id: rows[0].id,
      email: rows[0].email,
      createdAt: rows[0].created_at,
    }
    req.sessionTokenHash = tokenHash
    next()
  } catch (err) {
    next(err)
  }
}

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    dbReady = true
    dbErrorMessage = ''
    res.json({ status: 'ok', database: 'connected' })
  } catch (err) {
    dbReady = false
    dbErrorMessage = err.message || 'Database connection failed.'
    res.status(503).json({
      status: 'degraded',
      database: 'disconnected',
      detail: dbErrorMessage,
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

    const [existing] = await pool.query(
      'SELECT id FROM users WHERE email = ? LIMIT 1',
      [email],
    )
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in.',
      })
    }

    const passwordHash = await hashPassword(password)
    const [result] = await pool.query(
      'INSERT INTO users (email, password_hash) VALUES (?, ?)',
      [email, passwordHash],
    )

    res.status(201).json({
      message: 'Registration successful. Sign in with your email and new password.',
      user: {
        id: result.insertId,
        email,
      },
    })
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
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

    const [rows] = await pool.query(
      'SELECT id, email, password_hash, created_at FROM users WHERE email = ? LIMIT 1',
      [email],
    )
    if (rows.length === 0) {
      return res.status(401).json({
        error: 'No account found for this email. Please register first.',
      })
    }

    const user = rows[0]
    const valid = await verifyPassword(password, user.password_hash)
    if (!valid) {
      return res.status(401).json({
        error: 'Incorrect password. Enter the password used during registration.',
      })
    }

    // Remove expired sessions for hygiene
    await pool.query('DELETE FROM sessions WHERE expires_at <= NOW()')

    const token = generateSessionToken()
    const tokenHash = hashToken(token)
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS)

    await pool.query(
      'INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
      [user.id, tokenHash, expiresAt],
    )

    res.setHeader(
      'Set-Cookie',
      buildSessionCookie(token, Math.floor(SESSION_DURATION_MS / 1000)),
    )

    res.json({
      user: {
        id: user.id,
        email: user.email,
        createdAt: user.created_at,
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
      await pool.query('DELETE FROM sessions WHERE token_hash = ?', [
        hashToken(token),
      ])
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

app.get('/api/incidents', ensureDb, requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, report_code, category, location, details, status, created_at
       FROM incidents
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC`,
      [req.user.id],
    )

    res.json({
      incidents: rows.map((row) => ({
        id: row.id,
        reportCode: row.report_code,
        category: row.category,
        location: row.location,
        details: row.details,
        status: row.status,
        createdAt: row.created_at,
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
      return res.status(400).json({ error: 'Please select a valid incident category.' })
    }
    if (!location) {
      return res.status(400).json({ error: 'Please provide the incident location or landmark.' })
    }
    if (location.length > 255) {
      return res.status(400).json({ error: 'Location must be 255 characters or fewer.' })
    }
    if (details.length < 8) {
      return res.status(400).json({ error: 'Please enter a brief description (at least 8 characters).' })
    }

    const reportCode = `BR-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`
    const [result] = await pool.query(
      `INSERT INTO incidents (report_code, user_id, category, location, details, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [reportCode, req.user.id, category, location, details, 'Received'],
    )

    const [rows] = await pool.query(
      `SELECT id, report_code, category, location, details, status, created_at
       FROM incidents
       WHERE id = ? LIMIT 1`,
      [result.insertId],
    )
    const row = rows[0]

    res.status(201).json({
      incident: {
        id: row.id,
        reportCode: row.report_code,
        category: row.category,
        location: row.location,
        details: row.details,
        status: row.status,
        createdAt: row.created_at,
      },
    })
  } catch (err) {
    next(err)
  }
})

app.delete('/api/incidents/:id', ensureDb, requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid report ID.' })
    }

    const [result] = await pool.query(
      'DELETE FROM incidents WHERE id = ? AND user_id = ?',
      [id, req.user.id],
    )
    if (result.affectedRows === 0) {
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
    await initializeDatabase()
    dbReady = true
    console.log('MySQL connected and schema verified.')
  } catch (err) {
    dbReady = false
    dbErrorMessage = err.message
    console.warn(
      `MySQL not connected yet (${err.message}). Configure server/.env and start MySQL.`,
    )
  }
})
