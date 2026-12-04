-- =============================================================================
-- PeerUp: remove the test mentors ("Filip Kalkashliev" and "filip the5")
-- from the public mentor list.
--
-- Run in Supabase -> SQL Editor -> New query.
-- Their ACCOUNTS are NOT deleted (they can still log in) - they just stop
-- being mentors and disappear from the home page and Mentors page.
-- =============================================================================

-- STEP 1 (optional): see exactly what will be changed. Run only this part first
-- if you want to check.
select p.id, p.full_name, p.role,
       (select count(*) from public.teacher_subjects ts where ts.teacher_id = p.id) as listings,
       exists (select 1 from public.approved_mentors am where lower(am.email) = lower(p.email)) as approved
from public.profiles p
where p.full_name in ('Filip Kalkashliev', 'filip the5');


-- STEP 2: remove them as mentors. All-or-nothing: if any line fails,
-- nothing is changed.
begin;

-- Their subject/price listings (the cards on the Mentors page)
delete from public.teacher_subjects
where teacher_id in (
  select id from public.profiles where full_name in ('Filip Kalkashliev', 'filip the5')
);

-- Their "approved mentor" entry (the cards on the home page)
delete from public.approved_mentors
where lower(email) in (
  select lower(email) from public.profiles where full_name in ('Filip Kalkashliev', 'filip the5')
);

-- Make them normal students, so they don't show up as mentors any more
update public.profiles
set role = 'student'
where full_name in ('Filip Kalkashliev', 'filip the5')
  and role = 'mentor';

commit;


-- STEP 3: check. Both should now show role = studsent, listings = 0, approved = false.
select p.full_name, p.role,
       (select count(*) from public.teacher_subjects ts where ts.teacher_id = p.id) as listings,
       exists (select 1 from public.approved_mentors am where lower(am.email) = lower(p.email)) as approved
from public.profiles p
where p.full_name in ('Filip Kalkashliev', 'filip the5');
