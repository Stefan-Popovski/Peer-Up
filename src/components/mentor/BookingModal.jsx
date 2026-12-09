import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { X, CheckCircle, Clock, LogIn, UserPlus, CalendarDays, Video, AlertCircle, Send, MessageSquarePlus, ArrowLeft } from 'lucide-react'
import { Button } from '../ui/Button'
import MonthCalendar, { formatDayLong } from '../Monthcalendar.jsx'
import { useAuth } from '../../context/AuthContext.jsx'
import { useLanguage } from '../../context/LanguageContext.jsx'
import { formatPrice } from '../../lib/price'
import { subjectLabel } from '../../lib/subjects'
import { bookLesson, loadMentorBooking, requestErrorText, requestLesson, toDateKey } from '../../lib/booking'

// Times a student can propose: every 30 minutes, 08:00 to 21:00.
const PROPOSE_TIMES = []
for (let m = 8 * 60; m <= 21 * 60; m += 30) {
  PROPOSE_TIMES.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${m % 60 ? '30' : '00'}`)
}

/**
 * Booking a lesson: a logged-in student picks a day in the mentor's calendar,
 * then one of the free times. Name, email, subject and price are already known.
 * mentor: { name, avatar, teacherId, slug | id }
 */
export function BookingModal({ isOpen, mentor, onClose }) {
  const { user, profile } = useAuth()
  const { language, locale, formatTime } = useLanguage()
  const isMk = language !== 'en'

  const [info, setInfo] = useState(null) // { subjectId, subjectName, price, slots }
  const [loading, setLoading] = useState(false)
  const [selectedDay, setSelectedDay] = useState(null)
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [done, setDone] = useState(null) // { slot, meetReady }
  // "Propose another time": the student suggests a time, the mentor accepts or declines.
  const [mode, setMode] = useState('book') // 'book' | 'propose'
  const [proposeTime, setProposeTime] = useState(null)
  const [proposeNote, setProposeNote] = useState('')
  const [proposed, setProposed] = useState(null) // { day, time }

  const teacherId = mentor?.teacherId
  const isOwnProfile = !!(user && teacherId && user.id === teacherId)

  useEffect(() => {
    if (!isOpen || !user || !teacherId || isOwnProfile) return undefined
    let alive = true
    setLoading(true)
    loadMentorBooking(teacherId)
      .then((data) => {
        if (!alive) return
        setInfo(data)
        // Open the first day that has free times.
        if (data.slots.length) setSelectedDay(toDateKey(data.slots[0].start_time))
      })
      .catch(() => alive && setErrorMsg(isMk ? 'Термините не можеа да се вчитаат.' : 'Could not load the free times.'))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [isOpen, user, teacherId, isOwnProfile])

  const markedDays = useMemo(() => {
    const days = {}
    for (const s of info?.slots || []) days[toDateKey(s.start_time)] = 'open'
    return days
  }, [info])

  const daySlots = useMemo(
    () => (info?.slots || []).filter((s) => toDateKey(s.start_time) === selectedDay),
    [info, selectedDay]
  )

  if (!isOpen || !mentor) return null

  const price = info?.price ?? mentor.price ?? null
  const returnPath = `/mentor/${mentor.slug || mentor.id}?book=1`

  const handleClose = () => {
    setDone(null)
    setProposed(null)
    setMode('book')
    setProposeTime(null)
    setProposeNote('')
    setErrorMsg('')
    setSelectedSlot(null)
    onClose()
  }

  const handleBook = async () => {
    if (!selectedSlot || !info?.subjectId) return
    setIsSubmitting(true)
    setErrorMsg('')
    try {
      const result = await bookLesson({
        teacherId,
        learnerId: user.id,
        subjectId: info.subjectId,
        slotId: selectedSlot.id,
        lang: isMk ? 'mk' : 'en',
      })
      setDone({ slot: selectedSlot, meetReady: result.meetReady })
    } catch (err) {
      console.error('Booking error:', err)
      setErrorMsg(isMk
        ? 'Часот не можеше да се закаже. Можеби терминот е веќе зафатен, обиди се со друг.'
        : 'The lesson could not be booked. The time may already be taken, try another one.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handlePropose = async () => {
    if (!selectedDay || !proposeTime) return
    setIsSubmitting(true)
    setErrorMsg('')
    try {
      await requestLesson({ teacherId, start: new Date(`${selectedDay}T${proposeTime}`), note: proposeNote.trim() })
      setProposed({ day: selectedDay, time: proposeTime })
    } catch (err) {
      console.error('Proposal error:', err)
      setErrorMsg(requestErrorText(err, isMk))
    } finally {
      setIsSubmitting(false)
    }
  }

  const switchMode = (next) => {
    setMode(next)
    setErrorMsg('')
    setSelectedSlot(null)
    setProposeTime(null)
  }

  const header = (
    <div className="mb-5 pr-8">
      <h2 className="text-2xl font-bold text-foreground mb-1">
        {isMk ? 'Закажи час со' : 'Book a lesson with'} {mentor.name}
      </h2>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        {info?.subjectName && (
          <>
            <span className="text-primary font-medium">{subjectLabel(info.subjectName, isMk)}</span>
            <span>•</span>
          </>
        )}
        <span className="font-bold text-foreground">
          {formatPrice(price, isMk)}{price ? (isMk ? ' / час' : ' / hour') : ''}
        </span>
        <span>•</span>
        <span>{isMk ? '60 минути' : '60 minutes'}</span>
      </div>
    </div>
  )

  let body
  if (!user) {
    body = (
      <div className="text-center py-4">
        <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4">
          <LogIn className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-bold text-foreground mb-2">
          {isMk ? 'Најави се за да закажеш час' : 'Sign in to book a lesson'}
        </h3>
        <p className="text-sm text-muted-foreground mb-6 max-w-sm mx-auto">
          {isMk
            ? 'Со сметка ги гледаш слободните термини на менторот, го закажуваш часот со еден клик и линкот за Google Meet ти стига на е-пошта.'
            : 'With an account you see the mentor’s free times, book in one click and get the Google Meet link by email.'}
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <Link to={`/auth?next=${encodeURIComponent(returnPath)}`} className="flex-1" onClick={handleClose}>
            <Button className="w-full gap-2"><LogIn className="w-4 h-4" />{isMk ? 'Најави се' : 'Sign in'}</Button>
          </Link>
          <Link to={`/auth?mode=signup&next=${encodeURIComponent(returnPath)}`} className="flex-1" onClick={handleClose}>
            <Button variant="outline" className="w-full gap-2"><UserPlus className="w-4 h-4" />{isMk ? 'Регистрирај се' : 'Sign up'}</Button>
          </Link>
        </div>
      </div>
    )
  } else if (isOwnProfile) {
    body = (
      <p className="text-sm text-muted-foreground py-6 text-center">
        {isMk ? 'Ова е твојот профил. Учениците ги закажуваат твоите слободни термини.' : 'This is your own profile. Students book your free times.'}
      </p>
    )
  } else if (!teacherId) {
    body = (
      <p className="text-sm text-muted-foreground py-6 text-center">
        {isMk ? 'Овој ментор сè уште не може да се закаже.' : 'This mentor can’t be booked yet.'}
      </p>
    )
  } else if (done) {
    body = (
      <div className="text-center py-6 space-y-4">
        <div className="w-16 h-16 rounded-full bg-green/15 text-green flex items-center justify-center mx-auto border border-green/30">
          <CheckCircle className="w-10 h-10" />
        </div>
        <h3 className="text-2xl font-bold text-foreground">{isMk ? 'Часот е закажан!' : 'Lesson booked!'}</h3>
        <p className="text-foreground font-semibold">
          {formatDayLong(toDateKey(done.slot.start_time), isMk, locale)} · {formatTime(done.slot.start_time)} – {formatTime(done.slot.end_time)}
        </p>
        <p className="text-muted-foreground max-w-sm mx-auto text-sm leading-relaxed">
          {done.meetReady
            ? (isMk
              ? 'Линкот за Google Meet и поканата за календар се испратени на твојата е-пошта.'
              : 'The Google Meet link and calendar invite were sent to your email.')
            : (isMk
              ? 'Линкот за Google Meet ќе стигне наскоро на твојата е-пошта.'
              : 'The Google Meet link will arrive by email shortly.')}
        </p>
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Link to="/student" className="flex-1" onClick={handleClose}>
            <Button className="w-full gap-2"><Video className="w-4 h-4" />{isMk ? 'Мои часови' : 'My lessons'}</Button>
          </Link>
          <Button variant="outline" className="flex-1" onClick={handleClose}>{isMk ? 'Затвори' : 'Close'}</Button>
        </div>
      </div>
    )
  } else if (proposed) {
    body = (
      <div className="text-center py-6 space-y-4">
        <div className="w-16 h-16 rounded-full bg-primary/15 text-primary flex items-center justify-center mx-auto border border-primary/30">
          <Send className="w-8 h-8" />
        </div>
        <h3 className="text-2xl font-bold text-foreground">{isMk ? 'Предлогот е испратен!' : 'Proposal sent!'}</h3>
        <p className="text-foreground font-semibold">
          {formatDayLong(proposed.day, isMk, locale)} · {proposed.time}
        </p>
        <p className="text-muted-foreground max-w-sm mx-auto text-sm leading-relaxed">
          {isMk
            ? `${mentor.name} ќе го види предлогот во својот панел. Кога ќе го прифати, часот е закажан и линкот за Google Meet ти стига на е-пошта.`
            : `${mentor.name} will see it on their dashboard. Once accepted, the lesson is booked and the Google Meet link is emailed to you.`}
        </p>
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Link to="/student" className="flex-1" onClick={handleClose}>
            <Button className="w-full">{isMk ? 'Мои часови' : 'My lessons'}</Button>
          </Link>
          <Button variant="outline" className="flex-1" onClick={handleClose}>{isMk ? 'Затвори' : 'Close'}</Button>
        </div>
      </div>
    )
  } else if (!loading && info && (mode === 'propose' || info.slots.length === 0)) {
    const minStart = new Date(Date.now() + 2 * 60 * 60 * 1000)
    body = (
      <div className="space-y-5">
        {info.slots.length > 0 ? (
          <button
            type="button"
            onClick={() => switchMode('book')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            {isMk ? 'Назад кон слободните термини' : 'Back to free times'}
          </button>
        ) : (
          <div className="p-3 rounded-xl bg-muted/60 text-sm text-muted-foreground flex items-center gap-2">
            <CalendarDays className="w-4 h-4 shrink-0" />
            {isMk ? 'Менторот сè уште нема слободни термини, но можеш да предложиш време.' : 'No free times yet, but you can propose one.'}
          </div>
        )}
        <div>
          <p className="text-base font-bold text-foreground">{isMk ? 'Предложи време' : 'Propose a time'}</p>
          <p className="text-sm text-muted-foreground">
            {isMk ? 'Избери ден и време. Менторот ќе го прифати или одбие предлогот.' : 'Pick a day and time. The mentor will accept or decline.'}
          </p>
        </div>

        <div className="[&>div]:max-w-none sm:[&>div]:max-w-none">
          <MonthCalendar
            markedDays={markedDays}
            selected={selectedDay}
            onSelect={(d) => { setSelectedDay(d); setProposeTime(null); setErrorMsg('') }}
            disablePast
            showLegend={false}
          />
        </div>

        {selectedDay && (
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-2">
              {formatDayLong(selectedDay, isMk, locale)}
            </p>
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {PROPOSE_TIMES.map((time) => {
                const start = new Date(`${selectedDay}T${time}`)
                const end = new Date(start.getTime() + 60 * 60 * 1000)
                const tooSoon = start < minStart
                const busy = (info.slots || []).some((s) => new Date(s.start_time) < end && new Date(s.end_time) > start)
                const active = proposeTime === time
                return (
                  <button
                    key={time}
                    type="button"
                    disabled={tooSoon || busy}
                    onClick={() => { setProposeTime(time); setErrorMsg('') }}
                    className={`h-10 rounded-xl border text-sm font-semibold transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-30 ${
                      active
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-background text-foreground hover:border-primary hover:text-primary'
                    }`}
                  >
                    {time}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <textarea
          value={proposeNote}
          onChange={(e) => setProposeNote(e.target.value.slice(0, 500))}
          rows={2}
          placeholder={isMk ? 'Порака до менторот (по избор), на пр. што би сакал да вежбаме' : 'Message to the mentor (optional)'}
          className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none"
        />

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-500/10 text-red-500 border border-red-500/20 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />{errorMsg}
          </div>
        )}

        <Button className="w-full gap-2" disabled={!selectedDay || !proposeTime || isSubmitting} onClick={handlePropose}>
          <Send className="w-4 h-4" />
          {isSubmitting
            ? (isMk ? 'Се испраќа…' : 'Sending…')
            : proposeTime
              ? (isMk ? `Предложи ${proposeTime}` : `Propose ${proposeTime}`)
              : (isMk ? 'Испрати предлог' : 'Send proposal')}
        </Button>
        <p className="text-xs text-muted-foreground text-center">
          {isMk ? 'Часот трае 60 минути. Цена: ' : 'The lesson is 60 minutes. Price: '}{formatPrice(price, isMk)}
        </p>
      </div>
    )
  } else if (loading || !info) {
    body = <p className="text-sm text-muted-foreground py-10 text-center">{isMk ? 'Се вчитуваат термините…' : 'Loading free times…'}</p>
  } else {
    body = (
      <div className="space-y-5">
        {/* Full width of the window (the calendar is narrower by default) */}
        <div className="[&>div]:max-w-none sm:[&>div]:max-w-none">
          <MonthCalendar
            markedDays={markedDays}
            selected={selectedDay}
            onSelect={(d) => { setSelectedDay(d); setSelectedSlot(null); setErrorMsg('') }}
            disablePast
            showLegend={false}
          />
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-2">
            {selectedDay
              ? formatDayLong(selectedDay, isMk, locale)
              : (isMk ? 'Избери ден со точка' : 'Pick a day with a dot')}
          </p>
          {selectedDay && daySlots.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {isMk ? 'Нема слободни термини овој ден. Избери ден означен со точка.' : 'No free times this day. Pick a day with a dot.'}
            </p>
          )}
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {daySlots.map((s) => {
              const active = selectedSlot?.id === s.id
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => { setSelectedSlot(s); setErrorMsg('') }}
                  className={`h-11 rounded-xl border text-sm font-semibold transition-all cursor-pointer ${
                    active
                      ? 'border-primary bg-primary text-white shadow-sm'
                      : 'border-border bg-background text-foreground hover:border-primary hover:text-primary'
                  }`}
                >
                  {formatTime(s.start_time)}
                </button>
              )
            })}
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-500/10 text-red-500 border border-red-500/20 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />{errorMsg}
          </div>
        )}

        <div className="rounded-2xl bg-muted/60 p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{isMk ? 'Избран термин' : 'Selected time'}</p>
            <p className="text-sm font-bold text-foreground truncate flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-primary shrink-0" />
              {selectedSlot
                ? `${formatTime(selectedSlot.start_time)} – ${formatTime(selectedSlot.end_time)}`
                : (isMk ? 'Сè уште не е избран' : 'None yet')}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs text-muted-foreground">{isMk ? 'Цена' : 'Price'}</p>
            <p className="text-lg font-extrabold text-primary">{formatPrice(price, isMk)}</p>
          </div>
        </div>

        <Button className="w-full" disabled={!selectedSlot || isSubmitting} onClick={handleBook}>
          {isSubmitting ? (isMk ? 'Се закажува…' : 'Booking…') : (isMk ? 'Закажи час' : 'Book lesson')}
        </Button>
        <p className="text-xs text-muted-foreground text-center">
          {isMk
            ? `Закажуваш како ${profile?.full_name || user.email}. Линкот за Google Meet ќе ти стигне на е-пошта.`
            : `Booking as ${profile?.full_name || user.email}. The Google Meet link will be emailed to you.`}
        </p>
        <button
          type="button"
          onClick={() => switchMode('propose')}
          className="w-full flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed border-border text-sm font-semibold text-muted-foreground hover:text-primary hover:border-primary/50 transition-colors cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4" />
          {isMk ? 'Ниедно време не ти одговара? Предложи друго' : 'None of these work? Propose another time'}
        </button>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071b3a]/70 dark:bg-slate-950/80 backdrop-blur-sm animate-fade-in-up">
      <div className="bg-card border border-border rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl relative p-6 sm:p-8">
        <button
          onClick={handleClose}
          className="absolute top-5 right-5 p-2 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted transition-colors cursor-pointer"
          aria-label={isMk ? 'Затвори' : 'Close'}
        >
          <X className="w-5 h-5" />
        </button>
        {header}
        {body}
      </div>
    </div>
  )
}
