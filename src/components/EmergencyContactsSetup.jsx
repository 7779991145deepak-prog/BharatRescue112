import { useState } from 'react'
import {
  normalizeEmail,
  normalizePhone,
  saveEmergencyContacts,
  validateEmail,
  validatePhone,
} from '../utils/api'
import {
  AlertIcon,
  ArrowRightIcon,
  BrandShield,
  ChakraWatermark,
  CheckCircleIcon,
  LogOutIcon,
  MailIcon,
  PhoneIcon,
  ShieldCheckIcon,
  UserIcon,
} from './Icons'

const RELATIONSHIPS = [
  'Father',
  'Mother',
  'Spouse',
  'Sibling',
  'Friend',
  'Guardian',
  'Doctor',
  'Neighbor',
  'Other',
]

function buildInitialContacts(existing = []) {
  return [1, 2, 3].map((slot) => {
    const match = existing.find((item) => Number(item.slot) === slot)
    return {
      slot,
      name: match?.name || '',
      relationship: match?.relationship || (slot === 1 ? 'Father' : slot === 2 ? 'Mother' : 'Friend'),
      phone: match?.phone || '',
      email: match?.email || '',
    }
  })
}

export default function EmergencyContactsSetup({
  user,
  initialContacts = [],
  isEditing = false,
  onCompleted,
  onCancel,
  onLogout,
}) {
  const [contacts, setContacts] = useState(() =>
    buildInitialContacts(initialContacts),
  )
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  function updateField(index, field, value) {
    setContacts((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    )
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    const seenPhones = new Set()
    const payload = []

    for (let i = 0; i < 3; i += 1) {
      const c = contacts[i]
      const slot = i + 1
      const name = c.name.trim()
      const relationship = c.relationship.trim()
      const phone = normalizePhone(c.phone)
      const email = c.email.trim() ? normalizeEmail(c.email) : ''

      if (name.length < 2) {
        setError(`Contact ${slot}: Please enter their full name.`)
        return
      }
      if (!relationship) {
        setError(`Contact ${slot}: Please choose a relationship.`)
        return
      }
      const phoneError = validatePhone(phone)
      if (phoneError) {
        setError(`Contact ${slot}: ${phoneError}`)
        return
      }
      if (seenPhones.has(phone)) {
        setError(`Contact ${slot}: Each emergency contact must have a different phone number.`)
        return
      }
      seenPhones.add(phone)

      if (email) {
        const emailError = validateEmail(email)
        if (emailError) {
          setError(`Contact ${slot}: ${emailError}`)
          return
        }
      }

      payload.push({ slot, name, relationship, phone, email })
    }

    setIsSaving(true)
    const result = await saveEmergencyContacts(payload)
    setIsSaving(false)

    if (!result.ok) {
      setError(result.error)
      return
    }

    onCompleted(result.contacts, result.user)
  }

  return (
    <div className="setup-shell">
      <div className="tricolor-bar" aria-hidden="true" />
      <ChakraWatermark className="page-chakra-watermark" />

      <header className="dash-header">
        <div className="dash-header-inner">
          <div className="dash-brand">
            <BrandShield size={38} />
            <div>
              <strong>Bharat Rescue 112</strong>
              <span>
                {isEditing ? 'Manage Emergency Contacts' : 'Account Setup · Step 2 of 2'}
              </span>
            </div>
          </div>

          <div className="dash-actions">
            <span className="brand-region-tag dash-region-tag">IN · 24×7</span>
            <div className="user-chip" title={user.email}>
              <span className="user-dot" aria-hidden="true" />
              <span>{user.email}</span>
            </div>
            {isEditing && onCancel && (
              <button type="button" className="btn-logout" onClick={onCancel}>
                Back to Dashboard
              </button>
            )}
            <button type="button" className="btn-logout" onClick={onLogout}>
              <LogOutIcon />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="setup-main">
        <section className="setup-intro">
          <div className="setup-steps" aria-label="Account setup progress">
            <span className="step-pill is-done">
              <CheckCircleIcon />
              1. Email Verified
            </span>
            <span className="step-connector" aria-hidden="true" />
            <span className="step-pill is-current">
              <ShieldCheckIcon />
              2. Three Emergency Contacts
            </span>
            <span className="step-connector" aria-hidden="true" />
            <span className="step-pill">
              3. SOS Ready
            </span>
          </div>

          <div className="brand-kicker setup-kicker">
            <span className="kicker-rule" aria-hidden="true" />
            <span>Emergency Response Support System</span>
          </div>
          <h1>
            {isEditing
              ? 'Update your 3 emergency contacts'
              : 'Add your 3 trusted emergency contacts'}
          </h1>
          <p>
            {isEditing
              ? 'Changes take effect immediately the next time you trigger an SOS alert.'
              : 'Save 3 trusted people to completely establish your Bharat Rescue 112 account. Whenever you tap SOS, all three contacts receive an alert with your live location.'}
          </p>
        </section>

        {error && (
          <div className="alert-banner is-error setup-error" role="alert">
            <AlertIcon />
            <span>{error}</span>
          </div>
        )}

        <form className="setup-form" onSubmit={handleSubmit} noValidate>
          <div className="contacts-form-grid">
            {contacts.map((contact, idx) => (
              <fieldset key={contact.slot} className="contact-form-card">
                <legend className="contact-card-badge">
                  Emergency Contact {contact.slot}
                </legend>

                <div className="field-group">
                  <label htmlFor={`contact-name-${contact.slot}`}>Full name *</label>
                  <div className="input-wrap">
                    <UserIcon className="input-icon" />
                    <input
                      id={`contact-name-${contact.slot}`}
                      type="text"
                      placeholder="e.g., Rajesh Sharma"
                      value={contact.name}
                      onChange={(e) => updateField(idx, 'name', e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="field-group">
                  <label htmlFor={`contact-rel-${contact.slot}`}>Relationship *</label>
                  <select
                    id={`contact-rel-${contact.slot}`}
                    value={contact.relationship}
                    onChange={(e) =>
                      updateField(idx, 'relationship', e.target.value)
                    }
                  >
                    {RELATIONSHIPS.map((rel) => (
                      <option key={rel} value={rel}>
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor={`contact-phone-${contact.slot}`}>
                    Phone number *
                  </label>
                  <div className="input-wrap">
                    <PhoneIcon className="input-icon" />
                    <input
                      id={`contact-phone-${contact.slot}`}
                      type="tel"
                      placeholder="+91 98765 43210"
                      value={contact.phone}
                      onChange={(e) => updateField(idx, 'phone', e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="field-group">
                  <label htmlFor={`contact-email-${contact.slot}`}>
                    Email address (optional)
                  </label>
                  <div className="input-wrap">
                    <MailIcon className="input-icon" />
                    <input
                      id={`contact-email-${contact.slot}`}
                      type="email"
                      placeholder="contact@example.com"
                      value={contact.email}
                      onChange={(e) => updateField(idx, 'email', e.target.value)}
                    />
                  </div>
                </div>
              </fieldset>
            ))}
          </div>

          <div className="setup-actions">
            {isEditing && onCancel && (
              <button
                type="button"
                className="btn-secondary-outline"
                onClick={onCancel}
                disabled={isSaving}
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              className="btn-primary setup-submit-btn"
              disabled={isSaving}
            >
              <span>
                {isSaving
                  ? 'Saving contacts…'
                  : isEditing
                    ? 'Save Updated Contacts'
                    : 'Save Contacts & Establish Account'}
              </span>
              {!isSaving && <ArrowRightIcon />}
            </button>
          </div>
        </form>
      </main>
    </div>
  )
}
