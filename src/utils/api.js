const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function normalizeEmail(email) {
  return email.trim().toLowerCase()
}

export function validateEmail(email) {
  const cleaned = normalizeEmail(email)
  if (!cleaned) return 'Email address is required.'
  if (!EMAIL_REGEX.test(cleaned)) return 'Please enter a valid email address.'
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
      return {
        ok: false,
        status: response.status,
        error: data.error || 'Request failed. Please try again.',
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
