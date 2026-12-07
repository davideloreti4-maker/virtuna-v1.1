# Handoff 2026-12-07: the $1 checkout works live; the funnel is being redesigned

Scope the owner set: TikTok/Instagram traffic → landing → onboarding → the $1 trial payment → first result.
Previous handoff (still the source of the landing rulings): `docs/HANDOFF-2026-12-06-landing-funnel-rework.md`.

## Where it stands

- **The $1 trial can be bought and is granted.** Walked live on https://attilalabs.com twice, paid by the owner:
  Creator (account `davide.loreti4@gmail.com`, Google) and Studio (account `davide.loreti88+studio@gmail.com`).
  Both times the webhook granted the plan within ~20 s (`/api/subscription`: tier, `isTrial: true`, 50 credits,
  trial ends 2026-12-10).
- **The action the buyer clicked does NOT run after paying.** The tab leaves the page after payment:
  - with a `redirect_url` (before #662): to `/settings?tab=billing&checkout=success…` (still in our app);
  - without one (#662, live now): a buyer whose email is new to Whop goes to `whop.com/checkout/return` (enter a
    code to set up a Whop account), then to Whop's own hub `whop.com/virtuna/` behind a Whop terms modal. They never
    come back to Attila. **#662 made that worse.** First decision for the next session: revert #662 (put the
    redirect back) as a stop-gap, or wait for the redesign below, whose return address is the app itself.
- **The funnel is being redesigned** (owner, this session): brainstorm in progress, decisions below. Nothing is built.
- Steps 2–4 of the 12-06 work order are untouched: Safari + real iPhone check of the landing, PR #589, the
  "How do I cancel?" answer + proof material.

## Merged and live today (this session)

| PR | What |
|---|---|
| #657 | Checkout modal on **Whop Elements** (`@whop/elements-react` 1.10.0). Whop retired the `@whop/checkout` iframe: every session showed "This checkout is no longer available". Dialog capped at the screen and scrolls. One error sentence instead of "…session:" |
| #658 | Apple Pay domain file `public/.well-known/apple-developer-merchantid-domain-association` (owner verified Apple Pay in Whop: working) |
| #659 | Checkout is **white**, Whop's standard light form, on phone and desktop (owner ruling; memory `checkout-is-white-owner-2026-12-07`) |
| #661 | No offer line under the checkout title (owner) |
| #662 | No `redirect_url` on the Whop checkout configuration (see above: makes new buyers land on whop.com) |

Prod env fixes on Vercel project `maven` (not in git): `BILLING_ENFORCE_QUOTA=true` (it was not "true": the $1 wall
never opened for anyone); the six Whop plan ids; the owner set `WHOP_WEBHOOK_SECRET` and pointed the Whop webhook at
`https://attilalabs.com/api/webhooks/whop`. Cause: 14 vars written 2026-08-21 09:41 were EMPTY (memory
`maven-env-0821-batch-was-empty`). Still unmeasured from that batch: `UPSTASH_REDIS_REST_URL/TOKEN`, `CRON_SECRET`,
`APIFY_WEBHOOK_SECRET`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`.

Owner rulings today: trial stays **3 days** (Whop plans reset to 3 days by the owner; PR #589's 7 days is against it;
memory `trial-is-3-days-owner-2026-12-07`). Checkout white. Merge = deploy, only on the owner's word.

## The funnel redesign: decided so far (owner, AskUserQuestion, 2026-12-07)

1. **Teaser, then pay.** The visitor sees something about their niche before the $1; the full build comes after.
2. **Teaser from their niche, instant, precomputed.** ~15 niche **tiles** (from the library: content-creation 149,
   comedy 134 + comedy-entertainment 69, self-improvement 44, business 42, tech 29, health-fitness 26,
   beauty-fashion 26, lifestyle 26, education-science 25, food 22, relationships-family 19, art-design 14, travel 9,
   sports 7, career 7, finance 5; `outlier_teardowns.niche`). Per tile: one niche audience built from a description +
   one real Test of its top video, computed ONCE and stored (~$2.50 of engine). Nothing like this exists today:
   `audiences` holds 8 personal TikTok + 5 target/custom rows, no presets; `analysis_results` 99 rows, 4 users.
   Numbers on the teaser must be real Test output, never written by hand.
3. **Account after paying.** Anonymous session from the first tap (`src/lib/auth/anonymous.ts`, the `/go` funnel's
   mechanism); after the checkout: "Save your account" (Google or email). The claim dialog exists
   (`ClaimAccountDialog`, used by `src/components/onboarding/sealed-wall-cta.tsx`).
4. **First result after paying = their latest posted video**, tested on their own audience (TikTok; an Instagram
   buyer pastes a link). The build reads TikTok only; Instagram falls back to a niche-built audience.
5. **In the app from the first tap, blurred, quiz cards on top** (Sandcastles pattern; owner's screenshot: "Your feed
   is ready! We found successful channels in your niche…", avatars, Next, over a blurred dashboard). We have no
   creator avatars: the "ready" card shows video **covers** (`outlier_teardowns.cover_url`, plus handle and
   followers).

### Section 1 as last presented (owner had NOT yet approved it when the session was handed off)

| # | Card over the blurred app | Cost |
|---|---|---|
| 1 | Landing: one button "Start for $1" (no handle field). Click → the app (Discover), anonymous | none |
| 2 | Where do you post? TikTok / Instagram | free |
| 3 | Your niche: ~15 tiles; behind the blur Discover switches to that niche | free |
| 4 | "Your feed is ready": N videos in the niche that beat their creators' average, row of covers, Next | free |
| 5 | Teaser: the niche's top video, precomputed real result ("a third of 1,000 viewers left by 0:03") → "See it for your audience — $1" | ~$0 |
| 6 | Checkout: the white Whop checkout | $1 |
| 7 | Save your account: Google / email | none |
| 8 | Your handle (IG: niche in their words + a video link); build progress in the card, ~2 min | paid |
| 9 | Card closes, blur lifts: their latest post's result opens | paid |

Return address for Whop = the app itself; coming back reopens the card at step 7, so a page change at checkout
loses nothing. Leaving before paying keeps the anonymous session and niche (resume at the card they left). Open:
whether cards 4 and 5 merge.

### Next in the brainstorm

Confirm section 1, then present: section 2 (what is reused vs new: anonymous auth, checkout modal + route + webhook,
claim dialog, `/start` steps → cards, audience build, Test by URL; NEW: niche tiles + a one-off precompute script +
stored teaser results, the blurred-app overlay, removal of the hero handle field), section 3 (errors: checkout fails,
abandoned payment, slow webhook → the existing 25 s plan wait, Whop navigation, no posted videos, Instagram, Apify
cap), section 4 (testing: unit + Playwright on a prod build + one live $1 walk on a fresh `+alias`). Then write the
spec to `docs/superpowers/specs/`, the owner reviews it, then `writing-plans`.

**Coordinate:** another session reworks the landing today (#660, #663, worktree `landing-page-ui-redesign-9ed51d`,
memory `landing-cut-to-volumereel-2026-12-07`). Step 1 removes their hero's handle field (`handle-start.tsx`).

## Found on the way (not fixed)

- **Landing hero film behind the app** (#653 put "Score N/100" + Watching/Actions bars into the result page's first
  card; the film doesn't draw it). The landing tests stay green (they import none of #653's files). Re-check after
  #660/#663 before fixing.
- **Onboarding guide on a returning account** says "built from @handle" over a months-old audience.
- `/start` account step: a long email runs under the "Change email" label (no ellipsis).
- Whop store address is still `whop.com/virtuna` (old name); the owner can rename it in Whop.
- A buyer who leaves the page for a bank step has no return address while #662 is live.

## Owner to-dos

- **Cancel both trials before 10 Dec** in Whop: Creator ($49, on `davide.loreti4@gmail.com`) and Studio ($499, on
  `davide.loreti88+studio@gmail.com`; Whop user `davideloretistudio`). Also the `+creator` alias account exists, free.
- The "How do I cancel?" answer and proof material (creators, screenshots, numbers, a rating).

## How to look at it (additions to the 12-06 handoff's recipe)

- **The checkout without a Whop key locally:** a temporary client page that answers its own
  `fetch("/api/whop/checkout")` with a live `ch_…` id (copy one from a real checkout's network response) and
  renders `<CheckoutModal open planId="starter" trial />`; serve with `next dev` (`.claude/launch.json`); screenshot
  with headless Playwright (`@playwright/test`, one context per viewport). Delete the page before committing.
- **Real Mobile Safari:** the iOS Simulator (`iPhone 17`, iOS 26.2) reaches `localhost` directly; Playwright's own
  WebKit here is the wrong build (2311 installed, 2248 wanted).
- **Prod checks:** `/api/subscription` signed in (`usage.enforced`, tier, `isTrial`); an unsigned POST to
  `/api/webhooks/whop` answers 503 without a secret, 401 with one.
- `.githooks/post-commit` pushes every commit: rebasing after a commit leaves the PR on the pre-rebase commit
  (memory `merges-here-land-in-seconds`). Check main BEFORE committing.
