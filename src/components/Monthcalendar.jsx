import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLanguage } from '../context/LanguageContext.jsx'

function startOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}
function daysInMonth(d) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
}
// Browsers often have no Macedonian date names, so they're spelled out here.
const MK_MONTHS = ['јануари', 'февруари', 'март', 'април', 'мај', 'јуни', 'јули', 'август', 'септември', 'октомври', 'ноември', 'декември']
const MK_MONTHS_SHORT = ['јан', 'фев', 'мар', 'апр', 'мај', 'јун', 'јул', 'авг', 'сеп', 'окт', 'ное', 'дек']
const MK_WEEKDAYS = ['недела', 'понеделник', 'вторник', 'среда', 'четврток', 'петок', 'сабота']
const MK_WEEKDAYS_SHORT = ['нед', 'пон', 'вто', 'сре', 'чет', 'пет', 'саб']

/** "среда, 9 декември" / "Wednesday 9 December" for a YYYY-MM-DD key. */
export function formatDayLong(key, isMk, locale) {
  const d = new Date(`${key}T12:00`)
  if (isMk) {
    const w = MK_WEEKDAYS[d.getDay()]
    return `${w.charAt(0).toUpperCase()}${w.slice(1)}, ${d.getDate()} ${MK_MONTHS[d.getMonth()]}`
  }
  return d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })
}

/** Short month for a YYYY-MM-DD key: "дек" / "Dec". */
export function formatMonthShort(key, isMk, locale) {
  const d = new Date(`${key}T12:00`)
  return isMk ? MK_MONTHS_SHORT[d.getMonth()] : d.toLocaleDateString(locale, { month: 'short' }).replace('.', '')
}

function dateKey(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// markedDays: { 'YYYY-MM-DD': 'open' | 'booked' }
// disablePast: days before today can't be picked (used when adding availability).
export default function MonthCalendar({ markedDays = {}, selected, onSelect, disablePast = false, showLegend = true }) {
  const { locale, language } = useLanguage()
  const isMk = language !== 'en'
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()))

  const first = startOfMonth(cursor)
  const totalDays = daysInMonth(cursor)
  const leadBlanks = (first.getDay() + 6) % 7 // Monday-first

  const monthLabel = isMk
    ? `${MK_MONTHS[cursor.getMonth()].charAt(0).toUpperCase()}${MK_MONTHS[cursor.getMonth()].slice(1)} ${cursor.getFullYear()}`
    : cursor.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  const weekdayLabels = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2024, 0, i + 1) // Jan 1 2024 was a Monday
    return isMk ? MK_WEEKDAYS_SHORT[d.getDay()] : d.toLocaleDateString(locale, { weekday: 'short' })
  })

  const todayKey = dateKey(new Date())
  const isCurrentMonth = startOfMonth(new Date()).getTime() === first.getTime()
  const cells = Array(leadBlanks).fill(null).concat(Array.from({ length: totalDays }, (_, i) => i + 1))

  const navBtn =
    'w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer'

  return (
    <div className="w-full sm:max-w-sm rounded-2xl border border-border bg-background/60 p-4 sm:p-5">
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
          className={navBtn}
          disabled={disablePast && isCurrentMonth}
          aria-label={isMk ? 'Претходен месец' : 'Previous month'}
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <span className="font-bold text-base text-dark">{monthLabel}</span>
        <button
          type="button"
          onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
          className={navBtn}
          aria-label={isMk ? 'Следен месец' : 'Next month'}
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center mb-2">
        {weekdayLabels.map((w, i) => (
          <div key={i} className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/80">
            {w.replace('.', '')}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, i) => {
          if (day === null) return <div key={`b${i}`} />
          const d = new Date(cursor.getFullYear(), cursor.getMonth(), day)
          const key = dateKey(d)
          const mark = markedDays[key]
          const isSelected = selected === key
          const isToday = key === todayKey
          const isPast = key < todayKey
          const disabled = disablePast && isPast

          let cls = 'text-dark hover:bg-primary/10 hover:text-primary'
          if (isSelected) cls = 'bg-primary text-white shadow-md shadow-primary/30'
          else if (disabled) cls = 'text-muted-foreground/35 cursor-not-allowed'
          else if (mark === 'open') cls = 'bg-primary/10 text-primary font-bold hover:bg-primary/20'
          else if (isPast) cls = 'text-muted-foreground/60 hover:bg-muted'

          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => onSelect?.(key)}
              aria-pressed={isSelected}
              aria-label={formatDayLong(key, isMk, locale)}
              className={`relative aspect-square rounded-xl text-sm font-medium flex items-center justify-center transition-all cursor-pointer ${cls} ${
                isToday && !isSelected ? 'ring-2 ring-primary/60 ring-inset' : ''
              }`}
            >
              {day}
              {mark && !isSelected && (
                <span
                  className={`absolute bottom-1.5 w-1.5 h-1.5 rounded-full ${
                    mark === 'booked' ? 'bg-amber-400' : 'bg-primary'
                  }`}
                />
              )}
            </button>
          )
        })}
      </div>

      {showLegend && (
        <div className="mt-4 pt-4 border-t border-border flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-primary" />
            {isMk ? 'Слободни термини' : 'Open slots'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            {isMk ? 'Резервирано' : 'Booked'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-md ring-2 ring-primary/60 ring-inset" />
            {isMk ? 'Денес' : 'Today'}
          </span>
        </div>
      )}
    </div>
  )
}
