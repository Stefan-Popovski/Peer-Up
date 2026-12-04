// Sends the site's form submissions (contact, booking, mentor application).
//
// Two backends:
//  - 'netlify' (default): Netlify Forms. Submissions show up in the Netlify
//    dashboard and Netlify emails them to the team (set up under
//    Site configuration -> Forms -> Form notifications). Forms are declared in index.html.
//  - 'php': public/api/send-mail.php on cPanel hosting (also emails the visitor
//    a confirmation). Set VITE_MAIL_PROVIDER=php in .env to use it.
const PROVIDER = import.meta.env.VITE_MAIL_PROVIDER || 'netlify'
const PHP_ENDPOINT = import.meta.env.VITE_MAIL_ENDPOINT || '/api/send-mail.php'

// type -> Netlify form name (must match the hidden forms in index.html)
const NETLIFY_FORMS = {
  contact: 'contact',
  booking: 'booking',
  mentor: 'mentor-application',
}

async function sendViaNetlify(type, fields) {
  const formName = NETLIFY_FORMS[type]
  if (!formName) throw new Error('unknown_type')

  const body = new URLSearchParams({ 'form-name': formName })
  for (const [key, value] of Object.entries(fields)) {
    body.append(key, value ?? '')
  }

  const res = await fetch('/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })
  if (!res.ok) throw new Error(`netlify_form_failed_${res.status}`)
}

async function sendViaPhp(type, fields, lang) {
  const res = await fetch(PHP_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, lang, ...fields }),
  })

  let body = null
  try {
    body = await res.json()
  } catch {
    // Non-JSON response (e.g. PHP not running) is treated as a failure below.
  }
  if (!res.ok || !body?.ok) {
    throw new Error(body?.error || `mail_failed_${res.status}`)
  }
}

// --- Sign-up verification codes (always via the PHP script on cPanel) -----------
async function postCodeRequest(payload) {
  const res = await fetch(PHP_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  let body = null
  try {
    body = await res.json()
  } catch {
    // treated as failure below
  }
  if (!res.ok || !body?.ok) {
    throw new Error(body?.error || `code_failed_${res.status}`)
  }
}

/** Emails a 6-digit sign-up code. Throws on failure. */
export function requestSignupCode(email, name, lang = 'mk') {
  return postCodeRequest({ type: 'signup_code', email, name, lang })
}

/** Checks the code. Throws Error('wrong_code' | 'code_expired' | 'too_many_tries' | ...) on failure. */
export function verifySignupCode(email, code) {
  return postCodeRequest({ type: 'verify_code', email, code })
}

/**
 * @param {'contact' | 'booking' | 'mentor'} type
 * @param {Record<string, string>} fields
 * @param {string} lang 'mk' or 'en'
 * @throws {Error} when the submission could not be sent
 */
export async function sendMail(type, fields, lang = 'mk') {
  if (PROVIDER === 'php') return sendViaPhp(type, fields, lang)
  return sendViaNetlify(type, fields)
}
