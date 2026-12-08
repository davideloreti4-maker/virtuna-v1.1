-- =========================================================================
-- analysis_results.input_mode gains 'video_url' (spec 2026-12-07 §2-C, migration M2).
--
-- A Test by link now sends { input_mode: 'video_url', video_url } for TikTok AND Instagram links.
-- 'tiktok_url' stays allowed: older clients still send it, and prod rows carry it.
-- Without this, every video_url run's placeholder INSERT and its final write are refused by the
-- CHECK — and supabase-js RETURNS that error instead of throwing, so the run stores nothing.
--
-- Apply in the Supabase SQL editor (the owner), BEFORE the PR that sends video_url merges.
-- Never `supabase db push` here: the migration ledger has drifted.
--
-- Before (read-only): every existing value must already be in the new list —
--   select input_mode, count(*) from public.analysis_results group by 1 order by 1;
-- After (read-only):
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'analysis_results_input_mode_check';
-- Expected: CHECK ((input_mode = ANY (ARRAY['text'::text, 'tiktok_url'::text, 'video_upload'::text, 'video_url'::text])))
-- =========================================================================

ALTER TABLE public.analysis_results
  DROP CONSTRAINT analysis_results_input_mode_check,
  ADD CONSTRAINT analysis_results_input_mode_check
    CHECK (input_mode IN ('text', 'tiktok_url', 'video_upload', 'video_url'));
