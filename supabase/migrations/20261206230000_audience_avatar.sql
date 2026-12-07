-- =========================================================================
-- Audience avatar — the picture of the account another creator's audience
-- was read from.
--
-- The creator's own audiences already show their connected account's picture
-- (connected_accounts.avatar_url, 20261126120000_account_media.sql). An audience
-- read from ANOTHER creator's handle has no connected account, so its picture
-- had nowhere to live and its face was always a letter.
--
-- Like connected_accounts.avatar_url this holds OUR Supabase Storage public URL
-- (bucket `avatars`, key account/tiktok/<handle>, the same object an own account
-- with that handle would use), rehosted by /api/audiences/calibrate on every
-- read. Never a raw TikTok/IG CDN URL (those are signed and 403 within days).
-- NULL = no picture (a described audience, an own account's audience, a read
-- from before this column, or a failed rehost); the face shows the initial.
--
-- Additive only. RLS: audiences_all_own is FOR ALL on own rows and covers the
-- new column; no policy change needed.
--
-- Apply in the Supabase SQL editor. Never `supabase db push` here: the
-- migration ledger has drifted.
-- =========================================================================

ALTER TABLE public.audiences
  ADD COLUMN IF NOT EXISTS avatar_url text;

COMMENT ON COLUMN public.audiences.avatar_url IS
  'Profile picture of the account this audience was read from when no connected account stands behind it (another creator''s handle), as OUR storage URL (public `avatars` bucket, key account/tiktok/<handle>). Never a raw TikTok/IG CDN URL (those expire). NULL = none: the face falls back to the connected account''s picture, then the initial.';
