-- =============================================================================
-- PeerUp: what a mentor wrote in their application appears on their profile
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once. Run AFTER mentor-profile-reviews.sql.
--
--   * mentor_applications now also saves "achievements" (competitions, awards,
--     experience), "motivation" and "birth_date" (before, they were only emailed)
--   * when an application is accepted, or the person becomes a mentor later,
--     their profile's "Награди и достигнувања" and "Образование" are filled in
--     from the application (only if still empty: the mentor's own edits win)
--   * existing mentors are filled in now from their accepted application
-- =============================================================================

alter table public.mentor_applications add column if not exists achievements text;
alter table public.mentor_applications add column if not exists motivation text;
alter table public.mentor_applications add column if not exists birth_date text;


-- Copy application -> profile (only empty fields) -----------------------------------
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

  update public.profiles
  set achievements = coalesce(nullif(trim(achievements), ''), nullif(trim(v_app.achievements), '')),
      education    = coalesce(nullif(trim(education), ''), nullif(trim(v_app.education_detail), ''))
  where lower(email) = lower(p_email);
end;
$$;
revoke all on function public.peerup_fill_mentor_profile(text) from public;


-- When the admin accepts an application.
create or replace function public.peerup_on_application_accepted()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    perform public.peerup_fill_mentor_profile(new.email);
  end if;
  return new;
end;
$$;

drop trigger if exists peerup_on_application_accepted on public.mentor_applications;
create trigger peerup_on_application_accepted
  after update of status on public.mentor_applications
  for each row execute function public.peerup_on_application_accepted();


-- When someone becomes a mentor (or signs up after being accepted).
create or replace function public.peerup_on_became_mentor()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.role = 'mentor' and (tg_op = 'INSERT' or old.role is distinct from 'mentor') then
    perform public.peerup_fill_mentor_profile(new.email);
  end if;
  return new;
end;
$$;

drop trigger if exists peerup_on_became_mentor on public.profiles;
create trigger peerup_on_became_mentor
  after insert or update of role on public.profiles
  for each row execute function public.peerup_on_became_mentor();


-- Fill in existing mentors now ---------------------------------------------------------
select public.peerup_fill_mentor_profile(email)
from public.profiles
where role = 'mentor' and email is not null;

select full_name,
       left(coalesce(achievements, '–'), 60) as achievements,
       left(coalesce(education, '–'), 60) as education
from public.profiles
where role = 'mentor';
