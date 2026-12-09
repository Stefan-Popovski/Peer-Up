-- =============================================================================
-- PeerUp: stop users from editing other people's profiles or their own role
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once. Run AFTER fix-profile-privacy.sql.
--
-- Problem: the old rule "Allow admins or system to update user profiles" lets
-- ANY user update ANY profile (true / true). And even "update own profile"
-- lets a student change their own role to 'mentor'.
--
-- After:
--   * a user can only update their own profile; admins can update all
--     (rules from fix-profile-privacy.sql)
--   * role, email and mentor_since can't be changed by the user themself,
--     except: becoming 'mentor' when their email is in approved_mentors
--     (that's what the login does after the admin accepts an application)
--   * admins and the SQL editor / server can still change anything
-- =============================================================================

-- 1. Remove the open rules (the peerup_* rules already cover the same needs).
drop policy if exists "Allow admins or system to update user profiles" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;


-- 2. Guard the sensitive columns.
create or replace function public.peerup_guard_profile()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  approved boolean;
begin
  -- SQL editor, server keys and admins: no limits.
  if auth.uid() is null or public.peerup_is_admin() then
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

  -- UPDATE by the user themself.
  new.email := old.email;
  if new.role is distinct from old.role then
    if new.role = 'mentor' and approved then
      new.mentor_since := coalesce(old.mentor_since, now());
    else
      new.role := old.role;  -- quietly keep the old role
    end if;
  end if;
  if new.role is not distinct from old.role then
    new.mentor_since := old.mentor_since;
  end if;
  return new;
end;
$$;

drop trigger if exists peerup_guard_profile on public.profiles;
create trigger peerup_guard_profile
  before insert or update on public.profiles
  for each row execute function public.peerup_guard_profile();


-- 3. Check: only the peerup_* update rules should be left.
select policyname, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'profiles' and cmd = 'UPDATE';
