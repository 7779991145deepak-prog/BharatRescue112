import { useEffect, useState } from 'react'
import { createIncident, deleteIncident, fetchIncidents } from '../utils/api'
import {
  AlertIcon,
  BrandShield,
  CheckCircleIcon,
  ClockIcon,
  FlameIcon,
  HeartPulseIcon,
  LogOutIcon,
  MapPinIcon,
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

export default function Dashboard({ user, onLogout }) {
  const [reports, setReports] = useState([])
  const [isLoadingReports, setIsLoadingReports] = useState(true)
  const [reportsError, setReportsError] = useState('')
  const [category, setCategory] = useState(CATEGORIES[0])
  const [location, setLocation] = useState('')
  const [details, setDetails] = useState('')
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [sosActive, setSosActive] = useState(false)
  const [sosTime, setSosTime] = useState(null)

  useEffect(() => {
    let active = true
    async function load() {
      setIsLoadingReports(true)
      const result = await fetchIncidents()
      if (!active) return
      if (result.ok) {
        setReports(result.incidents)
        setReportsError('')
      } else {
        setReportsError(result.error)
      }
      setIsLoadingReports(false)
    }
    load()
    return () => {
      active = false
    }
  }, [user.id])

  function handleTriggerSos() {
    setSosActive(true)
    setSosTime(new Date().toISOString())
  }

  function handleCancelSos() {
    setSosActive(false)
    setSosTime(null)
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

  return (
    <div className="dashboard-shell">
      <div className="tricolor-bar" aria-hidden="true" />

      <header className="dash-header">
        <div className="dash-header-inner">
          <div className="dash-brand">
            <BrandShield size={38} />
            <div>
              <strong>Bharat Rescue 112</strong>
              <span>Emergency Response Portal</span>
            </div>
          </div>

          <div className="dash-actions">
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
        <section className={`sos-hero ${sosActive ? 'is-triggered' : ''}`}>
          <div className="sos-copy">
            <span className="sos-badge">
              {sosActive ? 'Simulated Alert Active' : 'National Emergency Desk'}
            </span>
            <h1>
              {sosActive
                ? 'SOS demo alert active.'
                : 'Immediate help is one call away.'}
            </h1>
            <p>
              {sosActive
                ? `Timestamp: ${formatTimestamp(sosTime)}. No real dispatch was sent. For a real emergency, call 112 immediately.`
                : 'Use the SOS preview button to test the alert workflow, or dial any official helpline below directly from your device.'}
            </p>
          </div>

          <div className="sos-controls">
            {sosActive ? (
              <button
                type="button"
                className="btn-sos-cancel"
                onClick={handleCancelSos}
              >
                <CheckCircleIcon />
                <span>Clear Demo Alert</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn-sos"
                onClick={handleTriggerSos}
              >
                <SirenIcon />
                <span>Trigger SOS Demo</span>
              </button>
            )}
            <a href="tel:112" className="btn-sos-secondary">
              <PhoneIcon />
              <span>Dial 112 Now</span>
            </a>
          </div>
        </section>

        <section className="dash-section" aria-labelledby="helplines-heading">
          <div className="section-heading">
            <h2 id="helplines-heading">Emergency Helplines</h2>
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

        <div className="dash-two-col">
          <section className="panel-card" aria-labelledby="report-heading">
            <div className="section-heading">
              <h2 id="report-heading">Report an Incident</h2>
              <p>Saved to MySQL under your account ({user.email}).</p>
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
              <h2 id="recent-heading">Your Logged Reports</h2>
              <p>
                {isLoadingReports
                  ? 'Loading reports from MySQL…'
                  : reports.length === 0
                    ? 'No incidents submitted yet.'
                    : `${reports.length} report${reports.length === 1 ? '' : 's'} stored`}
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
                <p>Fetching your incident reports from the server.</p>
              </div>
            ) : reports.length === 0 ? (
              <div className="empty-state">
                <ShieldCheckIcon />
                <strong>All clear</strong>
                <p>
                  Incidents you submit from the form are stored in MySQL and
                  appear here with timestamps and reference IDs.
                </p>
              </div>
            ) : (
              <ul className="report-list">
                {reports.map((report) => (
                  <li key={report.id} className="report-item">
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
