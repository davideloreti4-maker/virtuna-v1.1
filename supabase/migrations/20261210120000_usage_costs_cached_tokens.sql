-- Engine program Part 1a (2026-12-10): input tokens DashScope served from its context cache, billed at the
-- cache-hit rate. Additive and nullable: rows before this column read as unknown.
alter table public.usage_costs add column if not exists cached_input_tokens integer;
