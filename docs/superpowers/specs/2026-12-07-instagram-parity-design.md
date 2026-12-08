# Instagram parity: an Instagram creator can do everything a TikTok creator can (2026-12-07)

Owner, 2026-12-07: "make sure instagram integration is here but also everywhere else on the platform available and
working". Traffic is TikTok and Instagram, phone-first, and the library is 49% Instagram (333 of 678 rows), yet an
Instagram creator cannot build their own audience, Test a reel by link, Remix an Instagram video, or follow an
Instagram creator.

Owner decisions (AskUserQuestion, 2026-12-07):

1. **Scope:** a shared Instagram layer first, then four PRs (PR1 build + latest post + Test, PR2 Remix + "Test on my
   viewers", PR3 follow / watchlist / live pull, PR4 the rest).
2. **Simulation:** Instagram runs name "Instagram Reels" where the prompts say TikTok; TikTok runs stay
   byte-identical; one small paid check (2 Instagram videos) before PR1 merges.
3. **Probe:** two Apify runs allowed to pin the actor (done, $0.033, below).
4. Design sections 1–5 approved; spec approved for planning.

Changes made while planning (2026-12-07, after the owner's approval; each found by reading the code): the upload
platform hint on `/api/analyze` (for the funnel); a thin Instagram account goes straight to General; the corrected
YouTube refusal copy; the watch model is deaf, so Instagram speech reaches the build through captions only (owner
ruling: transcribe Instagram audio with qwen3-asr-flash); flash text-SIM prompts move to PR4; a failed link read ends the run
unbilled on both platforms; Instagram uploads get their own cache key; Test-card grounding moves to PR2.

Coordinated with the funnel-redesign session (`docs/superpowers/specs/2026-12-07-funnel-redesign-design.md`, branch
`docs/funnel-redesign-spec`): its Instagram buyers take the same path as TikTok buyers (handle → own audience →
latest post tested automatically). The three entry points it calls are fixed in §"Interface the funnel uses".

## What exists today (audit, `origin/main` = `3890f562c`)

Prod runs the new look (`NEXT_PUBLIC_NEW_LOOK=true`). Legacy flag-off screens are out of scope.

**Root cause:** `src` has no Instagram POST or MEDIA scraper. The only Instagram actor is
`apify/instagram-profile-scraper` (`src/lib/scraping/apify-provider.ts:49`), which returns profile counters
(followers, following, posts count). Every other scrape function is TikTok-specific and takes no platform
(`src/lib/scraping/types.ts:150-222`).

| Place | Instagram today | Evidence |
|---|---|---|
| Build audience from a handle (`/audience/new`, Read again) | not offered; API refuses | `audience-next/build-request.ts:18,66,71` (`platform: "tiktok"` only); `audience/calibration.ts:302-307` → `platform_unsupported` |
| Connect account (analytics) | works, profile counters only | `api/connected-accounts/connect/route.ts:84-90` |
| Post list, pillars, "usual views", latest post | always empty for IG | no IG producer for `account_posts` (0 IG rows in prod) |
| Account read (`/api/account-read`) | TikTok scrapes only | `account-read/account-read.ts:438,450` |
| Test by link (composer, thread field, offer hero, simulate intake) | refused | `TIKTOK_URL_PATTERN` (`lib/tiktok-url.ts:20`) in `composer.tsx:1405,3285`, `input-request-block.tsx:654`, `hero-entry.tsx:101`, `SimulateIntake.tsx:285`, `chat-agent-loop.ts:137` |
| `POST /api/analyze` | 400 | `api/analyze/route.ts:483-490`; prod `analysis_results_input_mode_check` = text / tiktok_url / video_upload |
| Engine link resolver | TikTok actor only | `resolveVideoUrl` → `clockworks/tiktok-scraper` (`apify-provider.ts:828-894`); mp4 allowlist apify + tiktokcdn (`:63-68`) |
| Discover "Test on my viewers" | hidden for IG | `discover-next/remix.ts:23-25`, `thread-next/test-from.ts:22` |
| Remix (Discover, composer, thread) | hidden / 400 `unsupported_link` | `REMIX_PLATFORMS={"tiktok"}` (`discover-next/remix.ts:14`); `api/tools/remix/run/route.ts:147`; `engine/remix/resolve-and-rehost.ts:73-82` |
| Discover live pull | IG link refused; `@handle` scraped on TikTok silently | `discover/classify-input.ts:30-48,80-87`; `discover-next/pull.ts:184` |
| Follow creator / watchlist / competitors | TikTok only | `api/channels/ingest/route.ts:28`; `discover/watchlist-reads.ts:156-162`; `competitor_profiles` keyed on `tiktok_handle`, no platform column |
| Browse IG outliers (Discover, Library) | works | filter `discover-next/discover-view.ts:41`; "Watch on Instagram"; 325/333 IG covers rehosted |
| Ideas / hooks / script, corpus search | works | `tools/skill-dispatch.ts:59`, `grounding/corpus-tool.ts:162` |
| Simulation | TikTok-framed | prompts name TikTok (list in §PR1-D); IG left `SIMULABLE_SCENES` on 2026-07-28 (`0f5d292cf`) because it ran TikTok under an Instagram label |
| "Posted it?" link | refused | `posted/posted.ts:102`; prod `piece_posts_platform_check` = tiktok only |
| Editor style-reference link | 400 | `edit/style/reference.ts:46-50` |
| Grounding live scrape ("Find new outliers") | TikTok only (IG corpus rows are retrieved fine) | `grounding/gather-for-run.ts:130`; `grounding/orchestrator.ts:214,277` |
| Home "Track" on an explore tile | bug: saves a TikTok handle as `platform='instagram'` | `app/home/use-outlier-grid-actions.ts:67-73` |

Already ready: `account_posts`, `audiences`, `tracked_accounts`, `account_snapshots`, `connected_accounts` all allow
`instagram` in their platform CHECK (prod verified); `account_posts` has `posted_at`, `is_pinned`, `cover_url` and an
index on `(account_id, posted_at DESC)`; cover rehosting already allows Instagram CDNs (`scraping/rehost-cover.ts:28-34`);
`remix/source-platform.ts` `parseSourceUrl` already parses every Instagram post form.

Prod counts (2026-12-07): creator_profiles with an IG handle 0 / TikTok 13; connected_accounts IG 1 / TikTok 8;
audiences TikTok 8 + custom 5; account_posts TikTok 141 / IG 0; analysis_results tiktok_url 21, text 10,
video_upload 68.

## What was measured (probe, 2026-12-07, account `saffroned_arborio`, $0.70 → $0.74 of $5)

`apify/instagram-reel-scraper` (official, pay per event). Real items, trimmed:
`docs/superpowers/specs/2026-12-07-instagram-parity-probe.json`.

| | Run 1: `username:["zachking"]`, `resultsLimit:12` | Run 2: `username:["https://www.instagram.com/reel/DgkqUK1xkF0/"]`, `resultsLimit:1`, `includeSharesCount:true` |
|---|---|---|
| Result | 11 reels, 59 s, $0.0296 | 1 reel, 48 s, $0.0036 |
| Fields present | `shortCode`, `type`, `caption`, `hashtags`, `url` (`/p/{code}/` form), `videoPlayCount`, `likesCount`, `commentsCount`, `timestamp`, `videoDuration`, `isPinned`, `productType` (`clips`), `ownerUsername`, `videoUrl`, `displayUrl`, `audioUrl` | same, plus `inputUrl` |
| Fields absent | `videoViewCount`, shares, saves, subtitles | shares absent even with the add-on |
| Order | NOT newest-first: pinned reels mixed in (2 of 11 pinned, one from April) | — |
| Media | `videoUrl` on `scontent-*.cdninstagram.com` / `instagram.*.fna.fbcdn.net`, signed, expires ~1.5 days; downloaded 200 `video/mp4` (2.5–9.6 MB) with no auth from this machine | same |

Prices on the free tier: actor start $0.001, $0.0026 per reel; `apify/instagram-profile-scraper` $0.0026 per profile.
Add-ons not used: shares $0.007/reel (returned nothing), transcript $0.048 per started minute, video download $0.02
per started MB.

## Section 1 — the shared Instagram layer (lands first, inside PR1)

### 1.1 One link and handle parser — `src/lib/platform/video-link.ts`

Built on `parseSourceUrl` (which stays, for embeds).

```ts
export type VideoPlatform = "tiktok" | "instagram";
export interface VideoLink { platform: VideoPlatform; id: string | null; canonicalUrl: string }
export function parseVideoLink(raw: string): VideoLink | null;
export interface HandleRef { platform: VideoPlatform | null; handle: string }
export function parseHandle(raw: string, platform?: VideoPlatform): HandleRef | null;
export const PLATFORM_LABEL: Record<VideoPlatform, string>; // "TikTok", "Instagram"
```

- `parseVideoLink` accepts https/http only. TikTok: `www.`/`m.`/`vm.`/`vt.tiktok.com`, `/@h/video/{id}`, `/t/{code}`
  (id null for shortlinks, which keep resolving through the actor). Instagram: `/reel/`, `/reels/`, `/p/`, `/tv/`,
  optionally after a username segment, any query (`?igsh=`) dropped. `canonicalUrl` for Instagram is
  `https://www.instagram.com/reel/{code}/`. Host match is exact-or-subdomain (`evil-tiktok.com` is not TikTok).
  YouTube and everything else return null.
- `parseHandle` accepts `@name`, `name`, `tiktok.com/@name`, `instagram.com/name`; the platform comes from the URL
  when there is one, else from the argument. Instagram handle rule `/^[a-z0-9._]{1,30}$/` (lowercased); TikTok keeps
  `HANDLE_PATTERN` (`posted/posted.ts:32`).
- Replaces every `TIKTOK_URL_PATTERN` use (9 sites: `api/analyze/route.ts:484`, `composer.tsx:1405,3285`,
  `input-request-block.tsx:654`, `SimulateIntake.tsx:285`, `hero-entry.tsx:101`, `chat-agent-loop.ts:137`,
  `thread-next/test-from.ts:22`, `discover-next/remix.ts:24`) and the remix route's `isTikTokHost`. Client and server
  import the same function, so they cannot drift. `src/lib/tiktok-url.ts` is deleted once it has no importer.

### 1.2 The Instagram scraper — `src/lib/scraping/instagram.ts`

A new file: `apify-provider.ts` is already 900+ lines. Actor `apify/instagram-reel-scraper` (constant
`IG_REEL_ACTOR`); profiles keep `apify/instagram-profile-scraper`.

```ts
export function remapInstagramReel(item: unknown): VideoData | null;          // null = not a usable reel
export async function scrapeInstagramReels(handle: string, limit: number): Promise<VideoData[]>;
export async function scrapeInstagramBundle(handle: string, limit?: number,
  onPartial?: ScrapePartial): Promise<ProfileBundle>;                         // default limit 12, like TikTok
export async function resolveInstagramVideo(url: string): Promise<ResolvedVideo>;
```

- `remapInstagramReel`: `platformVideoId` = `shortCode`; `videoUrl` = `https://www.instagram.com/reel/{code}/`;
  `views` = `videoPlayCount`; `likes`, `comments`; `shares`/`saves` = **null**; `hashtags`; `caption`;
  `durationSeconds` = `videoDuration`; `postedAt` = `timestamp`; `isPinned`; `coverUrl` = `displayUrl`;
  `mediaUrl` = `videoUrl`; `author.handle` = `ownerUsername`. Returns null when `type !== "Video"`, when
  `shortCode` or `timestamp` is missing (a reel with no post time is dropped, never stamped with the scrape time, so
  "latest post" cannot be wrong), or when `videoPlayCount` is not a number.
- `scrapeInstagramReels` sorts newest-first by `postedAt` (the actor's order is mixed).
- `scrapeInstagramBundle` runs the profile actor and the reel actor in parallel. `profile` from the existing
  `remapInstagramProfile`; `videos` = the reels with pinned ones removed (as TikTok's bundle does): the reel actor
  gets `skipPinnedPosts: true` (an input the actor lists, not probed) and the remapper also drops any
  `isPinned: true` item as a backstop. `subCoverage` = `"none"` (Instagram has no subtitle track). `onPartial` fires
  with the profile when it lands, then with the reels (if the reel actor only writes its dataset at the end of the
  run, the covers arrive together).
- `resolveInstagramVideo`: reel actor with `username:[canonicalUrl]`, `resultsLimit:1`. Returns `mp4Url` =
  `videoUrl`, `durationSeconds`, `coverUrl`, `handle`, `views`, `videoUrl` = canonical link.
- Every actor call has a hard deadline (`waitSecs` 150 and an outer timeout): a run that hangs is reported as
  `scrape_failed`, never awaited forever (the clockworks lesson, memory `clockworks-profile-mode-broken-upstream`).
- No paid add-ons.

### 1.3 Honest gaps

- `VideoData.shares` and `VideoData.saves` become `number | null`. TikTok fills them as today; Instagram sets null.
  Every reader is fixed by the type checker: ranking falls back to views (+ likes, comments), rates that need
  shares/saves are not drawn for a null, totals skip nulls. Nothing shows "0% saves" for a platform that hides saves.
- `account_posts.shares` / `saves` lose NOT NULL (migration M1), so an Instagram row stores null.
- `heartCount` stays 0 for Instagram profiles, as today (the existing honesty rule in `multiplatform-remap.test.ts`).

### 1.4 Video download

- `SSRF_ALLOWLIST_SUFFIXES` (`apify-provider.ts:63-68`) and `MP4_HOST_SUFFIXES` (`audience/enrich-signature.ts:349`)
  gain `.cdninstagram.com` and `.fbcdn.net` (HTTPS, labelled subdomain only, private-IP check unchanged).
- A new `fetchVideoMedia(url)` replaces direct `fetchApifyMedia` calls: it sends the Apify Bearer token **only** to
  Apify hosts. Today's `fetchApifyMedia` sends it to any URL, which would hand the token to Instagram's CDN.
- The file is downloaded right after the run (signed links last ~1.5 days), into the same buckets and paths TikTok
  uses (`videos/{userId}/…`, `remix-temp/…`).

### 1.5 Dispatch at the boundary

- `ApifyScrapingProvider.resolveVideoUrl(url)` parses the link and routes: TikTok → today's clockworks path,
  Instagram → `resolveInstagramVideo`. Callers (`engine/pipeline.ts:506`, `resolve-and-rehost.ts:82`) do not change.
- `scrapeProfileBundle(handle, limit, onPartial, opts)` gains `opts.platform` (default `"tiktok"`); Instagram routes
  to `scrapeInstagramBundle`.
- `scrapeSinglePostMetrics(url)` routes the same way (used by PR4's "Posted it?").

## Section 2 — PR1: what the funnel needs

### A. Build an audience from an Instagram handle

- `calibration.ts`: the guard refuses only `youtube`, with corrected copy "YouTube can't be read into an audience
  yet." (today's copy says "only … from a TikTok account", which stops being true). `scrapeBundle` is called with the
  input's platform. A thin Instagram account returns `{ fallback: "general", reason: "thin" }` directly: TikTok's thin
  path runs a TikTok niche search (`calibration.ts:349-360`), which must not stand in for an Instagram creator. TikTok
  unchanged.
- `enrich-signature.ts`: Instagram CDN hosts allowed for the watch step (§1.4); `WATCH_SYSTEM` ("ONE TikTok",
  `:109`) names the platform (TikTok text byte-identical); top-video ranking uses views, likes and comments when
  shares/saves are null. Speech: the watch model (`QWEN_WATCH_MODEL`, `qwen3.7-flash`) is deaf and gets TikTok's
  speech from its free native subtitles (`engine/qwen/client.ts:131-153`). Instagram has no subtitle track, so in PR1
  an Instagram creator's speech reaches the build through captions only (the watch notes say `audio: "unknown"`).
  Owner ruling 2026-12-07: Instagram speech reaches the build the SAME way as TikTok's, as transcript text for the
  deaf watch model: each top reel's `audioUrl` (≤ 180 s) is transcribed by DashScope `qwen3-asr-flash` ($0.000035/s,
  ~$0.01 per build; a 4th model, approved for this). Measured: one 13 s reel → 200 in 3.3 s, correct English text.
- Instagram covers drawn during the build: the CDN answers `Cross-Origin-Resource-Policy: cross-origin` and
  `Access-Control-Allow-Origin: *` (measured 2026-12-07), so the raw URLs draw.
- Reveal (`calibration.ts:440-455`): save/share rates are not drawn for Instagram posts.
- `api/audiences/calibrate/route.ts`: the "another creator's avatar" step (`:316`) allows Instagram; `account_posts`
  rows are written with `platform: "instagram"`, `handle`, `post_id` = shortcode, real `posted_at`, `is_pinned`,
  `cover_url` (rehosted), `shares`/`saves` null; `connected_accounts` and `account_snapshots` as today.
- New look `/audience/new`, "own account" door: a TikTok / Instagram choice (two `chip.tsx` chips, TikTok first;
  default = the platform of the user's connected account if any, else TikTok), a handle field validated by
  `parseHandle`, copy "Your TikTok or Instagram account". `BuildRequest.platform` becomes `"tiktok" | "instagram"`
  (`build-request.ts:18,66`). "Read again" (`build-request.ts:71`, `audience-model.ts:556`) uses the audience's own
  platform. The "another creator" door stays TikTok in PR1 (a target build from an Instagram creator is the same code
  path and is switched on in PR3 with follow/watchlist).
- Account read (`/api/account-read`, `account-read.ts:438,450`): scrapes with the personal audience's platform via
  the bundle.
- Audience drift cron (`api/cron/audience-drift/route.ts:151`): works for Instagram audiences once the guard is gone
  (the cron is unscheduled; no extra spend).
- `/start` is not touched: the funnel redesign replaces it and calls the endpoints below.

### B. Latest post

- `src/lib/account-metrics/latest-post.ts`:
  `getLatestPost(supabase, userId, platform): Promise<{ url: string; coverUrl: string | null; postedAt: string } | null>`
  — the newest `account_posts` row with `is_pinned = false` on the user's connected account of that platform,
  ordered `posted_at DESC`. URL: Instagram `https://www.instagram.com/reel/{post_id}/`, TikTok
  `https://www.tiktok.com/@{handle}/video/{post_id}`.
- `GET /api/account-posts/latest?platform=tiktok|instagram` (signed in, own rows only): 200
  `{ url, coverUrl, postedAt }`, 404 `{ error: "no_posts" }`, 400 on a bad platform, 401 signed out.
- Known caveat (unchanged): the TikTok remap stores the scrape time when `createTime` is missing
  (`apify-provider.ts:211`).

### C. Test by Instagram link

- `AnalysisInputSchema` (`engine/types.ts:164-207`): `input_mode` adds `"video_url"` with a `video_url` field; the
  refine requires `video_url` for that mode and that `parseVideoLink(video_url)` is non-null. `"tiktok_url"` stays
  accepted (older clients, 21 prod rows) and is handled by the same branch. `ContentPayload.input_mode`,
  `PredictionResult.input_mode`, `domain-pack.ts:51` `StimulusType`, `packs/socials.ts:74`, `use-analyze.ts:39`,
  `use-analysis-stream.ts:65` add `video_url`.
- `api/analyze/route.ts:483-490`: the gate uses `parseVideoLink` for both link modes; 400 copy
  "Paste a TikTok or Instagram video link."
- `engine/pipeline.ts:502-592`: one branch for both link modes; the platform comes from the parsed link; the source
  receipt (`publishSourceReceipt`) adds `platform`.
- `engine/cache/prediction-cache.ts:31-53`: `video_url` hashes the canonical URL (`tiktok_url` hashing unchanged).
- Playback and history: `result/video-model.ts:25`, `board/audience/use-uploaded-video-source.ts:43`,
  `app/test-history-item.tsx:40`, and the placeholder row's `has_video` (`route.ts:1030`) treat `video_url` like
  `tiktok_url`.
- Clients send `video_url`: Home composer (placeholder "Paste a TikTok or Instagram link or drop a video…", error
  "Paste a TikTok or Instagram video link, or upload the file."), thread input field (`request_input` prefill shape
  `"video-url"`, with `"tiktok-url"` still accepted from the model; tool description says TikTok or Instagram), offer
  hero entry, simulate intake, composer auto-run from a seed, Discover "Test on my viewers" (`testOffered` accepts
  Instagram).
- Migration M2 adds `video_url` to the `input_mode` CHECK.

### D. The simulation names Instagram Reels

- A `platform: VideoPlatform` (default `"tiktok"`) is threaded from the analyze route through the pipeline into the
  prompt builders. For a link, it is the link's platform (any `platform` sent is ignored). For an upload, it is the
  request's optional `platform` field (`"tiktok" | "instagram"`, added to `AnalysisInputSchema`) when sent, else the
  platform of the audience the run is tested on (`activeAudience.platform`, loaded at `api/analyze/route.ts:880-890`
  from the thread's `active_audience_id`; `custom`, General and anything else → TikTok). Text mode → TikTok, as
  today. The precedence lives in one pure function, `resolveRunPlatform`. (Added 2026-12-07 for the funnel: its
  Instagram buyers' upload fallback runs on a copied niche audience whose platform is `custom`, and sends
  `platform: "instagram"`.)
- Prompts on the Test path that name TikTok as the viewing context take a platform name: `qwen/omni-analysis.ts:145,399`,
  `qwen/split/prompts.ts:23`, `wave3/fold-prompts.ts:36`, `wave3/persona-prompts.ts:39,52,60`, `apollo-core.ts:237`,
  `pipeline.ts:692-693`, `packs/socials.ts:64`. Instagram text: "Instagram Reels" (feed) / "Instagram Reel" (one
  video). `SIMULABLE_SCENES` is unchanged (the scene dial is a separate control). The run platform is resolved in the
  pipeline (it already receives the input and the audience from both route branches).
- Not in PR1: the text-simulation prompts (`flash/flash-prompts.ts:169,334,466,610`, used by ideas / hooks / script /
  react, never by a Test) move to PR4; the fold's archetype definitions (`wave3/persona-registry.ts:104-120,268,474,547`,
  "scroll TikTok") are the behaviour model and stay out of scope (the fold emits numbers only).
- A failed link read fails the run with no charge, on both platforms: a link Test whose video cannot be resolved or
  downloaded no longer falls back to a charged text-only Reading on an empty caption (today's TikTok behaviour); it
  ends with the §4 copy for its error kind.
- The prediction cache key of an upload whose run platform is Instagram ends in `::platform=instagram`; every TikTok
  key is unchanged.
- **Guard:** a test renders every one of those prompts for TikTok and asserts it is byte-identical to the
  pre-change text (fixtures captured before the change). TikTok scores cannot move.
- **Paid check before merge:** 2 Instagram reels from the library, one run each, Reels-named. Pass = both complete,
  every section renders, the score is in range and the text says Instagram, never TikTok. Not a calibration study.

### Interface the funnel uses (agreed with the funnel session, 2026-12-07)

| | Call | Shape |
|---|---|---|
| Build | `POST /api/audiences/calibrate` | `{ handle, type: "personal", platform: "instagram", goalIntent, name }`; same SSE stream as TikTok; handle from `parseHandle` |
| Build another creator's audience | `POST /api/audiences/calibrate` | `{ handle, type: "target", platform: "instagram", goalIntent: "grow", name }` (funnel, API only; added 2026-12-07 evening; the `/audience/new` door stays TikTok until PR3) |
| Latest post | `GET /api/account-posts/latest?platform=…` | 200 `{ url, coverUrl, postedAt }` / 404 `{ error: "no_posts" }` |
| Test | `POST /api/analyze` | `{ input_mode: "video_url", video_url }`; an upload `{ input_mode: "video_upload", video_storage_path, platform: "instagram" }` runs as Reels |
| Handle | `parseHandle(raw, platform?)` | → `{ platform: "tiktok" \| "instagram" \| null; handle } \| null` (`src/lib/platform/video-link.ts`) |

## Section 3 — PR2 to PR4

### PR2: Remix and "Test on my viewers" from Instagram

- `api/tools/remix/run/route.ts:147`: the host gate is `parseVideoLink` (TikTok incl. vt/m shortlinks, Instagram);
  `REMIX_UNSUPPORTED_LINK` copy "Remix works with TikTok and Instagram links."
- `resolve-and-rehost.ts`: unchanged call; the dispatching resolver and `fetchVideoMedia` do the rest.
- Remix's grounding line reads the SOURCE platform from the source link (`parseSourceUrl`), not the request flag.
  The request's `platform` stays the run's target. This closes the open defect in memory
  `corpus-is-majority-instagram` (every Instagram remix grounded as TikTok).
- Discover (new look): `REMIX_PLATFORMS` includes Instagram (`testOffered` already does from PR1), so the 333
  Instagram library videos get Remix; the composer hand-off from Discover (`composer.tsx:3322`) accepts them.
- The Test card's fixes are grounded in the TikTok corpus for every Test (`lib/tools/test-card.ts:176`, `"tiktok"`
  hard-coded): it grounds on the run's platform.
- `skill-capabilities.ts:91-107,170-172`: tool description and copy say TikTok or Instagram.
- Paid check before merge: one Instagram remix from the library.
- Found while planning PR2 (2026-12-08): the remix grounding line has been computed and discarded (`void groundingLine`)
  since 2026-06-21, so it grounds nothing; the platform a remix names is omni's perception prompt, which now gets the
  SOURCE's platform (`parseVideoLink` of the source link). The Test card's fix search ignores the platform it is given
  (`filterPlatform: false`, owner call 2026-07-17); left as is, by owner decision (2026-12-08). Home's daily remix row
  reads Instagram reels too (owner, 2026-12-08). Plan: `docs/superpowers/plans/2026-12-08-instagram-parity-pr2.md`.

### PR3: Follow, watchlist and live pull for Instagram

- Migration M3: `competitor_profiles` gains `platform text not null default 'tiktok'` with CHECK
  (tiktok, instagram, youtube); the unique key moves from `tiktok_handle` to `(platform, tiktok_handle)`; the column
  keeps its name and gets a COMMENT that it holds the handle on any platform (a rename is a separate cleanup).
  `competitor_videos` gains the same `platform` column.
- `api/channels/ingest/route.ts:28`: `platform: z.enum(["tiktok", "instagram"])`; Instagram ingests through
  `scrapeInstagramBundle` (`channels/ingest.ts:117`). `use-channels.ts:119` sends the real platform.
- Watchlist (`watchlist-reads.ts:138-201`, `api/channels/watchlist/route.ts:45-50`, `discover/creator-read.ts:55`):
  joins on `(platform, handle)`, counts outliers per platform, links out per platform ("Open on Instagram",
  `discover-next/watchlist.ts:65-69`, `watchlist-row.tsx:235-240`, `creator-menu.tsx:104-109`); the new-look add
  field accepts an Instagram `@handle` or profile link (`watchlist.ts:52-56`, copy `discover-words.ts:119-122`).
- Live pull (`classify-input.ts`, `api/discover/route.ts:96-102`, `discover-next/pull.ts`): accepts instagram.com
  profile and reel links; an `@handle` gets a TikTok / Instagram choice in the pull field, defaulting to the creator's
  own platform. Niche text search stays TikTok and the field says so (no Instagram creator search here; hashtag
  sourcing is banned). Pulled cards carry their real platform (`pull.ts:184`); saved refs become `{platform}:{id}`
  (`saved-ref.ts:23-24`; old `tiktok:` refs still read).
- Target audience from another Instagram creator: the "another creator" door on `/audience/new` gets the same
  TikTok / Instagram choice.
- Home "Track" on an explore tile (`use-outlier-grid-actions.ts:67-73`) sends the tile's own platform.
- Paid check: one Instagram follow.

### PR4: the rest

- "Posted it?" (`posted/posted.ts:102,122-136`): Instagram reel links accepted; metrics via the reel actor through
  `scrapeSinglePostMetrics`. Migration M4: `piece_posts` CHECK adds `instagram`.
- Editor style reference (`edit/style/reference.ts:46-50`, `api/edit/references/route.ts:46`): Instagram links
  accepted via the dispatching resolver.
- Settings: `PATCH /api/profile` (`api/profile/route.ts:19,169,175`) accepts `instagram_handle`; followers read with
  the profile actor into `instagram_followers`.
- `refresh-account-snapshots` cron (`:72-98`): the Instagram branch also writes reels to `account_posts` and builds
  pillars, as the TikTok branch does. The cron is unscheduled (deliberate cost control); parity only.
- Text simulation for Instagram creators: `flash/flash-prompts.ts:169,334,466,610` take the platform frame, threaded
  from the runners' existing `platform` into `runFlashTextMode*` (`src/lib/tools/runners/*`,
  `api/tools/react/route.ts`); TikTok byte-identical, same guard as PR1.
- Grounding live scrape for Instagram creators (`gather-for-run.ts:130`, `orchestrator.ts:214,277,349`,
  `extract.ts:46`): needs an Instagram creator search (`apify/instagram-scraper`, `searchType: "user"`). Gated on one
  more probe run (~$0.01). If the probe cannot find niche creators, this item is dropped and Instagram runs keep
  retrieving from the corpus (which already works).

## Section 4 — errors (what the user sees)

| Case | Kind | Copy |
|---|---|---|
| Private or missing Instagram account (profile and reels both empty) | `scrape_failed` | "We couldn't read @x on Instagram. Check the account is public." |
| Public account, few or no reels | thin → `fallback: "general"` | as TikTok |
| Photo or carousel link (`/p/` that is not a video) | `no_media_url` | "That post is a photo. Paste a reel link." |
| Deleted or private reel | `not_found` | "We couldn't open that reel. It may be private or deleted." |
| Instagram CDN download fails | new `IngestErrorKind` `download_failed` (logged with the HTTP status) | "Couldn't read the video. Nothing was charged." |
| Not a TikTok or Instagram link | client refusal (and the server 400) | "Paste a TikTok or Instagram video link." YouTube keeps its "not yet" copy. |
| Apify monthly cap (403 `platform-feature-disabled`) or pre-reservation (402 `not-enough-usage-to-run-paid-actor`), both platforms | new `IngestErrorKind` `upstream_limit` | "Attila can't read videos right now. Nothing was charged." |

`upstream_limit` ends the disguise in memory `apify-free-plan-hard-limit` (a cap-out read as "check your handle is
public"). It is detected from the actor call's error, before any run exists. Billing is unchanged: only a delivered
result is charged.

## Section 5 — testing

- Unit, on real inputs:
  - `parseVideoLink` / `parseHandle`: a table of real link shapes (`/reel/`, `/reels/`, `/p/`, `/tv/`, username
    prefix, `?igsh=`, vm/vt/m TikTok, `/t/` shortlink, `evil-tiktok.com`, `instagram.com.evil.io`, `javascript:`,
    YouTube, empty).
  - `remapInstagramReel` and the bundle sort on the probe items in
    `2026-12-07-instagram-parity-probe.json` (moved into a test fixture): 11 → 9 unpinned, newest-first, shares and
    saves null; a probe item with `type` changed to `"Image"` and one with no `timestamp` are rejected.
  - The TikTok byte-identical prompt test (§2-D).
  - `AnalysisInputSchema` for `video_url` and `tiktok_url`; `fetchVideoMedia` never sends the token to a non-Apify host.
  - Mocks only at the Apify and Supabase boundaries.
- Browser, prod build (`next build && next start`), phone (390) and desktop (1440), one context per viewport:
  `/audience/new` platform choice, composer with an Instagram link, Discover Remix / Test on an Instagram video.
- Paid live runs, one per case, on the e2e test account, rows removed afterwards: PR1 one Instagram build (~$0.035),
  one Instagram Test by link (~$0.004 + engine), the 2-video Reels check; PR2 one Instagram remix; PR3 one Instagram
  follow; PR4 one "Posted it?" and the creator-search probe. Each run asked for first.
- Risk: Instagram's CDN download from Vercel `dub1` cannot be checked before merge (previews are skipped by
  `ignoreCommand`). The first Instagram Test on prod checks it. If the CDN refuses Vercel, the fallback is the actor's
  video-download add-on (~$0.02 per MB, ~$0.20 per Test); the owner decides then.

## Migrations (SQL editor, one at a time; `supabase db push` is unsafe here)

| | PR | Statement |
|---|---|---|
| M1 | 1 | `alter table account_posts alter column shares drop not null, alter column saves drop not null;` |
| M2 | 1 | `alter table analysis_results drop constraint analysis_results_input_mode_check, add constraint analysis_results_input_mode_check check (input_mode in ('text','tiktok_url','video_upload','video_url'));` |
| M3 | 3 | `competitor_profiles` + `competitor_videos` platform columns and the new unique key (§PR3) |
| M4 | 4 | `piece_posts_platform_check` → `platform in ('tiktok','instagram')` |

Each is also committed under `supabase/migrations/` for the record, and applied before the PR that needs it merges.

## Cost (free tier)

| | Per use |
|---|---|
| Instagram build (1 profile + 12 reels) | ~$0.035 |
| Instagram Test or Remix scrape (1 reel) | ~$0.004 (+ engine, as TikTok) |
| Instagram follow (bundle) | ~$0.035 |

## Out of scope

Legacy flag-off screens (prod runs the new look); YouTube; a full Instagram behaviour model in the simulation (hook
window, sound-off share, what counts as a stop: its own spec after parity ships); Instagram transcripts; renaming
`competitor_profiles.tiktok_handle`.
