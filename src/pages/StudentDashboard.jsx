import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, CalendarCheck, CalendarDays, CheckCircle2, ChevronDown, Clock, GraduationCap,
  History, MessageSquarePlus, Search, Sparkles, Star, Users, Video, X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { useLanguage } from '../context/LanguageContext.jsx'
import { supabase } from '../lib/supabase'
import { attachMentorProfiles, fetchMentorProfiles } from '../lib/mentorProfiles'
import { lessonForCalendar } from '../lib/calendar'
import { subjectLabel } from '../lib/subjects'
import { formatPrice } from '../lib/price'
import { cancelLessonRequest, toDateKey } from '../lib/booking'
import AddToCalendar from '../components/AddToCalendar.jsx'
import ConnectCalendar from '../components/ConnectCalendar.jsx'
import DashboardHeader from '../components/Dashboardheader.jsx'
import { formatDayLong, formatMonthShort } from '../components/Monthcalendar.jsx'
import { BookingModal } from '../components/mentor/BookingModal'
import { Button } from '../components/ui/Button'

const LEVEL_MK = { Beginner: 'Почетник', Intermediate: 'Средно ниво', Advanced: 'Напредно' }
const STATUS = {
  confirmed: { mk: 'Потврден', en: 'Confirmed', cls: 'bg-green/10 text-green border-green/20' },
  pending: { mk: 'На чекање', en: 'Pending', cls: 'bg-amber-400/10 text-amber-500 border-amber-400/20' },
  declined: { mk: 'Откажан', en: 'Declined', cls: 'bg-red-500/10 text-red-500 border-red-500/20' },
  cancelled: { mk: 'Откажан', en: 'Cancelled', cls: 'bg-red-500/10 text-red-500 border-red-500/20' },
}

/** "Денес во 17:00", "Утре во 9:00", "За 3 дена", "Започнува за 25 мин" */
function whenText(start, isMk, formatTime) {
  const now = new Date()
  const s = new Date(start)
  const mins = Math.round((s - now) / 60000)
  if (mins <= 0) return isMk ? 'Во тек' : 'In progress'
  if (mins < 60) return isMk ? `Започнува за ${mins} мин` : `Starts in ${mins} min`
  const dayDiff = Math.round((new Date(`${toDateKey(s)}T12:00`) - new Date(`${toDateKey(now)}T12:00`)) / 86400000)
  if (dayDiff === 0) return isMk ? `Денес во ${formatTime(s)}` : `Today at ${formatTime(s)}`
  if (dayDiff === 1) return isMk ? `Утре во ${formatTime(s)}` : `Tomorrow at ${formatTime(s)}`
  return isMk ? `За ${dayDiff} дена` : `In ${dayDiff} days`
}

export default function StudentDashboard() {
  const { user, profile } = useAuth()
  const { t, formatTime, language, locale } = useLanguage()
  const isMk = language !== 'en'
  const navigate = useNavigate()

  const [mentors, setMentors] = useState([])
  const [sessions, setSessions] = useState([])
  const [loading, setLoading] = useState(true)
  const [subjectFilter, setSubjectFilter] = useState('all')
  const [showPast, setShowPast] = useState(false)
  const [bookingMentor, setBookingMentor] = useState(null)
  // Reviews: { [session_id]: { rating, comment } } for lessons this student already rated.
  const [myReviews, setMyReviews] = useState({})
  const [reviewingId, setReviewingId] = useState(null)
  const [draftRating, setDraftRating] = useState(0)
  const [draftComment, setDraftComment] = useState('')
  const [reviewSaving, setReviewSaving] = useState(false)
  const [reviewError, setReviewError] = useState('')
  // Times this student proposed (supabase/lesson-requests.sql).
  const [proposals, setProposals] = useState([])

  const load = async () => {
    const [{ data: m }, { data: s }] = await Promise.all([
      supabase
        .from('teacher_subjects')
        .select('id, level, hourly_rate, teacher_id, subject_id, subjects(name)')
        .limit(30),
      supabase
        .from('sessions')
        .select('id, status, created_at, meet_link, teacher_id, subjects(name), teacher:teacher_id(full_name), availability(start_time, end_time)')
        .eq('learner_id', user.id)
        .order('created_at', { ascending: false }),
    ])
    // Mentor names/bios come from the public view (no emails).
    setMentors(await attachMentorProfiles(m))
    setSessions(s || [])
    // Needs supabase/mentor-profile-reviews.sql; before that the table is missing and this stays empty.
    const { data: r } = await supabase.from('reviews').select('session_id, rating, comment').eq('learner_id', user.id)
    setMyReviews(Object.fromEntries((r || []).map((x) => [x.session_id, x])))
    // Pending proposals, and ones declined in the last 14 days.
    const { data: reqs } = await supabase
      .from('lesson_requests')
      .select('id, teacher_id, start_time, end_time, status, answered_at')
      .eq('learner_id', user.id)
      .in('status', ['pending', 'declined'])
      .gte('start_time', new Date(Date.now() - 14 * 86400000).toISOString())
      .order('start_time')
    if (reqs?.length) {
      const names = await fetchMentorProfiles([...new Set(reqs.map((x) => x.teacher_id))])
      const byId = new Map(names.map((p) => [p.id, p.full_name]))
      setProposals(reqs.map((x) => ({ ...x, mentorName: byId.get(x.teacher_id) || '' })))
    } else {
      setProposals([])
    }
    setLoading(false)
  }

  const startReview = (s) => {
    setReviewingId(s.id)
    setDraftRating(myReviews[s.id]?.rating || 0)
    setDraftComment(myReviews[s.id]?.comment || '')
    setReviewError('')
  }

  const withdrawProposal = async (id) => {
    try {
      await cancelLessonRequest(id)
    } catch (err) {
      console.error('Cancel proposal error:', err)
    }
    load()
  }

  const saveReview = async (s) => {
    if (!draftRating) {
      setReviewError(isMk ? 'Избери од 1 до 5 ѕвезди.' : 'Pick 1 to 5 stars.')
      return
    }
    setReviewSaving(true)
    setReviewError('')
    const row = {
      session_id: s.id,
      teacher_id: s.teacher_id,
      learner_id: user.id,
      rating: draftRating,
      comment: draftComment.trim() || null,
    }
    const { error } = await supabase.from('reviews').upsert(row, { onConflict: 'session_id' })
    setReviewSaving(false)
    if (error) {
      console.error('Review error:', error)
      setReviewError(isMk ? 'Оценката не можеше да се зачува. Обиди се повторно.' : 'The review could not be saved. Try again.')
      return
    }
    setMyReviews((prev) => ({ ...prev, [s.id]: row }))
    setReviewingId(null)
  }

  useEffect(() => {
    if (user) load()
  }, [user])

  // Upcoming = not finished yet and not declined; past = already ended or declined.
  const { upcoming, past } = useMemo(() => {
    const now = new Date()
    const up = []
    const done = []
    for (const s of sessions) {
      if (!s.availability?.start_time) continue
      if (s.status === 'declined' || s.status === 'cancelled') { done.push(s); continue }
      if (new Date(s.availability.end_time) >= now) up.push(s)
      else done.push(s)
    }
    up.sort((a, b) => new Date(a.availability.start_time) - new Date(b.availability.start_time))
    done.sort((a, b) => new Date(b.availability.start_time) - new Date(a.availability.start_time))
    return { upcoming: up, past: done }
  }, [sessions])

  const unrated = past.filter((s) => s.status === 'confirmed' && !myReviews[s.id])
  useEffect(() => {
    if (unrated.length > 0) setShowPast(true)
  }, [unrated.length])

  const nextLesson = upcoming[0] || null
  const laterLessons = upcoming.slice(1)
  const completedCount = past.filter((s) => s.status === 'confirmed').length
  const mentorCount = new Set(sessions.filter((s) => s.status === 'confirmed').map((s) => s.teacher_id)).size

  const subjects = useMemo(
    () => [...new Set(mentors.map((m) => m.subjects?.name).filter(Boolean))],
    [mentors]
  )
  const shownMentors = mentors.filter((m) => subjectFilter === 'all' || m.subjects?.name === subjectFilter)

  const firstName = (profile?.full_name || '').trim().split(/\s+/)[0]

  const openBooking = (teacherId) => {
    const row = mentors.find((m) => m.teacher_id === teacherId)
    setBookingMentor({
      id: row?.id || teacherId,
      teacherId,
      name: row?.profiles?.full_name || sessions.find((s) => s.teacher_id === teacherId)?.teacher?.full_name || '',
      price: row?.hourly_rate || null,
    })
  }

  const statusBadge = (status) => {
    const st = STATUS[status] || { mk: status, en: status, cls: 'bg-muted text-muted-foreground border-border' }
    return (
      <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${st.cls}`}>
        {isMk ? st.mk : st.en}
      </span>
    )
  }

  const dateTile = (iso, big = false) => (
    <div className={`${big ? 'w-16 h-16' : 'w-12 h-12'} rounded-2xl bg-primary/10 text-primary flex flex-col items-center justify-center leading-none shrink-0`}>
      <span className={`${big ? 'text-2xl' : 'text-lg'} font-extrabold`}>{new Date(iso).getDate()}</span>
      <span className="text-[10px] font-bold uppercase mt-0.5">{formatMonthShort(toDateKey(iso), isMk, locale)}</span>
    </div>
  )

  const lessonTimes = (s) =>
    `${formatDayLong(toDateKey(s.availability.start_time), isMk, locale)} · ${formatTime(s.availability.start_time)} – ${formatTime(s.availability.end_time)}`

  return (
    <div className="min-h-screen bg-background">
      <DashboardHeader roleLabel={t('roleStudent')} name={profile?.full_name} />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-dark transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('back')}</span>
        </button>
      </div>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-10 space-y-12">
        {/* Greeting + stats */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-6">
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold text-dark mb-1">
                {isMk ? `Здраво${firstName ? `, ${firstName}` : ''} 👋` : `Hi${firstName ? `, ${firstName}` : ''} 👋`}
              </h1>
              <p className="text-sm text-muted-foreground">
                {isMk ? 'Тука се твоите часови и менторите кај кои можеш да закажеш.' : 'Your lessons and the mentors you can book.'}
              </p>
            </div>
            <ConnectCalendar isMk={isMk} className="self-start shrink-0" />
          </div>

          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            {[
              { icon: CalendarCheck, value: upcoming.length, label: isMk ? 'Претстојни часови' : 'Upcoming lessons' },
              { icon: CheckCircle2, value: completedCount, label: isMk ? 'Одржани часови' : 'Lessons done' },
              { icon: Users, value: mentorCount, label: isMk ? 'Твои ментори' : 'Your mentors' },
            ].map(({ icon: Icon, value, label }) => (
              <div key={label} className="bg-card rounded-2xl border border-border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-2xl font-extrabold text-dark leading-none">{loading ? '–' : value}</p>
                  <p className="text-xs text-muted-foreground mt-1">{label}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Next lesson */}
        <section>
          <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-3">
            {isMk ? 'Следен час' : 'Next lesson'}
          </h2>
          {loading ? (
            <div className="h-36 bg-card rounded-3xl border border-border animate-pulse" />
          ) : nextLesson ? (
            <div className="relative overflow-hidden bg-card rounded-3xl border border-primary/30 shadow-soft p-5 sm:p-7">
              <div className="absolute -top-20 -right-20 w-56 h-56 rounded-full bg-primary/10 blur-3xl pointer-events-none" />
              <div className="relative flex flex-col md:flex-row md:items-center gap-5">
                {dateTile(nextLesson.availability.start_time, true)}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold">
                      <Clock className="w-3.5 h-3.5" />
                      {whenText(nextLesson.availability.start_time, isMk, formatTime)}
                    </span>
                    {statusBadge(nextLesson.status)}
                  </div>
                  <h3 className="text-xl sm:text-2xl font-extrabold text-dark">
                    {subjectLabel(nextLesson.subjects?.name, isMk)}
                    <span className="font-semibold text-muted-foreground text-base"> {isMk ? 'со' : 'with'} {nextLesson.teacher?.full_name}</span>
                  </h3>
                  <p className="text-sm text-muted-foreground mt-1">{lessonTimes(nextLesson)}</p>
                </div>
                <div className="md:text-right shrink-0">
                  {nextLesson.meet_link ? (
                    <a href={nextLesson.meet_link} target="_blank" rel="noopener noreferrer">
                      <Button className="gap-2 w-full md:w-auto">
                        <Video className="w-4 h-4" />
                        {isMk ? 'Приклучи се на часот' : 'Join the lesson'}
                      </Button>
                    </a>
                  ) : (
                    <p className="text-xs text-muted-foreground max-w-[14rem]">
                      {isMk
                        ? 'Линкот за Google Meet се подготвува и ќе ти стигне на е-пошта.'
                        : 'The Google Meet link is being prepared and will be emailed to you.'}
                    </p>
                  )}
                </div>
              </div>
              {nextLesson.status === 'confirmed' && (
                <div className="relative mt-5 pt-4 border-t border-border">
                  <AddToCalendar
                    isMk={isMk}
                    lesson={lessonForCalendar(nextLesson, { withName: nextLesson.teacher?.full_name, isMk, dashboardPath: '/student' })}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="bg-card rounded-3xl border border-dashed border-border p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Sparkles className="w-7 h-7" />
              </div>
              <div className="flex-1">
                <p className="text-lg font-bold text-dark">{isMk ? 'Немаш закажан час' : 'No lesson booked'}</p>
                <p className="text-sm text-muted-foreground">
                  {isMk ? 'Избери ментор подолу и закажи го првиот час за неколку секунди.' : 'Pick a mentor below and book your first lesson in seconds.'}
                </p>
              </div>
              <a href="#mentors">
                <Button className="gap-2 w-full sm:w-auto">
                  <Search className="w-4 h-4" />
                  {isMk ? 'Пронајди ментор' : 'Find a mentor'}
                </Button>
              </a>
            </div>
          )}
        </section>

        {/* Proposed times */}
        {proposals.length > 0 && (
          <section>
            <h2 className="text-lg font-extrabold text-dark mb-4 flex items-center gap-2">
              <MessageSquarePlus className="w-5 h-5 text-primary" />
              {isMk ? 'Твои предлози' : 'Your proposals'}
            </h2>
            <div className="space-y-3">
              {proposals.map((r) => {
                const pending = r.status === 'pending'
                return (
                  <div key={r.id} className={`bg-card rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 ${pending ? 'border-accent/30' : 'border-border opacity-80'}`}>
                    {dateTile(r.start_time)}
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-dark">
                        {isMk ? 'Предлог до' : 'Proposal to'} {r.mentorName || (isMk ? 'менторот' : 'the mentor')}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {formatDayLong(toDateKey(r.start_time), isMk, locale)} · {formatTime(r.start_time)} – {formatTime(r.end_time)}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {pending
                          ? (isMk ? 'Чека одговор од менторот. Кога ќе прифати, часот се појавува погоре.' : 'Waiting for the mentor. Once accepted, the lesson appears above.')
                          : (isMk ? 'Менторот не може во ова време. Предложи друго или избери слободен термин.' : 'The mentor can’t make it. Propose another time or pick a free slot.')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {pending ? (
                        <>
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold border bg-amber-400/10 text-amber-500 border-amber-400/20">
                            {isMk ? 'На чекање' : 'Pending'}
                          </span>
                          <Button size="sm" variant="outline" className="text-xs gap-1" onClick={() => withdrawProposal(r.id)}>
                            <X className="w-3.5 h-3.5" />
                            {isMk ? 'Повлечи' : 'Withdraw'}
                          </Button>
                        </>
                      ) : (
                        <>
                          <span className="px-2.5 py-1 rounded-full text-xs font-semibold border bg-red-500/10 text-red-500 border-red-500/20">
                            {isMk ? 'Одбиено' : 'Declined'}
                          </span>
                          <Button size="sm" variant="outline" className="text-xs" onClick={() => openBooking(r.teacher_id)}>
                            {isMk ? 'Пробај пак' : 'Try again'}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* Other upcoming lessons */}
        {laterLessons.length > 0 && (
          <section>
            <h2 className="text-lg font-extrabold text-dark mb-4 flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-primary" />
              {isMk ? 'Претстојни часови' : 'Upcoming lessons'}
            </h2>
            <div className="space-y-3">
              {laterLessons.map((s) => (
                <div key={s.id} className="bg-card rounded-2xl border border-border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                  {dateTile(s.availability.start_time)}
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-dark">
                      {subjectLabel(s.subjects?.name, isMk)}
                      <span className="font-normal text-muted-foreground"> {isMk ? 'со' : 'with'} {s.teacher?.full_name}</span>
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">{lessonTimes(s)}</p>
                    {s.status === 'confirmed' && (
                      <div className="mt-2">
                        <AddToCalendar
                          isMk={isMk}
                          lesson={lessonForCalendar(s, { withName: s.teacher?.full_name, isMk, dashboardPath: '/student' })}
                        />
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {s.meet_link && (
                      <a href={s.meet_link} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                          <Video className="w-3.5 h-3.5" />
                          Meet
                        </Button>
                      </a>
                    )}
                    {statusBadge(s.status)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Find a mentor */}
        <section id="mentors" className="scroll-mt-6">
          <div className="flex items-end justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-extrabold text-dark flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-primary" />
                {isMk ? 'Пронајди ментор' : 'Find a mentor'}
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                {isMk ? 'Секој час трае 60 минути и се одржува на Google Meet.' : 'Every lesson is 60 minutes on Google Meet.'}
              </p>
            </div>
            <Link to="/mentori" className="text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1 shrink-0">
              {isMk ? 'Сите ментори' : 'All mentors'}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {subjects.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-5">
              {['all', ...subjects].map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSubjectFilter(name)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    subjectFilter === name
                      ? 'bg-primary text-white border-primary'
                      : 'bg-card text-muted-foreground border-border hover:text-dark hover:border-primary/40'
                  }`}
                >
                  {name === 'all' ? (isMk ? 'Сите' : 'All') : subjectLabel(name, isMk)}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[0, 1, 2].map((i) => <div key={i} className="h-56 bg-card rounded-2xl border border-border animate-pulse" />)}
            </div>
          ) : shownMentors.length === 0 ? (
            <div className="p-6 bg-card rounded-2xl border border-border text-sm text-muted-foreground">
              {t('noMentors')}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {shownMentors.map((row) => {
                const name = row.profiles?.full_name || (isMk ? 'Ментор' : 'Mentor')
                const isOwn = row.teacher_id === user?.id
                return (
                  <div key={row.id} className="bg-card rounded-2xl border border-border shadow-soft p-5 flex flex-col hover:border-primary/40 transition-colors">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-12 h-12 rounded-2xl gradient-primary flex items-center justify-center text-2xl shrink-0">
                        {row.profiles?.avatar_url || '🧑‍🎓'}
                      </div>
                      <div className="min-w-0">
                        <Link to={`/mentor/${row.id}`} className="font-bold text-dark hover:text-primary transition-colors truncate block">
                          {name}
                        </Link>
                        <p className="text-xs text-muted-foreground truncate">
                          {subjectLabel(row.subjects?.name, isMk)}
                          {row.level ? ` · ${isMk ? (LEVEL_MK[row.level] || row.level) : row.level}` : ''}
                        </p>
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3 mb-4 flex-1">
                      {row.profiles?.bio || (isMk ? 'Сè уште нема опис.' : 'No description yet.')}
                    </p>
                    <div className="flex items-center justify-between gap-3 pt-4 border-t border-border">
                      <div>
                        <p className="text-lg font-extrabold text-primary leading-none">{formatPrice(row.hourly_rate, isMk)}</p>
                        {row.hourly_rate && <p className="text-[11px] text-muted-foreground mt-1">{isMk ? 'по час' : 'per hour'}</p>}
                      </div>
                      <Button size="sm" disabled={isOwn} onClick={() => openBooking(row.teacher_id)}>
                        {isMk ? 'Закажи час' : 'Book'}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* Past lessons */}
        {past.length > 0 && (
          <section>
            <button
              type="button"
              onClick={() => setShowPast((v) => !v)}
              className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <h2 className="text-lg font-extrabold text-dark flex items-center gap-2">
                <History className="w-5 h-5 text-primary" />
                {isMk ? 'Минати часови' : 'Past lessons'}
                <span className="text-sm font-semibold text-muted-foreground">({past.length})</span>
                {unrated.length > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-accent/15 text-accent text-xs font-bold">
                    {isMk ? `${unrated.length} за оценување` : `${unrated.length} to rate`}
                  </span>
                )}
              </h2>
              <ChevronDown className={`w-5 h-5 text-muted-foreground transition-transform ${showPast ? 'rotate-180' : ''}`} />
            </button>
            {showPast && (
              <div className="space-y-3 mt-4">
                {past.map((s) => {
                  const review = myReviews[s.id]
                  const canRate = s.status === 'confirmed'
                  return (
                    <div key={s.id} className="bg-card/60 rounded-2xl border border-border p-4">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-dark">
                            {subjectLabel(s.subjects?.name, isMk)}
                            <span className="font-normal text-muted-foreground"> {isMk ? 'со' : 'with'} {s.teacher?.full_name}</span>
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5">{lessonTimes(s)}</p>
                          {review && reviewingId !== s.id && (
                            <p className="text-xs text-muted-foreground mt-1.5 inline-flex items-center gap-1.5">
                              {isMk ? 'Твоја оцена:' : 'Your rating:'}
                              <span className="inline-flex">
                                {[1, 2, 3, 4, 5].map((i) => (
                                  <Star key={i} className={`w-3.5 h-3.5 ${i <= review.rating ? 'text-accent fill-accent' : 'text-muted-foreground/30'}`} />
                                ))}
                              </span>
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {canRate && reviewingId !== s.id && (
                            <Button
                              size="sm"
                              variant={review ? 'outline' : 'default'}
                              className="text-xs gap-1.5"
                              onClick={() => startReview(s)}
                            >
                              <Star className="w-3.5 h-3.5" />
                              {review ? (isMk ? 'Измени оцена' : 'Edit rating') : (isMk ? 'Оцени го часот' : 'Rate lesson')}
                            </Button>
                          )}
                          {canRate && s.teacher_id && (
                            <Button size="sm" variant="outline" className="text-xs" onClick={() => openBooking(s.teacher_id)}>
                              {isMk ? 'Закажи пак' : 'Book again'}
                            </Button>
                          )}
                          {!canRate && statusBadge(s.status)}
                        </div>
                      </div>

                      {reviewingId === s.id && (
                        <div className="mt-4 pt-4 border-t border-border space-y-3">
                          <p className="text-sm font-semibold text-dark">
                            {isMk ? `Како беше часот со ${s.teacher?.full_name || 'менторот'}?` : `How was the lesson with ${s.teacher?.full_name || 'your mentor'}?`}
                          </p>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => setDraftRating(i)}
                                className="p-1 cursor-pointer"
                                aria-label={`${i}`}
                              >
                                <Star className={`w-7 h-7 transition-colors ${i <= draftRating ? 'text-accent fill-accent' : 'text-muted-foreground/40 hover:text-accent'}`} />
                              </button>
                            ))}
                          </div>
                          <textarea
                            value={draftComment}
                            onChange={(e) => setDraftComment(e.target.value.slice(0, 600))}
                            rows={3}
                            placeholder={isMk ? 'Што ти се допадна? (по избор, ќе го видат другите ученици)' : 'What did you like? (optional, other students will see it)'}
                            className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-dark placeholder:text-muted-foreground/70 focus:border-primary focus:ring-1 focus:ring-primary outline-none"
                          />
                          {reviewError && <p className="text-xs text-red-500">{reviewError}</p>}
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="outline" onClick={() => setReviewingId(null)}>{isMk ? 'Откажи' : 'Cancel'}</Button>
                            <Button size="sm" disabled={reviewSaving} onClick={() => saveReview(s)}>
                              {reviewSaving ? (isMk ? 'Се зачувува…' : 'Saving…') : (isMk ? 'Зачувај оцена' : 'Save rating')}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {bookingMentor && (
        <BookingModal
          isOpen={!!bookingMentor}
          mentor={bookingMentor}
          onClose={() => { setBookingMentor(null); load() }}
        />
      )}
    </div>
  )
}
