import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useLanguage } from '../context/LanguageContext.jsx'
import { supabase } from '../lib/supabase'
import DashboardHeader from '../components/Dashboardheader.jsx'
import MonthCalendar from '../components/Monthcalendar.jsx'
import { Button } from '../components/ui/Button'
import { AlertCircle, Plus, Trash2, Check, X, ArrowLeft } from 'lucide-react'

function toDateKey(iso) {
  const d = new Date(iso)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export default function MentorDashboard() {
  const { user, profile } = useAuth()
  const { t, formatSlot, formatTime } = useLanguage()
  const navigate = useNavigate()
  const [subjectName, setSubjectName] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [level, setLevel] = useState('Beginner')
  const [rate, setRate] = useState('')
  const [requests, setRequests] = useState([])
  const [allSessions, setAllSessions] = useState([])
  const [slots, setSlots] = useState([])
  const [selectedDay, setSelectedDay] = useState(null)
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [msg, setMsg] = useState(null)
  const [slotMsg, setSlotMsg] = useState(null)

  const load = async () => {
    if (!user || !user.email) return

    const [{ data: subs }, { data: reqs }, { data: avail }, { data: approvedMentor }] = await Promise.all([
      supabase.from('subjects').select('id, name'),
      supabase
        .from('sessions')
        .select('id, status, created_at, availability_id, subjects(name), teacher:teacher_id(full_name, email), learner:learner_id(full_name, email), availability(start_time, end_time)')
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

    setRequests(reqs || [])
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

  const markedDays = useMemo(() => {
    const marks = {}
    for (const s of slots) {
      const key = toDateKey(s.start_time)
      if (!s.is_booked) marks[key] = 'open'
      else if (!marks[key]) marks[key] = 'booked'
    }
    return marks
  }, [slots])

  const slotsForSelectedDay = useMemo(
    () => (selectedDay ? slots.filter((s) => toDateKey(s.start_time) === selectedDay) : []),
    [slots, selectedDay]
  )

  const updateDetails = async (e) => {
    e.preventDefault()
    setMsg(null)

    if (!subjectName || subjectName === 'Not assigned') {
      setMsg({ type: 'error', text: 'No subject assigned to this mentor account.' })
      return
    }

    try {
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
      setMsg({ type: 'ok', text: `Saved details for ${subjectName}.` })
      load()
    } catch (err) {
      setMsg({ type: 'error', text: err.message })
    }
  }

  const addSlot = async (e) => {
    e.preventDefault()
    setSlotMsg(null)
    if (!selectedDay || !startTime || !endTime) return
    const start = new Date(`${selectedDay}T${startTime}`)
    const end = new Date(`${selectedDay}T${endTime}`)
    if (end <= start) {
      setSlotMsg({ type: 'error', text: 'End time must be after start time.' })
      return
    }
    const { error } = await supabase
      .from('availability')
      .insert({ teacher_id: user.id, start_time: start.toISOString(), end_time: end.toISOString() })
    if (error) {
      setSlotMsg({ type: 'error', text: error.message })
      return
    }
    setStartTime('')
    setEndTime('')
    load()
  }

  const deleteSlot = async (id) => {
    await supabase.from('availability').delete().eq('id', id)
    load()
  }

  const decideRequest = async (r, status) => {
    await supabase.from('sessions').update({ status }).eq('id', r.id)
    if (status === 'denied' && r.availability_id) {
      await supabase.from('availability').update({ is_booked: false }).eq('id', r.availability_id)
    }
    load()
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-4">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-dark transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('back')}</span>
        </button>
      </div>

      <DashboardHeader roleLabel={t('roleMentor')} name={profile?.full_name} />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">

        {/* Hold a Lesson Form */}
        <section className="mb-12">
          <h1 className="text-2xl md:text-3xl font-extrabold text-dark mb-6">
            {t('Update your profile') || 'Hold a lesson'}
          </h1>

          <div className="bg-card rounded-2xl p-6 border border-border shadow-soft max-w-xl">
            <form onSubmit={updateDetails} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-dark mb-1">
                    {t('subject')}
                  </label>
                  <div className="w-full rounded-xl border border-input bg-muted/40 px-4 py-2.5 text-sm font-bold text-dark flex items-center">
                    {subjectName || 'Loading subject...'}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-dark mb-1">
                    {t('levelYouTeach')}
                  </label>
                  <select
                    value={level}
                    onChange={(e) => setLevel(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background px-4 py-2.5 text-sm text-dark focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all cursor-pointer"
                  >
                    <option value="Beginner">{t('beginner')}</option>
                    <option value="Intermediate">{t('intermediate')}</option>
                    <option value="Advanced">{t('advanced')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-dark mb-1">
                  {t('rateLabel')}
                </label>
                <input
                  type="number"
                  min="0"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  placeholder={t('ratePlaceholder')}
                  className="w-full rounded-xl border border-input bg-background px-4 py-2.5 text-sm text-dark placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all"
                />
              </div>

              <Button type="submit" variant="default" size="sm" className="font-bold gap-1.5">
                <Plus className="w-4 h-4" />
                {t('Save Changes') || 'Save changes'}
              </Button>
            </form>

            {msg && (
              <div
                className={`p-3 mt-4 rounded-xl text-xs flex items-center gap-2 ${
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
        </section>

        {/* Availability Calendar & Slots */}
        <section className="mb-12">
          <h2 className="text-2xl font-extrabold text-dark mb-2">
            {t('yourAvailability')}
          </h2>
          <p className="text-xs text-muted-foreground mb-6">
            {t('availabilityDesc')}
          </p>

          <div className="bg-card rounded-2xl p-6 border border-border shadow-soft flex flex-col lg:flex-row gap-8 items-start">
            <MonthCalendar markedDays={markedDays} selected={selectedDay} onSelect={setSelectedDay} />

            <div className="flex-1 w-full">
              {selectedDay ? (
                <>
                  <form onSubmit={addSlot} className="flex flex-wrap items-end gap-3 p-4 rounded-xl bg-muted/40 border border-border/50">
                    <div>
                      <label className="block text-xs font-semibold text-dark mb-1">{t('starts')}</label>
                      <input
                        type="time"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        required
                        className="rounded-xl border border-input bg-background px-3 py-2 text-sm text-dark focus:border-accent focus:ring-1 focus:ring-accent outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-dark mb-1">{t('ends')}</label>
                      <input
                        type="time"
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        required
                        className="rounded-xl border border-input bg-background px-3 py-2 text-sm text-dark focus:border-accent focus:ring-1 focus:ring-accent outline-none"
                      />
                    </div>
                    <Button type="submit" variant="default" size="sm" className="font-bold h-10">
                      {t('addSlot')}
                    </Button>
                  </form>

                  {slotMsg && (
                    <p className="text-xs text-red-500 font-medium mt-2">{slotMsg.text}</p>
                  )}

                  <div className="mt-6 space-y-2">
                    {slotsForSelectedDay.length === 0 && (
                      <p className="text-xs text-muted-foreground">{t('noSlotsForDay')}</p>
                    )}
                    {slotsForSelectedDay.map((s) => (
                      <div
                        key={s.id}
                        className="rounded-xl border border-border bg-background p-3 flex items-center justify-between flex-wrap gap-2"
                      >
                        <span className="text-sm font-semibold text-dark">
                          {formatTime(s.start_time)}–{formatTime(s.end_time)}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs px-2.5 py-1 rounded-full font-semibold border ${
                              s.is_booked
                                ? 'bg-primary/10 text-primary border-primary/20'
                                : 'bg-muted text-muted-foreground border-border'
                            }`}
                          >
                            {s.is_booked ? t('booked') : t('open')}
                          </span>
                          {!s.is_booked && (
                            <button
                              onClick={() => deleteSlot(s.id)}
                              className="text-xs text-muted-foreground hover:text-red-500 transition-colors p-1"
                              aria-label="Remove slot"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="p-8 text-center border border-dashed border-border rounded-xl text-xs text-muted-foreground">
                  {t('pickADay')}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Pending Booking Requests Section */}
        <section className="mb-12">
          <h2 className="text-2xl font-extrabold text-dark mb-6">
            {t('pendingSessionRequests') || 'Booking Requests'}
          </h2>
          <div className="space-y-3">
            {requests.filter((r) => r.status === 'pending').length === 0 ? (
              <div className="p-6 bg-card rounded-2xl border border-border text-sm text-muted-foreground">
                {t('nothingPending') || 'No pending booking requests.'}
              </div>
            ) : (
              requests
                .filter((r) => r.status === 'pending')
                .map((r) => (
                  <div key={r.id} className="bg-card rounded-2xl p-5 border border-border shadow-soft flex items-center justify-between flex-wrap gap-3">
                    <div>
                      <p className="text-sm font-bold text-dark">
                        {r.subjects?.name} — <span className="font-normal text-muted-foreground">Student: {r.learner?.full_name} ({r.learner?.email})</span>
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {r.availability ? formatSlot(r.availability) : new Date(r.created_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => decideRequest(r, 'confirmed')}
                        className="gap-1.5 text-xs font-bold"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {t('accept') || 'Confirm'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => decideRequest(r, 'denied')}
                        className="gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                      >
                        <X className="w-3.5 h-3.5" />
                        {t('deny') || 'Deny'}
                      </Button>
                    </div>
                  </div>
                ))
            )}
          </div>
        </section>

        {/* All Sessions Section */}
        <section>
          <h2 className="text-2xl font-extrabold text-dark mb-6">
            {t('allSessions')}
          </h2>
          <div className="bg-card rounded-2xl p-5 border border-border shadow-soft divide-y divide-border">
            {allSessions.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('nothingYetBook')}</p>
            ) : (
              allSessions.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between text-sm">
                  <span className="font-medium text-dark">
                    {s.subjects?.name} — <span className="text-muted-foreground font-normal">{s.learner?.full_name} → {s.teacher?.full_name}</span>
                  </span>
                  <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold border border-primary/20">
                    {s.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

      </main>
    </div>
  )
}