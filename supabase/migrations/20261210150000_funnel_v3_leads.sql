-- Funnel v3 (spec docs/superpowers/specs/2026-12-10-funnel-v3-checkout-design.md): the answers and the email the
-- browser alone held before, so the server can build after payment (part 2) and send the two mails.

create table if not exists public.funnel_leads (
  user_id uuid primary key references auth.users (id) on delete cascade,
  goal text check (goal in ('grow', 'sell')),
  platform text check (platform in ('tiktok', 'instagram')),
  handle text check (handle ~ '^[a-z0-9._]{1,50}$'),
  no_account boolean not null default false,
  email text check (email is null or (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  email_at timestamptz,
  funnel_session_id uuid,
  paid_at timestamptz,
  abandoned_mail_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.funnel_leads enable row level security;
drop policy if exists "funnel_leads: own row" on public.funnel_leads;
create policy "funnel_leads: own row" on public.funnel_leads for select to authenticated using (user_id = (select auth.uid()));
-- No insert/update/delete policy: only the server (service role) writes.
revoke insert, update, delete, truncate on public.funnel_leads from anon, authenticated;

create index if not exists funnel_leads_abandoned_due_idx on public.funnel_leads (email_at)
  where email is not null and paid_at is null and abandoned_mail_at is null and unsubscribed_at is null;
-- One mail per address, and an opt-out per address: the claim looks up the other leads with the same address.
create index if not exists funnel_leads_email_lower_idx on public.funnel_leads (lower(email));

alter table public.user_subscriptions add column if not exists trial_reminder_sent_at timestamptz;

-- The abandoned-checkout mail: picks the due rows and stamps them in one statement, so two cron runs never take the
-- same row. Paying rule = payingRow (src/lib/billing/free-build.ts). Only leads whose email is between 1 h and 73 h old
-- (p_before is now - 1 h; the window reaches 72 h further back): the first run after the mail key is set must not mail
-- weeks-old leads, and a row that never delivers ages out instead of retrying at the head of the queue for ever.
-- The opt-out and the one mail are the address's, not the user's: a lead is never claimed when another lead with the
-- same address unsubscribed or was already mailed (the same person on a second anonymous session), or when the
-- address pays on another account (its Whop buyer email, `whop_email`, on a paying row).
create or replace function public.claim_abandoned_mails(p_before timestamptz, p_limit int)
returns setof public.funnel_leads
language sql
security definer
set search_path = public
as $$
  update public.funnel_leads l
     set abandoned_mail_at = now()
   where l.user_id in (
     select f.user_id
       from public.funnel_leads f
      where f.email is not null
        and f.email_at <= p_before
        and f.email_at > p_before - interval '72 hours'
        and f.paid_at is null
        and f.abandoned_mail_at is null
        and f.unsubscribed_at is null
        and not exists (
          select 1 from public.user_subscriptions s
           where s.user_id = f.user_id
             and (s.virtuna_tier in ('starter', 'pro', 'studio')
                  or (s.trial_started_at <= now() and s.trial_ends_at > now()))
        )
        and not exists (
          select 1 from public.funnel_leads o
           where lower(o.email) = lower(f.email)
             and o.user_id <> f.user_id
             and (o.unsubscribed_at is not null or o.abandoned_mail_at is not null)
        )
        and not exists (
          select 1 from public.user_subscriptions p
           where lower(p.whop_email) = lower(f.email)
             and (p.virtuna_tier in ('starter', 'pro', 'studio')
                  or (p.trial_started_at <= now() and p.trial_ends_at > now()))
        )
      order by f.email_at
      limit p_limit
      for update skip locked
   )
  returning l.*;
$$;

-- The trial reminder (every $1 trial): due within 24 h, the plan still trialing and not cancelled (went_invalid sets
-- tier 'free' + status 'cancelled'; a cancel at period end keeps the row active until then, so cancel_at_period_end
-- counts too: GET /api/settings/plan-state catches it up from Whop; the webhook only resets it to false on a new
-- membership, the daily sync never writes it), not sent. The address: the confirmed account email, else the funnel's, else Whop's buyer email.
create or replace function public.claim_trial_reminders(p_now timestamptz, p_limit int)
returns table (user_id uuid, trial_ends_at timestamptz, virtuna_tier text, email text)
language sql
security definer
set search_path = public
as $$
  with due as (
    select s.user_id
      from public.user_subscriptions s
     where s.trial_ends_at > p_now
       and s.trial_ends_at <= p_now + interval '24 hours'
       and s.trial_started_at <= p_now
       and s.status = 'active'
       and s.virtuna_tier in ('starter', 'pro', 'studio')
       and coalesce(s.cancel_at_period_end, false) = false
       and s.trial_reminder_sent_at is null
     order by s.trial_ends_at
     limit p_limit
     for update skip locked
  ), stamped as (
    update public.user_subscriptions s
       set trial_reminder_sent_at = p_now
      from due
     where s.user_id = due.user_id
    returning s.user_id, s.trial_ends_at, s.virtuna_tier, s.whop_email
  )
  select st.user_id, st.trial_ends_at, st.virtuna_tier,
         coalesce(
           (select u.email from auth.users u where u.id = st.user_id and u.email_confirmed_at is not null and u.email is not null),
           (select l.email from public.funnel_leads l where l.user_id = st.user_id and l.unsubscribed_at is null),
           st.whop_email
         ) as email
    from stamped st;
$$;

revoke execute on function public.claim_abandoned_mails(timestamptz, int) from public, anon, authenticated;
revoke execute on function public.claim_trial_reminders(timestamptz, int) from public, anon, authenticated;
