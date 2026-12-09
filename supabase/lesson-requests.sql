-- =============================================================================
-- PeerUp: a student can propose a time; the mentor accepts or declines
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once. Run AFTER secure-bookings.sql.
--
--   request_lesson(mentor, start, note)  student proposes a 60-minute lesson
--   answer_lesson_request(request, accept) mentor accepts (creates a booked
--                                          slot + confirmed lesson) or declines
--   cancel_lesson_request(request)         student withdraws a pending proposal
-- =============================================================================

create table if not exists public.lesson_requests (
  id            uuid primary key default gen_random_uuid(),
  teacher_id    uuid not null references public.profiles(id) on delete cascade,
  learner_id    uuid not null references public.profiles(id) on delete cascade,
  learner_name  text,
  start_time    timestamptz not null,
  end_time      timestamptz not null,
  note          text check (char_length(note) <= 500),
  status        text not null default 'pending'
                check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  session_id    uuid references public.sessions(id) on delete set null,
  created_at    timestamptz not null default now(),
  answered_at   timestamptz
);
create index if not exists lesson_requests_teacher_idx on public.lesson_requests (teacher_id, status);
create index if not exists lesson_requests_learner_idx on public.lesson_requests (learner_id);

alter table public.lesson_requests enable row level security;

-- Both sides can read their own requests. All changes go through the functions.
drop policy if exists peerup_requests_select on public.lesson_requests;
create policy peerup_requests_select on public.lesson_requests
  for select to authenticated
  using (teacher_id = auth.uid() or learner_id = auth.uid() or public.peerup_is_admin());


-- Student proposes a time ---------------------------------------------------------
create or replace function public.request_lesson(p_teacher uuid, p_start timestamptz, p_note text default null)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_name text;
  v_id   uuid;
begin
  if v_uid is null then raise exception 'not_logged_in'; end if;
  if p_teacher = v_uid then raise exception 'own_profile'; end if;
  if not exists (select 1 from public.profiles where id = p_teacher and role = 'mentor') then
    raise exception 'not_a_mentor';
  end if;
  if p_start < now() + interval '2 hours' then raise exception 'too_soon'; end if;
  if p_start > now() + interval '90 days' then raise exception 'too_far'; end if;
  if extract(minute from p_start) not in (0, 30) or extract(second from p_start) <> 0 then
    raise exception 'bad_time';
  end if;
  if (select count(*) from public.lesson_requests
      where learner_id = v_uid and teacher_id = p_teacher and status = 'pending') >= 3 then
    raise exception 'too_many_requests';
  end if;
  -- The mentor already has something at that time.
  if exists (select 1 from public.availability a
             where a.teacher_id = p_teacher
               and a.start_time < p_start + interval '60 minutes'
               and a.end_time > p_start) then
    raise exception 'mentor_busy';
  end if;

  select full_name into v_name from public.profiles where id = v_uid;

  insert into public.lesson_requests (teacher_id, learner_id, learner_name, start_time, end_time, note)
  values (p_teacher, v_uid, v_name, p_start, p_start + interval '60 minutes', nullif(trim(p_note), ''))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.request_lesson(uuid, timestamptz, text) from public;
grant execute on function public.request_lesson(uuid, timestamptz, text) to authenticated;


-- Mentor answers ---------------------------------------------------------------------
-- Returns the new lesson (session) id when accepted, null when declined.
create or replace function public.answer_lesson_request(p_request uuid, p_accept boolean)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_req     public.lesson_requests%rowtype;
  v_subject uuid;
  v_slot    uuid;
  v_session uuid;
begin
  if v_uid is null then raise exception 'not_logged_in'; end if;

  select * into v_req from public.lesson_requests where id = p_request for update;
  if not found then raise exception 'request_not_found'; end if;
  if v_req.teacher_id <> v_uid then raise exception 'not_your_request'; end if;
  if v_req.status <> 'pending' then raise exception 'already_answered'; end if;

  if not p_accept then
    update public.lesson_requests set status = 'declined', answered_at = now() where id = p_request;
    return null;
  end if;

  if v_req.start_time <= now() then raise exception 'request_in_past'; end if;
  if exists (select 1 from public.availability a
             where a.teacher_id = v_uid
               and a.start_time < v_req.end_time
               and a.end_time > v_req.start_time) then
    raise exception 'time_taken';
  end if;

  select subject_id into v_subject from public.teacher_subjects where teacher_id = v_uid limit 1;
  if v_subject is null then raise exception 'mentor_has_no_subject'; end if;

  insert into public.availability (teacher_id, start_time, end_time, is_booked)
  values (v_uid, v_req.start_time, v_req.end_time, true)
  returning id into v_slot;

  insert into public.sessions (teacher_id, learner_id, subject_id, availability_id, status)
  values (v_uid, v_req.learner_id, v_subject, v_slot, 'confirmed')
  returning id into v_session;

  update public.lesson_requests
  set status = 'accepted', answered_at = now(), session_id = v_session
  where id = p_request;

  -- Other pending proposals for the same time can't happen anymore.
  update public.lesson_requests
  set status = 'declined', answered_at = now()
  where teacher_id = v_uid and status = 'pending' and id <> p_request
    and start_time < v_req.end_time and end_time > v_req.start_time;

  return v_session;
end;
$$;
revoke all on function public.answer_lesson_request(uuid, boolean) from public;
grant execute on function public.answer_lesson_request(uuid, boolean) to authenticated;


-- Student withdraws ----------------------------------------------------------------
create or replace function public.cancel_lesson_request(p_request uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  update public.lesson_requests
  set status = 'cancelled', answered_at = now()
  where id = p_request and learner_id = auth.uid() and status = 'pending';
  if not found then raise exception 'cannot_cancel'; end if;
end;
$$;
revoke all on function public.cancel_lesson_request(uuid) from public;
grant execute on function public.cancel_lesson_request(uuid) to authenticated;


-- Check ------------------------------------------------------------------------------
select count(*) as lesson_requests from public.lesson_requests;
