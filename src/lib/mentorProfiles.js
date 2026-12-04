import { supabase } from './supabase'

// Public mentor info (name, photo, bio, approved subject) WITHOUT emails.
// Reads the `public_mentor_profiles` view created by supabase/fix-profile-privacy.sql.
// Until that SQL has been run the view doesn't exist, so we fall back to reading
// the same public columns from `profiles` (never the email).
const PUBLIC_COLUMNS = 'id, full_name, avatar_url, bio'

async function queryPublicProfiles(applyFilter) {
  const { data, error } = await applyFilter(
    supabase.from('public_mentor_profiles').select(`${PUBLIC_COLUMNS}, approved_subject`),
    false
  )
  if (!error) return data || []

  const fallback = await applyFilter(
    supabase.from('profiles').select(PUBLIC_COLUMNS),
    true
  )
  return fallback.data || []
}

/** Approved mentors for the home page: [{ id, full_name, avatar_url, bio, approved_subject }] */
export async function fetchApprovedMentors() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('public_mentor_profiles')
    .select(`${PUBLIC_COLUMNS}, approved_subject`)
    .not('approved_subject', 'is', null)
  if (!error) return data || []

  // Fallback for before the SQL fix: old approved_mentors + profiles lookup.
  const { data: approved } = await supabase.from('approved_mentors').select('email, subject')
  if (!approved?.length) return []
  const { data: profiles } = await supabase
    .from('profiles')
    .select(`${PUBLIC_COLUMNS}, email`)
    .in('email', approved.map((a) => a.email))
  const byEmail = new Map((profiles || []).map((p) => [p.email, p]))
  return approved.map((a, i) => {
    const p = byEmail.get(a.email) || {}
    return { id: p.id || i, full_name: p.full_name, avatar_url: p.avatar_url, bio: p.bio, approved_subject: a.subject }
  })
}

/** All public mentor profiles, optionally only the given ids. */
export async function fetchMentorProfiles(ids) {
  if (!supabase) return []
  if (ids && ids.length === 0) return []
  return queryPublicProfiles((q, isFallback) => {
    if (ids) return q.in('id', ids)
    return isFallback ? q.eq('role', 'mentor') : q
  })
}

/**
 * Adds `profiles: { full_name, bio, avatar_url }` to each teacher_subjects row,
 * the same shape the old `profiles(...)` join returned.
 */
export async function attachMentorProfiles(rows) {
  if (!rows?.length) return rows || []
  const ids = [...new Set(rows.map((r) => r.teacher_id).filter(Boolean))]
  const profiles = await fetchMentorProfiles(ids)
  const byId = new Map(profiles.map((p) => [p.id, p]))
  return rows.map((r) => ({ ...r, profiles: byId.get(r.teacher_id) || null }))
}
