import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock, PlayCircle, Video, XCircle,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { subjectLabel } from '../../lib/subjects'
import MonthCalendar from '../Monthcalendar.jsx'

// Admin "Часови" tab: a week strip, a day timeline with every lesson placed by
// its time (and a "now" line), and a summary column. Data: rpc admin_lessons
// (supabase/admin-lessons.sql).

const MK_DAYS = ['Недела', 'Понеделник', 'Вторник', 'Среда', 'Четврток', 'Петок', 'Сабота']
const MK_DAYS_SHORT = ['НЕД', 'ПОН', 'ВТО', 'СРЕ', 'ЧЕТ', 'ПЕТ', 'САБ']
const MK_MONTHS = ['јануари', 'февруари', 'март', 'април', 'мај', 'јуни', 'јули', 'август', 'септември', 'октомври', 'ноември', 'декември']

const HOUR_PX = 64 // height of one hour on the timeline

function dateKey(d) {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
const fromKey = (key) => new Date(`${key}T12:00`)
const addDays = (key, n) => {
  const d = fromKey(key)
  d.setDate(d.getDate() + n)
  return dateKey(d)
}
const mondayOf = (key) => addDays(key, -((fromKey(key).getDay() + 6) % 7))
const time = (iso) => {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
const minutesOfDay = (iso) => {
  const d = new Date(iso)
  return d.getHours() * 60 + d.getMinutes()
}

function lessonState(l, now) {
  if (['cancelled', 'declined', 'denied'].includes(l.status)) return 'cancelled'
  if (l.status !== 'confirmed') return 'pending'
  const start = new Date(l.start_time).getTime()
  const end = new Date(l.end_time).getTime()
  if (now >= end) return 'finished'
  if (now >= start) return 'live'
  return 'upcoming'
}

const STATE = {
  live: { label: 'Во тек', icon: PlayCircle, badge: 'bg-green/15 text-green', block: 'bg-green/10 border-green/50', bar: 'bg-green' },
  upcoming: { label: 'Закажан', icon: Clock, badge: 'bg-primary/15 text-primary', block: 'bg-primary/10 border-primary/40', bar: 'bg-primary' },
  finished: { label: 'Завршен', icon: CheckCircle2, badge: 'bg-border/70 text-muted-foreground', block: 'bg-background/60 border-border opacity-75', bar: 'bg-muted-foreground/40' },
  pending: { label: 'На чекање', icon: Clock, badge: 'bg-amber-400/15 text-amber-500', block: 'bg-amber-400/10 border-amber-400/40', bar: 'bg-amber-400' },
  cancelled: { label: 'Откажан', icon: XCircle, badge: 'bg-red-500/15 text-red-500', block: 'bg-red-500/5 border-red-500/30 border-dashed opacity-70', bar: 'bg-red-500' },
}

function durationText(ms) {
  const m = Math.max(1, Math.round(ms / 60000))
  if (m < 60) return `${m} мин.`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h} ч. ${m % 60} мин.` : `${h} ч.`
}

// Side-by-side columns for lessons that overlap in time.
function layoutDay(list) {
  const sorted = [...list].sort((a, b) => new Date(a.start_time) - new Date(b.start_time))
  const out = []
  let cluster = []
  let clusterEnd = -1
  const flush = () => {
    const lanes = []
    const placed = cluster.map((l) => {
      const s = new Date(l.start_time).getTime()
      let lane = lanes.findIndex((end) => end <= s)
      if (lane === -1) { lane = lanes.length; lanes.push(0) }
      lanes[lane] = new Date(l.end_time).getTime()
      return { l, lane }
    })
    placed.forEach((p) => out.push({ ...p, lanes: lanes.length }))
    cluster = []
  }
  for (const l of sorted) {
    const s = new Date(l.start_time).getTime()
    if (cluster.length && s >= clusterEnd) flush()
    cluster.push(l)
    clusterEnd = Math.max(clusterEnd, new Date(l.end_time).getTime())
  }
  if (cluster.length) flush()
  return out
}

function LiveDot({ size = 'w-2 h-2' }) {
  return (
    <span className={`relative flex ${size}`}>
      <span className="absolute inline-flex w-full h-full rounded-full bg-green opacity-75 animate-ping" />
      <span className={`relative inline-flex ${size} rounded-full bg-green`} />
    </span>
  )
}

export default function AdminLessons() {
  const todayKey = dateKey(new Date())
  const [selected, setSelected] = useState(todayKey)
  const [lessons, setLessons] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now())
  const [pickerOpen, setPickerOpen] = useState(false)
  const pickerRef = useRef(null)

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])

  const load = async () => {
    const from = new Date()
    from.setDate(from.getDate() - 60)
    const to = new Date()
    to.setDate(to.getDate() + 120)
    const { data, error: err } = await supabase.rpc('admin_lessons', { p_from: from.toISOString(), p_to: to.toISOString() })
    if (err) {
      setError(err.code === 'PGRST202'
        ? 'Табот „Часови“ уште не е вклучен: пушти го supabase/admin-lessons.sql во Supabase.'
        : `Часовите не можеа да се вчитаат: ${err.message}`)
    } else {
      setError('')
      setLessons(data || [])
    }
    setLoading(false)
  }
  useEffect(() => {
    load()
    const id = setInterval(load, 120000)
    return () => clearInterval(id)
  }, [])

  // Close the month picker when clicking elsewhere.
  useEffect(() => {
    if (!pickerOpen) return
    const onDown = (e) => { if (pickerRef.current && !pickerRef.current.contains(e.target)) setPickerOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [pickerOpen])

  const byDay = useMemo(() => {
    const map = {}
    for (const l of lessons) (map[dateKey(l.start_time)] ||= []).push(l)
    return map
  }, [lessons])
  const markedDays = useMemo(
    () => Object.fromEntries(Object.entries(byDay)
      .filter(([, list]) => list.some((l) => lessonState(l, now) !== 'cancelled'))
      .map(([k]) => [k, 'booked'])),
    [byDay, now]
  )

  const dayLessons = byDay[selected] || []
  const isToday = selected === todayKey
  const counts = dayLessons.reduce((acc, l) => {
    const s = lessonState(l, now)
    acc[s] = (acc[s] || 0) + 1
    return acc
  }, {})
  const active = dayLessons.filter((l) => lessonState(l, now) !== 'cancelled')
  const live = active.filter((l) => lessonState(l, now) === 'live')
  const next = active.filter((l) => lessonState(l, now) === 'upcoming')
    .sort((a, b) => new Date(a.start_time) - new Date(b.start_time))[0]

  // Visible hours: 08–21 at least, stretched to fit every lesson of the day.
  const startHour = Math.min(8, ...dayLessons.map((l) => Math.floor(minutesOfDay(l.start_time) / 60)))
  const endHour = Math.min(24, Math.max(21, ...dayLessons.map((l) =>
    Math.ceil((minutesOfDay(l.start_time) + (new Date(l.end_time) - new Date(l.start_time)) / 60000) / 60))))
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => startHour + i)
  const topFor = (mins) => ((mins - startHour * 60) / 60) * HOUR_PX
  const nowDate = new Date(now)
  const nowMins = nowDate.getHours() * 60 + nowDate.getMinutes()
  const showNow = isToday && nowMins >= startHour * 60 && nowMins <= endHour * 60

  const week = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(selected), i))
  const sel = fromKey(selected)

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-primary mb-1">{isToday ? 'Часови денес' : 'Часови'}</p>
          <h1 className="text-2xl md:text-3xl font-extrabold text-dark">
            {MK_DAYS[sel.getDay()]}, {sel.getDate()} {MK_MONTHS[sel.getMonth()]}
            {sel.getFullYear() !== new Date().getFullYear() && ` ${sel.getFullYear()}`}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-card border border-border rounded-full p-1">
            <button type="button" onClick={() => setSelected(addDays(selected, -7))} className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-border/50" aria-label="Претходна недела">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => setSelected(todayKey)} disabled={isToday} className="px-3 h-8 rounded-full text-sm font-semibold text-dark hover:bg-border/50 disabled:text-muted-foreground disabled:hover:bg-transparent">
              Денес
            </button>
            <button type="button" onClick={() => setSelected(addDays(selected, 7))} className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-border/50" aria-label="Следна недела">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="relative" ref={pickerRef}>
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className={`h-10 px-4 rounded-full border text-sm font-semibold inline-flex items-center gap-2 transition-colors ${pickerOpen ? 'border-primary text-primary bg-primary/10' : 'border-border bg-card text-dark hover:border-primary/40'}`}
            >
              <CalendarDays className="w-4 h-4" />
              Месец
            </button>
            {pickerOpen && (
              <div className="absolute right-0 top-12 z-30 w-[20rem] bg-card border border-border rounded-3xl shadow-2xl p-2">
                <MonthCalendar markedDays={markedDays} selected={selected} onSelect={(k) => { setSelected(k); setPickerOpen(false) }} showLegend={false} />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Week strip */}
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-6">
        {week.map((k) => {
          const d = fromKey(k)
          const list = (byDay[k] || []).filter((l) => lessonState(l, now) !== 'cancelled')
          const isSel = k === selected
          const isTod = k === todayKey
          return (
            <button
              key={k}
              type="button"
              onClick={() => setSelected(k)}
              className={`rounded-2xl border py-2.5 sm:py-3 flex flex-col items-center gap-0.5 transition-all ${
                isSel ? 'bg-primary border-primary text-white shadow-soft' : 'bg-card border-border hover:border-primary/40 text-dark'
              }`}
            >
              <span className={`text-[10px] sm:text-[11px] font-bold tracking-wider ${isSel ? 'text-white/80' : isTod ? 'text-primary' : 'text-muted-foreground'}`}>
                {isTod ? 'ДЕНЕС' : MK_DAYS_SHORT[d.getDay()]}
              </span>
              <span className="text-lg sm:text-xl font-extrabold leading-tight">{d.getDate()}</span>
              <span className={`text-[10px] sm:text-[11px] font-semibold h-4 ${isSel ? 'text-white/90' : list.length ? 'text-primary' : 'text-muted-foreground/50'}`}>
                {list.length ? `${list.length} ${list.length === 1 ? 'час' : 'часа'}` : '—'}
              </span>
            </button>
          )
        })}
      </div>

      {error && <div className="p-3 mb-6 rounded-xl text-sm bg-red-500/10 text-red-500 border border-red-500/20">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem] items-start">
        {/* Timeline */}
        <div className="bg-card rounded-3xl border border-border shadow-soft px-3 pt-5 pb-3 sm:px-5 min-w-0">
          {loading ? (
            <div className="h-96 rounded-2xl bg-border/20 animate-pulse" />
          ) : (
            <div className="relative" style={{ height: (hours.length - 1) * HOUR_PX + 8 }}>
              {hours.map((h) => (
                <div key={h} className="absolute left-0 right-0 flex items-start" style={{ top: topFor(h * 60) }}>
                  <span className="w-12 sm:w-14 -mt-2 text-[11px] font-semibold text-muted-foreground tabular-nums">{String(h).padStart(2, '0')}:00</span>
                  <span className="flex-1 border-t border-border/70" />
                </div>
              ))}

              <div className="absolute top-0 bottom-0 left-12 sm:left-14 right-0">
                {layoutDay(dayLessons).map(({ l, lane, lanes }) => {
                  const st = lessonState(l, now)
                  const S = STATE[st]
                  const Icon = S.icon
                  const durM = (new Date(l.end_time) - new Date(l.start_time)) / 60000
                  const height = Math.max(46, (durM / 60) * HOUR_PX - 4)
                  const compact = height < 70
                  const start = new Date(l.start_time).getTime()
                  const end = new Date(l.end_time).getTime()
                  const progress = st === 'live' ? Math.min(100, ((now - start) / (end - start)) * 100) : 0
                  const people = `${l.mentor_name || 'Ментор'} → ${l.student_name || 'Ученик'}`
                  return (
                    <div
                      key={l.session_id}
                      className={`absolute rounded-2xl border overflow-hidden ${S.block}`}
                      style={{
                        top: topFor(minutesOfDay(l.start_time)) + 2,
                        height,
                        left: `calc(${(lane / lanes) * 100}% + 6px)`,
                        width: `calc(${100 / lanes}% - 8px)`,
                      }}
                    >
                      <span className={`absolute left-0 top-0 bottom-0 w-1 ${S.bar}`} />
                      {st === 'live' && <span className="absolute left-0 bottom-0 h-1 bg-green/70" style={{ width: `${progress}%` }} />}
                      <div className={`h-full pl-3.5 pr-2.5 ${compact ? 'py-1.5' : 'py-2.5'} flex gap-2`}>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`text-xs font-extrabold tabular-nums ${st === 'cancelled' ? 'line-through text-muted-foreground' : 'text-dark'}`}>
                              {time(l.start_time)} – {time(l.end_time)}
                            </span>
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold ${S.badge}`}>
                              {st === 'live' ? <LiveDot size="w-1.5 h-1.5" /> : <Icon className="w-3 h-3" />}
                              {S.label}
                            </span>
                            {compact && <span className="text-xs font-bold text-dark truncate">{subjectLabel(l.subject) || 'Час'}</span>}
                          </div>
                          {!compact && <p className="text-sm font-bold text-dark truncate mt-0.5">{subjectLabel(l.subject) || 'Час'}</p>}
                          <p className={`${compact ? 'text-[11px]' : 'text-xs'} text-muted-foreground truncate`}>{people}</p>
                        </div>
                        {l.meet_link && (st === 'live' || st === 'upcoming') && (
                          <a href={l.meet_link} target="_blank" rel="noopener noreferrer" title="Google Meet" aria-label="Google Meet"
                            className="self-start shrink-0 w-7 h-7 rounded-lg bg-card/80 border border-border flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40">
                            <Video className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {showNow && (
                <div className="absolute left-0 right-0 z-10 flex items-center pointer-events-none" style={{ top: topFor(nowMins) - 9 }}>
                  <span className="w-12 sm:w-14">
                    <span className="px-1.5 py-0.5 rounded-md bg-red-500 text-white text-[10px] font-bold tabular-nums">{time(nowDate.toISOString())}</span>
                  </span>
                  <span className="w-2.5 h-2.5 -ml-1.5 rounded-full bg-red-500" />
                  <span className="flex-1 border-t-2 border-red-500" />
                </div>
              )}

              {dayLessons.length === 0 && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="text-center bg-card px-6 py-4 rounded-2xl border border-border">
                    <CalendarDays className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                    <p className="text-sm font-semibold text-dark">Нема часови на овој ден</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Избери друг ден погоре.</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Summary */}
        <aside className="space-y-4 lg:sticky lg:top-40">
          {live.length > 0 ? (
            <div className="rounded-3xl border border-green/40 bg-green/10 p-5">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-green mb-3">
                <LiveDot /> Во тек сега
              </p>
              {live.map((l) => {
                const start = new Date(l.start_time).getTime()
                const end = new Date(l.end_time).getTime()
                return (
                  <div key={l.session_id} className="mb-4 last:mb-0">
                    <p className="font-bold text-dark">{subjectLabel(l.subject) || 'Час'}</p>
                    <p className="text-xs text-muted-foreground">{l.mentor_name} → {l.student_name}</p>
                    <div className="mt-2 h-1.5 rounded-full bg-green/20 overflow-hidden">
                      <div className="h-full bg-green rounded-full" style={{ width: `${Math.min(100, ((now - start) / (end - start)) * 100)}%` }} />
                    </div>
                    <p className="text-xs text-green mt-1.5 font-semibold">Завршува во {time(l.end_time)} · уште {durationText(end - now)}</p>
                  </div>
                )
              })}
            </div>
          ) : next ? (
            <div className="rounded-3xl border border-primary/30 bg-primary/10 p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-primary mb-2">Следен час</p>
              <p className="text-3xl font-extrabold text-dark leading-none">
                {isToday ? `за ${durationText(new Date(next.start_time) - now)}` : time(next.start_time)}
              </p>
              <p className="text-sm font-bold text-dark mt-3">{subjectLabel(next.subject) || 'Час'}</p>
              <p className="text-xs text-muted-foreground">{time(next.start_time)}–{time(next.end_time)} · {next.mentor_name} → {next.student_name}</p>
            </div>
          ) : (
            <div className="rounded-3xl border border-border bg-card p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">Следен час</p>
              <p className="text-sm text-muted-foreground">{active.length ? 'Сите часови за овој ден се завршени.' : 'Нема закажани часови.'}</p>
            </div>
          )}

          <div className="rounded-3xl border border-border bg-card p-2">
            {[
              ['Вкупно', active.length, 'text-dark', CalendarDays],
              ['Во тек', counts.live || 0, 'text-green', PlayCircle],
              ['Закажани', (counts.upcoming || 0) + (counts.pending || 0), 'text-primary', Clock],
              ['Завршени', counts.finished || 0, 'text-muted-foreground', CheckCircle2],
              ...(counts.cancelled ? [['Откажани', counts.cancelled, 'text-red-500', XCircle]] : []),
            ].map(([label, value, cls, Icon]) => (
              <div key={label} className="flex items-center gap-3 px-3 py-2.5">
                <Icon className={`w-4 h-4 ${cls}`} />
                <span className="flex-1 text-sm text-muted-foreground">{label}</span>
                <span className={`text-lg font-extrabold tabular-nums ${cls}`}>{loading ? '–' : value}</span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  )
}
