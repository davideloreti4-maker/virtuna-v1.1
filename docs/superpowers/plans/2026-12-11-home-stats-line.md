# Home stats line — Implementation Plan (PR 3)

**Goal:** a clean stats line on Home with the most important numbers of the CURRENT account (the picked audience's
account; a target audience → the main account). Spec: `docs/superpowers/specs/2026-12-11-current-audience-design.md`
→ "PR 3". Built on #770 (`resolveCurrentAccount`, `/api/profile` follows the pick, every pick path invalidates
`queryKeys.profile.current()`).

**Order (owner rule: show 2-3 REAL variants before building one):** Part A = data + three variants behind `?stats=a|b|c`
(nothing shows without the param), captured for the owner. Part B (after his pick) = the chosen variant on by default,
the phone Home's room thresholds re-measured, refresh-when-stale. This plan's tasks are Part A; Part B is planned after the pick.

## Global constraints
- Numbers: followers (newest `account_snapshots.follower_count`), avg views and engagement over the account's last 12
  `account_posts` with views > 0 (engagement = (likes + comments + shares) / views, shares null → 0). A null figure is
  left out; no account or no snapshot → no line. Platform-honest labels: YouTube says "subscribers".
- Copy: plain words, no em dashes, no arrows, no "·" overload beyond the separators; numbers compact (existing
  `formatCount` in `src/lib/account-metrics/account-metrics.ts`), engagement as "4.8%".
- Look: the phone is the Claude iOS app, desktop the Claude desktop app; monochrome, NO accent colour, type only through
  role tokens (`text-meta`, `text-ui`, `text-lead`, …; the type guard bans `text-[NNpx]`), radius tokens only.
- Home on a phone is one screen that does not scroll; the line must stay compact (target <= 24px tall for a/b row
  variants; report each variant's height at 390).
- Tests exercise real behaviour; fake only Supabase / fetch.

### Task A1: `GET /api/account-stats` + `useAccountStats()`
- `src/lib/current-audience/account-stats.ts`: `readAccountStats(supabase, userId): Promise<AccountStats | null>` =
  `resolveCurrentAccount` → newest snapshot (`getAccountSnapshots(supabase, id, 1)`) + last 12 posts (`listAllPosts`
  or a narrow select ordered by `posted_at desc`) → `{ accountId, platform, handle, followers, avgViews, engagement,
  countedOn, stale }` (`stale` = newest snapshot older than 24h or none). Never throws (null on failure).
- `src/app/api/account-stats/route.ts` GET: auth-first (401), session user only.
- `src/hooks/queries/use-account-stats.ts`: query key `[...queryKeys.profile.current(), "stats"]` (so every existing
  invalidation of the profile key refreshes it by prefix).
- Tests: the reader's cases (personal account with posts; target audience → main; no snapshot → null; posts with 0
  views ignored; IG shares null), the route's 401/200, the key prefix-invalidation.

### Task A2: three variants on Home behind `?stats=`
- `src/components/home-next/home-stats.tsx`: `HomeStats({ stats, variant })`:
  - **a** one quiet line under the greeting, centred: `@handle · 146.3M followers · 2.1M avg views · 4.8% engagement`
    (`text-meta`, secondary ink).
  - **b** three figures in a row under the greeting, centred: number (`text-ui`, medium weight, full ink) over a small
    label (`text-meta`, muted): Followers · Avg views · Engagement. No cards, no dividers heavier than a hairline.
  - **c** the handle with its platform mark, then the figures as quiet pills (foreground 5% fill, full radius,
    `text-meta`), one row, wrapping never (drop the last pill if it does not fit).
- `home-next.tsx` reads `?stats=` (client `useSearchParams`) and `useAccountStats()`, passes `stats` + `variant` to
  `HomeScreen`, which draws `HomeStats` right under the greeting (phone and desktop). No param → nothing changes.
- Tests: each variant renders the figures and labels; null figures left out; no stats → nothing; no param → nothing.
- Captures (controller): 390×844, 375×667 and 1440×900 for each variant, signed in.

## Part B (owner picked **b**, 2026-12-11)

### Task B1: b is Home's stats, by default
- Remove variants a and c and the `?stats=` param: `HomeStats` draws b (three figures, number over label) under the
  greeting whenever `useAccountStats()` has stats. Keep its tests for b; delete a/c tests.
- Phone Home is one screen that does not scroll and its room thresholds are written for what the page holds above the
  carousel room (`home-screen.tsx` ~190-215: `HOME_PAGE`, `CAROUSEL_ROOM_GONE` 512.98 / 576.98, the comment's arithmetic).
  b adds its own height (39) + its margin (8). Recompute those thresholds for a page that holds the stats (only when it
  holds them: key the query on the stats element being there, like the face's `has(>[data-part=face])` rule), and update
  the comment's arithmetic. Report the computed values; the controller measures them at 390×844, 393×659, 375×667, 375×600.
- No stats (no account / no snapshot) → Home exactly as today.

### Task B2: refresh stale numbers, at most once a day per account
- `POST /api/account-stats/refresh`: auth-first (401), CSRF like the repo's other guarded POSTs (`csrfGuard` in
  `src/lib/http/csrf-guard.ts`), session user only. Resolves the CURRENT account (`resolveCurrentAccount`); none → 204.
  Refuses (200 `{ refreshed: false, reason: "fresh" }`) when the account's newest snapshot is from today (UTC) or its
  `last_synced_at` is within 24 h. Otherwise ONE light profile scrape for its platform (TikTok `scrapeProfile`,
  Instagram `scrapeInstagramProfile`, YouTube `scrapeYouTubeChannel` — the connect route's calls, no video scrape),
  `upsertAccountSnapshot` for today (as the connect route writes it), the picture rehosted when the account has none
  (`persistAccountAvatar`, as connect does), `touchAccountSynced`. A scrape failure → 200 `{ refreshed: false, reason:
  "failed" }`, logged, never a 5xx to the page. Returns the fresh stats on success.
- Client: when `useAccountStats()` returns `stale: true`, Home fires the refresh once per account per browser session
  (a sessionStorage key), then invalidates the stats key (and `queryKeys.profile.current()`, the picture may have come).
  The stored numbers show meanwhile; nothing on screen waits for the scrape.
- Tests: refuses when fresh; scrapes once when stale and writes today's snapshot; scrape failure → no snapshot, 200;
  someone else's account can't be refreshed (only the current account of the session user is ever touched); the
  client fires once per session and invalidates.
