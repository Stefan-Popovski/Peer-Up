import { supabase } from './supabase'
import { createMeetLink } from './meet'

/** Local 'YYYY-MM-DD' key for a date/ISO string. */
export function toDateKey(value) {
  const d = new Date(value)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * What a student needs to book a mentor: the mentor's subject, price and
 * future free slots. teacherId is the mentor's profile id.
 */
export async function loadMentorBooking(teacherId) {
  const [{ data: ts }, { data: slots }] = await Promise.all([
    supabase
      .from('teacher_subjects')
      .select('id, level, hourly_rate, subject_id, subjects(name)')
      .eq('teacher_id', teacherId)
      .limit(1),
    supabase
      .from('availability')
      .select('id, start_time, end_time')
      .eq('teacher_id', teacherId)
      .eq('is_booked', false)
      .gte('start_time', new Date().toISOString())
      .order('start_time'),
  ])
  const row = ts?.[0] || null
  return {
    subjectId: row?.subject_id || null,
    subjectName: row?.subjects?.name || null,
    price: row?.hourly_rate || null,
    level: row?.level || null,
    slots: slots || [],
  }
}

/**
 * Books an open slot. The mentor already offered this time, so the lesson is
 * confirmed right away, then the Meet link, emails and calendar invites are made.
 * Returns { sessionId, meetReady }.
 */
export async function bookLesson({ teacherId, learnerId, subjectId, slotId, lang = 'mk' }) {
  // book_lesson() (supabase/secure-bookings.sql) books atomically: it checks the
  // slot is still free, creates the confirmed lesson and marks the slot booked.
  let sessionId
  const { data, error } = await supabase.rpc('book_lesson', { p_slot: slotId })
  if (!error) {
    sessionId = data
  } else if (error.code === 'PGRST202') {
    // The SQL hasn't been run yet: old way (can't mark the slot booked for students).
    const { data: created, error: insertError } = await supabase
      .from('sessions')
      .insert({
        teacher_id: teacherId,
        learner_id: learnerId,
        subject_id: subjectId,
        availability_id: slotId,
        status: 'confirmed',
      })
      .select('id')
      .single()
    if (insertError) throw insertError
    await supabase.from('availability').update({ is_booked: true }).eq('id', slotId)
    sessionId = created.id
  } else {
    throw error
  }

  let meetReady = false
  try {
    await createMeetLink(sessionId, lang)
    meetReady = true
  } catch {
    // The mentor can still create it from their dashboard.
  }
  return { sessionId, meetReady }
}

// ---- Proposed times (supabase/lesson-requests.sql) ----------------------------

/** Student proposes a 60-minute lesson at `start` (Date). */
export async function requestLesson({ teacherId, start, note }) {
  const { data, error } = await supabase.rpc('request_lesson', {
    p_teacher: teacherId,
    p_start: start.toISOString(),
    p_note: note || null,
  })
  if (error) throw error
  return data
}

/** Mentor accepts (returns the new lesson id) or declines (returns null). */
export async function answerLessonRequest(requestId, accept, lang = 'mk') {
  const { data, error } = await supabase.rpc('answer_lesson_request', { p_request: requestId, p_accept: accept })
  if (error) throw error
  let meetReady = false
  if (accept && data) {
    try {
      await createMeetLink(data, lang)
      meetReady = true
    } catch {
      // The mentor can still create it from "All sessions".
    }
  }
  return { sessionId: data, meetReady }
}

export async function cancelLessonRequest(requestId) {
  const { error } = await supabase.rpc('cancel_lesson_request', { p_request: requestId })
  if (error) throw error
}

/** Friendly text for the errors the request functions raise. */
export function requestErrorText(err, isMk) {
  const code = err?.message || ''
  const mk = {
    too_soon: 'Предлогот мора да биде барем 2 часа однапред.',
    too_far: 'Може да предложиш термин до 90 дена однапред.',
    bad_time: 'Избери време на цел или пола час.',
    too_many_requests: 'Веќе имаш 3 предлози кај овој ментор што чекаат одговор.',
    mentor_busy: 'Менторот веќе има термин во тоа време. Избери друго.',
    time_taken: 'Во тоа време веќе имаш друг термин.',
    already_answered: 'На овој предлог веќе е одговорено.',
    request_in_past: 'Времето од предлогот веќе поминало.',
    not_a_mentor: 'Овој ментор моментално не прима предлози.',
  }
  const en = {
    too_soon: 'Proposals must be at least 2 hours ahead.',
    too_far: 'You can propose up to 90 days ahead.',
    bad_time: 'Pick a time on the hour or half hour.',
    too_many_requests: 'You already have 3 proposals waiting with this mentor.',
    mentor_busy: 'The mentor already has something at that time. Pick another.',
    time_taken: 'You already have another slot at that time.',
    already_answered: 'This proposal was already answered.',
    request_in_past: 'The proposed time has already passed.',
    not_a_mentor: 'This mentor isn’t taking proposals right now.',
  }
  const known = Object.keys(mk).find((k) => code.includes(k))
  if (known) return isMk ? mk[known] : en[known]
  if (err?.code === 'PGRST202' || code.includes('lesson_requests')) {
    return isMk ? 'Оваа опција уште не е вклучена.' : 'This option isn’t switched on yet.'
  }
  return isMk ? 'Нешто не успеа. Обиди се повторно.' : 'Something went wrong. Please try again.'
}
