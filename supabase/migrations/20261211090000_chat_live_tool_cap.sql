-- Part 2 (spec 2026-12-10-router-askback-tools §5): the chat's live tools (read_video, find_videos, read_creator)
-- spend the Apify free plan. A hard cap across the platform, per UTC day; the call that would be the 21st is refused.
-- Service role only (no policies): the chat route claims through claim_chat_live_call.
create table if not exists public.chat_live_tool_calls (
  day date primary key,
  calls integer not null default 0 check (calls >= 0)
);
alter table public.chat_live_tool_calls enable row level security;
-- RLS does not cover TRUNCATE (or the table-level grants Supabase gives every new table): only service_role touches it.
revoke all on table public.chat_live_tool_calls from public, anon, authenticated;

create or replace function public.claim_chat_live_call(p_cap integer)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_calls integer;
begin
  -- The day's first claim takes the insert path, which never reads p_cap: a cap below 1 is refused here, writing nothing.
  if p_cap is null or p_cap < 1 then
    return false;
  end if;
  insert into public.chat_live_tool_calls as t (day, calls)
  values ((now() at time zone 'utc')::date, 1)
  on conflict (day) do update set calls = t.calls + 1
    where t.calls < p_cap
  returning t.calls into v_calls;
  return v_calls is not null;
end;
$$;

revoke all on function public.claim_chat_live_call(integer) from public, anon, authenticated;
grant execute on function public.claim_chat_live_call(integer) to service_role;
