import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useLanguage } from '../context/LanguageContext.jsx'
import { SUBJECT_MK, subjectLabel } from '../lib/subjects'
import { supabase } from '../lib/supabase'
import DashboardHeader from '../components/Dashboardheader.jsx'
import MonthCalendar, { formatDayLong, formatMonthShort } from '../components/Monthcalendar.jsx'
import { Button } from '../components/ui/Button'
import { AlertCircle, Plus, Trash2, Check, ArrowLeft, Video, Clock, CalendarDays, Lock, BookOpen, Send, PenLine, X, ChevronDown } from 'lucide-react'
import { sendMail } from '../lib/sendMail'
import { createMeetLink, meetErrorText } from '../lib/meet'
import { answerLessonRequest, requestErrorText } from '../lib/booking'
import { lessonForCalendar } from '../lib/calendar'
import AddToCalendar from '../components/AddToCalendar.jsx'
import ConnectCalendar from '../components/ConnectCalendar.jsx'

function toDateKey(iso) {
  const d = new Date(iso)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// Subjects are stored in English; shown in Macedonian when the site is in MK.

const STATUS_MK = { pending: 'На чекање', confirmed: 'Потврден', denied: 'Одбиен', cancelled: 'Откажан', completed: 'Завршен' }
const STATUS_EN = { pending: 'Pending', confirmed: 'Confirmed', denied: 'Declined', cancelled: 'Cancelled', completed: 'Completed' }
function statusLabel(status, isMk) {
  return (isMk ? STATUS_MK : STATUS_EN)[status] || status
}

// Times offered as one-tap buttons when adding availability.
// Lessons start on the hour or half hour, 08:00 to 21:00, grouped by part of day.
const TIME_GROUPS = [
  { mk: 'Претпладне', en: 'Morning', from: 8, to: 11.5 },
  { mk: 'Попладне', en: 'Afternoon', from: 12, to: 16.5 },
  { mk: 'Вечер', en: 'Evening', from: 17, to: 21 },
].map((g) => {
  const times = []
  for (let h = g.from; h <= g.to; h += 0.5) {
    times.push(`${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`)
  }
  return { ...g, times }
})
// Every lesson is 60 minutes.
const LESSON_MINUTES = 60

export default function MentorDashboard() {
  const { user, profile, refreshProfile } = useAuth()
  const { t, formatSlot, formatTime, language, locale } = useLanguage()
  const isMk = language !== 'en'
  const navigate = useNavigate()
  const [subjectName, setSubjectName] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [level, setLevel] = useState('Beginner')
  const [rate, setRate] = useState('')
  const [allSessions, setAllSessions] = useState([])
  const [slots, setSlots] = useState([])
  const [selectedDay, setSelectedDay] = useState(null)
  const duration = LESSON_MINUTES
  const [addingTime, setAddingTime] = useState(null)
  // How many upcoming slots fit under the calendar (at least 1, more when the right side is taller).
  const nextListRef = useRef(null)
  const [nextFit, setNextFit] = useState(1)
  const [msg, setMsg] = useState(null)
  const [slotMsg, setSlotMsg] = useState(null)
  const [meetMsg, setMeetMsg] = useState(null)
  const [bio, setBio] = useState('')
  const [fullName, setFullName] = useState('')
  const [achievements, setAchievements] = useState('')
  const [education, setEducation] = useState('')
  const [saving, setSaving] = useState(false)
  // The profile form is folded away until the mentor wants to edit it.
  const [profileOpen, setProfileOpen] = useState(false)
  const [requestOpen, setRequestOpen] = useState(false)
  const [requestType, setRequestType] = useState('add')
  const [requestSubject, setRequestSubject] = useState('')
  const [requestNote, setRequestNote] = useState('')
  const [requestSending, setRequestSending] = useState(false)
  const [requestMsg, setRequestMsg] = useState(null)
  const [creatingMeetId, setCreatingMeetId] = useState(null)

  // Times students proposed (supabase/lesson-requests.sql); empty until that SQL is run.
  const [proposals, setProposals] = useState([])
  const [answeringId, setAnsweringId] = useState(null)
  const [proposalMsg, setProposalMsg] = useState(null)

  const loadProposals = async () => {
    const { data } = await supabase
      .from('lesson_requests')
      .select('id, learner_name, start_time, end_time, note, status')
      .eq('teacher_id', user.id)
      .eq('status', 'pending')
      .gte('start_time', new Date().toISOString())
      .order('start_time')
    setProposals(data || [])
  }

  const answerProposal = async (req, accept) => {
    setAnsweringId(req.id)
    setProposalMsg(null)
    try {
      const { meetReady } = await answerLessonRequest(req.id, accept, isMk ? 'mk' : 'en')
      setProposalMsg({
        type: 'ok',
        text: !accept
          ? (isMk ? 'Предлогот е одбиен.' : 'Proposal declined.')
          : meetReady
            ? (isMk ? 'Часот е закажан! Линкот за Google Meet е испратен на ученикот и на тебе.' : 'Lesson booked! The Google Meet link was emailed to the student and to you.')
            : (isMk ? 'Часот е закажан. Креирај го Meet линкот подолу во „Сите термини“.' : 'Lesson booked. Create the Meet link below in “All sessions”.'),
      })
    } catch (err) {
      setProposalMsg({ type: 'error', text: requestErrorText(err, isMk) })
    } finally {
      setAnsweringId(null)
      loadProposals()
      load()
    }
  }

  const load = async () => {
    if (!user || !user.email) return
    loadProposals()

    const [{ data: subs }, { data: reqs }, { data: avail }, { data: approvedMentor }] = await Promise.all([
      supabase.from('subjects').select('id, name'),
      supabase
        .from('sessions')
        .select('id, status, created_at, availability_id, meet_link, subjects(name), teacher:teacher_id(full_name, email), learner:learner_id(full_name, email), availability(start_time, end_time)')
        .eq('teacher_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('availability')
        .select('*')
        .eq('teacher_id', user.id)
        .gte('start_time', new Date().toISOString())
        .order('start_time'),
      supabase
        .from('approved_mentors')
        .select('subject')
        .ilike('email', user.email)
        .maybeSingle(),
    ])

    setAllSessions(reqs || [])
    setSlots(avail || [])

    if (approvedMentor?.subject) {
      const assignedSubName = approvedMentor.subject.trim()
      setSubjectName(assignedSubName)

      const matchedSubject = subs?.find(
        (s) => s.name.toLowerCase() === assignedSubName.toLowerCase()
      )

      if (matchedSubject) {
        setSubjectId(matchedSubject.id)
      } else {
        setSubjectId('')
      }
    } else {
      setSubjectName('Not assigned')
      setSubjectId('')
    }
  }

  useEffect(() => {
    if (user) load()
  }, [user, profile])

  // Fill the profile form with what's already saved (once per login).
  useEffect(() => {
    if (!user) return
    supabase
      .from('teacher_subjects')
      .select('level, hourly_rate')
      .eq('teacher_id', user.id)
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.level) setLevel(data.level)
        if (data?.hourly_rate) setRate(String(data.hourly_rate))
      })
  }, [user])

  useEffect(() => {
    setBio(profile?.bio || '')
  }, [profile?.bio])

  useEffect(() => {
    setFullName(profile?.full_name || '')
  }, [profile?.full_name])

  useEffect(() => {
    setAchievements(profile?.achievements || '')
    setEducation(profile?.education || '')
  }, [profile?.achievements, profile?.education])

  useEffect(() => {
    const el = nextListRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ROW = 70 // one row (62px) + gap (8px)
    const observer = new ResizeObserver(([entry]) => {
      setNextFit(Math.max(1, Math.floor((entry.contentRect.height + 8) / ROW)))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [slots.length > 0])

  const markedDays = useMemo(() => {
    const marks = {}
    for (const s of slots) {
      const key = toDateKey(s.start_time)
      if (!s.is_booked) marks[key] = 'open'
      else if (!marks[key]) marks[key] = 'booked'
    }
    return marks
  }, [slots])

  const upcomingOpenCount = useMemo(() => slots.filter((s) => !s.is_booked).length, [slots])

  const slotsForSelectedDay = useMemo(
    () => (selectedDay ? slots.filter((s) => toDateKey(s.start_time) === selectedDay) : []),
    [slots, selectedDay]
  )

  // Profile change requests (supabase/mentor-change-requests.sql): the admin approves them.
  const [changeRequests, setChangeRequests] = useState([])
  const loadChangeRequests = async () => {
    const { data } = await supabase
      .from('mentor_change_requests')
      .select('id, kind, changes, status, admin_note, created_at, decided_at')
      .eq('mentor_id', user.id)
      .neq('status', 'replaced')
      .order('created_at', { ascending: false })
      .limit(10)
    setChangeRequests(data || [])
  }
  useEffect(() => {
    if (user) loadChangeRequests()
  }, [user])
  const pendingProfile = changeRequests.find((r) => r.kind === 'profile' && r.status === 'pending')
  const pendingSubjects = changeRequests.filter((r) => r.kind === 'subject' && r.status === 'pending')
  // Show the latest answer for two weeks.
  const lastAnswered = changeRequests.find(
    (r) => r.status !== 'pending' && r.decided_at && Date.now() - new Date(r.decided_at) < 14 * 86400000
  )

  const FIELD_MK = {
    full_name: 'Име и презиме', bio: 'Што точно предаваш', achievements: 'Награди',
    education: 'Образование', level: 'Ниво', hourly_rate: 'Цена',
  }
  const FIELD_EN = {
    full_name: 'Name', bio: 'What you teach', achievements: 'Awards',
    education: 'Education', level: 'Level', hourly_rate: 'Price',
  }
  const changedFields = (r) =>
    r.kind === 'subject'
      ? `${isMk ? 'Предмет' : 'Subject'}: ${subjectLabel(r.changes?.subject, isMk)}`
      : Object.keys(r.changes || {}).map((k) => (isMk ? FIELD_MK : FIELD_EN)[k] || k).join(', ')

  const REQUEST_ERRORS = {
    no_changes: ['Нема промени за испраќање.', 'There are no changes to send.'],
    bad_name: ['Внеси го твоето име и презиме.', 'Enter your full name.'],
    too_long: ['Текстот е предолг.', 'The text is too long.'],
    bad_price: ['Цената мора да биде помеѓу 0 и 10.000 ден.', 'The price must be between 0 and 10,000 MKD.'],
    too_many_requests: ['Веќе имаш барања на чекање. Почекај одговор.', 'You already have requests waiting. Wait for an answer.'],
  }
  const changeErrorText = (err) => {
    const code = Object.keys(REQUEST_ERRORS).find((c) => (err?.message || '').includes(c))
    if (code) return REQUEST_ERRORS[code][isMk ? 0 : 1]
    return err?.message || (isMk ? 'Нешто не е во ред. Обиди се повторно.' : 'Something went wrong. Try again.')
  }

  const updateDetails = async (e) => {
    e.preventDefault()
    setMsg(null)
    const cleanName = fullName.trim().replace(/\s+/g, ' ')
    if (cleanName.length < 2) {
      setMsg({ type: 'error', text: isMk ? 'Внеси го твоето име и презиме.' : 'Enter your full name.' })
      return
    }
    setSaving(true)
    try {
      const { error } = await supabase.rpc('submit_profile_change', {
        p_changes: {
          full_name: cleanName,
          bio: bio.trim(),
          achievements: achievements.trim(),
          education: education.trim(),
          level,
          hourly_rate: rate === '' ? null : Number(rate),
        },
      })
      if (error?.code === 'PGRST202') {
        // Database not updated yet: save directly like before.
        setSaving(false)
        return saveDirect()
      }
      if (error) throw error
      setMsg({
        type: 'ok',
        text: isMk
          ? 'Испратено на одобрување. Ќе добиеш е-пошта кога PeerUp тимот ќе одговори.'
          : 'Sent for approval. You’ll get an email when the PeerUp team answers.',
      })
      loadChangeRequests()
    } catch (err) {
      setMsg({ type: 'error', text: changeErrorText(err) })
    } finally {
      setSaving(false)
    }
  }

  const saveDirect = async () => {
    setSaving(true)
    try {
      // Name and description (shown to students on the mentor's card and profile).
      const cleanName = fullName.trim().replace(/\s+/g, ' ')
      if (cleanName.length < 2) {
        throw new Error(isMk ? 'Внеси го твоето име и презиме.' : 'Enter your full name.')
      }
      const { error: bioError } = await supabase
        .from('profiles')
        .update({ full_name: cleanName, bio: bio.trim() || null })
        .eq('id', user.id)
      if (bioError) throw bioError

      // Awards and education (columns from supabase/mentor-profile-reviews.sql).
      const { error: extraError } = await supabase
        .from('profiles')
        .update({ achievements: achievements.trim() || null, education: education.trim() || null })
        .eq('id', user.id)
      if (extraError) {
        console.warn('Achievements/education not saved:', extraError.message)
        if (achievements.trim() || education.trim()) {
          throw new Error(isMk
            ? 'Наградите и образованието не можеа да се зачуваат (базата уште не е подготвена).'
            : 'Awards and education could not be saved (the database is not ready yet).')
        }
      }

      if (subjectName && subjectName !== 'Not assigned') {
        let currentSubjectId = subjectId

        if (!currentSubjectId) {
          const { data: newSub, error: createSubError } = await supabase
            .from('subjects')
            .insert({ name: subjectName })
            .select('id')
            .single()

          if (createSubError) throw createSubError
          currentSubjectId = newSub.id
          setSubjectId(currentSubjectId)
        }

        const { error } = await supabase.from('teacher_subjects').upsert(
          { teacher_id: user.id, subject_id: currentSubjectId, level, hourly_rate: rate ? Number(rate) : null },
          { onConflict: 'teacher_id,subject_id' }
        )
        if (error) throw error
      }

      setMsg({ type: 'ok', text: isMk ? 'Промените се зачувани.' : 'Your changes are saved.' })
      refreshProfile?.()
      load()
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    } finally {
      setSaving(false)
    }
  }

  // Mentor asks the PeerUp team (email) to change their subject or add one.
  const sendSubjectRequest = async (e) => {
    e.preventDefault()
    if (!requestSubject) return
    setRequestSending(true)
    setRequestMsg(null)
    try {
      const { error: rpcError } = await supabase.rpc('submit_subject_request', {
        p_type: requestType,
        p_subject: requestSubject,
        p_note: requestNote,
      })
      if (rpcError && rpcError.code !== 'PGRST202') {
        setRequestMsg({ type: 'error', text: changeErrorText(rpcError) })
        return
      }
      if (!rpcError) {
        setRequestMsg({ type: 'ok', text: isMk ? 'Барањето е испратено. Ќе добиеш е-пошта кога ќе биде одобрено или одбиено.' : 'Request sent. You’ll get an email when it is approved or denied.' })
        setRequestSubject('')
        setRequestNote('')
        loadChangeRequests()
        return
      }
      await sendMail('subject_request', {
        name: profile?.full_name || user.email,
        email: user.email,
        request: requestType,
        currentSubject: subjectName === 'Not assigned' ? '' : subjectName,
        wantedSubject: requestSubject,
        note: requestNote,
      }, isMk ? 'mk' : 'en')
      setRequestMsg({ type: 'ok', text: isMk ? 'Барањето е испратено. PeerUp тимот ќе ти одговори на е-пошта.' : 'Request sent. The PeerUp team will reply by email.' })
      setRequestSubject('')
      setRequestNote('')
    } catch {
      setRequestMsg({ type: 'error', text: isMk ? 'Барањето не можеше да се испрати. Обиди се повторно.' : 'The request could not be sent. Please try again.' })
    } finally {
      setRequestSending(false)
    }
  }

  // Saves one free slot. Rejects past times and overlaps with the day's other slots.
  const createSlot = async (start, end) => {
    setSlotMsg(null)
    if (end <= start) {
      setSlotMsg({ type: 'error', text: isMk ? 'Крајот мора да биде по почетокот.' : 'End time must be after start time.' })
      return false
    }
    if (start < new Date()) {
      setSlotMsg({ type: 'error', text: isMk ? 'Не можеш да додадеш термин во минатото.' : 'You can’t add a slot in the past.' })
      return false
    }
    // Check the database too (the list on screen may not be refreshed yet).
    const { data: clash } = await supabase
      .from('availability')
      .select('id')
      .eq('teacher_id', user.id)
      .lt('start_time', end.toISOString())
      .gt('end_time', start.toISOString())
      .limit(1)
    const overlaps = (clash && clash.length > 0) || slotsForSelectedDay.some(
      (s) => new Date(s.start_time) < end && new Date(s.end_time) > start
    )
    if (overlaps) {
      setSlotMsg({ type: 'error', text: isMk ? 'Овој термин се преклопува со постоечки.' : 'This overlaps with an existing slot.' })
      return false
    }
    const { error } = await supabase
      .from('availability')
      .insert({ teacher_id: user.id, start_time: start.toISOString(), end_time: end.toISOString() })
    if (error) {
      setSlotMsg({ type: 'error', text: error.message })
      return false
    }
    await load()
    return true
  }

  // One tap on a time chip adds a slot of the chosen length.
  const quickAddSlot = async (time) => {
    if (!selectedDay || addingTime) return
    setAddingTime(time)
    const start = new Date(`${selectedDay}T${time}`)
    const end = new Date(start.getTime() + duration * 60 * 1000)
    await createSlot(start, end)
    setAddingTime(null)
  }

  const deleteSlot = async (id) => {
    await supabase.from('availability').delete().eq('id', id)
    load()
  }

  // Creates the Google Meet link (and emails student + mentor) for a confirmed lesson.
  const makeMeetLink = async (sessionId) => {
    setCreatingMeetId(sessionId)
    setMeetMsg(null)
    try {
      await createMeetLink(sessionId, isMk ? 'mk' : 'en')
      setMeetMsg({
        type: 'ok',
        text: isMk
          ? 'Часот е потврден. Линкот за Google Meet е испратен на ученикот и на вас.'
          : 'Lesson confirmed. The Google Meet link was emailed to the student and to you.',
      })
    } catch (err) {
      setMeetMsg({ type: 'error', text: meetErrorText(err.message, isMk) })
    } finally {
      setCreatingMeetId(null)
      load()
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <DashboardHeader roleLabel={t('roleMentor')} name={profile?.full_name} />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-dark transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('back')}</span>
        </button>
      </div>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-10">
        {/* Times students proposed */}
        {(proposals.length > 0 || proposalMsg) && (
          <section className="mb-12">
            <h2 className="text-2xl font-extrabold text-dark mb-1 flex items-center gap-2">
              {isMk ? 'Предлози од ученици' : 'Proposed times'}
              {proposals.length > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-accent/15 text-accent text-sm font-bold">{proposals.length}</span>
              )}
            </h2>
            <p className="text-sm text-muted-foreground mb-5">
              {isMk
                ? 'Ученици предложија време надвор од твоите слободни термини. Прифати и часот е веднаш закажан.'
                : 'Students proposed times outside your free slots. Accept and the lesson is booked right away.'}
            </p>
            {proposalMsg && (
              <div className={`p-3 mb-4 rounded-xl text-sm flex items-center gap-2 ${
                proposalMsg.type === 'error'
                  ? 'bg-red-500/10 text-red-500 border border-red-500/20'
                  : 'bg-primary/10 text-primary border border-primary/20'
              }`}>
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{proposalMsg.text}</span>
              </div>
            )}
            <div className="space-y-3">
              {proposals.map((r) => {
                const key = toDateKey(r.start_time)
                const busy = answeringId === r.id
                return (
                  <div key={r.id} className="bg-card rounded-2xl border border-accent/30 shadow-soft p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-accent/15 text-accent flex flex-col items-center justify-center leading-none shrink-0">
                      <span className="text-lg font-extrabold">{new Date(r.start_time).getDate()}</span>
                      <span className="text-[10px] font-bold uppercase mt-0.5">{formatMonthShort(key, isMk, locale)}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-dark">
                        {r.learner_name || (isMk ? 'Ученик' : 'Student')}
                        <span className="font-normal text-muted-foreground"> {isMk ? 'предлага' : 'proposes'}</span>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {formatDayLong(key, isMk, locale)} · {formatTime(r.start_time)} – {formatTime(r.end_time)}
                      </p>
                      {r.note && <p className="text-sm text-dark/80 mt-1.5 italic">„{r.note}“</p>}
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => answerProposal(r, false)}>
                        {isMk ? 'Одбиј' : 'Decline'}
                      </Button>
                      <Button size="sm" disabled={busy} onClick={() => answerProposal(r, true)} className="gap-1.5">
                        <Check className="w-4 h-4" />
                        {busy ? '…' : (isMk ? 'Прифати' : 'Accept')}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}


        {/* Mentor profile */}
        <section className="mb-12">
          <div className={`bg-card rounded-3xl border shadow-soft transition-colors ${profileOpen ? 'border-primary/30' : 'border-border hover:border-primary/30'}`}>
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              aria-expanded={profileOpen}
              aria-controls="mentor-profile-form"
              className="w-full text-left p-4 sm:p-5 flex items-center gap-4"
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="w-14 h-14 rounded-2xl object-cover shrink-0" />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-primary/15 text-primary flex items-center justify-center text-lg font-extrabold shrink-0">
                  {(fullName || profile?.full_name || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-0.5">{isMk ? 'Твој профил' : 'Your profile'}</p>
                <p className="text-lg font-extrabold text-dark truncate">{profile?.full_name || fullName || '—'}</p>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  {subjectName && subjectName !== 'Not assigned' && (
                    <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-semibold">{subjectLabel(subjectName, isMk)}</span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-border/60 text-muted-foreground text-[11px] font-semibold">
                    {({ Beginner: isMk ? 'Почетник' : 'Beginner', Intermediate: isMk ? 'Средно ниво' : 'Intermediate', Advanced: isMk ? 'Напредно' : 'Advanced' })[level] || level}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-border/60 text-muted-foreground text-[11px] font-semibold">
                    {rate ? `${rate} ${isMk ? 'ден.' : 'MKD'}` : (isMk ? 'По договор' : 'By agreement')}
                  </span>
                  {(pendingProfile || pendingSubjects.length > 0) && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-500 text-[11px] font-semibold">
                      {isMk ? 'Чека одобрување' : 'Waiting for approval'}
                    </span>
                  )}
                </div>
              </div>
              <span className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-border text-sm font-semibold text-dark shrink-0">
                <PenLine className="w-4 h-4" />
                {profileOpen ? (isMk ? 'Затвори' : 'Close') : (isMk ? 'Уреди профил' : 'Edit profile')}
              </span>
              <ChevronDown className={`w-5 h-5 text-muted-foreground shrink-0 transition-transform ${profileOpen ? 'rotate-180' : ''}`} />
            </button>

          {profileOpen && (
          <div className="border-t border-border p-4 sm:p-6 space-y-4 sm:space-y-6">
            <p className="text-sm text-muted-foreground -mt-1">
              {isMk ? 'Ова го гледаат учениците кога бараат ментор. Промените ги одобрува PeerUp тимот.' : 'This is what students see when they look for a mentor. Changes are approved by the PeerUp team.'}
            </p>
            <form id="mentor-profile-form" onSubmit={updateDetails} className="space-y-4 sm:space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                {/* Subject (set by the PeerUp team) */}
                <div className="rounded-2xl border border-border bg-background/60 p-4 sm:p-5 flex flex-col">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-3">
                    {isMk ? 'Предмет' : 'Subject'}
                  </p>
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <span className="text-lg font-bold text-dark break-words">
                      {!subjectName
                        ? (isMk ? 'Се вчитува…' : 'Loading…')
                        : subjectName === 'Not assigned'
                          ? (isMk ? 'Не е доделен' : 'Not assigned')
                          : subjectLabel(subjectName, isMk)}
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground flex items-center gap-1.5">
                    <Lock className="w-3 h-3 shrink-0" />
                    {isMk ? 'Предметот го одобрува PeerUp тимот.' : 'Subjects are approved by the PeerUp team.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => { setRequestOpen((v) => !v); setRequestMsg(null) }}
                    aria-expanded={requestOpen}
                    className={`mt-4 lg:mt-auto w-full h-10 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      requestOpen
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-dashed border-border text-muted-foreground hover:text-primary hover:border-primary/60'
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                    {isMk ? 'Додај или смени предмет' : 'Add or change subject'}
                  </button>
                </div>

                {/* Level */}
                <div className="rounded-2xl border border-border bg-background/60 p-4 sm:p-5">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-3">
                    {t('levelYouTeach')}
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {[
                      ['Beginner', t('beginner')],
                      ['Intermediate', t('intermediate')],
                      ['Advanced', t('advanced')],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setLevel(value)}
                        aria-pressed={level === value}
                        className={`h-10 px-4 rounded-xl border text-sm font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                          level === value
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border text-dark hover:border-primary/50'
                        }`}
                      >
                        {label}
                        {level === value && <Check className="w-4 h-4" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Price in denars */}
                <div className="rounded-2xl border border-border bg-background/60 p-4 sm:p-5">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-3">
                    {isMk ? 'Цена по час' : 'Price per lesson'}
                  </p>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      step="10"
                      inputMode="numeric"
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      placeholder={isMk ? 'на пр. 400' : 'e.g. 400'}
                      className="w-full h-11 rounded-xl border border-input bg-background pl-4 pr-16 text-base font-semibold text-dark placeholder:text-muted-foreground placeholder:font-normal focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">
                      {isMk ? 'ден.' : 'MKD'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {isMk
                      ? 'За 60 минути. Најчесто 300–600 ден.'
                      : 'For 60 minutes. Usually 300–600 MKD.'}
                  </p>
                </div>
              </div>

              {/* Subject request (emails the PeerUp team) */}
              {requestOpen && (
                <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 sm:p-5 space-y-4">
                  <div>
                    <p className="text-base font-bold text-dark">
                      {isMk ? 'Барање до PeerUp тимот' : 'Request to the PeerUp team'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {isMk
                        ? 'Тимот ќе го прегледа барањето и ќе ти одговори на е-пошта.'
                        : 'The team will review your request and reply by email.'}
                    </p>
                  </div>

                  <div className="inline-flex p-1 rounded-full bg-background border border-border">
                    {[
                      ['add', isMk ? 'Додај уште еден предмет' : 'Add another subject'],
                      ['change', isMk ? 'Смени го предметот' : 'Change my subject'],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setRequestType(value)}
                        className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                          requestType === value ? 'bg-primary text-white shadow-sm' : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-2">
                      {isMk ? 'Кој предмет?' : 'Which subject?'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {Object.keys(SUBJECT_MK)
                        .filter((name) => name !== subjectName)
                        .map((name) => (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setRequestSubject(name)}
                            aria-pressed={requestSubject === name}
                            className={`px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                              requestSubject === name
                                ? 'border-primary bg-primary text-white'
                                : 'border-border bg-background text-dark hover:border-primary/60'
                            }`}
                          >
                            {subjectLabel(name, isMk)}
                          </button>
                        ))}
                    </div>
                  </div>

                  <textarea
                    value={requestNote}
                    onChange={(e) => setRequestNote(e.target.value.slice(0, 1000))}
                    rows={3}
                    placeholder={isMk
                      ? 'Зошто? На пр. имам награда од натпревар по математика, студирам физика…'
                      : 'Why? E.g. I won a maths competition, I study physics…'}
                    className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-dark placeholder:text-muted-foreground/70 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-y"
                  />

                  {requestMsg && (
                    <div className={`p-3 rounded-xl text-sm flex items-center gap-2 ${
                      requestMsg.type === 'error'
                        ? 'bg-red-500/10 text-red-500 border border-red-500/20'
                        : 'bg-primary/10 text-primary border border-primary/20'
                    }`}>
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{requestMsg.text}</span>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2 sm:justify-end">
                    <Button type="button" variant="outline" onClick={() => setRequestOpen(false)} className="h-11">
                      {isMk ? 'Откажи' : 'Cancel'}
                    </Button>
                    <Button type="button" onClick={sendSubjectRequest} variant="default" disabled={!requestSubject || requestSending} className="h-11 px-6 font-bold gap-1.5">
                      <Send className="w-4 h-4" />
                      {requestSending ? (isMk ? 'Се испраќа…' : 'Sending…') : (isMk ? 'Испрати барање' : 'Send request')}
                    </Button>
                  </div>
                </div>
              )}

              {/* Name shown to students */}
              <div className="rounded-2xl border border-border bg-background/60 p-4 sm:p-5">
                <label htmlFor="mentor-full-name" className="text-xs font-bold uppercase tracking-wide text-muted-foreground block mb-1">
                  {isMk ? 'Име и презиме' : 'Full name'}
                </label>
                <p className="text-xs text-muted-foreground mb-3">
                  {isMk ? 'Вака ќе те гледаат учениците на твојата картичка.' : 'This is how students see you on your card.'}
                </p>
                <input
                  id="mentor-full-name"
                  type="text"
                  value={fullName}
                  maxLength={60}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={isMk ? 'на пр. Марко Петровски' : 'e.g. Marko Petrovski'}
                  className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-dark placeholder:text-muted-foreground/70 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                />
              </div>

              {/* Description */}
              <div className="rounded-2xl border border-border bg-background/60 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3 mb-1">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground inline-flex items-center gap-1.5">
                    <PenLine className="w-3.5 h-3.5" />
                    {isMk ? 'Што точно предаваш?' : 'What exactly do you teach?'}
                  </p>
                  <span className={`text-xs ${bio.length > 480 ? 'text-amber-500' : 'text-muted-foreground'}`}>
                    {bio.length}/500
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  {isMk
                    ? 'Опиши ги темите, нивото и за кого се часовите, за учениците да знаат дали си вистинскиот ментор.'
                    : 'Describe the topics, level and who the lessons are for, so students know you’re the right mentor.'}
                </p>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value.slice(0, 500))}
                  rows={4}
                  placeholder={isMk
                    ? 'На пр. Python за почетници, веб-страници со HTML, CSS и JavaScript, помош со домашни и подготовка за натпревари. Часовите се за ученици од 7 одделение до 4 година средно.'
                    : 'E.g. Python for beginners, websites with HTML, CSS and JavaScript, homework help and competition prep. Lessons for students from grade 7 to the end of high school.'}
                  className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-dark leading-relaxed placeholder:text-muted-foreground/70 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-y min-h-[110px]"
                />
              </div>

              {/* Awards + education */}
              <div className="grid md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-border bg-background/60 p-4 sm:p-5">
                  <label htmlFor="mentor-achievements" className="text-xs font-bold uppercase tracking-wide text-muted-foreground block mb-1">
                    {isMk ? 'Награди и достигнувања' : 'Awards & achievements'}
                  </label>
                  <p className="text-xs text-muted-foreground mb-3">
                    {isMk ? 'Секоја во нов ред. Се прикажуваат на твојот профил.' : 'One per line. Shown on your profile.'}
                  </p>
                  <textarea
                    id="mentor-achievements"
                    value={achievements}
                    onChange={(e) => setAchievements(e.target.value.slice(0, 800))}
                    rows={4}
                    placeholder={isMk
                      ? '1. место на државен натпревар по информатика 2025\nСертификат Cisco CCNA'
                      : '1st place, national informatics competition 2025\nCisco CCNA certificate'}
                    className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-dark leading-relaxed placeholder:text-muted-foreground/70 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-y"
                  />
                </div>
                <div className="rounded-2xl border border-border bg-background/60 p-4 sm:p-5">
                  <label htmlFor="mentor-education" className="text-xs font-bold uppercase tracking-wide text-muted-foreground block mb-1">
                    {isMk ? 'Образование' : 'Education'}
                  </label>
                  <p className="text-xs text-muted-foreground mb-3">
                    {isMk ? 'Училиште или факултет и насока.' : 'School or university and field.'}
                  </p>
                  <textarea
                    id="mentor-education"
                    value={education}
                    onChange={(e) => setEducation(e.target.value.slice(0, 300))}
                    rows={4}
                    placeholder={isMk ? 'ФИНКИ, Софтверско инженерство, 2 година' : 'FINKI, Software Engineering, 2nd year'}
                    className="w-full rounded-xl border border-input bg-background px-4 py-3 text-sm text-dark leading-relaxed placeholder:text-muted-foreground/70 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-y"
                  />
                </div>
              </div>

              {(pendingProfile || pendingSubjects.length > 0 || lastAnswered) && (
                <div className="space-y-2">
                  {[pendingProfile, ...pendingSubjects].filter(Boolean).map((r) => (
                    <div key={r.id} className="p-3 rounded-xl text-sm flex items-start gap-2 bg-amber-400/10 text-amber-600 dark:text-amber-400 border border-amber-400/25">
                      <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        <b>{isMk ? 'Чека одобрување' : 'Waiting for approval'}</b>
                        {' · '}{changedFields(r)}
                        {' · '}{new Date(r.created_at).toLocaleDateString(locale)}
                        {r.kind === 'profile' && (
                          <span className="block text-xs opacity-80 mt-0.5">
                            {isMk
                              ? 'Учениците ги гледаат досегашните податоци додека тимот не одобри. Ново испраќање го заменува ова барање.'
                              : 'Students see your current details until the team approves. Sending again replaces this request.'}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                  {lastAnswered && !pendingProfile && (
                    <div className={`p-3 rounded-xl text-sm flex items-start gap-2 border ${
                      lastAnswered.status === 'approved'
                        ? 'bg-primary/10 text-primary border-primary/20'
                        : 'bg-red-500/10 text-red-500 border-red-500/20'
                    }`}>
                      {lastAnswered.status === 'approved' ? <Check className="w-4 h-4 shrink-0 mt-0.5" /> : <X className="w-4 h-4 shrink-0 mt-0.5" />}
                      <span>
                        <b>
                          {lastAnswered.status === 'approved'
                            ? (isMk ? 'Одобрено' : 'Approved')
                            : (isMk ? 'Одбиено' : 'Denied')}
                        </b>
                        {' · '}{changedFields(lastAnswered)}
                        {lastAnswered.admin_note && (
                          <span className="block text-xs mt-0.5">
                            {isMk ? 'Порака од тимот: ' : 'Note from the team: '}{lastAnswered.admin_note}
                          </span>
                        )}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-h-[1rem]">
                  {msg && (
                    <div
                      className={`p-3 rounded-xl text-sm flex items-center gap-2 ${
                        msg.type === 'error'
                          ? 'bg-red-500/10 text-red-500 border border-red-500/20'
                          : 'bg-primary/10 text-primary border border-primary/20'
                      }`}
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{msg.text}</span>
                    </div>
                  )}
                </div>
                <Button type="submit" variant="default" disabled={saving} className="w-full sm:w-auto px-8 font-bold gap-1.5 h-11 shrink-0">
                  <Check className="w-4 h-4" />
                  {saving ? (isMk ? 'Се испраќа…' : 'Sending…') : (isMk ? 'Испрати за одобрување' : 'Send for approval')}
                </Button>
              </div>
            </form>

          </div>
          )}
          </div>
        </section>

        {/* Availability Calendar & Slots */}
        <section className="mb-12">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
            <div>
              <h2 className="text-2xl font-extrabold text-dark mb-1">
                {t('yourAvailability')}
              </h2>
              <p className="text-sm text-muted-foreground">
                {isMk
                  ? 'Избери ден, па допри време кога си слободен/на. Учениците ќе можат да го резервираат.'
                  : 'Pick a day, then tap a time when you’re free. Students can book it.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <ConnectCalendar isMk={isMk} />
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-background border border-border text-muted-foreground text-sm font-semibold">
                <CalendarDays className="w-4 h-4" />
                {upcomingOpenCount} {isMk ? 'слободни термини' : 'open slots'}
              </div>
            </div>
          </div>

          <div className="bg-card rounded-3xl p-4 sm:p-6 border border-border shadow-soft flex flex-col lg:flex-row gap-6 lg:gap-8 items-stretch">
            <div className="w-full sm:max-w-sm lg:w-[22rem] flex flex-col gap-4 shrink-0">
              <MonthCalendar markedDays={markedDays} selected={selectedDay} onSelect={(d) => { setSelectedDay(d); setSlotMsg(null) }} disablePast />

              {/* Upcoming slots: as many as fit next to the time buttons */}
              <div className="flex-1 rounded-2xl border border-border bg-background/60 p-4 sm:p-5 flex flex-col">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    {isMk ? (nextFit > 1 ? 'Следни термини' : 'Следен термин') : (nextFit > 1 ? 'Next slots' : 'Next slot')}
                  </p>
                  {slots.length > nextFit && (
                    <span className="text-xs font-semibold text-muted-foreground">
                      + {slots.length - nextFit} {isMk ? 'уште' : 'more'}
                    </span>
                  )}
                </div>
                {slots.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {isMk ? 'Сè уште немаш термини. Избери ден и додај ги првите.' : 'No slots yet. Pick a day and add your first ones.'}
                  </p>
                ) : (
                  <div ref={nextListRef} className="relative flex-1 min-h-[62px]">
                    <div className="absolute inset-0 overflow-hidden space-y-2">
                      {slots.slice(0, nextFit).map((s) => {
                        const key = toDateKey(s.start_time)
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => { setSelectedDay(key); setSlotMsg(null) }}
                            className={`w-full flex items-center gap-3 p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                              selectedDay === key ? 'border-primary/40 bg-primary/5' : 'border-transparent hover:bg-muted/50'
                            }`}
                          >
                            <div className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center leading-none shrink-0 ${
                              s.is_booked ? 'bg-amber-400/15 text-amber-500' : 'bg-primary/10 text-primary'
                            }`}>
                              <span className="text-base font-extrabold">{new Date(s.start_time).getDate()}</span>
                              <span className="text-[9px] font-bold uppercase">{formatMonthShort(key, isMk, locale)}</span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-bold text-dark truncate">
                                {formatTime(s.start_time)} – {formatTime(s.end_time)}
                              </p>
                              <p className="text-xs text-muted-foreground truncate">{formatDayLong(key, isMk, locale)}</p>
                            </div>
                            {s.is_booked ? (
                              <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                            ) : (
                              <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex-1 w-full min-w-0">
              {selectedDay ? (
                <div className="space-y-6">
                  {/* Selected day */}
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex flex-col items-center justify-center leading-none">
                      <span className="text-lg font-extrabold">{new Date(`${selectedDay}T12:00`).getDate()}</span>
                      <span className="text-[10px] font-bold uppercase">
                        {formatMonthShort(selectedDay, isMk, locale)}
                      </span>
                    </div>
                    <div>
                      <p className="text-lg font-bold text-dark">
                        {formatDayLong(selectedDay, isMk, locale)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {slotsForSelectedDay.length === 0
                          ? (isMk ? 'Сè уште нема термини за овој ден' : 'No slots for this day yet')
                          : `${slotsForSelectedDay.length} ${isMk ? (slotsForSelectedDay.length === 1 ? 'термин' : 'термини') : (slotsForSelectedDay.length === 1 ? 'slot' : 'slots')}`}
                      </p>
                    </div>
                  </div>

                  {/* Start times, every 30 minutes */}
                  <div className="space-y-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      {isMk ? 'Допри почеток за да додадеш' : 'Tap a start time to add'}
                    </p>
                    {TIME_GROUPS.map((group) => (
                      <div key={group.en}>
                        <p className="text-xs font-semibold text-muted-foreground/80 mb-2">{isMk ? group.mk : group.en}</p>
                        <div className="grid grid-cols-4 sm:grid-cols-5 xl:grid-cols-6 gap-2">
                          {group.times.map((time) => {
                            const start = new Date(`${selectedDay}T${time}`)
                            const end = new Date(start.getTime() + duration * 60 * 1000)
                            // A slot that starts exactly here, or any slot this lesson would overlap.
                            const startsHere = slotsForSelectedDay.find((s) => new Date(s.start_time).getTime() === start.getTime())
                            const overlaps = !startsHere && slotsForSelectedDay.some(
                              (s) => new Date(s.start_time) < end && new Date(s.end_time) > start
                            )
                            const past = start < new Date()
                            const busy = addingTime === time
                            let cls = 'border-border bg-background text-dark hover:border-primary hover:text-primary hover:bg-primary/5'
                            let title
                            if (startsHere?.is_booked) {
                              cls = 'border-amber-400/30 bg-amber-400/10 text-amber-500 cursor-not-allowed'
                              title = isMk ? 'Резервирано' : 'Booked'
                            } else if (startsHere) {
                              cls = 'border-primary bg-primary text-white cursor-default'
                              title = isMk ? 'Додадено' : 'Added'
                            } else if (overlaps) {
                              cls = 'border-transparent bg-muted/40 text-muted-foreground/40 cursor-not-allowed'
                              title = isMk ? 'Се преклопува со друг термин' : 'Overlaps another slot'
                            } else if (past) {
                              cls = 'border-transparent text-muted-foreground/30 cursor-not-allowed line-through'
                            }
                            return (
                              <button
                                key={time}
                                type="button"
                                title={title}
                                disabled={!!startsHere || overlaps || past || !!addingTime}
                                onClick={() => quickAddSlot(time)}
                                className={`h-10 rounded-xl border text-sm font-semibold transition-all inline-flex items-center justify-center gap-1 cursor-pointer ${cls}`}
                              >
                                {startsHere && !startsHere.is_booked && <Check className="w-3.5 h-3.5" />}
                                {startsHere?.is_booked && <Lock className="w-3.5 h-3.5" />}
                                {busy ? '…' : time}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                    <p className="text-xs text-muted-foreground">
                      {isMk
                        ? 'Секој час трае 60 минути. Времињата што би се преклопиле со постоечки термин се исклучени.'
                        : 'Every lesson is 60 minutes. Times that would overlap an existing slot are disabled.'}
                    </p>
                  </div>

                  {slotMsg && (
                    <div className="p-3 rounded-xl text-sm flex items-center gap-2 bg-red-500/10 text-red-500 border border-red-500/20">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{slotMsg.text}</span>
                    </div>
                  )}

                  {/* Slots of this day */}
                  {slotsForSelectedDay.length > 0 && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-2">
                        {isMk ? 'Твои термини овој ден' : 'Your slots this day'}
                      </p>
                      <div className="space-y-2">
                        {slotsForSelectedDay.map((s) => (
                          <div
                            key={s.id}
                            className={`rounded-2xl border p-3 pl-4 flex items-center justify-between gap-3 ${
                              s.is_booked ? 'border-amber-400/30 bg-amber-400/5' : 'border-border bg-background'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                s.is_booked ? 'bg-amber-400/15 text-amber-500' : 'bg-primary/10 text-primary'
                              }`}>
                                {s.is_booked ? <Lock className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                              </div>
                              <span className="text-base font-bold text-dark">
                                {formatTime(s.start_time)} – {formatTime(s.end_time)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-xs px-2.5 py-1 rounded-full font-semibold border ${
                                  s.is_booked
                                    ? 'bg-amber-400/10 text-amber-500 border-amber-400/30'
                                    : 'bg-primary/10 text-primary border-primary/20'
                                }`}
                              >
                                {s.is_booked ? t('booked') : t('open')}
                              </span>
                              {!s.is_booked && (
                                <button
                                  onClick={() => deleteSlot(s.id)}
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                                  aria-label={isMk ? 'Избриши термин' : 'Remove slot'}
                                  title={isMk ? 'Избриши термин' : 'Remove slot'}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center p-8 rounded-2xl border-2 border-dashed border-border">
                  <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
                    <CalendarDays className="w-7 h-7" />
                  </div>
                  <p className="text-base font-bold text-dark mb-1">
                    {isMk ? 'Избери ден од календарот' : 'Pick a day in the calendar'}
                  </p>
                  <p className="text-sm text-muted-foreground max-w-xs">
                    {isMk
                      ? 'Потоа со еден допир додај ги часовите кога си слободен/на.'
                      : 'Then add the times you’re free with a single tap.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* All Sessions Section */}
        <section>
          <h2 className="text-2xl font-extrabold text-dark mb-6">
            {t('allSessions')}
          </h2>
          {meetMsg && (
            <div className={`p-3 mb-4 rounded-xl text-sm flex items-center gap-2 ${
              meetMsg.type === 'error'
                ? 'bg-red-500/10 text-red-500 border border-red-500/20'
                : 'bg-primary/10 text-primary border border-primary/20'
            }`}>
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{meetMsg.text}</span>
            </div>
          )}
          <div className="bg-card rounded-2xl p-5 border border-border shadow-soft divide-y divide-border">
            {allSessions.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('nothingYetBook')}</p>
            ) : (
              allSessions.map((s) => (
                <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <span className="font-medium text-dark break-words">
                      {subjectLabel(s.subjects?.name, isMk)} — <span className="text-muted-foreground font-normal">{s.learner?.full_name} → {s.teacher?.full_name}</span>
                    </span>
                    {s.availability && (
                      <p className="text-xs text-muted-foreground mt-0.5">{formatSlot(s.availability)}</p>
                    )}
                    {s.status === 'confirmed' && s.availability?.start_time && (
                      <div className="mt-2">
                        <AddToCalendar
                          isMk={isMk}
                          lesson={lessonForCalendar(s, { withName: s.learner?.full_name, isMk, dashboardPath: '/mentor' })}
                        />
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {s.status === 'confirmed' && s.meet_link && (
                      <a href={s.meet_link} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" variant="default" className="gap-1.5 text-xs font-bold">
                          <Video className="w-3.5 h-3.5" />
                          {isMk ? 'Приклучи се' : 'Join lesson'}
                        </Button>
                      </a>
                    )}
                    {s.status === 'confirmed' && !s.meet_link && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => makeMeetLink(s.id)}
                        disabled={creatingMeetId === s.id}
                        className="gap-1.5 text-xs font-semibold"
                      >
                        <Video className="w-3.5 h-3.5" />
                        {creatingMeetId === s.id
                          ? (isMk ? 'Се креира…' : 'Creating…')
                          : (isMk ? 'Креирај Meet линк' : 'Create Meet link')}
                      </Button>
                    )}
                    <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold border border-primary/20">
                      {statusLabel(s.status, isMk)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

      </main>
    </div>
  )
}