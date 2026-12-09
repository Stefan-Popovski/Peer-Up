-- =============================================================================
-- PeerUp: "Поврзи календар" – a personal calendar link for every user
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once.
--
--   * every user gets a secret token (my_calendar_token)
--   * https://peerup.mk/api/calendar.php?t=<token> returns their lessons as a
--     calendar (Google / Apple / Outlook subscribe to it and refresh it)
--   * new lessons appear by themselves, cancelled ones disappear
--   * reset_calendar_token() makes a new link (the old one stops working)
-- =============================================================================

create table if not exists public.calendar_feeds (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  token       uuid not null unique default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  last_used   timestamptz
);
alter table public.calendar_feeds enable row level security;
-- No rules: only reachable through the functions below.


-- The logged-in user's token (created the first time) ----------------------------------
create or replace function public.my_calendar_token()
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_token uuid;
begin
  if auth.uid() is null then raise exception 'not_logged_in'; end if;
  insert into public.calendar_feeds (user_id) values (auth.uid())
  on conflict (user_id) do nothing;
  select token into v_token from public.calendar_feeds where user_id = auth.uid();
  return v_token;
end;
$$;
revoke all on function public.my_calendar_token() from public;
grant execute on function public.my_calendar_token() to authenticated;


-- New link; the old one stops working ---------------------------------------------------
create or replace function public.reset_calendar_token()
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_token uuid;
begin
  if auth.uid() is null then raise exception 'not_logged_in'; end if;
  insert into public.calendar_feeds (user_id) values (auth.uid())
  on conflict (user_id) do update set token = gen_random_uuid(), created_at = now()
  returning token into v_token;
  return v_token;
end;
$$;
revoke all on function public.reset_calendar_token() from public;
grant execute on function public.reset_calendar_token() to authenticated;


-- Called by calendar.php: the lessons of the token's owner -------------------------------
-- Confirmed lessons from the last 60 days on. Only what the calendar needs.
create or replace function public.calendar_feed(p_token uuid)
returns table (
  session_id uuid, role text, start_time timestamptz, end_time timestamptz,
  subject text, other_name text, meet_link text, created_at timestamptz
)
language plpgsql security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  update public.calendar_feeds set last_used = now()
  where token = p_token
  returning user_id into v_user;
  if v_user is null then return; end if;

  return query
    select s.id,
           case when s.teacher_id = v_user then 'mentor' else 'student' end,
           a.start_time,
           coalesce(a.end_time, a.start_time + interval '60 minutes'),
           sub.name,
           case when s.teacher_id = v_user then lp.full_name else tp.full_name end,
           s.meet_link,
           s.created_at
    from public.sessions s
    join public.availability a on a.id = s.availability_id
    left join public.subjects sub on sub.id = s.subject_id
    left join public.profiles tp on tp.id = s.teacher_id
    left join public.profiles lp on lp.id = s.learner_id
    where (s.teacher_id = v_user or s.learner_id = v_user)
      and s.status = 'confirmed'
      and a.start_time > now() - interval '60 days'
    order by a.start_time;
end;
$$;
revoke all on function public.calendar_feed(uuid) from public;
grant execute on function public.calendar_feed(uuid) to anon, authenticated;


-- Check ------------------------------------------------------------------------------
select count(*) as connected_calendars from public.calendar_feeds;
