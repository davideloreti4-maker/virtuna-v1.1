# Funnel v3, part 2: the first run after paying

Status: **approved by the owner 2026-12-10 ("continue with your recommendation"), D4 decided as recommended; the
probes and owner setup are listed under "Later".** Written from the approved prototype (v6, artifact
`Pn1ZwmEujxsTc8QbEqe8oj`). Part 1 (`2026-12-10-funnel-v3-checkout-design.md`) ends with the tab on `/home?funnel=paid`, a `funnel_leads`
row holding the answers and the email, and Whop's webhook writing the plan. Nothing is built.

## Why

The owner (12-10): *"just let them into the platform and the audience building loads meanwhile, indicator, and when
it's done"*. The buyer lands on Home at once. Their audience builds on the server, a ring round their face fills as it
goes, and the first Test (their latest post) runs as soon as the audience is ready. Nothing blocks Home: not the
webhook, not the build, not the email confirmation.

## Owner rulings

Part 1's rulings hold. For this part (2026-12-10): Home's skills card opens on **Find**; "Test" for actions,
"simulated" as the descriptor; a buyer without an account gives a niche description after paying and the audience is
built from it (the app's `described` path); proof real or labelled Example.

## What the code does today (the maps of 2026-12-10, origin/main `33981de1`)

- **The build runs only from a browser.** `POST /api/audiences/calibrate` streams the whole pipeline (Apify scrape
  ~1–3 min, synthesis, the audience row, `account_posts`) inside one request. No `after()` / `keepAlive` (analyze has
  one), so a started build finishing after the tab closes rests on Vercel's default; a build not yet started never runs,
  since only the browser holds the handle and goal.
- **Progress is stored nowhere.** The steps and the video count live in that one stream; the audience row is written
  at the end. No build table, no realtime. A reload sees nothing until the audience exists.
- **A Test sent before the audience exists runs on General**, silently (analyze takes the thread's pin, fails open).
  There is no latest post before the build ends either.
- **A paid but unconfirmed buyer is sealed.** `isSealedVisitor` (`src/lib/onboarding/verdict-seal.ts:33`) is "the
  user is anonymous", plan or not: their Test result comes without "watch to the end", Explore answers 403, Library
  and After posting answer 404. The live funnel hides this by making "Save your account" block everything first.
- **No email can be sent** but Supabase's auth codes. No `/auth/confirm` route (only the PKCE `code` callback).
- **The phone Home is one screen that does not scroll and is full** (`home-screen.tsx:44-47`); the skills card
  already opens on Find (`skill-chips.tsx:176`).
- The ring fills in three jumps (0 → 3 → 7 → 10 wedges, `build-state.ts:110-115`); a build reads about 12 videos
  (10–20); the described path sends no video count and no avatar.

## Decision (owner 2026-12-10: Claude's recommendation)

- **D4. Where the first Test runs.** The build runs on the server (below), so it finishes with the tab closed. The
  first Test is a `/api/analyze` call, which needs the buyer's browser session and the thread cookie.
  **Decided: the browser runs it** the moment Home sees the audience ready (today's `runFirstTest`, which works),
  and if the tab was closed, the next time Home opens; the ready mail says "Open Attila to see what it says about your
  latest post." The alternative, the server running it right after the build, means making analyze runnable without a
  browser session: a large change to a ~1,200-line route. Worth it only if the data show people leave during the build
  and do not come back.

## Design

### Home after paying (phone, the v6 board)

`/home?funnel=paid` opens Home's **first-run state**: the usual Home with four changes, until the first result has
been opened (or three days have passed):

1. **The face carries the build ring**: ten arcs round the avatar (or the initial) beside the greeting, lit 3, 7, 10
   by step, the app's ring rules. The avatar and display name come from the build's evidence as soon as it is read
   ("Good afternoon, Sierra."); before that, the initial and "Good afternoon."
2. **A status line** under the greeting: "Building your audience" → "Building your audience · 9 videos read" → "Your
   1,000 simulated viewers are ready" (no account: "Building your audience from your niche", no count). Tap → the build
   sheet.
3. **The first Test card** takes the remix carousel's place (the phone has no room for both; the carousel returns with
   the usual Home):
   - "Your first Test · More views" (the goal), "Your latest post", its cover once the build has read it (never a
     placeholder cover), and one line: "Runs when your audience is ready" → "Playing it to your simulated audience" →
     the result.
   - The result, in the app's After-posting pattern (`after-posting-card.tsx`): the mini ring with who left in coral,
     the headline ("8 in 10 swiped away by 0:02"), **"Attila said 20% watch to the end"** (`headlineOf`) and **"It
     got 604 views"** (the post's views as the build read them, `account_posts.views`; "so far" added while the post is
     under three days old; the row is left out when the count is missing or 0). Open → the result page.
   - Under it, a row: "Test a video you haven't posted" / "Runs after your latest post" (ready: "Play it to your 1,000
     simulated viewers"). An upload here is held until the audience is ready and the first Test has been sent, then
     sent (held in this browser; a reload keeps it).
4. **Toasts**, one at a time: "Trial started · $1 paid" (when the plan shows), "Your simulated audience is ready ·
   View", "Your first result is in".

The skills card (Find: Explore / Remix / My account) and the field "Ask anything" stay as they are.

**The build sheet** (tap the status line, the face or a toast): the face with its ring, "1,000 simulated viewers",
the three steps with their marks ("Reading your followers", "Watching your videos", "Building your audience profile";
described: the route's own two niche steps and "Building your audience profile"), "It keeps building in the
background, even if you close Attila. We'll email you when it's ready.", the "From your videos · 12 read" card (own
account only), and "Look around" (closes). Ready: "Your latest post is playing to them now." / "Done". Result in:
"Your first result is in. It's on Home." / "See your first result".

**Desktop:** Home with the sidebar. The sidebar's Audience item shows the small ring and "Building" while it builds;
the same status line, first Test card and toasts in Home's centred column; the build sheet is a centred dialog opened
from the sidebar item, the status line or a toast.

### No account (decision 5 of part 1)

In place of the first Test card: **"What's your niche?"** with one field ("e.g. busy parents who meal-prep", the
app's niche limits `NICHE_MIN`/`NICHE_MAX`) and "Build my audience". The answer starts a described build
(`{ description, type: "target", platform: "custom", goalIntent }`, `build-request.ts`). Then the first Test card reads
"Your first video" / "Add one to test it on them" with the upload, held until ready. "Add your account instead" under
the field builds from an @ (part 1's account step, inline).

### Before the plan lands

Home never waits for the webhook. With `funnel=paid` (or Whop's `status=succeeded`) and no plan yet, the status line
says "Starting your trial…" and the build is queued (below); the plan wait is today's `UnlockingCard` logic
(`waitForPlan` 25 s, then a check every 10 s) without its card. The price is never shown again. `status=failed` /
`canceled` sends the tab back to `/start?step=locked` with part 1's sentence.

### The build runs on the server

A new table **`audience_builds`**: `id`, `user_id`, `kind` (`account` | `described`), `platform`, `handle`,
`description`, `goal`, `status` (`queued` | `running` | `done` | `thin` | `failed`), `step` (0–3), `videos_read`,
`avatar_url`, `display_name`, `latest_cover_url`, `audience_id`, `error`, `attempts`, `heartbeat_at`, `started_at`,
`finished_at`, `created_at`. One active build per user (a partial unique index on `queued`/`running`). RLS: a user
reads their own rows; only the server writes.

- **The pipeline moves out of the route** into one function, `runCalibration(db, userId, request, onEvent)`
  (`src/lib/audience-next/`), used by the calibrate route (its stream, unchanged for the app's own builds) and by the
  build runner (its `onEvent` writes `step`, `videos_read`, the avatar, the name and the latest cover to the row, at
  most once a second). The runner uses the service client, so every write names `user_id` itself; a real-database test
  proves each row lands on the buyer and on no one else.
- **Queued** by the webhook when the trial starts for a user with a `funnel_leads` row (kind and inputs from it), and
  by Home's first-run read when it finds a lead, a payment and no build (the described path: by the niche answer).
  Idempotent: the unique index turns a second queue into the existing row.
- **Run** by `POST /api/builds/run` (internal, `CRON_SECRET`, `maxDuration` 300), called right after queueing through
  `after()`. It claims the row in one statement (`UPDATE … SET status = 'running' WHERE id = $1 AND status = 'queued'
  RETURNING`), so two callers never run one build twice (today nothing on the server stops a reload from starting a
  second paid build).
- **Recovered** by part 1's 15-minute cron: a `queued` row older than 2 minutes is run; a `running` row whose
  heartbeat is older than 6 minutes is marked failed and queued once more (`attempts` ≤ 2).
- The free-build gate and the per-IP bucket do not apply: the build is paid.
- `funnel_leads` gains `build_id`, `first_test_started_at`, `first_result_id`, `ready_mail_at`, `last_seen_at`.

Home reads **`GET /api/funnel/first-run`**: `{ plan, build: { status, step, videosRead, avatarUrl, displayName,
coverUrl }, test: { status, resultId, headline, completion, views }, email: { confirmed, pending } }`, one row each,
polled every 3 s while the build runs and every 10 s while the Test runs, stopped once the result is in or the tab is
hidden. No realtime is added (none exists in the repo).

### The first Test

When the read says `done` and no first Test has started: the browser runs `runFirstTest` on the audience with
`latestPostUrl(platform)` (today's code), stamps `first_test_started_at` on the lead, and the result is found by the
read (`first_result_id`). The lead holds the state, so a second device or a reload shows the same card. A Test asked
from the field while the build runs is held the same way ("Runs when your audience is ready") rather than sent to
General: the hold sits at the client's analyze send while a first-run build is active. Failures as today
(`FirstTestError`): untestable latest post → the upload row; ours → "The Test didn't finish." and Try again.

### Unsealing paid buyers

`isSealedVisitor` becomes "anonymous **and** no plan" where it guards the product: analyze, the analysis and stream
reads, thread seals, Discover, Library, After posting, the chat's skill gating, react, simulate (the list is
`git grep isSealedVisitor`). It stays "anonymous" where it guards the account itself: delete, Earn, Profile's sign-up,
onboarding start. The plan read is the one `payingRow` reads (`free-build.ts:31`), at most once per request.

### Confirming the email, never blocking

1. On the first-run Home, once, the browser asks Supabase to set the lead's email on the anonymous user
   (`sendClaimCode` → `updateUser({ email })`, the user id stays). Supabase mails its "Change email address" template.
2. That template (dashboard, owner) becomes "Confirm your email for Attila": the code (`{{ .Token }}`) **and** a
   button to `/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=/home`.
3. New route **`/auth/confirm`**: `verifyOtp({ type, token_hash })` on the server, the session cookie set, redirect to
   `next`. It works in any browser (no PKCE verifier), so the mail's button signs the buyer in on Safari or a laptop as
   the same user. Checked live before the build (probe below): the 12-07 spec ruled links out because the PKCE
   callback loses the session outside the browser that asked.
4. Home: after the first result has been opened, one quiet line over the field, "Confirm your email to keep your
   account · Enter code", opens a sheet with the code field (the account card's code step, `AccountCard`); dismissable,
   back on the next visit until confirmed. The same line sits in Settings. Nothing else asks.
5. An email that already has an account: the sheet says "This email has an account. Sign in to move your trial
   there." → the existing restore path (`move_paid_anonymous_plan`), now on, since part 1's webhook writes
   `whop_email`. Only the plan moves; the audience and the first result stay on the anonymous user (said in the
   sheet before they choose).

### The ready mail

Sent once by the runner when a build ends `done`, **only if Home has not been seen in the last 2 minutes**
(`last_seen_at`, stamped by the read): someone watching it finish gets the toast, not a mail. The cron sends any it
missed.

- To the lead's email. Subject "Your audience is ready". "1,000 simulated viewers, built from @handle's videos." One
  button, "See your audience".
- **Confirmed email:** the button is a sign-in link (Supabase admin `generate_link` type `magiclink`, its
  `hashed_token` → `/auth/confirm?type=magiclink&next=/home`), so it opens Attila signed in anywhere.
- **Not confirmed yet:** Supabase cannot make a sign-in link for this user: `generate_link` needs a user who already
  has that email, and a magic link for an unknown email creates a **new** user without the plan (measured in
  `supabase/auth` `mail.go`). The button goes to `/home` (the browser they paid in is still signed in), with one line:
  "On another device? Use the button in our 'Confirm your email' message to sign in there."
- `thin` / `failed` builds send no ready mail; Home says what happened (below).

### Events

`funnel_step` (part 1) with steps `home_first_run`, `trial_ready` (the plan seen), `niche_given`, `first_test_sent`,
`first_result_seen`, `email_confirmed`; from the server, with the lead's `funnel_session_id`: `build_started`,
`build_ready`, `build_failed`, `ready_mail_sent`. The questions: how long from `trial_started` to `build_ready` (never
timed in production), and how many see their first result.

## Errors

| Case | Behaviour |
|---|---|
| Webhook slow | "Starting your trial…"; the build is queued by whichever comes first, the webhook or Home's read with the plan |
| Own account private, unknown, no posts, too few (`thin`) | Status line "We couldn't read @x. It may be private or have no posts yet." with "Use a different @" and "Describe your niche instead"; each queues a new build |
| Build fails on our side | Retried once by the cron ("Still building…"); then "That's on our side. Try again." with Try again |
| Build past 6 min | The cron marks it failed and retries once, as above |
| Tab closed mid-build | The build finishes on the server; the ready mail goes out; the first Test runs when Home next opens (D4) |
| Latest post missing or untestable | The first Test card turns into the upload ("Test a video you haven't posted") |
| Test fails | "The Test didn't finish." and Try again (today's `TestingCard` words) |
| Email taken | The restore path (above) |
| Code not received | "Send again" / "Use a different email" (today's) |
| Opens the ready mail on another device, unconfirmed | Lands on `/home` signed out → `/login`. The mail's line points to the confirm mail, which signs them in as the same user. A code sign-in at `/login` instead makes a new account; the existing restore ("Already paid? Sign in") moves the plan to it by `whop_email`, and the audience and first result stay behind. `/login` does not say whether an email has paid (no lookup by email) |

## Reused, replaced, removed

### Reused

- The calibrate pipeline (moved into `runCalibration`; the route keeps its stream), `build-state.ts`'s step → wedge
  rule, `BuildingRing`, the build words (`route.ts:78-93`, `audience-words.ts`), the `GuideBuildProvider` /
  `BuildPill` pattern for a build that outlives a page.
- `runFirstTest` and `latestPostUrl` (`src/lib/funnel-next/first-test.ts`), `FirstTestError`'s failure kinds,
  `TestingCard`'s words.
- `UnlockingCard`'s plan wait (`waitForPlan`, `planShows`) as a hook without its card.
- `sendClaimCode` / `verifyClaimCode` (`claim-code.ts`), `AccountCard`'s code step (in a sheet), `restorePlan` and
  `POST /api/funnel/restore`, `move_paid_anonymous_plan`; `PLAN_MOVE_READY` goes to `true`.
- `whopReturnOf` (the `status` reader; the path becomes `/home?funnel=paid`).
- Home: `HomeScreen`, `SkillGuide` (already opens on Find), the face, the field; `after-posting-card.tsx`'s
  "Attila said / It got" layout; `headlineOf`, `endCount`.
- Part 1's `funnel_leads`, cron route, Resend sender and `funnel_step` event.

### New

`audience_builds`, `runCalibration`, `POST /api/builds/run`, `GET /api/funnel/first-run`, `/auth/confirm`, Home's
first-run state (`src/components/home-next/first-run/`: the face ring, status line, first Test card, niche card, build
sheet, toasts), the desktop sidebar's building note, the ready mail template, the seal rule with the plan.

### Replaced

The handle-first funnel's after-payment stages (`unlocking`, `account`, `testing`, `upload`, `test-failed` in
`funnel-flow.tsx`) and its blur-and-card overlay: Home's first-run state does their work without blocking.

### Removed in part 1's cleanup PR

Also `funnel-overlay.tsx`, `funnel-audience.tsx`, `funnel-restore.tsx`, the `testing`/`unlocking`/`account` card
wrappers once their logic lives in the first-run code, `funnelReturnPath`'s audience-page shapes.

## Testing

- **Probes (owner 2026-12-10: later; run on his word, throwaway users, before `preview`):** (a) the confirm link: an anonymous user adds a
  `+alias` email, the edited template's button is opened in another browser, and `/auth/confirm` signs it in as the
  same user id; (b) one real build through the runner with the tab never opened, timed, its Apify cost read
  (`usageTotalUsd`).
- **Unit (vitest), real logic:** the first-run state resolver (plan pending, queued, running with counts, done, thin,
  failed, Test running, result, no account); the claim of a build row under two concurrent callers; the cron's
  recovery rules; the seal rule (anonymous with and without a plan, at each guarded site's helper); the ready mail's
  two link kinds and its 2-minute rule; "It got" (missing, 0, under three days).
- **Real database, rolled back:** the runner's writes land on the buyer with the service client (audience,
  `account_posts`, connected account) and the unique index refuses a second active build.
- **Playwright on a production build**, 390×844 and 1440×900, the build and the Test stubbed at the network edge:
  `/home?funnel=paid` → status line → counts → ready toast → first Test → result card → confirm line; the no-account
  niche path; a reload mid-build keeps the ring and the count; `status=failed` returns to the locked screen.
  Screenshots beside the v6 boards.
- **Live, part 1's walk continued:** after the $1 inside TikTok's in-app browser, Home shows at once; close the app
  mid-build; the ready mail arrives; its button and the confirm mail's button open Attila signed in, in Safari.
- **Before every merge:** `tsc`, `next build`, the full suite, both parts' Playwright.

## Later (owner 2026-12-10: noted, done later)

1. **Before `preview`:** the two probes under Testing (the confirm link in another browser; one real build through
   the runner, timed, its Apify cost read).
2. **Before `preview`:** Supabase dashboard, the "Change email address" template with the code and the
   `/auth/confirm` button; "Confirm email" stays on (12-07).
3. Part 1's "Later" items (Resend, the postal address, `LANDING_MOCK_PROOF=off`, Vercel Pro).

## Not in this spec

The landing → checkout path (part 1). Renaming "Simulate" to "Test" across the app (its own PR: about 18 strings in
14 new-look files plus about 12 legacy ones; the separate `simulate` skill id is not the Test skill and is not
renamed). A server-run first Test (D4's alternative). Moving the audience along with the plan when a buyer's email
already has an account.
