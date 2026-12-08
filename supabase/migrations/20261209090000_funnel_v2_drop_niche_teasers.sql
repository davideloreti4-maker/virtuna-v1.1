-- The handle-first funnel (spec docs/superpowers/specs/2026-12-07-funnel-redesign-design.md, §2) has no niche
-- path. niche_teasers (20261208090000_funnel_v2.sql, part 1) was applied 2026-12-07 and never filled.
-- whop_email and move_paid_anonymous_plan stay.
-- Applied only on the owner's word, by pasting this file into the Supabase SQL editor (never `supabase db push`).
drop table if exists public.niche_teasers;
