import { supabase } from './supabase'

// Asks our cPanel script to create the Google Meet link for a confirmed lesson.
// The script checks the login token, so only the lesson's mentor can do this.
export async function createMeetLink(sessionId, lang = 'mk') {
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token
  if (!token) throw new Error('not_logged_in')

  const res = await fetch('/api/create-meet.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ session_id: sessionId, lang, access_token: token }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.ok) throw new Error(body.error || 'meet_failed')
  return body
}

export function meetErrorText(code, isMk) {
  const m = {
    google_not_connected: isMk ? 'Google Meet уште не е поврзан. Контактирајте го тимот.' : 'Google Meet is not connected yet. Please contact the team.',
    not_logged_in: isMk ? 'Најавете се повторно.' : 'Please sign in again.',
    not_your_lesson: isMk ? 'Ова не е ваш час.' : 'This is not your lesson.',
    already_creating: isMk ? 'Линкот се креира, освежете за момент.' : 'The link is being created, refresh in a moment.',
  }
  return m[code] || (isMk ? 'Линкот за Google Meet не можеше да се креира. Обидете се повторно.' : 'Could not create the Google Meet link. Please try again.')
}
