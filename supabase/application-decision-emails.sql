-- =============================================================================
-- PeerUp: email the applicant when their mentor application is decided
-- Run once in Supabase -> SQL Editor -> New query -> paste all -> Run.
-- Safe to run more than once. Run AFTER mentor-change-requests.sql
-- (it uses peerup_queue_email from there).
--
--   accepted -> "Одобрени сте како ментор! Најавете се со истиот е-маил…"
--   denied   -> "За жал, не сте одбрани… можете да закажете час кај нашите ментори"
-- The email is sent by https://peerup.mk/api/notify.php.
-- =============================================================================

create or replace function public.peerup_on_application_decided()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if old.status = 'pending' and new.status in ('accepted', 'denied') then
    perform public.peerup_queue_email(
      case when new.status = 'accepted' then 'application_accepted' else 'application_denied' end,
      new.email,
      new.full_name,
      jsonb_build_object(
        'subjects', coalesce(new.subject, ''),
        'has_account', exists (select 1 from public.profiles p where lower(p.email) = lower(new.email))
      )
    );
  end if;
  return new;
end;
$$;

drop trigger if exists peerup_on_application_decided on public.mentor_applications;
create trigger peerup_on_application_decided
  after update of status on public.mentor_applications
  for each row execute function public.peerup_on_application_decided();


-- Check
select tgname from pg_trigger where tgname = 'peerup_on_application_decided';
