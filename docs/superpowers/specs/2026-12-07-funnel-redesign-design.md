# The $1 funnel: handle first, their own audience before the price

Status: **design approved section by section by the owner, 2026-12-07 (evening); this document awaits the owner's
review.** It replaces the teaser-first design approved earlier the same day (this file at `267870307`). Tasks 1–7 of
that design are built on `feat/funnel-v2`; section 2 says what happens to each.

## Why

The owner switched the lead magnet on 2026-12-07: *"users can add their tiktok / instagram handle and get their
audience built"*. A visitor's own audience, built before the price, is a personal result; the teaser-first design
showed a stranger's video tested on a generic niche audience and kept everything personal behind the $1. The cost is
one audience build per visitor who types a handle, paid before they pay.

No traffic exists yet: which design converts better is unmeasured.

## Owner rulings

Kept from the teaser-first design (do not re-open):

- `FUNNEL_V2` server setting: `off` (today's flow, unchanged), `preview` (only a browser that opened `/?funnel=v2`,
  held in a cookie), `on`. A change needs a redeploy.
- The account comes after paying: anonymous from the first submit. Saving it is an email **code**; Google only outside
  TikTok's and Instagram's in-app browsers (Google refuses web views; a confirmation link opens Safari, a different
  cookie jar, and loses the anonymous paid session).
- The webhook stores Whop's buyer email; a paid anonymous plan moves to the account whose email paid.
- Instagram must work everywhere on the platform (its own session); `FUNNEL_V2=on` waits for it.
- The checkout is Whop's white form, unchanged. The $1 trial is 3 days.

New, 2026-12-07 evening:

1. The lead magnet is the visitor's own audience, built before payment.
2. No niche path: no tiles, no niche teaser, no precompute.
3. A visitor without a usable account (private, no posts, none at all) builds the audience of a creator they name.
4. The handle field is on the landing (hero and close), as a shared piece the landing session places.
5. Two questions whose answers are used, both asked before the build starts ("Is @x you?" sets the build's type, "More
   views / More sales" its goal), then the live build. No question whose answer is thrown away. (Amended 2026-12-07
   night: the Test takes no lens, `src/lib/engine/types.ts:164-194`, so the goal question moved before the build,
   where `goalIntent` shapes the audience.)
10. "Confirm email" goes ON in Supabase (owner, 2026-12-07 night). Measured in supabase/auth `user.go` `UserUpdate`:
    with it off, an anonymous user's added email is applied at once and no code is sent, so card 7 could not work and
    a password account opened on a buyer's email would be confirmed at once.
11. Restore moves a plan only for a session signed in by an email code, a magic link, or Google whose identity email
    matches; any other session gets 403 `{ error: "verify_email" }` (owner, 2026-12-07 night; built in `e9d281b08`).
12. When the first Test needs an upload (the creator path, or no testable latest post), "Save your account" comes
    first and the upload card only after the save (owner, 2026-12-08), so the $1 is never held hostage by a missing
    video. A testable latest post still runs its Test under the save card (ruling 7).
13. The landing field asks for the @ only, no TikTok/Instagram pill (owner, 2026-12-08: "i dont want it seen there
    make it after the user puts in the @ to be asked"). A first card asks "Is @x on TikTok or Instagram?" (two equal
    answers) before "Is @x you?"; a pasted profile link names its platform and skips it. Supersedes the switch on the
    field in screen 1 and in Task 13.
6. The reveal shows the ring and its caption; the rest of the audience page is blurred; the Test of their latest post
   is the paid part.
7. After paying, the Test runs while the account is saved.
8. Over the per-IP daily free-build cap, the visitor pays first and the build runs after payment.
9. Apify moves to a paid plan (the owner handles it). The funnel has no Apify-cap path.

## Section 1: the screens (approved)

| # | Screen | Cost to us |
|---|---|---|
| 1 | Landing hero and close: a TikTok / Instagram switch (TikTok first; a pasted profile link sets it), the field "@yourhandle", the button "Build my audience, free". Submit → anonymous session → the app opens on the audience page's building view (`building-view.tsx`), blurred, with card 2 on top | none |
| 2 | "Is @x you?" Yes, it's me / No, a creator I look up to: the build's type (`personal` or `target`) | none |
| 3 | "What do you want from your next post?" More views / More sales: the build's `goalIntent` (`grow` / `sell`). **The answer starts the build** | 1 build |
| 4 | The live build: their avatar, name, followers, latest covers (the build stream's `evidence`) and the ring's stages | none |
| 5 | Reveal: the cards close; the audience page shows the ring and its caption sharp, the stat tiles and texts blurred, one locked card: "Your latest post, played to them — $1" (creator path: "Test your first video on them — $1") | none |
| 6 | Whop's white checkout (`checkout-modal.tsx`, unchanged) | $1 to the buyer |
| 7 | "Unlocking your trial…" until the plan lands; then the Test starts and "Save your account" (email code) sits on top while it runs. Creator path: "Upload your video" comes first | 1 Test |
| 8 | The result opens; the blur is gone everywhere | none |

A build is about $0.05 (the code's own estimate, `src/lib/billing/free-build.ts`; never measured) and takes "about
two minutes" (the app's own words; never timed). A Test is about 2¢ (the median engine price in the teaser dry run).
Section 4's live builds measure both.

- **Own handle unreadable** (private, unknown, no posts, too few to build from): the card says so in one sentence and
  offers "No posts yet? Use a creator you'd like to grow like" with a handle field → a `target` build of that @. A
  failed read makes no audience, so the free build is still theirs.
- **Creator path:** everything says "@creator's audience", never "your audience". After paying, the first Test is a
  video they upload (`video_upload`) on that audience.
- **Pay-first** (over the per-IP daily cap, or a second build after a successful one): cards 2–3, then "Your audience
  builds the moment you start — $1" → checkout → the build runs after payment with "Save your account" on top → the
  reveal with nothing blurred → the Test.
- **Resume:** the card shown is derived from facts the server holds (anonymous session, a build started or finished,
  an audience, a plan, a first result) plus the answers kept in this browser (handle, platform, is-it-you, lens,
  `paidAt`, `buildStartedAt`). Leaving at any point and returning to the landing reopens that card.
- **Members** (signed in, with a plan) see "Open Attila" instead of the field. "Already paid? Sign in" sits under the
  field. A signed-in visitor without a plan gets the field and the cards, no anonymous session.
- **No anonymous user without a submit:** the session is created in the browser on submit, so crawlers and link
  prefetching create no users.

The per-IP daily free-build cap starts at **3** (a constant; the owner may change it).

## Section 2: reused, new, removed (approved)

### Reused

- **Anonymous session:** `ensureAnonymousSession()` (`src/lib/auth/anonymous.ts`); the `(app)` layout and the
  middleware admit anonymous users.
- **The free-build gate:** `src/lib/billing/free-build.ts` (one successful audience per user outside a trial; a failed
  or thin read does not count). Its 402 (`trial_required`) is the pay-first trigger for a second build.
- **The build:** `POST /api/audiences/calibrate` `{ handle, type: "personal" | "target", platform,
  goalIntent: "grow" | "sell", name }`. The request is sent from the app page after card 3, so the landing's
  navigation cannot cut it. Its
  `evidence` event carries `handle`, `displayName`, `avatarUrl`, `followerCount`, `heartCount`, `videoCount`,
  `videos[{ coverUrl, views }]` (card 4). A `personal` build connects the account (`getOrCreateConnectedAccount`) and
  stores its posts in `account_posts` (`route.ts:436`); a `target` build stores neither, which is why card 2 comes
  before the build. The route drops frames on a closed stream and keeps building (Vercel cancellation is opt-in and
  off), so a visitor who returns mid-build polls for the finished audience.
- **The audience page** (ring-first, `/audience/[id]`): gains a `locked` mode for the reveal (ring and caption sharp,
  tiles and texts blurred with an inline `filter`, the locked card on top). A prop, not a redesign.
- **Checkout and plan:** Task 7's return address (moves from `/feed?funnel=paid` to the audience page with
  `funnel=paid`), the webhook's re-keying by `whop_membership_id`, `POST /api/funnel/restore`; Task 5's `whop_email`
  column and `move_paid_anonymous_plan`. `src/lib/paywall/open.ts`'s 25 s plan check.
- **The first Test:** `POST /api/analyze` `{ input_mode: "video_url", video_url }` with the latest post from
  `getLatestPost(supabase, userId, platform)` / `GET /api/account-posts/latest?platform=` (Instagram parity PR1,
  names agreed 2026-12-07), run with card 3's lens on the new audience. Creator path: `video_upload`.
- **Saving the account:** `src/lib/onboarding/claim-account.ts` keeps the user id: `updateUser({ email })`, then
  `verifyOtp({ type: "email_change" })`; Google `linkIdentity` outside in-app browsers.
- **Landing terms:** `buildPriceWords`'s `actionTerms` already says the free part first, then "$1 at your first
  test", which matches this flow. No change expected; checked when `HandleField` is placed.

### New

- **`HandleField`** (`src/components/marketing/attila/`, owned by the funnel, placed by the landing session in the hero
  and the close): platform switch, field, button, "Already paid? Sign in"; "Open Attila" for members. With
  `FUNNEL_V2` off or not previewed, today's `StartLink` renders, unchanged.
- **Cards** (`src/components/funnel-next/`, new look only): 2, 3, 4, the unreadable-handle card, the pay-first card,
  card 7 (unlocking, then the account save over the running Test), the creator path's upload card. Over the app, which
  is blurred with an inline `filter: blur()` and made `inert` (Lightning CSS strips `backdrop-filter` from classes).
  New-look tokens; no accent on any button; primary actions are ink.
- **`funnelStep`** (`src/lib/funnel-next/step.ts`), rewritten for this order, with its tests.
- **Per-IP daily free-build bucket**, in the same Upstash store as `rateLimitGuard` (`src/lib/http/rate-limit.ts`,
  which is per user, and a new anonymous session is a new user). Checked before a pre-payment build.

### Tasks 1–7 on `feat/funnel-v2`

| Task | Fate |
|---|---|
| 1 `FUNNEL_V2` switch | keep |
| 2 `funnelStep`, kept answers, Whop return reader | keep the return reader and the answers store (answers change: handle, platform, is-it-you, lens, `paidAt`, `buildStartedAt`; no niche); rewrite `funnelStep`'s order and tests |
| 3 niche tiles, teaser pick | remove before merge |
| 4 `FUNNEL_WORDS` | rewrite the words; keep the no-digit guard; remove `teaserLine`, `feedLine`, `teaserAction` |
| 5 migration | keep `whop_email` and `move_paid_anonymous_plan`; drop `niche_teasers` (applied, empty) in one migration, on the owner's word |
| 6 `scripts/precompute-niche-teasers.ts` | remove before merge; the paid precompute is not needed |
| 7 checkout return, webhook re-keying, restore | keep; its review is still owed; the return address moves to the audience page |

## Section 3: errors (approved)

| Case | Behaviour |
|---|---|
| Not a handle | One line under the field (`FUNNEL_WORDS.handle.invalid`); no session, no build |
| Own account private, unknown, no posts, too few to build from (`not_found_or_private`, thin read) | The unreadable-handle card with the creator @ field; the free build is still theirs |
| Build fails on our side (`provider_unavailable`, `timed_out`) | The route's existing "That's on our side, not your handle" sentence and "Try again" |
| Over the per-IP daily cap, or a second build after a successful one | The pay-first card |
| Leaves during the build | The build finishes on the server; a return in the same browser reopens card 4, or the reveal if it is done |
| Leaves at the reveal, or closes the checkout | The reveal stays with its locked card; a later visit resumes there. Anonymous users without a plan are reaped after 30 days, as today |
| Card declined | Whop shows the reason inside the checkout; the visitor stays there |
| Off-site bank / 3DS step | Whop returns with `status`: `succeeded` → card 7; `failed` / `canceled` → the reveal with "The payment didn't go through. Nothing was charged." |
| Slow webhook | "Unlocking your trial…": the 25 s check, then quiet re-checks. The price is never shown twice (`paidAt`) |
| Email already has an account, or the paid anonymous session is lost (other browser, cleared cookies) | Sign in with an email code; an unclaimed anonymous grant carrying that Whop buyer email moves to that account (`move_paid_anonymous_plan`). If that account already has an active plan, nothing moves and the card says so in one sentence. Blocked until the buyer email is written (owner input 2) |
| Code not received | "Send again" / "Use a different email" |
| Latest post missing after paying | The upload card |
| Test fails | "The Test didn't finish." and "Try again" |
| TikTok / Instagram in-app browser | Email code only; no Google, no confirmation link |
| Instagram before parity PR1 ships | The Instagram option is hidden in preview; `on` waits for parity |

## Section 4: testing (approved)

- **Unit (vitest), real logic, mocks only at the network edge:** `funnelStep` (order, resume, members skip, pay-first,
  creator path); handle and profile-link parsing with the platform switch; the Whop return reader; in-app browser
  detection against real TikTok and Instagram user-agent strings; the per-IP bucket's rules; the words hold no digit.
- **Real database, in a rolled-back transaction:** the plan move (ran clean 2026-12-07), the free-build gate and the
  latest-post read against an anonymous user's rows.
- **Live builds, each on the owner's word:** one real TikTok handle, one private handle, one creator handle, run as
  anonymous users. They measure the build's real cost (Apify's `usageTotalUsd`) and its duration.
- **Playwright on a production build**, one browser context opened at 390×844: field → cards → locked reveal → checkout
  (Whop stubbed) → `status=succeeded` and `status=failed`; a reload mid-build resumes; `FUNNEL_V2=off` leaves the
  landing unchanged.
- **Real Mobile Safari:** the iOS Simulator (iPhone 17) for the blur, the cards and the keyboard over the field.
- **Live, before anyone else:** `FUNNEL_V2=preview` on production. The owner opens `attilalabs.com/?funnel=v2` from
  inside TikTok's in-app browser, with a new `+alias` email Whop does not know: handle → reveal → $1 → back in Attila →
  email code → result. Then one abandoned checkout and one declined card. The trial is cancelled afterwards.
- **Before every merge:** `tsc`, `next build`, the full vitest suite, the funnel Playwright on a production build.

## Prerequisites (owner)

0. Supabase "Confirm email" ON (Auth → Providers → Email), before `preview`. Checked live once on the owner's word:
   a throwaway anonymous user adds a `+alias` email and gets `email_change_sent_at`, with `email` unchanged until the
   code is verified.
1. A paid Apify plan before `FUNNEL_V2=on`.
2. One real Whop webhook delivery JSON (buyer email replaced by `buyer@example.com`), saved as
   `src/app/api/webhooks/whop/__tests__/fixtures/delivery-2026-12-07.json`: unblocks the buyer-email write.
3. Supabase dashboard, before `preview`: anonymous sign-ins on; manual identity linking on; the "Change email address"
   template carries `{{ .Token }}`.
4. Upstash in production: the per-IP bucket fails open without `UPSTASH_REDIS_REST_URL` / `_TOKEN`, and whether
   production has them has never been measured.

## Coordination

- **Landing session** (worktree `~/virtuna-hero-steal`): places `HandleField` in the hero and the close; the funnel
  owns the part. Told once this spec is approved.
- **Instagram parity session** (spec on `docs/instagram-parity-spec`, nothing built): the funnel uses `parseHandle`,
  `POST /api/audiences/calibrate` with `platform: "instagram"`, `getLatestPost` / `GET /api/account-posts/latest`,
  and a Test from an instagram.com link (its PR1). Until PR1 is on `main`, the funnel runs TikTok only.
- **Audience page:** the `locked` mode is a prop on the ring-first page; the audience session is told before it lands.

## Not in this spec

- Instagram parity (its own spec). The landing's sections (the landing session).
- Caching a creator's build across visitors (log the handles first, to see whether repeats happen).
- The in-app paywall's lost action for existing users; per-card analytics; the trial reminder email.
