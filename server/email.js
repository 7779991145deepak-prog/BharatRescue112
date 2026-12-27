function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function isEmailConfigured() {
  return Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM)
}

function buildHtmlEmail({ subject, textBody, mapsUrl }) {
  const safeLines = escapeHtml(textBody).replaceAll('\n', '<br />')
  const mapButton = mapsUrl
    ? `<p style="margin:20px 0 0;">
        <a href="${escapeHtml(mapsUrl)}" style="display:inline-block;background:#c81e2b;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px;">
          Open Live Location on Google Maps
        </a>
      </p>`
    : ''

  return `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-top:4px solid #c81e2b;border-radius:10px;padding:24px;color:#0f172a;background:#ffffff;">
      <p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#c81e2b;">
        Bharat Rescue 112 · Emergency Alert
      </p>
      <h2 style="margin:0 0 14px;font-size:20px;color:#0b1c34;">
        ${escapeHtml(subject)}
      </h2>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;font-size:14px;line-height:1.6;">
        ${safeLines}
      </div>
      ${mapButton}
      <p style="margin:20px 0 0;font-size:12px;color:#64748b;">
        If you cannot reach them immediately, please call <strong>112</strong>.
      </p>
    </div>
  `.trim()
}

export async function sendEmailViaBrevo({
  toEmail,
  toName,
  subject,
  textBody,
  mapsUrl,
}) {
  const apiKey = process.env.BREVO_API_KEY
  const fromEmail = process.env.EMAIL_FROM
  const fromName = process.env.EMAIL_FROM_NAME || 'Bharat Rescue 112'

  if (!toEmail) {
    return {
      ok: false,
      configured: isEmailConfigured(),
      messageId: null,
      status: 'No Email Saved',
    }
  }

  if (!apiKey || !fromEmail) {
    return {
      ok: false,
      configured: false,
      messageId: null,
      status: 'Email Not Configured',
    }
  }

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: [{ email: toEmail, name: toName || toEmail }],
        subject,
        textContent: textBody,
        htmlContent: buildHtmlEmail({ subject, textBody, mapsUrl }),
      }),
      signal: AbortSignal.timeout(8000),
    })

    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        messageId: null,
        status: `Email Failed (${data.message || response.status})`,
      }
    }

    return {
      ok: true,
      configured: true,
      messageId: data.messageId || null,
      status: 'Email Sent',
    }
  } catch (err) {
    return {
      ok: false,
      configured: true,
      messageId: null,
      status: `Email Failed (${err.message || 'Network error'})`,
    }
  }
}
