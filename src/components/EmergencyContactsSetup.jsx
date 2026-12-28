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
      relationship:
        match?.relationship ||
        (slot === 1 ? 'Father' : slot === 2 ? 'Mother' : 'Friend'),
      phone: match?.phone || '',
      email: match?.email || '',
    }
  })
}

function getContactErrors(contacts, includeThird) {
  const phoneCounts = new Map()
  contacts.forEach((c) => {
    if (c.slot === 3 && !includeThird) return
    const norm = normalizePhone(c.phone)
    if (norm && !validatePhone(c.phone)) {
      phoneCounts.set(norm, (phoneCounts.get(norm) || 0) + 1)
    }
  })

  return contacts.map((c) => {
    if (c.slot === 3 && !includeThird) {
      return { name: '', phone: '', email: '', skipped: true, isValid: true }
    }

    const name = c.name.trim()
    const nameError =
      name.length === 0
        ? 'Full name is required.'
        : name.length < 2
          ? 'Enter at least 2 characters.'
          : ''

    let phoneError = validatePhone(c.phone)
    const normPhone = normalizePhone(c.phone)
    if (!phoneError && phoneCounts.get(normPhone) > 1) {
      phoneError = 'Each contact must have a unique phone number.'
    }

    const emailError = validateEmail(c.email)

    return {
      name: nameError,
      phone: phoneError,
      email: emailError,
      skipped: false,
      isValid:
        !nameError &&
        !phoneError &&
        !emailError &&
        Boolean(c.relationship.trim()),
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
  const [includeThird, setIncludeThird] = useState(() =>
    initialContacts.some(
      (item) =>
        Number(item.slot) === 3 &&
        Boolean(item.name?.trim() || item.phone?.trim() || item.email?.trim()),
    ),
  )
  const [touched, setTouched] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const fieldErrors = getContactErrors(contacts, includeThird)
  const activeCount = includeThird ? 3 : 2
  const allContactsValid = fieldErrors.every((item) => item.isValid)

  function updateField(index, field, value) {
    setContacts((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    )
    setTouched((prev) => ({ ...prev, [`${index}-${field}`]: true }))
  }

  function handleRemoveThird() {
    setIncludeThird(false)
    setContacts((prev) =>
      prev.map((item) =>
        item.slot === 3
          ? { ...item, name: '', relationship: 'Friend', phone: '', email: '' }
          : item,
      ),
    )
    setTouched((prev) => {
      const next = { ...prev }
      delete next['2-name']
      delete next['2-phone']
      delete next['2-email']
      return next
    })
    setError('')
  }

  function showError(index, field) {
    if (fieldErrors[index].skipped) return ''
    return (submitted || touched[`${index}-${field}`]) && fieldErrors[index][field]
  }

  function fieldClass(index, field, value) {
    if (fieldErrors[index].skipped) return ''
    if (showError(index, field)) return 'is-invalid'
    if (
      (touched[`${index}-${field}`] || String(value || '').trim().length > 0) &&
      !fieldErrors[index][field]
    ) {
      return 'is-valid'
    }
    return ''
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitted(true)
    setError('')

    if (!allContactsValid) {
      const firstInvalidIdx = fieldErrors.findIndex((item) => !item.isValid)
      const slot = firstInvalidIdx + 1
      const err = fieldErrors[firstInvalidIdx]
      setError(
        `Contact ${slot}: ${err.name || err.phone || err.email || 'Please complete all required fields.'}`,
      )
      return
    }

    const payload = contacts
      .filter((c) => c.slot !== 3 || includeThird)
      .map((c) => ({
        slot: c.slot,
        name: c.name.trim(),
        relationship: c.relationship.trim(),
        phone: normalizePhone(c.phone),
        email: normalizeEmail(c.email),
      }))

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
                {isEditing
                  ? 'Manage Emergency Contacts'
                  : 'Account Setup · Step 2 of 2'}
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
              2. Emergency Contacts (Min 2)
            </span>
            <span className="step-connector" aria-hidden="true" />
            <span className="step-pill">3. SOS Ready</span>
          </div>

          <div className="brand-kicker setup-kicker">
            <span className="kicker-rule" aria-hidden="true" />
            <span>Emergency Response Support System</span>
          </div>
          <h1>
            {isEditing
              ? 'Update your emergency contacts'
              : 'Add at least 2 trusted emergency contacts'}
          </h1>
          <p>
            <strong>Contacts 1 &amp; 2 are required</strong> with a valid mobile
            number and email address. <strong>Contact 3 is optional</strong> —
            add it only if you want a third person notified.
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
            {contacts.map((contact, idx) => {
              const isThird = contact.slot === 3

              if (isThird && !includeThird) {
                return (
                  <div key={contact.slot} className="optional-contact-slot">
                    <div className="optional-slot-content">
                      <span className="optional-slot-label">
                        Emergency Contact 3 · Optional
                      </span>
                      <strong>Add a third trusted person?</strong>
                      <p>
                        You can continue with just 2 contacts, or add a 3rd
                        contact anytime now or later from the dashboard.
                      </p>
                      <button
                        type="button"
                        className="btn-add-third"
                        onClick={() => setIncludeThird(true)}
                      >
                        + Add 3rd Contact
                      </button>
                    </div>
                  </div>
                )
              }

              return (
                <fieldset key={contact.slot} className="contact-form-card">
                  <legend className="contact-card-badge">
                    Emergency Contact {contact.slot}
                    {isThird ? ' (Optional)' : ''}
                  </legend>

                  {isThird && (
                    <div className="optional-remove-row">
                      <span>Optional contact</span>
                      <button
                        type="button"
                        className="btn-remove-third"
                        onClick={handleRemoveThird}
                      >
                        Skip / Remove
                      </button>
                    </div>
                  )}

                  <div className="field-group">
                    <label htmlFor={`contact-name-${contact.slot}`}>
                      Full name *
                    </label>
                    <div className="input-wrap">
                      <UserIcon className="input-icon" />
                      <input
                        id={`contact-name-${contact.slot}`}
                        type="text"
                        placeholder="e.g., Rajesh Sharma"
                        className={fieldClass(idx, 'name', contact.name)}
                        value={contact.name}
                        onChange={(e) => updateField(idx, 'name', e.target.value)}
                        required
                      />
                    </div>
                    {showError(idx, 'name') && (
                      <span className="field-error-text">
                        {fieldErrors[idx].name}
                      </span>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor={`contact-rel-${contact.slot}`}>
                      Relationship *
                    </label>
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
                        placeholder="+91 98234 56789"
                        className={fieldClass(idx, 'phone', contact.phone)}
                        value={contact.phone}
                        onChange={(e) => updateField(idx, 'phone', e.target.value)}
                        required
                      />
                    </div>
                    {showError(idx, 'phone') && (
                      <span className="field-error-text">
                        {fieldErrors[idx].phone}
                      </span>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor={`contact-email-${contact.slot}`}>
                      Email address *
                    </label>
                    <div className="input-wrap">
                      <MailIcon className="input-icon" />
                      <input
                        id={`contact-email-${contact.slot}`}
                        type="email"
                        placeholder="contact@gmail.com"
                        className={fieldClass(idx, 'email', contact.email)}
                        value={contact.email}
                        onChange={(e) => updateField(idx, 'email', e.target.value)}
                        required
                      />
                    </div>
                    {showError(idx, 'email') && (
                      <span className="field-error-text">
                        {fieldErrors[idx].email}
                      </span>
                    )}
                  </div>
                </fieldset>
              )
            })}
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
              disabled={isSaving || !allContactsValid}
            >
              <span>
                {isSaving
                  ? 'Saving contacts…'
                  : !allContactsValid
                    ? 'Enter Valid Phone & Email (Min 2)'
                    : isEditing
                      ? `Save ${activeCount} Contacts`
                      : `Save ${activeCount} Contacts & Establish Account`}
              </span>
              {!isSaving && allContactsValid && <ArrowRightIcon />}
            </button>
          </div>
        </form>
      </main>
    </div>
  )
}
