-- usage_usd_since — the weekly meter's one read (spec 2026-12-08-usage-meter-design.md §4.5; phase 2 plan Task 1).
-- Σ usd over a user's DELIVERED rows written by one deployment env, since p_since. Undelivered work never
-- counts (spec rule 3). One aggregate in Postgres: a row fetch would truncate at PostgREST's page size and
-- under-count a heavy week.
-- SECURITY INVOKER and service_role only: usage_costs has no user policy, and dollars never reach a user
-- session, so anon and authenticated cannot execute it.
-- Apply through MCP apply_migration or the SQL editor — never `supabase db push` (ledger drift).

create or replace function public.usage_usd_since(p_user_id uuid, p_since timestamptz, p_env text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(usd), 0)
  from public.usage_costs
  where user_id = p_user_id
    and delivered
    and env = p_env
    and created_at >= p_since
$$;

revoke all on function public.usage_usd_since(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.usage_usd_since(uuid, timestamptz, text) to service_role;

comment on function public.usage_usd_since(uuid, timestamptz, text) is
  'Σ usd over delivered usage_costs rows of one env since p_since — the weekly meter (lib/billing/meter.ts). service_role only.';
