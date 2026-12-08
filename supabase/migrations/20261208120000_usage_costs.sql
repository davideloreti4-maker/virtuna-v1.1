-- usage_costs — what every model call and scrape really cost us, per user and action.
-- Spec: docs/superpowers/specs/2026-12-08-usage-meter-design.md §4.4.
-- Phase 1 (shadow): written, never read by any gate. Phase 2's weekly meter sums `usd` over
-- `delivered` rows. Service-role writes only: no user policy, so a user can neither read nor mint rows.
-- Apply through the SQL editor (or MCP apply_migration) — never `supabase db push` (ledger drift).
-- `env`: the deployment that wrote the row (VERCEL_ENV: production / preview / development; 'local' off
-- Vercel). Dev and prod share this database, so a user's spend sums `env = 'production'` rows only.

create table if not exists public.usage_costs (
  id                 bigint generated always as identity primary key,
  user_id            uuid references auth.users(id) on delete set null,
  action             text not null,
  request_id         uuid,
  provider           text not null check (provider in ('qwen', 'apify')),
  model              text not null,
  provider_ref       text,
  input_tokens       integer,
  output_tokens      integer,
  audio_input_tokens integer,
  usd                numeric(12, 6) not null check (usd >= 0),
  estimated          boolean not null default false,
  delivered          boolean not null default false,
  env                text not null default 'local',
  created_at         timestamptz not null default now()
);

create index if not exists usage_costs_user_time
  on public.usage_costs (user_id, created_at) where delivered;
create index if not exists usage_costs_request
  on public.usage_costs (request_id, action);

alter table public.usage_costs enable row level security;
