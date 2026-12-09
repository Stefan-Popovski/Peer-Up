import { supabase } from './supabase'
import { fetchMentorProfiles } from './mentorProfiles'

/**
 * Everything the public mentor page shows. `slug` can be a teacher_subjects id
 * (mentors page) or the mentor's profile id (home page).
 * Stats, reviews and the extra fields need supabase/mentor-profile-reviews.sql;
 * before it has been run they are simply left empty.
 */
export async function loadMentorPage(slug) {
  if (!supabase || !slug) return null

  let { data: tsRows } = await supabase
    .from('teacher_subjects')
    .select('id, level, hourly_rate, teacher_id, subject_id, subjects(name)')
    .eq('id', slug)
    .limit(1)
  if (!tsRows?.length) {
    ;({ data: tsRows } = await supabase
      .from('teacher_subjects')
      .select('id, level, hourly_rate, teacher_id, subject_id, subjects(name)')
      .eq('teacher_id', slug)
      .limit(1))
  }
  const ts = tsRows?.[0] || null
  const teacherId = ts?.teacher_id || slug

  const [profiles, extras, stats, reviews, freeSlots] = await Promise.all([
    fetchMentorProfiles([teacherId]),
    supabase
      .from('public_mentor_profiles')
      .select('achievements, education, mentor_since')
      .eq('id', teacherId)
      .maybeSingle()
      .then(({ data, error }) => (error ? null : data)),
    supabase
      .rpc('mentor_public_stats', { p_teacher: teacherId })
      .then(({ data, error }) => (error ? null : data?.[0] || null)),
    supabase
      .rpc('mentor_reviews', { p_teacher: teacherId })
      .then(({ data, error }) => (error ? [] : data || [])),
    supabase
      .from('availability')
      .select('id', { count: 'exact', head: true })
      .eq('teacher_id', teacherId)
      .eq('is_booked', false)
      .gte('start_time', new Date().toISOString())
      .then(({ count }) => count ?? null),
  ])

  const p = profiles?.[0]
  if (!p && !ts) return null

  return {
    id: ts?.id || teacherId,
    slug: ts?.id || teacherId,
    teacherId,
    name: p?.full_name || '',
    bio: p?.bio || '',
    avatar: p?.avatar_url || '🧑‍🎓',
    subjects: ts?.subjects?.name ? [ts.subjects.name] : p?.approved_subject ? [p.approved_subject] : [],
    level: ts?.level || null,
    price: ts?.hourly_rate || null,
    achievements: extras?.achievements || '',
    education: extras?.education || '',
    mentorSince: extras?.mentor_since || stats?.mentor_since || null,
    lessonsDone: stats?.lessons_done ?? null,
    students: stats?.students ?? null,
    rating: stats?.avg_rating != null ? Number(stats.avg_rating) : null,
    reviews: stats?.review_count ?? 0,
    reviewList: reviews,
    freeSlots,
    available: freeSlots == null ? true : freeSlots > 0,
  }
}
