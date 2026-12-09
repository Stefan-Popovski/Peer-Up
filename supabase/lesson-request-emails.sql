-- =============================================================================
-- PeerUp: emails for proposed lesson times
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once. Run AFTER lesson-requests.sql.
--
--   * a student proposes a time  -> the mentor gets an email
--   * the mentor declines it     -> the student gets an email
--     (accepting already sends the "lesson confirmed" email with the Meet link)
--
-- How: the database calls https://peerup.mk/api/notify.php with only an id and
-- a one-time random token. The PHP file then asks the database (with that
-- token) what to send and to whom. Emails never pass through the browser, and
-- nobody can use notify.php to send mail to addresses of their choosing.
-- =============================================================================

create extension if not exists pg_net with schema extensions;

-- Emails waiting to be sent. RLS on and no rules = unreadable through the API.
create table if not exists public.peerup_outbox (
  id          uuid primary key default gen_random_uuid(),
  token       uuid not null default gen_random_uuid(),
  kind        text not null,
  request_id  uuid references public.lesson_requests(id) on delete cascade,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
alter table public.peerup_outbox enable row level security;


-- Trigger: queue the email and ping the website --------------------------------------
create or replace function public.peerup_queue_request_email()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_kind  text;
  v_id    uuid;
  v_token uuid;
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    v_kind := 'lesson_request';
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'declined' then
    v_kind := 'lesson_declined';
  else
    return new;
  end if;

  insert into public.peerup_outbox (kind, request_id)
  values (v_kind, new.id)
  returning id, token into v_id, v_token;

  -- Never let an email problem block the proposal itself.
  begin
    perform net.http_post(
      url     := 'https://peerup.mk/api/notify.php',
      body    := jsonb_build_object('id', v_id, 'token', v_token),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  exception when others then
    null;
  end;
  return new;
end;
$$;

drop trigger if exists peerup_queue_request_email on public.lesson_requests;
create trigger peerup_queue_request_email
  after insert or update of status on public.lesson_requests
  for each row execute function public.peerup_queue_request_email();


-- Called by notify.php: returns what to send, once, if the token is right -----------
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
  else
    return jsonb_build_object(
      'kind', v_box.kind,
      'to_email', v_student.email,
      'to_name', coalesce(v_student.full_name, ''),
      'other_name', coalesce(v_mentor.full_name, ''),
      'start_time', v_req.start_time,
      'end_time', v_req.end_time,
      'note', ''
    );
  end if;
end;
$$;
revoke all on function public.peerup_outbox_take(uuid, uuid) from public;
grant execute on function public.peerup_outbox_take(uuid, uuid) to anon, authenticated;


-- Check ------------------------------------------------------------------------------
select extname from pg_extension where extname = 'pg_net';
