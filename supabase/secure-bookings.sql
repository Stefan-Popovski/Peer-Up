-- =============================================================================
-- PeerUp: safe bookings + only real mentors can list themselves
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once. Run AFTER lock-profile-roles.sql.
--
-- Fixes:
--   1. A student booking couldn't mark the slot as booked (only the mentor may
--      update availability), so the same time could be booked twice.
--      -> book_lesson(): books atomically (locks the slot, checks it's free and
--         in the future, creates the confirmed lesson, marks the slot booked).
--   2. Students could insert lessons directly with any mentor / any slot.
--      -> lessons are created only through book_lesson().
--   3. Any logged-in user could add a teacher_subjects listing for themselves
--      and appear as a mentor, add free slots, or add subjects.
--      -> only users whose role is 'mentor' (role is locked by
--         lock-profile-roles.sql) or admins.
--   4. Either side of a lesson could change who/what/when the lesson is.
--      -> those columns are locked; a student may only cancel.
-- =============================================================================

-- Helper: is the logged-in user an approved mentor?
create or replace function public.peerup_is_mentor()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'mentor');
$$;
revoke all on function public.peerup_is_mentor() from public;
grant execute on function public.peerup_is_mentor() to authenticated;


-- 1 + 2. Booking ---------------------------------------------------------------------
create or replace function public.book_lesson(p_slot uuid)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_slot    public.availability%rowtype;
  v_subject uuid;
  v_session uuid;
begin
  if v_uid is null then
    raise exception 'not_logged_in';
  end if;

  select * into v_slot from public.availability where id = p_slot for update;
  if not found then
    raise exception 'slot_not_found';
  end if;
  if v_slot.is_booked then
    raise exception 'slot_taken';
  end if;
  if v_slot.start_time <= now() then
    raise exception 'slot_in_past';
  end if;
  if v_slot.teacher_id = v_uid then
    raise exception 'own_slot';
  end if;

  select subject_id into v_subject
  from public.teacher_subjects
  where teacher_id = v_slot.teacher_id
  limit 1;
  if v_subject is null then
    raise exception 'mentor_has_no_subject';
  end if;

  insert into public.sessions (teacher_id, learner_id, subject_id, availability_id, status)
  values (v_slot.teacher_id, v_uid, v_subject, v_slot.id, 'confirmed')
  returning id into v_session;

  update public.availability set is_booked = true where id = v_slot.id;

  return v_session;
end;
$$;
revoke all on function public.book_lesson(uuid) from public;
grant execute on function public.book_lesson(uuid) to authenticated;

-- Lessons are now only created by book_lesson().
drop policy if exists "Learners can create session requests" on public.sessions;


-- 4. Lock the important lesson columns ------------------------------------------------
create or replace function public.peerup_guard_session()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.peerup_is_admin() then
    return new;
  end if;
  new.teacher_id      := old.teacher_id;
  new.learner_id      := old.learner_id;
  new.subject_id      := old.subject_id;
  new.availability_id := old.availability_id;
  new.created_at      := old.created_at;
  -- The student may only cancel; the mentor may change the status.
  if auth.uid() <> old.teacher_id and new.status is distinct from old.status and new.status <> 'cancelled' then
    new.status := old.status;
  end if;
  return new;
end;
$$;

drop trigger if exists peerup_guard_session on public.sessions;
create trigger peerup_guard_session
  before update on public.sessions
  for each row execute function public.peerup_guard_session();


-- 3. Only mentors list themselves, add slots or subjects ------------------------------
drop policy if exists "Mentors manage their own listings" on public.teacher_subjects;
create policy "Mentors manage their own listings" on public.teacher_subjects
  for insert to authenticated
  with check ((auth.uid() = teacher_id and public.peerup_is_mentor()) or public.peerup_is_admin());

drop policy if exists "Mentors update their own listings" on public.teacher_subjects;
create policy "Mentors update their own listings" on public.teacher_subjects
  for update to authenticated
  using ((auth.uid() = teacher_id and public.peerup_is_mentor()) or public.peerup_is_admin())
  with check ((auth.uid() = teacher_id and public.peerup_is_mentor()) or public.peerup_is_admin());

drop policy if exists "Mentors manage their own slots" on public.availability;
create policy "Mentors manage their own slots" on public.availability
  for insert to authenticated
  with check (auth.uid() = teacher_id and public.peerup_is_mentor());

drop policy if exists "Mentors update their own slots" on public.availability;
create policy "Mentors update their own slots" on public.availability
  for update to authenticated
  using (auth.uid() = teacher_id)
  with check (auth.uid() = teacher_id);

drop policy if exists "Allow authenticated users to insert subjects" on public.subjects;
create policy "Allow authenticated users to insert subjects" on public.subjects
  for insert to authenticated
  with check (public.peerup_is_mentor() or public.peerup_is_admin());


-- Repair: slots that already have a lesson but still show as free.
update public.availability a
set is_booked = true
where a.is_booked = false
  and exists (
    select 1 from public.sessions s
    where s.availability_id = a.id and s.status in ('confirmed', 'pending')
  );


-- Check ------------------------------------------------------------------------------
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public' and tablename in ('sessions', 'availability', 'teacher_subjects', 'subjects')
order by tablename, cmd;
