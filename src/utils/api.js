const EMAIL_REGEX =
  /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i
const BLOCKED_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'test.com',
  'fake.com',
  'invalid.com',
])
const DUMMY_PHONES = new Set(['1234567890', '0123456789', '9876543210'])

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase()
}

export function validateEmail(email) {
  const cleaned = normalizeEmail(email)
  if (!cleaned) return 'Email address is required.'
  if (cleaned.length > 255) return 'Email address is too long.'
  if (cleaned.includes('..')) {
    return 'Email address cannot contain consecutive dots.'
  }
  if (!EMAIL_REGEX.test(cleaned)) {
    return 'Enter a valid email address (e.g. name@gmail.com).'
  }
  const domain = cleaned.split('@')[1]
  if (BLOCKED_EMAIL_DOMAINS.has(domain)) {
    return 'Please enter a real email address, not a placeholder.'
  }
  return ''
}

export function validateNewPassword(password) {
  if (!password) return 'Password is required.'
  if (password.length < 8) return 'Password must be at least 8 characters.'
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Include at least one letter and one number.'
  }
  return ''
}

export function getPasswordStrength(password) {
  if (!password) return { score: 0, label: '' }
  let score = 0
  if (password.length >= 8) score += 1
  if (password.length >= 12) score += 1
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1
  if (/\d/.test(password)) score += 1
  if (/[^A-Za-z0-9]/.test(password)) score += 1

  const clamped = Math.min(4, Math.max(1, score))
  const labels = {
    1: 'Weak',
    2: 'Fair',
    3: 'Good',
    4: 'Strong',
  }
  return { score: clamped, label: labels[clamped] }
}

async function request(path, options = {}) {
  try {
    const response = await fetch(path, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    })

    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      const fallbackError =
        response.status >= 500
          ? 'Backend server is not reachable on port 5000. Start the Express server (npm run server) and verify server/.env.'
          : 'Request failed. Please try again.'
      return {
        ok: false,
        status: response.status,
        error: data.error || fallbackError,
      }
    }
    return { ok: true, status: response.status, data }
  } catch {
    return {
      ok: false,
      status: 0,
      error:
        'Cannot reach the backend server. Start the Express server (npm run server) and try again.',
    }
  }
}

export async function fetchCurrentUser() {
  const result = await request('/api/auth/me', { method: 'GET' })
  if (!result.ok) return null
  return result.data.user || null
}

export async function registerUser(email, password) {
  const result = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: normalizeEmail(email), password }),
  })
  if (!result.ok) return result
  return { ok: true, user: result.data.user, message: result.data.message }
}

export async function loginUser(email, password) {
  const result = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: normalizeEmail(email), password }),
  })
  if (!result.ok) return result
  return { ok: true, user: result.data.user }
}

export async function logoutUser() {
  return request('/api/auth/logout', { method: 'POST' })
}

export async function fetchIncidents() {
  const result = await request('/api/incidents', { method: 'GET' })
  if (!result.ok) return result
  return { ok: true, incidents: result.data.incidents || [] }
}

export async function createIncident({ category, location, details }) {
  const result = await request('/api/incidents', {
    method: 'POST',
    body: JSON.stringify({ category, location, details }),
  })
  if (!result.ok) return result
  return { ok: true, incident: result.data.incident }
}

export async function deleteIncident(id) {
  return request(`/api/incidents/${id}`, { method: 'DELETE' })
}

export function normalizePhone(phone) {
  const cleaned = String(phone || '').replace(/[\s\-()]/g, '')
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) return cleaned
  if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`
  return cleaned
}

export function validatePhone(phone) {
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
    return 'Enter a valid 10-digit Indian mobile number (e.g. 9876543210 or +919876543210).'
  }

  if (/^(\d)\1+$/.test(subscriberDigits) || DUMMY_PHONES.has(subscriberDigits)) {
    return 'Please enter a real phone number, not a dummy/repeated number.'
  }
  return ''
}

export async function fetchContacts() {
  const result = await request('/api/contacts', { method: 'GET' })
  if (!result.ok) return result
  return {
    ok: true,
    contacts: result.data.contacts || [],
    setupCompleted: Boolean(result.data.setupCompleted),
  }
}

export async function saveEmergencyContacts(contacts) {
  const result = await request('/api/contacts', {
    method: 'PUT',
    body: JSON.stringify({ contacts }),
  })
  if (!result.ok) return result
  return {
    ok: true,
    contacts: result.data.contacts || [],
    user: result.data.user,
    message: result.data.message,
  }
}

export async function fetchSosAlerts() {
  const result = await request('/api/sos', { method: 'GET' })
  if (!result.ok) return result
  return { ok: true, alerts: result.data.alerts || [] }
}

export async function triggerSosAlert(payload) {
  const result = await request('/api/sos', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  if (!result.ok) return result
  return { ok: true, alert: result.data.alert }
}

export async function resolveSosAlert(id) {
  return request(`/api/sos/${id}/resolve`, { method: 'PATCH' })
}

export async function reverseGeocodeLocation(latitude, longitude) {
  const params = new URLSearchParams({
    lat: String(latitude),
    lng: String(longitude),
  })
  const result = await request(`/api/location/reverse?${params.toString()}`, {
    method: 'GET',
  })
  if (!result.ok) return ''
  return result.data.address || ''
}

export async function fetchIpLocation() {
  const result = await request('/api/location/ip', { method: 'GET' })
  if (!result.ok) return result
  return {
    ok: true,
    latitude: result.data.latitude,
    longitude: result.data.longitude,
    accuracyMeters: result.data.accuracyMeters ?? 5000,
    address: result.data.address || '',
    source: result.data.source || 'Network IP',
  }
}
