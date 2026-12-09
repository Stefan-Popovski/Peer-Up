// "Add to calendar" helpers for lessons: a Google Calendar link and an .ics file
// (Apple / iCloud Calendar, Outlook and others). No accounts needed.

// 2026-12-15T17:00:00Z -> 20261215T170000Z
function toCalendarUtc(iso) {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

function endOf(lesson) {
  return lesson.end || new Date(new Date(lesson.start).getTime() + 60 * 60 * 1000).toISOString()
}

export function googleCalendarUrl(lesson) {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: lesson.title,
    dates: `${toCalendarUtc(lesson.start)}/${toCalendarUtc(endOf(lesson))}`,
    details: lesson.details || '',
    location: lesson.location || '',
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

// Text values in .ics files escape backslashes, commas, semicolons and newlines.
function icsText(s) {
  return String(s || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

// Lines in .ics files may be at most 75 bytes; longer ones continue with a space.
function foldLine(line) {
  const bytes = new TextEncoder().encode(line)
  if (bytes.length <= 75) return line
  const parts = []
  let current = ''
  let size = 0
  for (const ch of line) {
    const len = new TextEncoder().encode(ch).length
    if (size + len > (parts.length ? 74 : 75)) {
      parts.push(current)
      current = ''
      size = 0
    }
    current += ch
    size += len
  }
  parts.push(current)
  return parts.join('\r\n ')
}

export function lessonIcs(lesson) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PeerUp//Lessons//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:peerup-lesson-${lesson.id}@peerup.mk`,
    `DTSTAMP:${toCalendarUtc(new Date().toISOString())}`,
    `DTSTART:${toCalendarUtc(lesson.start)}`,
    `DTEND:${toCalendarUtc(endOf(lesson))}`,
    `SUMMARY:${icsText(lesson.title)}`,
    `DESCRIPTION:${icsText(lesson.details)}`,
    lesson.location ? `LOCATION:${icsText(lesson.location)}` : null,
    lesson.location ? `URL:${lesson.location}` : null,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:PeerUp',
    'TRIGGER:-PT15M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean)
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

// Data URL instead of a blob: iPhone Safari then opens it straight in the
// Calendar app ("Add to Calendar"); computers download the .ics file.
export function lessonIcsHref(lesson) {
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lessonIcs(lesson))}`
}

/** Builds the calendar entry for a lesson row from the dashboards. */
export function lessonForCalendar(session, { withName, isMk, dashboardPath }) {
  const subject = session.subjects?.name || (isMk ? 'Час' : 'Lesson')
  const title = withName
    ? `PeerUp: ${subject} ${isMk ? 'со' : 'with'} ${withName}`
    : `PeerUp: ${subject}`
  const details = [
    session.meet_link ? `Google Meet: ${session.meet_link}` : null,
    `${isMk ? 'Твоите часови' : 'Your lessons'}: https://peerup.mk${dashboardPath}`,
  ].filter(Boolean).join('\n')
  return {
    id: session.id,
    title,
    start: session.availability.start_time,
    end: session.availability.end_time,
    details,
    location: session.meet_link || '',
  }
}
