-- =============================================================================
-- PeerUp: "Корисници" tab in the admin panel
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once. Run AFTER mentor-change-requests.sql.
--
--   admin_users()                 every user with role, subject, lessons, last login
--   admin_update_user(id, json)   admin edits a user's profile (applies at once)
--   remove_admin(email)           remove an administrator (not yourself, never the last)
--   mentors can't be administrators (checked when an admin is added)
-- All: admins only.
-- =============================================================================

create or replace function public.admin_users()
returns table (
  id uuid, email text, full_name text, role text, avatar_url text,
  bio text, achievements text, education text, mentor_since timestamptz,
  joined_at timestamptz, last_sign_in timestamptz,
  is_admin boolean, approved_subject text, level text, hourly_rate numeric,
  lessons_count bigint
)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.peerup_is_admin() then raise exception 'not_admin'; end if;
  return query
    select p.id, p.email, p.full_name, p.role, p.avatar_url,
           p.bio, p.achievements, p.education, p.mentor_since,
           u.created_at, u.last_sign_in_at,
           exists (select 1 from public.admin_emails ae where lower(ae.email) = lower(p.email)),
           (select am.subject from public.approved_mentors am where lower(am.email) = lower(p.email) limit 1),
           ts.level, ts.hourly_rate,
           (select count(*) from public.sessions s
             where (s.teacher_id = p.id or s.learner_id = p.id) and s.status = 'confirmed')
    from public.profiles p
    left join auth.users u on u.id = p.id
    left join lateral (
      select t.level, t.hourly_rate from public.teacher_subjects t where t.teacher_id = p.id limit 1
    ) ts on true
    order by u.created_at desc nulls last;
end;
$$;
revoke all on function public.admin_users() from public;
grant execute on function public.admin_users() to authenticated;


create or replace function public.admin_update_user(p_user uuid, p_changes jsonb)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_ch jsonb := coalesce(p_changes, '{}'::jsonb);
  v_name text;
begin
  if not public.peerup_is_admin() then raise exception 'not_admin'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'user_not_found'; end if;

  if v_ch ? 'full_name' then
    v_name := trim(regexp_replace(coalesce(v_ch ->> 'full_name', ''), '\s+', ' ', 'g'));
    if char_length(v_name) not between 2 and 60 then raise exception 'bad_name'; end if;
  end if;
  if char_length(coalesce(v_ch ->> 'bio', '')) > 500
     or char_length(coalesce(v_ch ->> 'achievements', '')) > 800
     or char_length(coalesce(v_ch ->> 'education', '')) > 300 then
    raise exception 'too_long';
  end if;
  if v_ch ? 'level' and (v_ch ->> 'level') not in ('Beginner', 'Intermediate', 'Advanced') then
    raise exception 'bad_level';
  end if;
  if nullif(v_ch ->> 'hourly_rate', '') is not null
     and ((v_ch ->> 'hourly_rate')::numeric < 0 or (v_ch ->> 'hourly_rate')::numeric > 10000) then
    raise exception 'bad_price';
  end if;

  update public.profiles set
    full_name    = case when v_ch ? 'full_name' then v_name else full_name end,
    bio          = case when v_ch ? 'bio' then nullif(trim(v_ch ->> 'bio'), '') else bio end,
    achievements = case when v_ch ? 'achievements' then nullif(trim(v_ch ->> 'achievements'), '') else achievements end,
    education    = case when v_ch ? 'education' then nullif(trim(v_ch ->> 'education'), '') else education end
  where id = p_user;

  if v_ch ? 'level' or v_ch ? 'hourly_rate' then
    update public.teacher_subjects set
      level       = case when v_ch ? 'level' then v_ch ->> 'level' else level end,
      hourly_rate = case when v_ch ? 'hourly_rate' then round(nullif(v_ch ->> 'hourly_rate', '')::numeric) else hourly_rate end
    where teacher_id = p_user;
  end if;

  -- Anything this mentor had waiting is now out of date.
  update public.mentor_change_requests
  set status = 'replaced', decided_at = now()
  where mentor_id = p_user and kind = 'profile' and status = 'pending';
end;
$$;
revoke all on function public.admin_update_user(uuid, jsonb) from public;
grant execute on function public.admin_update_user(uuid, jsonb) to authenticated;


create or replace function public.remove_admin(p_email text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.peerup_is_admin() then raise exception 'not_admin'; end if;
  if lower(p_email) = lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception 'cannot_remove_self'; end if;
  if (select count(*) from public.admin_emails) <= 1 then raise exception 'last_admin'; end if;
  delete from public.admin_emails where lower(email) = lower(p_email);
end;
$$;
revoke all on function public.remove_admin(text) from public;
grant execute on function public.remove_admin(text) to authenticated;


-- Mentors can't be administrators --------------------------------------------------------
create or replace function public.peerup_guard_admin_email()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  new.email := lower(trim(new.email));
  if exists (select 1 from public.profiles where lower(email) = new.email and role = 'mentor')
     or exists (select 1 from public.approved_mentors where lower(email) = new.email) then
    raise exception 'mentor_cannot_be_admin';
  end if;
  return new;
end;
$$;

drop trigger if exists peerup_guard_admin_email on public.admin_emails;
create trigger peerup_guard_admin_email
  before insert or update of email on public.admin_emails
  for each row execute function public.peerup_guard_admin_email();


-- Check
select count(*) as users, count(*) filter (where role = 'mentor') as mentors from public.profiles;
