-- Chat piece 4: a chat's rolling summary
-- (spec docs/superpowers/specs/2026-12-08-chat-rolling-summary-design.md §7).
--
-- Insert-only: a background fold adds a row naming exactly which rows of the chat's current version path
-- it covers (`path_key` = sha256 of their ids, in order; `folded_rows` = how many). The chat route uses the
-- newest row whose key matches the current path. Reads: the owner (RLS, like messages). Writes: the
-- service role only (no insert policy).
--
-- Apply once in the Supabase SQL editor. Never `supabase db push` (ledger drift). Additive and safe to
-- apply before the code ships: the code treats a missing table as "no summary".

create table if not exists public.thread_summaries (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads(id) on delete cascade,
  path_key text not null check (path_key ~ '^[0-9a-f]{64}$'),
  folded_rows integer not null check (folded_rows > 0),
  through_row_id uuid not null,
  summary text not null check (char_length(summary) between 1 and 4000),
  model text not null,
  created_at timestamptz not null default now()
);

create index if not exists thread_summaries_thread_created_idx
  on public.thread_summaries (thread_id, created_at desc);

alter table public.thread_summaries enable row level security;

drop policy if exists thread_summaries_select_own on public.thread_summaries;
create policy thread_summaries_select_own on public.thread_summaries
  for select to authenticated
  using (exists (select 1 from public.threads
    where threads.id = thread_summaries.thread_id and threads.user_id = (select auth.uid())));

-- Grants narrowed to what is used (as 20261120130000_edit_takes_jobs_grants.sql): nothing for anon, SELECT
-- only for authenticated (RLS above still decides which rows). The service role bypasses both.
REVOKE ALL ON TABLE public.thread_summaries FROM anon;
REVOKE ALL ON TABLE public.thread_summaries FROM authenticated;
GRANT SELECT ON TABLE public.thread_summaries TO authenticated;
