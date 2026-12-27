import { useEffect, useState } from 'react'
import {
  createIncident,
  deleteIncident,
  fetchIncidents,
  fetchIpLocation,
  fetchSosAlerts,
  resolveSosAlert,
  reverseGeocodeLocation,
  triggerSosAlert,
} from '../utils/api'
import {
  AlertIcon,
  BrandShield,
  ChakraWatermark,
  CheckCircleIcon,
  ClockIcon,
  CopyIcon,
  EditIcon,
  ExternalLinkIcon,
  FlameIcon,
  HeartPulseIcon,
  LogOutIcon,
  MailIcon,
  MapPinIcon,
  MessageIcon,
  NavigationIcon,
  PhoneIcon,
  ShieldCheckIcon,
  SirenIcon,
  UsersIcon,
} from './Icons'

const HELPLINES = [
  {
    code: '112',
    title: 'National Emergency',
    subtitle: 'All-in-one ERSS response',
    tone: 'red',
    Icon: SirenIcon,
  },
  {
    code: '100',
    title: 'Police',
    subtitle: 'Law enforcement & patrol',
    tone: 'navy',
    Icon: ShieldCheckIcon,
  },
  {
    code: '101',
    title: 'Fire & Rescue',
    subtitle: 'Fire suppression & rescue',
    tone: 'amber',
    Icon: FlameIcon,
  },
  {
    code: '108',
    title: 'Ambulance / Medical',
    subtitle: 'Emergency medical care',
    tone: 'emerald',
    Icon: HeartPulseIcon,
  },
  {
    code: '1091',
    title: 'Women Helpline',
    subtitle: '24×7 safety assistance',
    tone: 'navy',
    Icon: UsersIcon,
  },
  {
    code: '1078',
    title: 'Disaster Management',
    subtitle: 'Floods, quakes & relief',
    tone: 'amber',
    Icon: AlertIcon,
  },
]

const CATEGORIES = [
  'Medical Emergency',
  'Road Accident',
  'Fire / Smoke',
  'Police / Safety',
  'Disaster / Flood',
]

function formatTimestamp(isoString) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoString))
  } catch {
    return isoString
  }
}

function formatGeoError(geoError) {
  if (geoError.code === geoError.PERMISSION_DENIED) {
    return new Error(
      'Location permission is blocked. Click the lock/settings icon next to the URL, set Location to Allow, and click Retry GPS — or enter your address manually.',
    )
  }
  if (geoError.code === geoError.TIMEOUT) {
    return new Error(
      'Location request timed out. Turn on device Location / Wi-Fi and click Retry GPS, or enter your landmark below.',
    )
  }
  return new Error(
    'Unable to determine device location right now. Enable Windows/device Location services and retry, or enter your address manually.',
  )
}

function getFallbackPosition() {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: Math.round(position.coords.accuracy),
          source: 'Standard',
        })
      },
      (geoError) => reject(formatGeoError(geoError)),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  })
}

function detectBestLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported on this browser.'))
      return
    }

    let best = null
    let settled = false
    let watchId = null
    let settleTimer = null

    function finish(position) {
      if (settled) return
      settled = true
      if (watchId !== null) navigator.geolocation.clearWatch(watchId)
      if (settleTimer !== null) clearTimeout(settleTimer)
      resolve(position)
    }

    function fallbackOrReject(geoError) {
      if (settled) return
      if (watchId !== null) navigator.geolocation.clearWatch(watchId)
      if (settleTimer !== null) clearTimeout(settleTimer)

      if (best) {
        settled = true
        resolve(best)
        return
      }
      if (geoError.code === geoError.PERMISSION_DENIED) {
        settled = true
        reject(formatGeoError(geoError))
        return
      }
      getFallbackPosition()
        .then((pos) => {
          settled = true
          resolve(pos)
        })
        .catch((err) => {
          settled = true
          reject(err)
        })
    }

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        const candidate = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: Math.round(position.coords.accuracy),
          source: 'High Accuracy',
        }
        if (!best || candidate.accuracyMeters < best.accuracyMeters) {
          best = candidate
        }
        if (candidate.accuracyMeters <= 25) {
          finish(candidate)
        }
      },
      (geoError) => fallbackOrReject(geoError),
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 },
    )

    settleTimer = setTimeout(() => {
      if (best) {
        finish(best)
      } else {
        fallbackOrReject({ code: 3 })
      }
    }, 8000)
  })
}

function buildOsmEmbedUrl(latitude, longitude) {
  const delta = 0.008
  const left = (longitude - delta).toFixed(6)
  const bottom = (latitude - delta).toFixed(6)
  const right = (longitude + delta).toFixed(6)
  const top = (latitude + delta).toFixed(6)
  return `https://www.openstreetmap.org/export/embed.html?bbox=${left}%2C${bottom}%2C${right}%2C${top}&layer=mapnik&marker=${latitude.toFixed(6)}%2C${longitude.toFixed(6)}`
}

export default function Dashboard({
  user,
  contacts,
  onEditContacts,
  onLogout,
}) {
  const [sosAlerts, setSosAlerts] = useState([])
  const [sosPhase, setSosPhase] = useState('idle') // idle | locating | sending | error
  const [sosError, setSosError] = useState('')
  const [manualLocation, setManualLocation] = useState('')
  const [needsManualLocation, setNeedsManualLocation] = useState(false)
  const [copiedId, setCopiedId] = useState(null)

  const [reports, setReports] = useState([])
  const [isLoadingReports, setIsLoadingReports] = useState(true)
  const [reportsError, setReportsError] = useState('')
  const [category, setCategory] = useState(CATEGORIES[0])
  const [location, setLocation] = useState('')
  const [details, setDetails] = useState('')
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function resolveBestLocation(preferredAddress = '') {
    const coords = await detectBestLocation()
    const address =
      preferredAddress ||
      (await reverseGeocodeLocation(coords.latitude, coords.longitude))
    return {
      ...coords,
      address,
      mapsUrl: `https://www.google.com/maps?q=${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)}`,
    }
  }

  async function handleSendApproxIpSos() {
    setSosError('')
    setSosPhase('sending')
    const ipLoc = await fetchIpLocation()
    if (!ipLoc.ok) {
      setSosPhase('error')
      setSosError(ipLoc.error || 'Could not detect network location.')
      return
    }
    await dispatchSos({
      latitude: ipLoc.latitude,
      longitude: ipLoc.longitude,
      accuracyMeters: ipLoc.accuracyMeters,
      addressNote: manualLocation.trim() || ipLoc.address,
    })
  }

  useEffect(() => {
    let active = true
    async function load() {
      setIsLoadingReports(true)
      const [reportsRes, sosRes] = await Promise.all([
        fetchIncidents(),
        fetchSosAlerts(),
      ])
      if (!active) return

      if (reportsRes.ok) {
        setReports(reportsRes.incidents)
        setReportsError('')
      } else {
        setReportsError(reportsRes.error)
      }

      if (sosRes.ok) {
        setSosAlerts(sosRes.alerts)
      }
      setIsLoadingReports(false)
    }
    load()

    return () => {
      active = false
    }
  }, [user.id])

  const activeAlert = sosAlerts.find((alert) => alert.status === 'Active') || null
  const displayLocationAlert = activeAlert || sosAlerts[0] || null

  async function dispatchSos(payload) {
    setSosPhase('sending')
    setSosError('')
    const result = await triggerSosAlert(payload)
    if (!result.ok) {
      setSosPhase('error')
      setSosError(result.error)
      return
    }
    setSosAlerts((prev) => [result.alert, ...prev])
    setSosPhase('idle')
    setNeedsManualLocation(false)
    setManualLocation('')
  }

  async function handleBigSosClick() {
    setSosError('')
    setNeedsManualLocation(false)
    setSosPhase('locating')

    try {
      const resolved = await resolveBestLocation(manualLocation.trim())
      await dispatchSos({
        latitude: resolved.latitude,
        longitude: resolved.longitude,
        accuracyMeters: resolved.accuracyMeters,
        addressNote: resolved.address,
      })
    } catch (geoErr) {
      setSosPhase('error')
      setSosError(geoErr.message)
      setNeedsManualLocation(true)
    }
  }

  async function handleManualSosSubmit(event) {
    event.preventDefault()
    const clean = manualLocation.trim()
    if (clean.length < 4) {
      setSosError('Please enter your landmark, street, or city so contacts can find you.')
      return
    }
    await dispatchSos({ addressNote: clean })
  }

  async function handleResolveAlert(alertId) {
    const result = await resolveSosAlert(alertId)
    if (!result.ok) {
      setSosError(result.error)
      return
    }
    setSosAlerts((prev) =>
      prev.map((item) =>
        item.id === alertId
          ? { ...item, status: 'Resolved', resolvedAt: new Date().toISOString() }
          : item,
      ),
    )
  }

  async function handleCopyMessage(id, text) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current))
      }, 2000)
    } catch {
      setSosError('Could not copy automatically. Please select and copy the message.')
    }
  }

  async function handleSubmitReport(event) {
    event.preventDefault()
    setFormError('')

    const cleanLocation = location.trim()
    const cleanDetails = details.trim()
    if (!cleanLocation) {
      setFormError('Please provide the incident location or landmark.')
      return
    }
    if (cleanDetails.length < 8) {
      setFormError('Please enter a brief description (at least 8 characters).')
      return
    }

    setIsSubmitting(true)
    const result = await createIncident({
      category,
      location: cleanLocation,
      details: cleanDetails,
    })
    setIsSubmitting(false)

    if (!result.ok) {
      setFormError(result.error)
      return
    }

    setReports((prev) => [result.incident, ...prev])
    setLocation('')
    setDetails('')
  }

  async function handleDeleteReport(id) {
    const result = await deleteIncident(id)
    if (!result.ok) {
      setReportsError(result.error)
      return
    }
    setReports((prev) => prev.filter((report) => report.id !== id))
  }

  const isBusy = sosPhase === 'locating' || sosPhase === 'sending'

  return (
    <div className="dashboard-shell">
      <div className="tricolor-bar" aria-hidden="true" />
      <ChakraWatermark className="page-chakra-watermark" />

      <header className="dash-header">
        <div className="dash-header-inner">
          <div className="dash-brand">
            <BrandShield size={38} />
            <div>
              <strong>Bharat Rescue 112</strong>
              <span>Emergency Response Support System</span>
            </div>
          </div>

          <div className="dash-actions">
            <span className="brand-region-tag dash-region-tag">IN · 24×7</span>
            <div className="user-chip" title={user.email}>
              <span className="user-dot" aria-hidden="true" />
              <span>{user.email}</span>
            </div>
            <a href="tel:112" className="btn-call-112">
              <PhoneIcon />
              <span>Call 112</span>
            </a>
            <button type="button" className="btn-logout" onClick={onLogout}>
              <LogOutIcon />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="dash-main">
        {/* MAIN SOS BOARD — CENTERED SOS BUTTON + CLEAR LOCATION DISPLAY */}
        <section
          className={`sos-board ${activeAlert ? 'has-active-alert' : ''}`}
          aria-labelledby="sos-board-heading"
        >
          <div className="sos-board-copy">
            <div className="brand-kicker">
              <span className="kicker-rule" aria-hidden="true" />
              <span>National Public Safety Portal</span>
            </div>
            <span className={`sos-status-pill ${activeAlert ? 'is-live' : ''}`}>
              <span className="sos-status-dot" aria-hidden="true" />
              {activeAlert
                ? `Active Alert · ${activeAlert.alertCode}`
                : `Account Established · ${contacts.length} Contacts Ready`}
            </span>
            <h1 id="sos-board-heading">
              {activeAlert
                ? `SOS alert dispatched to your ${activeAlert.notifications.length} contacts.`
                : 'Emergency SOS Board'}
            </h1>
            <p>
              {activeAlert
                ? `Your exact location is shown below and formatted notifications have been saved for all ${activeAlert.notifications.length} emergency contacts.`
                : `Press the red SOS button in the center during an emergency. Your exact location will be detected immediately and shared with all ${contacts.length} emergency contacts.`}
            </p>
          </div>

          <div className="sos-button-stage">
            <button
              type="button"
              className={`big-sos-btn ${isBusy ? 'is-busy' : ''} ${activeAlert ? 'is-active-pulse' : ''}`}
              onClick={handleBigSosClick}
              disabled={isBusy}
              aria-label={`Send SOS emergency alert with live location to all ${contacts.length} emergency contacts`}
            >
              <span className="big-sos-ring" aria-hidden="true" />
              <span className="big-sos-core">
                <SirenIcon />
                <strong>
                  {sosPhase === 'locating'
                    ? 'LOCATING'
                    : sosPhase === 'sending'
                      ? 'SENDING'
                      : 'SOS'}
                </strong>
                <span>
                  {sosPhase === 'locating'
                    ? 'Detecting GPS…'
                    : sosPhase === 'sending'
                      ? `Alerting ${contacts.length} contacts`
                      : activeAlert
                        ? 'Tap to re-send'
                        : 'Press for Help'}
                </span>
              </span>
            </button>
          </div>

          <div className="sos-board-meta">
            <a href="tel:112" className="sos-direct-call">
              <PhoneIcon />
              <span>Direct Call 112</span>
            </a>
            <button
              type="button"
              className="btn-edit-contacts-inline"
              onClick={onEditContacts}
            >
              <EditIcon />
              <span>Edit Contacts ({contacts.length})</span>
            </button>
          </div>

          {/* CLEAR LOCATION DISPLAY PANEL */}
          <div className="location-showcase" aria-live="polite">
            <div className="location-showcase-header">
              <span className="location-showcase-title">
                <MapPinIcon />
                {activeAlert
                  ? 'Active Emergency Location'
                  : displayLocationAlert
                    ? 'Last SOS Location'
                    : 'Your Location'}
              </span>
              {displayLocationAlert?.accuracyMeters !== null &&
                displayLocationAlert?.accuracyMeters !== undefined && (
                  <span className="loc-accuracy-badge">
                    ±{displayLocationAlert.accuracyMeters}m ·{' '}
                    {displayLocationAlert.accuracyMeters <= 50
                      ? 'High accuracy'
                      : displayLocationAlert.accuracyMeters >= 1000
                        ? 'Network approx.'
                        : 'GPS approx.'}
                  </span>
                )}
            </div>

            {displayLocationAlert ? (
              <div className="location-showcase-body">
                <div className="location-details-col">
                  <strong className="location-address-text">
                    {displayLocationAlert.addressNote ||
                      (displayLocationAlert.latitude !== null &&
                      displayLocationAlert.longitude !== null
                        ? `${displayLocationAlert.latitude.toFixed(6)}, ${displayLocationAlert.longitude.toFixed(6)}`
                        : 'Location recorded')}
                  </strong>

                  {displayLocationAlert.latitude !== null &&
                    displayLocationAlert.longitude !== null && (
                      <div className="location-coords-row">
                        <code>
                          {displayLocationAlert.latitude.toFixed(6)},{' '}
                          {displayLocationAlert.longitude.toFixed(6)}
                        </code>
                        <span className="location-timestamp">
                          {formatTimestamp(displayLocationAlert.createdAt)}
                        </span>
                      </div>
                    )}

                  <div className="location-actions-row">
                    {displayLocationAlert.mapsUrl && (
                      <a
                        href={displayLocationAlert.mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="loc-action-btn is-primary"
                      >
                        <ExternalLinkIcon />
                        Open in Google Maps
                      </a>
                    )}
                    {displayLocationAlert.latitude !== null &&
                      displayLocationAlert.longitude !== null && (
                        <button
                          type="button"
                          className="loc-action-btn"
                          onClick={() =>
                            handleCopyMessage(
                              `loc-${displayLocationAlert.id}`,
                              `${displayLocationAlert.addressNote ? `${displayLocationAlert.addressNote}\n` : ''}${displayLocationAlert.latitude.toFixed(6)}, ${displayLocationAlert.longitude.toFixed(6)}\n${displayLocationAlert.mapsUrl}`,
                            )
                          }
                        >
                          <CopyIcon />
                          {copiedId === `loc-${displayLocationAlert.id}`
                            ? 'Copied!'
                            : 'Copy Location'}
                        </button>
                      )}
                  </div>
                </div>

                {displayLocationAlert.latitude !== null &&
                  displayLocationAlert.longitude !== null && (
                    <div className="location-map-frame">
                      <iframe
                        title={`Map showing SOS location ${displayLocationAlert.alertCode}`}
                        src={buildOsmEmbedUrl(
                          displayLocationAlert.latitude,
                          displayLocationAlert.longitude,
                        )}
                        loading="lazy"
                        referrerPolicy="no-referrer-when-downgrade"
                      />
                    </div>
                  )}
              </div>
            ) : (
              <p className="location-empty-text">
                No background tracking is active. Click the red{' '}
                <strong>SOS</strong> button above to detect and clearly display
                your exact street address, coordinates, and live map pin right
                here.
              </p>
            )}
          </div>
        </section>

        {sosError && (
          <div className="sos-error-card" role="alert">
            <div className="alert-banner is-error sos-inline-banner">
              <AlertIcon />
              <span>{sosError}</span>
            </div>

            {needsManualLocation && (
              <form className="manual-sos-form" onSubmit={handleManualSosSubmit}>
                <div className="input-wrap">
                  <MapPinIcon className="input-icon" />
                  <input
                    type="text"
                    placeholder="Enter current address, landmark, or area…"
                    value={manualLocation}
                    onChange={(event) => setManualLocation(event.target.value)}
                  />
                </div>
                <button type="submit" className="btn-primary">
                  <NavigationIcon />
                  <span>Send SOS with This Location</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary-outline"
                  onClick={handleBigSosClick}
                >
                  Retry GPS
                </button>
                <button
                  type="button"
                  className="btn-secondary-outline"
                  onClick={handleSendApproxIpSos}
                >
                  Use Approx. Network Location
                </button>
              </form>
            )}
          </div>
        )}

        {/* ACTIVE SOS NOTIFICATION PANEL */}
        {activeAlert && (
          <section
            className="active-alert-panel"
            aria-labelledby="active-notif-heading"
          >
            <div className="active-alert-header">
              <div>
                <h2 id="active-notif-heading">
                  Alert Notifications Sent ({activeAlert.notifications.length}/
                  {contacts.length})
                </h2>
                <div className="detected-location-row">
                  <MapPinIcon />
                  {activeAlert.latitude !== null && activeAlert.longitude !== null ? (
                    <span>
                      Detected GPS:{' '}
                      <strong>
                        {activeAlert.latitude.toFixed(6)},{' '}
                        {activeAlert.longitude.toFixed(6)}
                      </strong>
                      {activeAlert.accuracyMeters !== null
                        ? ` (±${activeAlert.accuracyMeters}m)`
                        : ''}
                    </span>
                  ) : (
                    <span>
                      Location note: <strong>{activeAlert.addressNote}</strong>
                    </span>
                  )}
                  {activeAlert.mapsUrl && (
                    <a
                      href={activeAlert.mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="maps-link"
                    >
                      Open in Google Maps
                      <ExternalLinkIcon />
                    </a>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="btn-resolve-sos"
                onClick={() => handleResolveAlert(activeAlert.id)}
              >
                <CheckCircleIcon />
                <span>I&apos;m Safe · Resolve Alert</span>
              </button>
            </div>

            <div className="notif-grid">
              {activeAlert.notifications.map((notif) => {
                const smsHref = `sms:${notif.contactPhone}?body=${encodeURIComponent(notif.message)}`
                const mailHref = notif.contactEmail
                  ? `mailto:${notif.contactEmail}?subject=${encodeURIComponent(`URGENT SOS Alert (${activeAlert.alertCode}) — Bharat Rescue 112`)}&body=${encodeURIComponent(notif.message)}`
                  : ''

                return (
                  <article key={notif.id} className="notif-card">
                    <div className="notif-card-top">
                      <div>
                        <strong>{notif.contactName}</strong>
                        <span>
                          {notif.contactRelationship} · {notif.contactPhone}
                        </span>
                      </div>
                      <span className="notif-status-badge">
                        {notif.deliveryStatus}
                      </span>
                    </div>

                    <pre className="notif-message">{notif.message}</pre>

                    <div className="notif-actions">
                      <a href={`tel:${notif.contactPhone}`} className="notif-btn is-call">
                        <PhoneIcon />
                        Call
                      </a>
                      <a href={smsHref} className="notif-btn">
                        <MessageIcon />
                        Send SMS
                      </a>
                      {mailHref && (
                        <a href={mailHref} className="notif-btn">
                          <MailIcon />
                          Email
                        </a>
                      )}
                      <button
                        type="button"
                        className="notif-btn"
                        onClick={() => handleCopyMessage(notif.id, notif.message)}
                      >
                        <CopyIcon />
                        {copiedId === notif.id ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>

            <p className="notif-gateway-note">
              Alerts &amp; exact GPS locations are saved in MongoDB
              (`sos_notifications`). Automatic SMS (Twilio) and Email (Brevo)
              send automatically once configured in Render / <code>server/.env</code>.
              You can always use the one-tap <strong>Call</strong>,{' '}
              <strong>Send SMS</strong>, or <strong>Email</strong> buttons above.
            </p>
          </section>
        )}

        {/* REGISTERED EMERGENCY CONTACTS */}
        <section className="dash-section" aria-labelledby="contacts-heading">
          <div className="section-heading-row">
            <div className="section-heading">
              <h2 id="contacts-heading">
                Your Emergency Contacts ({contacts.length})
              </h2>
              <p>Automatically notified every time you press the SOS button.</p>
            </div>
            <button
              type="button"
              className="btn-secondary-outline"
              onClick={onEditContacts}
            >
              <EditIcon />
              <span>Edit Contacts</span>
            </button>
          </div>

          <div className="contacts-strip-grid">
            {contacts.map((contact) => (
              <div key={contact.slot} className="contact-summary-card">
                <div className="contact-summary-top">
                  <span className="contact-slot-num">0{contact.slot}</span>
                  <span className="contact-rel-tag">{contact.relationship}</span>
                </div>
                <strong>{contact.name}</strong>
                <span className="contact-summary-phone">{contact.phone}</span>
                {contact.email && (
                  <span className="contact-summary-email">{contact.email}</span>
                )}
                <a
                  href={`tel:${contact.phone}`}
                  className="contact-quick-call"
                >
                  <PhoneIcon />
                  <span>Call Now</span>
                </a>
              </div>
            ))}
          </div>
        </section>

        {/* HELPLINES */}
        <section className="dash-section" aria-labelledby="helplines-heading">
          <div className="section-heading">
            <h2 id="helplines-heading">Official Emergency Helplines</h2>
            <p>Tap any card to dial immediately.</p>
          </div>

          <div className="helpline-grid">
            {HELPLINES.map(({ code, title, subtitle, tone, Icon }) => (
              <a
                key={code}
                href={`tel:${code}`}
                className={`helpline-card tone-${tone}`}
              >
                <div className="helpline-top">
                  <span className="helpline-icon">
                    <Icon />
                  </span>
                  <span className="helpline-code">{code}</span>
                </div>
                <strong>{title}</strong>
                <span>{subtitle}</span>
              </a>
            ))}
          </div>
        </section>

        {/* INCIDENT REPORTING + SOS HISTORY */}
        <div className="dash-two-col">
          <section className="panel-card" aria-labelledby="report-heading">
            <div className="section-heading">
              <h2 id="report-heading">Report an Incident</h2>
              <p>Saved to MongoDB under your account ({user.email}).</p>
            </div>

            {formError && (
              <div className="alert-banner is-error" role="alert">
                <AlertIcon />
                <span>{formError}</span>
              </div>
            )}

            <form className="report-form" onSubmit={handleSubmitReport} noValidate>
              <div className="field-group">
                <label htmlFor="incident-category">Category</label>
                <select
                  id="incident-category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  {CATEGORIES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="incident-location">Location / Landmark</label>
                <div className="input-wrap">
                  <MapPinIcon className="input-icon" />
                  <input
                    id="incident-location"
                    type="text"
                    placeholder="e.g., MG Road Metro Gate 2, Bengaluru"
                    value={location}
                    onChange={(event) => setLocation(event.target.value)}
                  />
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="incident-details">Situation details</label>
                <textarea
                  id="incident-details"
                  rows="3"
                  placeholder="Briefly describe what happened and any immediate hazards…"
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                />
              </div>

              <button
                type="submit"
                className="btn-primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Saving report…' : 'Submit Incident Report'}
              </button>
            </form>
          </section>

          <section className="panel-card" aria-labelledby="recent-heading">
            <div className="section-heading">
              <h2 id="recent-heading">Alert &amp; Report History</h2>
              <p>
                {isLoadingReports
                  ? 'Loading from MongoDB…'
                  : `${sosAlerts.length} SOS alert${sosAlerts.length === 1 ? '' : 's'} · ${reports.length} report${reports.length === 1 ? '' : 's'}`}
              </p>
            </div>

            {reportsError && (
              <div className="alert-banner is-error" role="alert">
                <AlertIcon />
                <span>{reportsError}</span>
              </div>
            )}

            {isLoadingReports ? (
              <div className="empty-state">
                <ClockIcon />
                <strong>Loading…</strong>
                <p>Fetching your alerts and reports from MongoDB.</p>
              </div>
            ) : sosAlerts.length === 0 && reports.length === 0 ? (
              <div className="empty-state">
                <ShieldCheckIcon />
                <strong>All clear</strong>
                <p>
                  Your SOS location alerts and incident reports will appear here
                  with timestamps and reference IDs.
                </p>
              </div>
            ) : (
              <ul className="report-list">
                {sosAlerts.slice(0, 5).map((alert) => (
                  <li key={`sos-${alert.id}`} className="report-item is-sos-history">
                    <div className="report-item-top">
                      <span className="report-id">{alert.alertCode}</span>
                      <span
                        className={`report-status ${alert.status === 'Active' ? 'is-active' : ''}`}
                      >
                        {alert.status}
                      </span>
                    </div>
                    <strong>
                      SOS Alert ({alert.notifications.length} contacts notified)
                    </strong>
                    <p className="report-location">
                      <MapPinIcon />
                      <span>
                        {alert.latitude !== null && alert.longitude !== null
                          ? `${alert.latitude.toFixed(5)}, ${alert.longitude.toFixed(5)}`
                          : alert.addressNote}
                      </span>
                    </p>
                    <div className="history-footer">
                      <span className="report-time">
                        <ClockIcon />
                        {formatTimestamp(alert.createdAt)}
                      </span>
                      {alert.mapsUrl && (
                        <a
                          href={alert.mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="maps-link-sm"
                        >
                          Map
                          <ExternalLinkIcon />
                        </a>
                      )}
                    </div>
                  </li>
                ))}

                {reports.map((report) => (
                  <li key={`rep-${report.id}`} className="report-item">
                    <div className="report-item-top">
                      <span className="report-id">{report.reportCode}</span>
                      <div className="report-item-meta">
                        <span className="report-status">{report.status}</span>
                        <button
                          type="button"
                          className="report-delete-btn"
                          onClick={() => handleDeleteReport(report.id)}
                          aria-label={`Delete report ${report.reportCode}`}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <strong>{report.category}</strong>
                    <p className="report-location">
                      <MapPinIcon />
                      <span>{report.location}</span>
                    </p>
                    <p className="report-desc">{report.details}</p>
                    <span className="report-time">
                      <ClockIcon />
                      {formatTimestamp(report.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}
