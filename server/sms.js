function toE164Phone(phone) {
  const cleaned = String(phone || '').replace(/[\s\-()]/g, '')
  if (!cleaned) return ''
  if (cleaned.startsWith('+')) return cleaned
  if (cleaned.length === 10) return `+91${cleaned}`
  return `+${cleaned}`
}

export function isSmsConfigured() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_PHONE_NUMBER,
  )
}

export async function sendSmsViaTwilio(to, body) {
  const sid = process.env.TWILIO_ACCOUNT_SID
  const token = process.env.TWILIO_AUTH_TOKEN
  const from = process.env.TWILIO_PHONE_NUMBER

  if (!sid || !token || !from) {
    return {
      ok: false,
      configured: false,
      sid: null,
      status: 'SMS Not Configured',
    }
  }

  const formattedTo = toE164Phone(to)
  if (!formattedTo) {
    return {
      ok: false,
      configured: true,
      sid: null,
      status: 'SMS Failed (Invalid phone)',
    }
  }

  const auth = Buffer.from(`${sid}:${token}`).toString('base64')
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    sid,
  )}/Messages.json`

  const formData = new URLSearchParams({
    From: from,
    To: formattedTo,
    Body: body,
  })

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formData.toString(),
      signal: AbortSignal.timeout(8000),
    })

    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        sid: null,
        status: `SMS Failed (${data.message || response.status})`,
      }
    }

    return {
      ok: true,
      configured: true,
      sid: data.sid || null,
      status: 'SMS Sent',
    }
  } catch (err) {
    return {
      ok: false,
      configured: true,
      sid: null,
      status: `SMS Failed (${err.message || 'Network error'})`,
    }
  }
}
