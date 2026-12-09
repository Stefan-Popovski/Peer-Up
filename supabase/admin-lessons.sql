-- =============================================================================
-- PeerUp: "Часови" tab in the admin panel
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once.
--
-- admin_lessons(from, to): every lesson in that time range with mentor,
-- student, subject, start/end and status. Admins only.
-- =============================================================================

create or replace function public.admin_lessons(p_from timestamptz, p_to timestamptz)
returns table (
  session_id uuid, status text, start_time timestamptz, end_time timestamptz,
  subject text, mentor_name text, student_name text, meet_link text
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.peerup_is_admin() then raise exception 'not_admin'; end if;
  if p_to - p_from > interval '200 days' then raise exception 'range_too_long'; end if;
  return query
    select s.id,
           s.status,
           a.start_time,
           coalesce(a.end_time, a.start_time + interval '60 minutes'),
           sub.name,
           tp.full_name,
           lp.full_name,
           s.meet_link
    from public.sessions s
    join public.availability a on a.id = s.availability_id
    left join public.subjects sub on sub.id = s.subject_id
    left join public.profiles tp on tp.id = s.teacher_id
    left join public.profiles lp on lp.id = s.learner_id
    where a.start_time >= p_from and a.start_time < p_to
    order by a.start_time;
end;
$$;
revoke all on function public.admin_lessons(timestamptz, timestamptz) from public;
grant execute on function public.admin_lessons(timestamptz, timestamptz) to authenticated;

-- Check: lessons today
select count(*) as lessons_today
from public.sessions s
join public.availability a on a.id = s.availability_id
where a.start_time::date = (now() at time zone 'Europe/Skopje')::date;
