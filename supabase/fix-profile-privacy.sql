-- =============================================================================
-- PeerUp: stop exposing user emails to the public
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once.
--
-- Before: anyone with the public key could read every user's name, email and
--         role from `profiles`, and every approved mentor's email.
-- After:  * the public sees only mentors' name, photo, bio and subject
--           (through the `public_mentor_profiles` view, no emails)
--         * a logged-in user can read their own profile, plus the profiles of
--           people they have a lesson with (so dashboards keep working)
--         * admins (emails in `admin_emails`) can still read everything
-- =============================================================================

-- 1. Helper functions ----------------------------------------------------------
-- SECURITY DEFINER so they can check admin_emails / sessions without being
-- blocked by those tables' own rules (and without policy recursion).

create or replace function public.peerup_is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_emails
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

create or replace function public.peerup_shares_session_with(other uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.sessions s
    where (s.teacher_id = auth.uid() and s.learner_id = other)
       or (s.learner_id = auth.uid() and s.teacher_id = other)
  );
$$;

revoke all on function public.peerup_is_admin() from public;
revoke all on function public.peerup_shares_session_with(uuid) from public;
grant execute on function public.peerup_is_admin() to anon, authenticated;
grant execute on function public.peerup_shares_session_with(uuid) to anon, authenticated;


-- 2. profiles --------------------------------------------------------------------
alter table public.profiles enable row level security;

-- Baseline rules the app needs (sign-up, editing your own profile, admin
-- changing roles). These only ADD permissions the app already relies on.
drop policy if exists peerup_profiles_select on public.profiles;
create policy peerup_profiles_select on public.profiles
  for select to authenticated using (true);  -- narrowed by the restrictive rule below

drop policy if exists peerup_profiles_insert_own on public.profiles;
create policy peerup_profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists peerup_profiles_update_own on public.profiles;
create policy peerup_profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists peerup_profiles_admin_update on public.profiles;
create policy peerup_profiles_admin_update on public.profiles
  for update to authenticated using (public.peerup_is_admin()) with check (public.peerup_is_admin());

-- The actual fix. RESTRICTIVE means it applies on top of every other read
-- rule on this table, including any older "everyone can read" rule.
drop policy if exists peerup_profiles_restrict_select on public.profiles;
create policy peerup_profiles_restrict_select on public.profiles
  as restrictive
  for select to anon, authenticated
  using (
    id = auth.uid()
    or public.peerup_is_admin()
    or public.peerup_shares_session_with(id)
  );


-- 3. approved_mentors ------------------------------------------------------------
alter table public.approved_mentors enable row level security;

drop policy if exists peerup_approved_select on public.approved_mentors;
create policy peerup_approved_select on public.approved_mentors
  for select to authenticated using (true);  -- narrowed below

drop policy if exists peerup_approved_admin_all on public.approved_mentors;
create policy peerup_approved_admin_all on public.approved_mentors
  for all to authenticated using (public.peerup_is_admin()) with check (public.peerup_is_admin());

-- A user can only see their own approval row; admins see all.
drop policy if exists peerup_approved_restrict_select on public.approved_mentors;
create policy peerup_approved_restrict_select on public.approved_mentors
  as restrictive
  for select to anon, authenticated
  using (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or public.peerup_is_admin()
  );


-- 4. Public mentor list (no emails) ------------------------------------------------
-- The website's public pages read mentors from here instead of `profiles`.
-- The view runs with its owner's rights, so it can read profiles, but it only
-- exposes these columns and only for mentors.
-- (Columns also used by mentor-profile-reviews.sql; added here so either file
-- can be run first.)
alter table public.profiles add column if not exists achievements text;
alter table public.profiles add column if not exists education text;
alter table public.profiles add column if not exists mentor_since timestamptz;

drop view if exists public.public_mentor_profiles;
create view public.public_mentor_profiles
with (security_invoker = false)
as
select
  p.id,
  p.full_name,
  p.avatar_url,
  p.bio,
  p.achievements,
  p.education,
  coalesce(p.mentor_since, p.created_at) as mentor_since,
  am.subject as approved_subject
from public.profiles p
left join public.approved_mentors am on lower(am.email) = lower(p.email)
where p.role = 'mentor' or am.email is not null;

revoke all on public.public_mentor_profiles from public;
grant select on public.public_mentor_profiles to anon, authenticated;


-- 5. Check -------------------------------------------------------------------------
-- Should list the new rules. Run the app afterwards: home page, mentors page,
-- a mentor profile, login, dashboards and the admin panel.
select tablename, policyname, permissive, cmd
from pg_policies
where schemaname = 'public' and tablename in ('profiles', 'approved_mentors')
order by tablename, policyname;
