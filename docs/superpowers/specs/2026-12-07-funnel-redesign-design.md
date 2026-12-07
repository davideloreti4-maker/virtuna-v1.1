# The $1 funnel, redesigned: in the app from the first tap

Status: **design approved section by section by the owner, 2026-12-07; this document awaits the owner's review.**
Nothing is built. Brainstorm record: `docs/HANDOFF-2026-12-07-checkout-live-and-funnel-redesign.md` (PR #666) and
this session.

## Why

Today a visitor types a handle, gives an email code, waits for a two-minute free build (an Apify run paid by us for
every visitor) and only then meets the $1 wall. After paying, the action they clicked is lost: Whop leaves the page.
#662 (no `redirect_url`) made it worse for buyers new to Whop: they ended on whop.com. #667 put the redirect back as a
stop-gap (live 2026-12-07): every buyer lands in Attila, the clicked action is still lost.

The new funnel (owner's decisions, 2026-12-07):

1. Teaser first, then the $1. The visitor sees something about their niche before paying.
2. The teaser comes from their niche, instantly: precomputed once per niche, never per visitor.
3. The account comes after paying: anonymous from the first tap, "save your account" after the checkout.
4. The first result after paying is their latest posted video, tested on their own audience.
5. The app opens from the first tap, blurred, with the questions as cards on top (the Sandcastles pattern).

## Section 1: the screens (approved; cards 4 and 5 stay apart)

| # | Card, over the blurred app | Cost to us |
|---|---|---|
| 1 | Landing: one button, "Try Attila for $1". No handle field in the hero or the close. Tap → anonymous session → the app (Discover), blurred | none |
| 2 | "Where do you post?" TikTok / Instagram | none |
| 3 | "Your niche": 12 tiles and "Something else" (below). Behind the blur, Discover switches to that niche | none |
| 4 | "Your feed is ready": "N outliers in <niche>", a row of covers with Discover's own badge on each, Next | none |
| 5 | Teaser: the niche's top video and its stored, real Test, e.g. "a third of 1,000 viewers left by 0:03", → "See it for your audience — $1" | none |
| 6 | The white Whop checkout (unchanged, `checkout-modal.tsx`) | $1 to the buyer |
| 7 | "Save your account": email code; Google only outside in-app browsers (below) | none |
| 8 | "Your handle" on the platform from card 2 (Instagram once the parity build ships). Build progress inside the card, ~2 min | one build |
| 9 | The cards close, the blur lifts, their latest post's result opens | one Test |

- **Resume.** The card shown is derived from facts the server holds (signed in? anonymous? plan? audience? first
  result?) plus the platform and niche kept in the browser. Leaving at any card and coming back reopens that card.
- **Signed-in visitors.** With a plan: the button opens the app, no cards. Without a plan: cards from 2, no anonymous
  session.
- **No anonymous user without a tap.** The button creates the session in the browser on click
  (`ensureAnonymousSession()`), so link prefetching and crawlers create no users.

### Niche tiles

A video counts as an outlier for card 4 when its multiplier is 2× or more on a basis that names its creator's own
numbers: `baseline_label` "vs their usual views" or "vs followers". "vs niche" and empty rows never count. Covers must
be in our own bucket (`…supabase.co` storage): TikTok/Instagram CDN links expire.

Measured 2026-12-07 (qualifying rows with a stored cover): Content creation 104, Comedy 80 (comedy + comedy-entertainment,
one niche in Discover's `SAME_AS`), Business 31, Self-improvement 27, Fitness 16, Tech 15, Family 13, Education 12,
Lifestyle 12, Art and design 7, Beauty 6, Food 6. These 12 are tiles, labelled with Discover's `NICHE_LABELS`.

Travel (1), Sports (2), Career (3), Finance (3) and Other (5) are under 6 and get no tile: "Something else" covers
them. It shows the whole library on card 4 ("N outliers") and the overall top video on card 5. The tile set is
recomputed by the precompute script, so a niche that grows past 6 gains a tile on the next run.

### Card 5: the teaser

Per niche (and once for "Something else"): the TikTok row with the highest qualifying multiplier and a stored cover
(Test-by-link reads TikTok only), a niche audience built from a description, and one real Test of that video on that
audience. Every number on the card is read from the stored Test. The sentence is a template in code; a test fails if
the card's words hold a typed number.

## Section 2: what is reused, what is new (approved)

### Reused

- **Anonymous session:** `ensureAnonymousSession()` (`src/lib/auth/anonymous.ts`). The `(app)` layout and the
  middleware already admit anonymous users; Discover renders for them at `/feed?niche=<key>`. Today only `/go` calls
  it, and `/go` redirects to `/` under the new look: no anonymous user has been created since 2026-08-05 (111 total).
- **Checkout:** `checkout-modal.tsx` and `/api/whop/checkout` accept an anonymous user (no email needed). The webhook
  (`/api/webhooks/whop`) grants by the `supabase_user_id` metadata, so the grant lands on the anonymous id. The
  anonymous-user reaper keeps users with a subscription.
- **Waiting for the plan:** `src/lib/paywall/open.ts` checks `/api/subscription` for 25 s.
- **Claim:** `src/lib/onboarding/claim-account.ts` keeps the same user id (Google `linkIdentity`; email via
  `updateUser`). Its only button is in a legacy panel (`SealedWallCta`), unreachable under the new look; card 7 is new
  UI over the same id-keeping calls.
- **Build:** `POST /api/audiences/calibrate` `{handle, type:"personal", platform:"tiktok"}` (one Apify run, ~$0.05)
  and the build ring (`src/components/audience-next/building-view.tsx`). The build stores the scraped posts in
  `account_posts`, newest first: the first row is the latest post.
- **Test by link:** `POST /api/analyze` with `{ input_mode: "video_url", video_url }` (TikTok or Instagram, read
  from the link). The latest post comes from `GET /api/account-posts/latest?platform=tiktok|instagram` →
  `{ url, coverUrl, postedAt }` (server helper `getLatestPost(supabase, userId, platform)`), both built by the
  Instagram parity session (its PR1; names agreed 2026-12-07). The Test runs in a new thread whose active audience is
  the buyer's new audience.
- **Audience from a description:** the same calibrate route with `{description, type:"target", platform:"custom"}`.
  Used by the precompute script.
- **Discover niche keys and labels:** `src/lib/discover-next/niches.ts`.

### New

- **`src/components/funnel-next/` + `src/lib/funnel-next/`** (new look only):
  - `funnelStep(facts)`: a pure function from server facts + kept answers to the card to show.
  - `FunnelCards`: the card stack. The app behind it is blurred with an inline `filter: blur()` on the page container
    and made `inert`; the blur is a React inline style, as the app's other blurs are (Lightning CSS strips
    `backdrop-filter` from classes). Cards follow the new look's tokens; no accent on any button; primary actions are ink.
  - Card 7 and card 8 UIs over the reused claim and build calls.
- **`niche_teasers` table** (one row per tile + "Something else"): niche key, label, outlier count, the cover row
  (teardown ids + cover URLs + badges), the teaser video (teardown id), the stored Test output the card reads, the
  niche audience (profile + personas, enough to copy into a buyer's `audiences` row), engine version, computed at.
  Read by anyone, anonymous included; written only by the service role. One migration, applied through the SQL editor
  (`supabase db push` is unsafe here).
- **`scripts/precompute-niche-teasers.ts`:** `--dry-run` lists what it would run and prices it; `--niche <key>` runs
  one; no flag runs the rest. Each paid run only on the owner's word.
- **Return address:** the funnel's checkout returns to the funnel page (`/feed?funnel=paid`). Whop appends `payment`
  and `status`; the page reads `status` before treating the visit as a sale (`succeeded` → card 7; `failed` /
  `canceled` → card 6). Non-funnel checkouts keep `/settings?tab=billing&checkout=success`.
- **Buyer email on the grant:** the webhook stores Whop's buyer email on the subscription (today it stores none).
  Used by the plan move (Section 3).
- **`FUNNEL_V2` server setting:** `off` (today's flow, unchanged), `preview` (only a browser that opened
  `/?funnel=v2` gets the new flow, held in a cookie), `on`. A change needs a redeploy (Vercel env).
- **`/start` retired** when `FUNNEL_V2` is on (or previewed): it redirects into the new flow. It asks for an email code
  before paying and its `signInWithOtp` signs an anonymous visitor into a different user.

### Landing changes: in the shared pieces only

The owner ruled on 2026-12-07 that the landing is rebuilt section by section by another session (worktree
`~/virtuna-hero-steal`, uncommitted); `hero.tsx`, `close.tsx` and `landing.tsx` will be mostly rewritten. Agreed with
that session: this funnel touches only the two shared pieces the rebuilt sections consume. With `FUNNEL_V2` on or
previewed:

- **`start-link.tsx` (`StartLink`):** tap → `ensureAnonymousSession()` → `/feed?funnel=1`. An anonymous session no
  longer counts as signed in (today any session cookie shows "Open Attila" → `/home`): an anonymous visitor sees
  "Try Attila for $1" and resumes their cards. A real signed-in visitor keeps "Open Attila" (the `hasSessionCookie`
  behaviour `handle-start.tsx` has today moves into `StartLink`).
- **`price-words.ts` (`buildPriceWords`):** "No card to start" is wrong once the $1 comes before the personal build.
  The terms words (price, 3 days, then the plan, cancel any time) come from `buildPriceWords` for both the hero's
  line (`heroTerms`, added in the landing session's uncommitted tree) and `actionTerms`. Whichever change lands second
  rebases on the first.
- **`HandleStart`:** the rebuilt sections do not use it, so nothing to remove here.

### Instagram

Instagram buyers take the same path as TikTok buyers: handle → their own audience → their latest post tested.
Paste-a-link is dropped. The two entry points (`POST /api/audiences/calibrate` with `platform: "instagram"`, and a
Test from an instagram.com link) plus `getLatestPost` belong to the Instagram parity sub-project (own session, own
spec; owner 2026-12-07: "make sure instagram integration is here but also everywhere else on the platform available
and working"). Names are agreed between the two sessions before either spec is final. Until it ships, an Instagram
buyer gets the Section 3 fallback. `FUNNEL_V2` goes `on` only when Instagram works too.

## Section 3: errors (approved)

| Case | Behaviour |
|---|---|
| Card declined | Whop shows the reason inside the same checkout; the buyer stays on card 6 |
| Checkout closed without paying | Back to card 5; anonymous session and niche kept; a later visit resumes there (anonymous users are reaped after 30 days without a plan) |
| Off-site bank / 3DS step | Whop returns to the funnel page with `status`: `succeeded` → card 7, `failed` / `canceled` → card 6 with one sentence |
| Buyer new to Whop | The return address is the funnel page, so they come back to Attila (to be proven in the live walk with a new email) |
| Slow webhook | Card 7 does not need the plan and runs at once. Card 8 waits on the plan: the 25 s check, then a quiet "Unlocking your trial…" that keeps checking. The price is never shown twice |
| Email already registered, or the paid anonymous session lost (switched browsers, cleared cookies) | Sign in with an email code; if an anonymous user's grant carries that Whop buyer email and is unclaimed, the plan moves to the signed-in account. One server function covers both. If that account already holds an active plan, nothing moves and the card says so in one sentence |
| Email code not received | "Send again" and "use a different email" |
| Handle private, unknown, or with no posts | One sentence on card 8, then the fallback: the niche's precomputed audience is copied to the buyer (no Apify run); card 8 offers "Upload your latest video" (`video_upload`), and skipping it opens the niche's top video tested on that audience |
| Apify cap reached | The same fallback. A cap-out reads today as "check your handle is public": the build must tell the two apart and log the cap |
| Leaves during the build | The build continues on the server; on return card 8 shows its state |
| Instagram buyer before parity ships | The fallback |

Card 7 in TikTok's and Instagram's in-app browsers: Google refuses sign-in inside app web views (its
`disallowed_useragent` policy), and an email confirmation link opens Safari, a different cookie jar from the in-app
browser, which would lose the anonymous paid session. So card 7 is an email **code** typed into the card
(`updateUser({email})`, then `verifyOtp({type: "email_change"})`; the Supabase email-change template must carry the
6-digit code), and Google appears only outside in-app browsers (detected from the user agent).

Cost before the $1: zero per visitor. No Apify run and no engine call happens before payment.

## Section 4: testing (approved)

- **Unit (vitest), real logic, mocks only at the network edge:** `funnelStep` (order, resume, signed-in and has-plan
  skips); the Whop return reader (`status` values, missing params); in-app browser detection against real TikTok and
  Instagram user-agent strings; the teaser card's words hold no typed number.
- **Real database:** the plan move and the `niche_teasers` reads run once against the real schema inside a
  transaction that is rolled back. A mocked client cannot see CHECK constraints or silently failed writes.
- **Precompute:** dry run with a price → one niche, which the owner looks at → the rest. Each paid step on the
  owner's word.
- **Playwright on a production build**, one browser context opened at 390×844: cards 1→6, abandon and resume, return
  with `status=failed` and `status=succeeded` (Whop's network stubbed), and `FUNNEL_V2=off` leaves today's flow
  unchanged.
- **Real Mobile Safari:** the iOS Simulator (iPhone 17) for the cards and the blur.
- **Live, before anyone else:** `FUNNEL_V2=preview` on production. The owner opens `attilalabs.com/?funnel=v2` from
  inside TikTok's in-app browser (link sent to themselves in a DM), with a new `+alias` email Whop does not know: cards
  → $1 → back in Attila → email code → handle → first result. Then one abandoned checkout and one declined card. The
  trial is cancelled afterwards.
- **Before every merge:** `tsc`, `next build`, the full vitest suite, the funnel Playwright on a production build.

## Prerequisites the owner checks in the Supabase dashboard

Before `preview`: anonymous sign-ins on; manual identity linking on (Google `linkIdentity` needs it); the
"Change email address" template carries `{{ .Token }}`. The local `supabase/config.toml` has the first two off; the
production values cannot be read from here.

## Not in this spec

- Instagram parity (its own session and spec).
- The landing's sections (the landing session); this funnel changes only `StartLink` and `buildPriceWords`.
- The in-app paywall's lost action for existing users (non-funnel checkouts still land on `/settings`).
- Per-card analytics; the trial reminder email; privacy and terms pages.
