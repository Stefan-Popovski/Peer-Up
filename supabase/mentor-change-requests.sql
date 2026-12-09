-- =============================================================================
-- PeerUp: mentors request profile changes, the admin approves or denies
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once.
-- Run AFTER: lock-profile-roles.sql, secure-bookings.sql,
--            lesson-request-emails.sql, application-to-profile.sql
--
--   * a mentor edits name, description, awards, education, level, price
--     -> it is sent as ONE request (submit_profile_change)
--   * add / change subject -> also a request (submit_subject_request)
--   * the admin approves or denies in the admin panel (decide_mentor_request)
--   * emails: mentor "request received" (+ the team is told),
--             mentor "approved" / "denied" (with the admin's note)
--   * mentors can no longer change these fields directly
-- =============================================================================

-- 1. Requests table -------------------------------------------------------------------
create table if not exists public.mentor_change_requests (
  id           uuid primary key default gen_random_uuid(),
  mentor_id    uuid not null references public.profiles(id) on delete cascade,
  kind         text not null check (kind in ('profile', 'subject')),
  changes      jsonb not null,      -- new values
  current      jsonb not null,      -- values at the time of the request
  status       text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'replaced')),
  admin_note   text,
  created_at   timestamptz not null default now(),
  decided_at   timestamptz
);
create index if not exists mentor_change_requests_status_idx on public.mentor_change_requests (status, created_at);

alter table public.mentor_change_requests enable row level security;
drop policy if exists peerup_mcr_select on public.mentor_change_requests;
create policy peerup_mcr_select on public.mentor_change_requests
  for select to authenticated
  using (mentor_id = auth.uid() or public.peerup_is_admin());
-- No insert/update rules: everything goes through the functions below.


-- 2. Outbox: also generic emails (not only lesson proposals) ----------------------------
alter table public.peerup_outbox add column if not exists to_email text;
alter table public.peerup_outbox add column if not exists to_name text;
alter table public.peerup_outbox add column if not exists payload jsonb;

create or replace function public.peerup_queue_email(p_kind text, p_to_email text, p_to_name text, p_payload jsonb)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_id    uuid;
  v_token uuid;
begin
  if p_to_email is null or p_to_email = '' then return; end if;
  insert into public.peerup_outbox (kind, to_email, to_name, payload)
  values (p_kind, p_to_email, p_to_name, p_payload)
  returning id, token into v_id, v_token;
  begin
    perform net.http_post(
      url     := 'https://peerup.mk/api/notify.php',
      body    := jsonb_build_object('id', v_id, 'token', v_token),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  exception when others then
    null;
  end;
end;
$$;
revoke all on function public.peerup_queue_email(text, text, text, jsonb) from public;

-- Same as in lesson-request-emails.sql, plus the generic emails.
create or replace function public.peerup_outbox_take(p_id uuid, p_token uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_box     public.peerup_outbox%rowtype;
  v_req     public.lesson_requests%rowtype;
  v_mentor  public.profiles%rowtype;
  v_student public.profiles%rowtype;
begin
  update public.peerup_outbox
  set sent_at = now()
  where id = p_id and token = p_token and sent_at is null
    and created_at > now() - interval '1 hour'
  returning * into v_box;
  if not found then
    return null;
  end if;

  if v_box.request_id is null then
    return jsonb_build_object(
      'kind', v_box.kind,
      'to_email', v_box.to_email,
      'to_name', coalesce(v_box.to_name, ''),
      'payload', coalesce(v_box.payload, '{}'::jsonb)
    );
  end if;

  select * into v_req from public.lesson_requests where id = v_box.request_id;
  select * into v_mentor from public.profiles where id = v_req.teacher_id;
  select * into v_student from public.profiles where id = v_req.learner_id;

  if v_box.kind = 'lesson_request' then
    return jsonb_build_object(
      'kind', v_box.kind,
      'to_email', v_mentor.email,
      'to_name', coalesce(v_mentor.full_name, ''),
      'other_name', coalesce(v_req.learner_name, v_student.full_name, ''),
      'start_time', v_req.start_time,
      'end_time', v_req.end_time,
      'note', coalesce(v_req.note, '')
    );
  end if;
  return jsonb_build_object(
    'kind', v_box.kind,
    'to_email', v_student.email,
    'to_name', coalesce(v_student.full_name, ''),
    'other_name', coalesce(v_mentor.full_name, ''),
    'start_time', v_req.start_time,
    'end_time', v_req.end_time,
    'note', ''
  );
end;
$$;
revoke all on function public.peerup_outbox_take(uuid, uuid) from public;
grant execute on function public.peerup_outbox_take(uuid, uuid) to anon, authenticated;


-- 3. Lock mentor profile fields (only through approved requests) -----------------------
-- Replaces the guard from lock-profile-roles.sql, adding the mentor fields.
-- Functions that apply approved data set peerup.bypass = 'on' for their own update.
create or replace function public.peerup_guard_profile()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  approved boolean;
begin
  if auth.uid() is null or public.peerup_is_admin()
     or coalesce(current_setting('peerup.bypass', true), '') = 'on' then
    return new;
  end if;

  approved := exists (
    select 1 from public.approved_mentors am
    where lower(am.email) = lower(coalesce(new.email, auth.jwt() ->> 'email', ''))
  );

  if tg_op = 'INSERT' then
    new.email := coalesce(auth.jwt() ->> 'email', new.email);
    if new.role is distinct from 'student' and not (new.role = 'mentor' and approved) then
      new.role := 'student';
    end if;
    new.mentor_since := case when new.role = 'mentor' then now() else null end;
    return new;
  end if;

  new.email := old.email;
  if new.role is distinct from old.role then
    if new.role = 'mentor' and approved then
      new.mentor_since := coalesce(old.mentor_since, now());
    else
      new.role := old.role;
    end if;
  end if;
  if new.role is not distinct from old.role then
    new.mentor_since := old.mentor_since;
  end if;

  -- A mentor's public profile changes only through an approved request.
  if old.role = 'mentor' then
    new.full_name    := old.full_name;
    new.bio          := old.bio;
    new.achievements := old.achievements;
    new.education    := old.education;
  end if;
  return new;
end;
$$;

-- The application -> profile copy (application-to-profile.sql) must still work.
create or replace function public.peerup_fill_mentor_profile(p_email text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_app public.mentor_applications%rowtype;
begin
  select * into v_app
  from public.mentor_applications
  where lower(email) = lower(p_email) and status = 'accepted'
  order by created_at desc
  limit 1;
  if not found then return; end if;

  perform set_config('peerup.bypass', 'on', true);
  update public.profiles
  set achievements = coalesce(nullif(trim(achievements), ''), nullif(trim(v_app.achievements), '')),
      education    = coalesce(nullif(trim(education), ''), nullif(trim(v_app.education_detail), ''))
  where lower(email) = lower(p_email);
  perform set_config('peerup.bypass', 'off', true);
end;
$$;
revoke all on function public.peerup_fill_mentor_profile(text) from public;

-- Level and price also only through requests (admins can still edit directly).
drop policy if exists "Mentors update their own listings" on public.teacher_subjects;
create policy "Mentors update their own listings" on public.teacher_subjects
  for update to authenticated
  using (public.peerup_is_admin())
  with check (public.peerup_is_admin());

drop policy if exists "Mentors manage their own listings" on public.teacher_subjects;
create policy "Mentors manage their own listings" on public.teacher_subjects
  for insert to authenticated
  with check (public.peerup_is_admin());


-- 4. Mentor's current public data (for the "before" side of a request) -----------------
create or replace function public.peerup_mentor_snapshot(p_mentor uuid)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'full_name', p.full_name,
    'bio', p.bio,
    'achievements', p.achievements,
    'education', p.education,
    'level', ts.level,
    'hourly_rate', ts.hourly_rate,
    'subject', s.name
  )
  from public.profiles p
  left join lateral (
    select * from public.teacher_subjects t where t.teacher_id = p.id limit 1
  ) ts on true
  left join public.subjects s on s.id = ts.subject_id
  where p.id = p_mentor;
$$;
revoke all on function public.peerup_mentor_snapshot(uuid) from public;


-- 5. Mentor sends a profile change ---------------------------------------------------------
create or replace function public.submit_profile_change(p_changes jsonb)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_me      public.profiles%rowtype;
  v_current jsonb;
  v_clean   jsonb := '{}'::jsonb;
  v_key     text;
  v_val     jsonb;
  v_id      uuid;
begin
  if v_uid is null then raise exception 'not_logged_in'; end if;
  select * into v_me from public.profiles where id = v_uid;
  if v_me.role is distinct from 'mentor' then raise exception 'not_a_mentor'; end if;

  v_current := public.peerup_mentor_snapshot(v_uid);

  for v_key, v_val in select * from jsonb_each(coalesce(p_changes, '{}'::jsonb)) loop
    if v_key not in ('full_name', 'bio', 'achievements', 'education', 'level', 'hourly_rate') then
      continue;
    end if;
    -- Normalise empty strings to null.
    if jsonb_typeof(v_val) = 'string' and trim(v_val #>> '{}') = '' then
      v_val := 'null'::jsonb;
    elsif jsonb_typeof(v_val) = 'string' then
      v_val := to_jsonb(trim(v_val #>> '{}'));
    end if;
    -- Checks.
    if v_key = 'full_name' and (v_val = 'null'::jsonb or char_length(v_val #>> '{}') not between 2 and 60) then
      raise exception 'bad_name';
    end if;
    if v_key = 'bio' and char_length(coalesce(v_val #>> '{}', '')) > 500 then raise exception 'too_long'; end if;
    if v_key = 'achievements' and char_length(coalesce(v_val #>> '{}', '')) > 800 then raise exception 'too_long'; end if;
    if v_key = 'education' and char_length(coalesce(v_val #>> '{}', '')) > 300 then raise exception 'too_long'; end if;
    if v_key = 'level' and (v_val #>> '{}') not in ('Beginner', 'Intermediate', 'Advanced') then raise exception 'bad_level'; end if;
    if v_key = 'hourly_rate' and v_val <> 'null'::jsonb then
      if jsonb_typeof(v_val) = 'string' then v_val := to_jsonb((v_val #>> '{}')::numeric); end if;
      if (v_val #>> '{}')::numeric < 0 or (v_val #>> '{}')::numeric > 10000 then raise exception 'bad_price'; end if;
      v_val := to_jsonb(round((v_val #>> '{}')::numeric));
    end if;
    -- Only real changes.
    if (v_current -> v_key) is distinct from v_val
       and not ((v_current -> v_key) = 'null'::jsonb and v_val = 'null'::jsonb)
       and not ((v_current -> v_key) is null and v_val = 'null'::jsonb) then
      v_clean := v_clean || jsonb_build_object(v_key, v_val);
    end if;
  end loop;

  if v_clean = '{}'::jsonb then raise exception 'no_changes'; end if;

  -- A newer request replaces an older pending one.
  update public.mentor_change_requests
  set status = 'replaced', decided_at = now()
  where mentor_id = v_uid and kind = 'profile' and status = 'pending';

  insert into public.mentor_change_requests (mentor_id, kind, changes, current)
  values (v_uid, 'profile', v_clean, v_current)
  returning id into v_id;

  perform public.peerup_queue_email('mentor_request_received', v_me.email, v_me.full_name,
    jsonb_build_object('request_kind', 'profile', 'changes', v_clean, 'current', v_current, 'mentor_email', v_me.email));
  return v_id;
end;
$$;
revoke all on function public.submit_profile_change(jsonb) from public;
grant execute on function public.submit_profile_change(jsonb) to authenticated;


-- 6. Mentor asks to add / change a subject ---------------------------------------------
create or replace function public.submit_subject_request(p_type text, p_subject text, p_note text default null)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_me      public.profiles%rowtype;
  v_current jsonb;
  v_changes jsonb;
  v_id      uuid;
begin
  if v_uid is null then raise exception 'not_logged_in'; end if;
  select * into v_me from public.profiles where id = v_uid;
  if v_me.role is distinct from 'mentor' then raise exception 'not_a_mentor'; end if;
  if p_type not in ('add', 'change') then raise exception 'bad_request'; end if;
  if coalesce(trim(p_subject), '') = '' or char_length(p_subject) > 60 then raise exception 'bad_request'; end if;
  if (select count(*) from public.mentor_change_requests
      where mentor_id = v_uid and kind = 'subject' and status = 'pending') >= 2 then
    raise exception 'too_many_requests';
  end if;

  v_current := public.peerup_mentor_snapshot(v_uid);
  v_changes := jsonb_build_object('type', p_type, 'subject', trim(p_subject), 'note', nullif(trim(coalesce(p_note, '')), ''));

  insert into public.mentor_change_requests (mentor_id, kind, changes, current)
  values (v_uid, 'subject', v_changes, v_current)
  returning id into v_id;

  perform public.peerup_queue_email('mentor_request_received', v_me.email, v_me.full_name,
    jsonb_build_object('request_kind', 'subject', 'changes', v_changes, 'current', v_current, 'mentor_email', v_me.email));
  return v_id;
end;
$$;
revoke all on function public.submit_subject_request(text, text, text) from public;
grant execute on function public.submit_subject_request(text, text, text) to authenticated;


-- 7. Admin approves or denies -----------------------------------------------------------
create or replace function public.decide_mentor_request(p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_req     public.mentor_change_requests%rowtype;
  v_mentor  public.profiles%rowtype;
  v_ch      jsonb;
  v_subject uuid;
  v_ts      public.teacher_subjects%rowtype;
begin
  if not public.peerup_is_admin() then raise exception 'not_admin'; end if;

  select * into v_req from public.mentor_change_requests where id = p_id for update;
  if not found then raise exception 'request_not_found'; end if;
  if v_req.status <> 'pending' then raise exception 'already_answered'; end if;
  select * into v_mentor from public.profiles where id = v_req.mentor_id;
  v_ch := v_req.changes;

  if p_approve and v_req.kind = 'profile' then
    perform set_config('peerup.bypass', 'on', true);
    update public.profiles set
      full_name    = case when v_ch ? 'full_name' then v_ch ->> 'full_name' else full_name end,
      bio          = case when v_ch ? 'bio' then v_ch ->> 'bio' else bio end,
      achievements = case when v_ch ? 'achievements' then v_ch ->> 'achievements' else achievements end,
      education    = case when v_ch ? 'education' then v_ch ->> 'education' else education end
    where id = v_req.mentor_id;
    perform set_config('peerup.bypass', 'off', true);

    if v_ch ? 'level' or v_ch ? 'hourly_rate' then
      update public.teacher_subjects set
        level       = case when v_ch ? 'level' then v_ch ->> 'level' else level end,
        hourly_rate = case when v_ch ? 'hourly_rate' then (v_ch ->> 'hourly_rate')::numeric else hourly_rate end
      where teacher_id = v_req.mentor_id;
      if not found then
        -- No listing yet: create it for the mentor's approved subject.
        select s.id into v_subject
        from public.approved_mentors am
        join public.subjects s on lower(s.name) = lower(trim(am.subject))
        where lower(am.email) = lower(v_mentor.email)
        limit 1;
        if v_subject is not null then
          insert into public.teacher_subjects (teacher_id, subject_id, level, hourly_rate)
          values (v_req.mentor_id, v_subject, coalesce(v_ch ->> 'level', 'Beginner'),
                  (v_ch ->> 'hourly_rate')::numeric);
        end if;
      end if;
    end if;
  end if;

  if p_approve and v_req.kind = 'subject' then
    select id into v_subject from public.subjects where lower(name) = lower(v_ch ->> 'subject') limit 1;
    if v_subject is null then
      insert into public.subjects (name) values (v_ch ->> 'subject') returning id into v_subject;
    end if;
    select * into v_ts from public.teacher_subjects where teacher_id = v_req.mentor_id limit 1;

    if (v_ch ->> 'type') = 'change' and found then
      update public.teacher_subjects set subject_id = v_subject where id = v_ts.id;
      update public.approved_mentors set subject = v_ch ->> 'subject' where lower(email) = lower(v_mentor.email);
    elsif not exists (select 1 from public.teacher_subjects where teacher_id = v_req.mentor_id and subject_id = v_subject) then
      insert into public.teacher_subjects (teacher_id, subject_id, level, hourly_rate)
      values (v_req.mentor_id, v_subject, coalesce(v_ts.level, 'Beginner'), v_ts.hourly_rate);
    end if;
  end if;

  update public.mentor_change_requests
  set status = case when p_approve then 'approved' else 'denied' end,
      admin_note = nullif(trim(coalesce(p_note, '')), ''),
      decided_at = now()
  where id = p_id;

  perform public.peerup_queue_email(
    case when p_approve then 'mentor_request_approved' else 'mentor_request_denied' end,
    v_mentor.email, v_mentor.full_name,
    jsonb_build_object('request_kind', v_req.kind, 'changes', v_req.changes, 'current', v_req.current,
                       'admin_note', nullif(trim(coalesce(p_note, '')), '')));
end;
$$;
revoke all on function public.decide_mentor_request(uuid, boolean, text) from public;
grant execute on function public.decide_mentor_request(uuid, boolean, text) to authenticated;


-- 8. For the admin panel: pending requests with the mentor's name and email -------------
create or replace function public.admin_mentor_requests()
returns table (
  id uuid, mentor_id uuid, mentor_name text, mentor_email text,
  kind text, changes jsonb, current jsonb, created_at timestamptz
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.peerup_is_admin() then raise exception 'not_admin'; end if;
  return query
    select r.id, r.mentor_id, p.full_name, p.email, r.kind, r.changes, r.current, r.created_at
    from public.mentor_change_requests r
    join public.profiles p on p.id = r.mentor_id
    where r.status = 'pending'
    order by r.created_at;
end;
$$;
revoke all on function public.admin_mentor_requests() from public;
grant execute on function public.admin_mentor_requests() to authenticated;


-- Check ------------------------------------------------------------------------------
select count(*) as pending_requests from public.mentor_change_requests where status = 'pending';
