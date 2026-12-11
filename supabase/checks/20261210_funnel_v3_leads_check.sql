-- Proves 20261210150000_funnel_v3_leads.sql on the real schema. Everything is rolled back. Run only on the owner's word
-- (SQL editor), after the migration. The claims run at a pretend "now" of 2000-01-01 02:00 UTC and every test time is
-- set around it, so they can reach only this file's rows, never a live lead or a live trial.
begin;

insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at, email_confirmed_at)
values
  ('00000000-0000-4000-8000-00000000f301', 'authenticated', 'authenticated', null, true, now(), now(), null),
  ('00000000-0000-4000-8000-00000000f302', 'authenticated', 'authenticated', null, true, now(), now(), null),
  ('00000000-0000-4000-8000-00000000f303', 'authenticated', 'authenticated', 'kept@example.com', false, now(), now(), now()),
  ('00000000-0000-4000-8000-00000000f304', 'authenticated', 'authenticated', 'gone@example.com', false, now(), now(), now()),
  ('00000000-0000-4000-8000-00000000f305', 'authenticated', 'authenticated', 'leaving@example.com', false, now(), now(), now()),
  ('00000000-0000-4000-8000-00000000f306', 'authenticated', 'authenticated', null, true, now(), now(), null),
  ('00000000-0000-4000-8000-00000000f307', 'authenticated', 'authenticated', null, true, now(), now(), null),
  ('00000000-0000-4000-8000-00000000f308', 'authenticated', 'authenticated', null, true, now(), now(), null),
  ('00000000-0000-4000-8000-00000000f309', 'authenticated', 'authenticated', null, true, now(), now(), null),
  ('00000000-0000-4000-8000-00000000f310', 'authenticated', 'authenticated', null, true, now(), now(), null),
  ('00000000-0000-4000-8000-00000000f311', 'authenticated', 'authenticated', 'f311-own@example.com', false, now(), now(), now()),
  ('00000000-0000-4000-8000-00000000f312', 'authenticated', 'authenticated', null, true, now(), now(), null);

-- f301: email given 2 h before "now" (due). f302: 10 min before (not yet due). f303: due by time, but on a paid plan.
-- f306: email given 5 days before "now" (older than the 72 h window: never mailed).
-- The address, not the user (final review): f307 unsubscribed, and f308 (another anonymous session, the same address in
-- other letters' case) is due by time; f309 was already mailed, and f310 (the same address) is due by time; f312 is
-- due by time, but its address pays on another account (f311's Whop buyer email, below). Every address is this
-- file's own, so the address rules can match no live lead and no live payer.
insert into public.funnel_leads (user_id, goal, platform, handle, email, email_at, unsubscribed_at, abandoned_mail_at)
values
  ('00000000-0000-4000-8000-00000000f301', 'grow', 'tiktok', 'sierra', 'a@example.com', '2000-01-01 00:00:00+00', null, null),
  ('00000000-0000-4000-8000-00000000f302', 'sell', 'instagram', 'bo', 'b@example.com', '2000-01-01 01:50:00+00', null, null),
  ('00000000-0000-4000-8000-00000000f303', 'grow', 'tiktok', 'kept', 'lead@example.com', '2000-01-01 00:00:00+00', null, null),
  ('00000000-0000-4000-8000-00000000f306', 'grow', 'tiktok', 'old', 'old@example.com', '1999-12-27 02:00:00+00', null, null),
  ('00000000-0000-4000-8000-00000000f307', 'grow', 'tiktok', 'out1', 'f307-out@example.com', '2000-01-01 00:00:00+00', '2000-01-01 00:10:00+00', null),
  ('00000000-0000-4000-8000-00000000f308', 'grow', 'tiktok', 'out2', 'F307-Out@Example.com', '2000-01-01 00:00:00+00', null, null),
  ('00000000-0000-4000-8000-00000000f309', 'sell', 'tiktok', 'mailed1', 'f309-mailed@example.com', '1999-12-31 23:00:00+00', null, '2000-01-01 00:30:00+00'),
  ('00000000-0000-4000-8000-00000000f310', 'sell', 'tiktok', 'mailed2', 'f309-mailed@example.com', '2000-01-01 00:00:00+00', null, null),
  ('00000000-0000-4000-8000-00000000f312', 'grow', 'instagram', 'paid2', 'f311-paid@example.com', '2000-01-01 00:00:00+00', null, null);

-- f303's $1 trial: started 50 h before "now", ends 22 h after it. f304: the same window, but the membership went
-- invalid (the webhook's went_invalid: tier 'free', status 'cancelled', the window left as it was). f305: the same
-- window, still active on starter, but cancelled at period end (the membership stays valid until the trial ends).
-- f311: pays on its own account (starter, no trial window, so never a reminder), bought with the address f312 gave.
insert into public.user_subscriptions (user_id, virtuna_tier, status, is_trial, trial_started_at, trial_ends_at, cancel_at_period_end, whop_email)
values
  ('00000000-0000-4000-8000-00000000f303', 'starter', 'active', true, '1999-12-31 00:00:00+00', '2000-01-02 00:00:00+00', false, null),
  ('00000000-0000-4000-8000-00000000f304', 'free', 'cancelled', true, '1999-12-31 00:00:00+00', '2000-01-02 00:00:00+00', false, null),
  ('00000000-0000-4000-8000-00000000f305', 'starter', 'active', true, '1999-12-31 00:00:00+00', '2000-01-02 00:00:00+00', true, null),
  ('00000000-0000-4000-8000-00000000f311', 'starter', 'active', false, null, null, false, 'F311-Paid@Example.com');

do $$
declare
  n int;
  claimed uuid;
  mail text;
begin
  select count(*), min(user_id::text)::uuid into n, claimed
    from public.claim_abandoned_mails('2000-01-01 01:00:00+00', 10);
  assert n = 1, 'only the lead whose email is over an hour old is due';
  assert claimed = '00000000-0000-4000-8000-00000000f301', 'the paying lead is never mailed';
  assert (select abandoned_mail_at from public.funnel_leads where user_id = '00000000-0000-4000-8000-00000000f301')
    is not null, 'the claimed row is stamped';
  select count(*) into n from public.claim_abandoned_mails('2000-01-01 01:00:00+00', 10);
  assert n = 0, 'a claimed row is never claimed twice';
  select count(*) into n from public.funnel_leads
   where user_id = '00000000-0000-4000-8000-00000000f306' and abandoned_mail_at is not null;
  assert n = 0, 'a lead whose email is older than the 72 h window is never claimed';
  assert (select abandoned_mail_at from public.funnel_leads where user_id = '00000000-0000-4000-8000-00000000f308')
    is null, 'a second user with an unsubscribed address is never claimed';
  assert (select abandoned_mail_at from public.funnel_leads where user_id = '00000000-0000-4000-8000-00000000f310')
    is null, 'a second user with an already-mailed address is never claimed';
  assert (select abandoned_mail_at from public.funnel_leads where user_id = '00000000-0000-4000-8000-00000000f312')
    is null, 'an address that pays on another account is never claimed';

  select count(*), min(user_id::text)::uuid, min(email) into n, claimed, mail
    from public.claim_trial_reminders('2000-01-01 02:00:00+00', 10);
  assert n = 1, 'only the live trial is due';
  assert claimed = '00000000-0000-4000-8000-00000000f303', 'a cancelled trial is never claimed';
  assert (select trial_reminder_sent_at from public.user_subscriptions where user_id = '00000000-0000-4000-8000-00000000f304')
    is null, 'the cancelled trial is not stamped';
  assert (select trial_reminder_sent_at from public.user_subscriptions where user_id = '00000000-0000-4000-8000-00000000f305')
    is null, 'a trial cancelled at period end is never claimed';
  assert mail = 'kept@example.com', 'the confirmed account email first';
  select count(*) into n from public.claim_trial_reminders('2000-01-01 02:00:00+00', 10);
  assert n = 0, 'a reminder is claimed once';
end $$;

-- Only the server claims mails or writes leads.
do $$
begin
  assert not has_function_privilege('anon', 'public.claim_abandoned_mails(timestamptz,int)', 'execute'), 'anon cannot claim mails';
  assert not has_function_privilege('authenticated', 'public.claim_abandoned_mails(timestamptz,int)', 'execute'), 'authenticated cannot claim mails';
  assert has_function_privilege('service_role', 'public.claim_abandoned_mails(timestamptz,int)', 'execute'), 'service_role can claim mails';
  assert not has_function_privilege('anon', 'public.claim_trial_reminders(timestamptz,int)', 'execute'), 'anon cannot claim reminders';
  assert not has_function_privilege('authenticated', 'public.claim_trial_reminders(timestamptz,int)', 'execute'), 'authenticated cannot claim reminders';
  assert has_function_privilege('service_role', 'public.claim_trial_reminders(timestamptz,int)', 'execute'), 'service_role can claim reminders';
  assert not has_table_privilege('anon', 'public.funnel_leads', 'insert, update, delete, truncate'), 'anon cannot write leads';
  assert not has_table_privilege('authenticated', 'public.funnel_leads', 'insert, update, delete, truncate'), 'authenticated cannot write leads';
end $$;

-- RLS: an anonymous user reads only their own row and cannot write.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000f301","role":"authenticated","is_anonymous":true}', true);

do $$
declare n int;
begin
  select count(*) into n from public.funnel_leads;
  assert n = 1, 'one own row visible';
  begin
    update public.funnel_leads set paid_at = now();
    assert false, 'authenticated must not update';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
rollback;
