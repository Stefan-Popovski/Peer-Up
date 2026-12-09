-- =============================================================================
-- PeerUp: mentor profile details + student reviews
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once.
--
-- Adds:
--   * profiles.achievements / education / mentor_since (mentor fills these in
--     on their dashboard; shown on their public profile)
--   * reviews: a student can rate a mentor 1-5 (+ comment) ONLY for a lesson
--     they really had with that mentor, after the lesson ended, once per lesson
--   * mentor_public_stats(): lessons held, students, average rating, mentor since
--   * mentor_reviews(): the reviews with the student's first name only (no emails)
-- =============================================================================

-- 1. Extra public profile fields -------------------------------------------------
alter table public.profiles add column if not exists achievements text;
alter table public.profiles add column if not exists education text;
alter table public.profiles add column if not exists mentor_since timestamptz;

-- Existing mentors: "mentor since" = when their account was created.
update public.profiles
set mentor_since = coalesce(created_at, now())
where mentor_since is null and role = 'mentor';


-- 2. Reviews ----------------------------------------------------------------------
create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null unique references public.sessions(id) on delete cascade,
  teacher_id  uuid not null references public.profiles(id) on delete cascade,
  learner_id  uuid not null references public.profiles(id) on delete cascade,
  rating      smallint not null check (rating between 1 and 5),
  comment     text check (char_length(comment) <= 600),
  created_at  timestamptz not null default now()
);

create index if not exists reviews_teacher_idx on public.reviews (teacher_id);

-- True when the logged-in user was the student of this finished, confirmed lesson
-- with this mentor. SECURITY DEFINER so it can read sessions/availability.
create or replace function public.peerup_can_review(p_session uuid, p_teacher uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.sessions s
    join public.availability a on a.id = s.availability_id
    where s.id = p_session
      and s.learner_id = auth.uid()
      and s.teacher_id = p_teacher
      and s.status = 'confirmed'
      and a.end_time < now()
  );
$$;
revoke all on function public.peerup_can_review(uuid, uuid) from public;
grant execute on function public.peerup_can_review(uuid, uuid) to authenticated;

alter table public.reviews enable row level security;

-- A student sees their own reviews (to know which lessons they already rated).
-- The public reads reviews through mentor_reviews() below (first names only).
drop policy if exists peerup_reviews_select_own on public.reviews;
create policy peerup_reviews_select_own on public.reviews
  for select to authenticated using (learner_id = auth.uid());

drop policy if exists peerup_reviews_insert on public.reviews;
create policy peerup_reviews_insert on public.reviews
  for insert to authenticated
  with check (learner_id = auth.uid() and public.peerup_can_review(session_id, teacher_id));

drop policy if exists peerup_reviews_update_own on public.reviews;
create policy peerup_reviews_update_own on public.reviews
  for update to authenticated
  using (learner_id = auth.uid())
  with check (learner_id = auth.uid() and public.peerup_can_review(session_id, teacher_id));

drop policy if exists peerup_reviews_delete_own on public.reviews;
create policy peerup_reviews_delete_own on public.reviews
  for delete to authenticated using (learner_id = auth.uid());


-- 3. Public numbers for a mentor's profile -----------------------------------------
create or replace function public.mentor_public_stats(p_teacher uuid)
returns table (
  lessons_done  integer,
  students      integer,
  avg_rating    numeric,
  review_count  integer,
  mentor_since  timestamptz
)
language sql stable security definer
set search_path = public
as $$
  select
    (select count(*)::int
       from public.sessions s join public.availability a on a.id = s.availability_id
      where s.teacher_id = p_teacher and s.status = 'confirmed' and a.end_time < now()),
    (select count(distinct s.learner_id)::int
       from public.sessions s
      where s.teacher_id = p_teacher and s.status = 'confirmed'),
    (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.teacher_id = p_teacher),
    (select count(*)::int from public.reviews r where r.teacher_id = p_teacher),
    (select coalesce(p.mentor_since, p.created_at) from public.profiles p where p.id = p_teacher);
$$;
revoke all on function public.mentor_public_stats(uuid) from public;
grant execute on function public.mentor_public_stats(uuid) to anon, authenticated;

create or replace function public.mentor_reviews(p_teacher uuid)
returns table (
  id          uuid,
  rating      smallint,
  comment     text,
  created_at  timestamptz,
  student     text
)
language sql stable security definer
set search_path = public
as $$
  select r.id, r.rating, r.comment, r.created_at,
         coalesce(nullif(split_part(trim(p.full_name), ' ', 1), ''), 'Ученик')
  from public.reviews r
  left join public.profiles p on p.id = r.learner_id
  where r.teacher_id = p_teacher
  order by r.created_at desc
  limit 50;
$$;
revoke all on function public.mentor_reviews(uuid) from public;
grant execute on function public.mentor_reviews(uuid) to anon, authenticated;


-- 4. Public mentor fields (no emails) ----------------------------------------------
-- Same view as in fix-profile-privacy.sql, plus the new fields.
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


-- 5. Check ---------------------------------------------------------------------------
select 'reviews table' as item, count(*)::text as value from public.reviews
union all
select 'mentors with mentor_since', count(*)::text from public.profiles where mentor_since is not null;
