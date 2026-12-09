import { CalendarPlus, Download } from 'lucide-react'
import { googleCalendarUrl, lessonIcsHref } from '../lib/calendar'

// Two small buttons under a confirmed lesson: Google Calendar and Apple/iCloud (.ics).
export default function AddToCalendar({ lesson, isMk }) {
  if (!lesson?.start) return null

  const linkClass =
    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors'

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">{isMk ? 'Додај во календар:' : 'Add to calendar:'}</span>
      <a href={googleCalendarUrl(lesson)} target="_blank" rel="noopener noreferrer" className={linkClass}>
        <CalendarPlus className="w-3.5 h-3.5" />
        Google
      </a>
      <a href={lessonIcsHref(lesson)} download={`peerup-lesson-${lesson.id}.ics`} className={linkClass}>
        <Download className="w-3.5 h-3.5" />
        {isMk ? 'Apple / iCloud / Outlook' : 'Apple / iCloud / Outlook'}
      </a>
    </div>
  )
}
