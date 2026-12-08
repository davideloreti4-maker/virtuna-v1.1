-- =========================================================================
-- account_posts.shares / saves may be NULL — Instagram does not expose them.
--
-- The Instagram reel scraper (apify/instagram-reel-scraper, probe 2026-12-07,
-- docs/superpowers/specs/2026-12-07-instagram-parity-probe.json) returns views,
-- likes and comments, and no shares and no saves (shares stayed absent even
-- with the paid add-on). An Instagram post is stored with NULL in both: an
-- honest gap, never a 0 that reads as "nobody shared it". TikTok rows keep
-- writing numbers, so nothing they hold changes. DEFAULT 0 stays, so an insert
-- that omits the column still gets 0.
--
-- Spec: docs/superpowers/specs/2026-12-07-instagram-parity-design.md, M1.
--
-- Apply in the Supabase SQL editor (owner). Never `supabase db push` here: the
-- migration ledger has drifted. Safe to re-run.
-- =========================================================================

ALTER TABLE public.account_posts
  ALTER COLUMN shares DROP NOT NULL,
  ALTER COLUMN saves DROP NOT NULL;

COMMENT ON COLUMN public.account_posts.shares IS
  'Shares of the post. NULL when the platform does not expose it (Instagram); never 0 for unknown.';
COMMENT ON COLUMN public.account_posts.saves IS
  'Saves of the post. NULL when the platform does not expose it (Instagram); never 0 for unknown.';
