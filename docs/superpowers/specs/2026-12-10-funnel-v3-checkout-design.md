# Funnel v3, part 1: "Try Attila for $1" → 2 questions → locked → 2-step checkout

Status: **approved by the owner 2026-12-10 ("continue with your recommendation"), D1–D3 decided as recommended;
the probes and owner setup are listed under "Later".** Written from the approved prototype (v6, artifact
`Pn1ZwmEujxsTc8QbEqe8oj`, version `1796905492-4e41` / project files unchanged in `1796908377-69f4`). Part 2 (the first run
after paying) is `2026-12-10-funnel-v3-first-run-design.md`. Nothing is built.

## Why

The live funnel (`FUNNEL_V2=on` since 2026-12-08, #699) asks for an @ on the landing, then runs a 2–3 minute audience
build before the price. The owner wants the path of the best app funnels instead: a short interview, a locked screen
that shows what is set up for them, a 2-step checkout, and straight into the app. Everything before paying is
instant; the build moves to after the payment (part 2).

Our own numbers cannot decide anything yet (7 days to 12-10: 597 landing sessions, 12 start taps, 2 checkout opens,
1 paid, probably a test). The design rests on the research in the HANDOFF
(`~/virtuna-v1.1/.scratch/funnel-2026-12-10/HANDOFF.md`): few screens that personalise, an honest trial timeline,
email first for recovery mails.

## Owner rulings

Kept (do not re-open): the checkout is white, on phone and desktop (12-07); the $1 trial is 3 days (12-07); the app
and landing are dark (12-05); account after paying, anonymous until then (12-07); Instagram works everywhere (12-07).

From the prototype rounds (12-10): 2 questions, not 6; clean and clear, no particles or sheen; "platform accurate"
(the app's own ring, cards and words); the build runs after paying, in the background; keep the examples (labelled
"Example").

Answered 2026-12-10 (this session):

1. "Test" for every action and object; "simulated" only as a describing word ("1,000 simulated viewers").
   Renaming the app's "Simulate" skill to "Test" is its own small PR, outside both specs.
2. Buttons: the landing's unchanged ("Try for $1"; top bar "Try Attila for $1") · locked "Build my audience for $1" · checkout step 1
   "Continue" · checkout step 2: Whop's own pay button (D1); "Start my trial for $1" is not drawn.
3. The locked screen's first-Test line: **"First Test: see your result"** (owner: "something like see result";
   the words are Claude's, open to change in this review).
4. First-run Home opens its skills card on **Find** (part 2).
5. "I don't have an account yet": after paying, Attila asks for their niche and builds from it (part 2). The
   locked screen says so (screen 3).

## Decisions (owner 2026-12-10: Claude's recommendation, each)

- **D1. Step 2's pay button.** Whop's checkout element (`CheckoutElement`, what the app uses today) always draws its
  own order summary, its own email row and its own pay button; its words are Whop's, not "Start my trial for $1".
  Measured in `@whop/elements` 1.10.0 (`checkout.d.ts`): `buyerEmail`, `lockBuyerEmail`, `defaultValues`, `wallets`,
  no button label, no way to hide the summary. Our own summary and button need Whop's lower-level Payments elements
  (`payments.create("card")` + our button + `createConfirmationToken()` confirmed on our server), a new server path
  for a renewing trial that nothing here has run.
  **Decided: Whop's checkout element, as today** (the owner's 12-07 "Whop's form, unchanged"; one payment
  path; Whop owns 3DS, wallets and the receipt). Step 2 then has our title and footer around Whop's form; the v6
  summary rows and "Start my trial for $1" are not drawn by us. The alternative is a measured spike on the Payments
  elements first (not taken).
- **D2. The abandoned-checkout email** goes to an address typed into a checkout, to someone who has not bought.
  US law (CAN-SPAM) allows it with a working unsubscribe and a postal address; EU/German law treats it as
  advertising that needs consent first. Traffic is US English (owner, 12-10). **Decided: send it, US rules:
  one email, an unsubscribe link, the company's postal address in the footer** (the Impressum is already owed before
  paid traffic). The owner supplies the address.
- **D3. Mail timing needs a 15-minute cron.** Vercel runs crons more often than daily only on Pro; the Attila team
  is on a Pro trial until 2026-12-17. **Decided: stay on Pro.** The fallback is Supabase `pg_cron` + `pg_net`
  calling the same route (pg_cron is already used here), more moving parts.

## The switch

A new server setting **`FUNNEL_V3`**: `off` | `preview` (only a browser that opened `/?funnel=v3`, kept in a
`funnel_v3` cookie) | `on`. It is `FUNNEL_V2`'s switch made generic (`src/lib/funnel-next/switch.ts`,
`proxy-cookie.ts`, `server-switch.ts`, `use-funnel-on.ts` take the setting's name). With v3 on for a request it wins
over v2: the landing shows buttons, not the @ field, and `/start` is the new flow. With v3 off, everything is exactly
as today. A change needs a redeploy.

Order: build behind `off` → `preview` on production → the owner's live walk (Testing) → `on`. A cleanup PR after a
week on `on` deletes v2 and the 11-26 `/start` steps (section "Removed").

## Screens (phone first; desktop below)

| # | Screen | Network before it shows |
|---|---|---|
| 0 | Landing: every start button (hero, close, plan cards "Try for $1"; the top bar "Try Attila for $1"; words unchanged) opens `/start` | none |
| 1 | Goal: "What do you want from your next post?" More views / More sales | none |
| 2 | Account: TikTok / Instagram switch, the @ field, its echo card, Continue; "I don't have an account yet" | none |
| 3 | Locked: what is set up for them, "Build my audience for $1" | none (the session and the checkout are prepared behind it) |
| 4 | Checkout step 1 (white sheet): the dated trial timeline, email, Continue | none |
| 5 | Checkout step 2 (same sheet): Whop's form, email locked | Whop's form, prepared in advance |
| → | Paid: `/home?funnel=paid` (part 2) | |

Header on 1–3: the app's round Back and three segments (1, 2, 3 filled) with "2 quick questions" (`StartHeader`).
Each screen's step is in the address (`/start?step=goal|account|locked`); the checkout adds `&pay=email|card`, pushed,
so the browser's Back closes the sheet step by step. A reload or a return reopens the furthest step the kept answers
allow (`resolveStep`, as `/start` does today).

### 1. Goal

"What do you want from your next post?" / "Attila sets up your first Test around it." Two cards: **More views**
("Reach more people with every post.") and **More sales** ("Turn the people who watch into buyers."). A tap picks and
moves on after 360 ms. The answer is the app's lens: `grow` / `sell` (`IntentLens`). The tap also starts the anonymous
session in the background (below).

### 2. Account

"What's your account?" / "Attila reads your public videos and builds 1,000 simulated viewers who watch like your
audience." A TikTok / Instagram switch (TikTok first), the field `@`, and, once two characters are typed, the echo
card (initial, `@handle`, "TikTok · Attila reads your latest videos"). "Read only. Attila never posts for you."
**Continue** sits directly under the field, so it stays above the phone keyboard; dimmed until the handle reads.
A pasted profile link sets the switch (`readHandle`, `src/lib/funnel-next/handle.ts`). Nothing is fetched: the echo is
what they typed.

"I don't have an account yet" goes on to screen 3 without a handle (`noAccount`).

### 3. Locked

Above the fold, one hero: the app's pale ring (`PaleRing`, `src/components/audience-next/ring-card.tsx`), padlocked,
labelled "1,000 viewers".

- Title "Your audience is ready to build"; line "1,000 simulated viewers, built from your videos." (no account:
  "…built from your niche.").
- **Set up for you** card, three rows: the account (`@handle` · "Your account · TikTok"; no account: "Your niche" ·
  "Add it after you unlock"); the goal ("More views" · "Your goal"); the first Test ("Your latest post" · "First
  Test: see your result"; no account: "Your first video" · "First Test: add one after you unlock"), the last row
  padlocked.
- "Built on 10,283,914 analyzed videos" (the landing's counted figure, `SCALE.dataset`, `scale.ts`), then the pinned
  button **Build my audience for $1** and "3-day trial, then $49/mo. Cancel anytime." The price words come from the
  plan picked on the landing (`readPickedPlan`, default Creator) and from `TRIAL`; when the prepared checkout says
  the trial was refused (`trialApplied: false`: a signed-in account that used its trial), the button and the line say
  the plan's price instead (the modal's own denied words).

Below the fold (phone scrolls; the button stays pinned):

- **What a Test shows you · Example**: the result ring with coral leavers, "A third have left by 0:03", "No food on
  screen yet, and fast scrollers don't wait.", "Fix: open on the finished meal." Labelled Example (owner: keep the
  examples).
- **Same hook. Posted twice.** @meals.with.sierra on TikTok: "2M views · Posted first" and "604 views · Posted
  again", captions under the stills, never on them. Real posts, the creator's OK on file (12-09); data and stills from
  `flop-to-viral-data.ts` / `public/landing/vs/`.

No review, no testimonial, no persona account here. Proof is real or labelled Example.

### 4. Checkout step 1 (white)

Phone: a white bottom sheet over the dimmed locked screen. Desktop: a centred white dialog (below). Light tokens as
`checkout-modal.tsx`'s `WHITE_SHEET`.

- "How your trial works", a dated timeline: **Today**: "Everything unlocked for $1" / "Your 1,000 simulated viewers
  built and your latest post tested." · **{today + 2 days}**: "A reminder email" / "The day before your trial ends." ·
  **{today + 3 days}**: "Creator, $49/mo" / "Only if you keep it. Cancel before and you pay nothing more." Dates in
  the browser's locale ("Dec 12"): the reminder on today + (`TRIAL.days` − 1), the charge on today + `TRIAL.days`;
plan and price as on screen 3. The no-account path says "…built and your first
  video tested."
- **Email**, helper "Your login and the reminder go here." **Continue**, dimmed until the address reads
  (`/.+@.+\..+/`, trimmed, lower-cased).
- The v6 review slot is not drawn: no real review exists. It comes back only with a real one (a component that takes
  a review and renders nothing without one).

Continue moves to step 2 at once and, without waiting, stores the email (below).

### 5. Checkout step 2 (white)

Title "Start your trial", a Back to step 1 ("Change email"), then Whop's checkout element for the prepared session
with `buyerEmail` = step 1's email and `lockBuyerEmail` (D1). Under it: "Secured by Whop. Cancel anytime in
Settings." Whop shows card errors inside its form; the buyer stays there.

- Paid in the page (`onComplete`, `result: "payment"`): `checkout_paid` is tracked and the tab goes to
  `/home?funnel=paid`. Whop also navigates there itself (`returnUrl`), whichever is first.
- An off-site bank step returns to `/home?funnel=paid&status=…`; part 2 sends `failed` / `canceled` back to
  `/start?step=locked` with "The payment didn't go through. Nothing was charged." over the button.
- Closing the sheet keeps the locked screen; a later visit resumes there.

### Desktop

The same flow and words. Screens 1–2 in `/start`'s centred column (440 px). Screen 3 in two columns at ≥ 1024 px:
the ring left; title, Set-up card, button right; the Example and the Sierra pair below, with the button repeated after
them (the v6 desktop board). The checkout is a centred white dialog (480 px) holding both steps. After paying: Home
with the sidebar (part 2).

## Prepared behind the screens

"Everything before paying instant": no screen waits on the network. Three things run in the background, each started
by a tap, never on page load (crawlers and link prefetch create nothing):

1. **The anonymous session**, started by the goal tap (`ensureAnonymousSession`, which shares one sign-in between
   callers; it was measured at ~3 s). A signed-in visitor keeps their own account. Screen 3's button waits for it only
   if it is still running (spinner in the button).
2. **The lead row**, written when the session exists and again on each later answer: `POST /api/funnel/lead`
   (below) with goal, platform, handle or `noAccount`, the browser's funnel session id, then the email.
3. **The checkout**, prepared when screen 3 shows and the session exists: `POST /api/whop/checkout`
   `{ planId, trial: true, funnel: "v3" }` returns the `ch_` id and `trialApplied`; `loadWhop()` loads Whop's script.
   Kept for this visit. If preparing failed, the button prepares it again. If Whop refuses the prepared session when
   step 2 mounts (`onError`), one new session is made and mounted; a second refusal shows "Checkout didn't open. Try
   again in a minute." How long Whop keeps a `ch_` session usable is not documented: measured once during the build
   (open one prepared 2 h earlier).

## Server

### `funnel_leads` (new table)

One row per user who answered in this funnel. `user_id` (PK, FK `auth.users` ON DELETE CASCADE), `goal`
(`grow`|`sell`), `platform`, `handle` (null with `no_account`), `no_account` bool, `email`, `email_at`,
`funnel_session_id` (the browser's `numen.funnel.session`, so the server can join its events to the browser's),
`paid_at`, `abandoned_mail_at`, `unsubscribed_at`, `created_at`, `updated_at`. Part 2 adds the build and mail columns
it needs. RLS on; a user reads and writes only their own row. Applied by SQL in the dashboard, not `supabase db push`
(memory: the ledger drifts).

It exists because the server must hold what the browser alone holds today (map trap 1): part 2 starts the build
from it, and the mails need the email.

### `POST /api/funnel/lead`

Session required (anonymous is fine). Body: any of `goal`, `platform`, `handle`, `noAccount`, `email`,
`funnelSessionId`. Validates each (`readHandle`; the email rule above), upserts the caller's row, answers 204.
Rate-limited per user (`rateLimitGuard`). An email on a row whose user already has a confirmed account email is
ignored (they log in with theirs).

### `POST /api/whop/checkout` (changed)

- `funnel: "v3"`: `redirect_url` = `${APP_URL}/home?funnel=paid` (a server literal, no request value in it).
- `metadata.supabase_email`: the lead's email when the user has none (the anonymous buyer), so Whop's records carry
  it. The email Whop charges is the one locked in step 2, which is the same address.
- Nothing else changes: one trial per account, the affiliate code, the 503 for a missing plan id.

### The webhook (changed)

On the trial's `went_valid` for a user with a lead row: stamp `funnel_leads.paid_at`, write
`user_subscriptions.whop_email` from the lead's email (unblocks the plan move, `PLAN_MOVE_READY`, which the 12-07
spec left waiting for a delivery JSON), and record **`trial_started`** in `funnel_events` with the lead's
`funnel_session_id`: the one paid count that does not depend on the browser (map trap 4: `checkout_paid` fires only
from the page). Part 2 starts the build here too.

### Mails (new): sender, templates, one cron

- **Sender: Resend** (new dependency `resend`), from `Attila <hello@attilalabs.com>`. Owner: the Resend account, the
  domain's DNS records, `RESEND_API_KEY` in Vercel (and a redeploy). Nothing here sends mail today; Supabase sends
  only its auth codes.
- **Templates** as plain functions in `src/lib/email/` returning subject, HTML and text; no react-email. Dark-on-white,
  one button, the app's words. Every mail has the unsubscribe link (a signed token, `GET /api/email/unsubscribe`)
  and, from D2, the postal address.
- **`/api/cron/funnel-mail`**, every 15 minutes (D3), `CRON_SECRET` as the other crons. Each run sends what is due
  and stamps it in the same statement that picks it (`… RETURNING`), so two runs never send twice. Part 2 adds its
  ready mail to the same route.

| Mail | When | To | Says |
|---|---|---|---|
| Abandoned checkout | email given, no paid plan, ≥ 60 min since `email_at`, never sent, not unsubscribed | the lead's email | "Your audience is still ready to build" · "Build my audience for $1" → `/start?step=locked` (the same browser resumes; another asks the 2 questions again) |
| Trial reminder | `trial_ends_at` within 24 h, plan still trialing and not cancelled, never sent | the account email, else the lead's | "Your trial ends tomorrow" · "{date}: Creator, $49/mo, only if you keep it." · "Cancel in Settings" |

The reminder applies to **every** $1 trial, not only this funnel's: the timeline promises it. It is stamped on
`user_subscriptions.trial_reminder_sent_at` (new column). Its day comes from `trial_ends_at`, which the webhook stamps
on arrival; Whop charges on its own clock, a few seconds to minutes apart (map trap 7), well inside "the day before".
Settings' cancel is "Manage on Whop" (`src/components/app/settings/billing-section.tsx:156`), which sends the buyer
to Whop, where they sign in with the email they paid with; the mail's "Cancel in Settings" links to
`/settings?tab=billing`. Before launch: check whether Whop already mails its own trial reminder (two would be noise).

## Events (`funnel_events`)

One step per screen, a new name **`funnel_step`** (added to `FUNNEL_EVENTS`, no migration) with `{ step, flow: "v3" }`
and the answers known so far (`goal`, `platform`, `noAccount`; never the handle or the email). Steps: `goal`,
`account`, `locked`, `checkout_email`, `checkout_card`. Plus what exists: `landing_view`, `landing_start`,
`checkout_open` (step 4), `checkout_paid` (the page), and the new server `trial_started` (the webhook). Part 2 adds its
steps. The question this answers: where between `landing_start` and `trial_started` do people stop.

## Errors

| Case | Behaviour |
|---|---|
| Not a handle | Continue stays dimmed; on a pasted link that is not a profile, one line under the field (`FUNNEL_WORDS.handle.invalid`) |
| The anonymous session fails | Screen 3's button waits, then one sentence under it: "Something went wrong on our side. Try again." and the button tries again |
| The checkout cannot be prepared | The button prepares it on press; failing again: "Checkout didn't open. Try again in a minute." |
| Trial already used (signed-in account) | The plan's full price on the button, the line and the sheet, as the modal says it today |
| Card declined | Whop's reason inside its form |
| Off-site bank step fails or is cancelled | Back on screen 3 with "The payment didn't go through. Nothing was charged." |
| Leaves anywhere before paying | The answers stay in this browser; `/start` reopens the furthest step. With an email given, the one abandoned mail |
| A member (signed in, with a plan) | Every start button reads "Open Attila" (today's `StartLink`), `/start` sends them to `/home` |
| The lead write fails | Logged; the flow goes on (the build in part 2 falls back to the browser's kept answers) |
| TikTok / Instagram in-app browser | No Apple Pay or Google Pay there (the host's web view); Whop shows the card form. Apple Pay in Safari needs our domain added to Whop (owner, later) |

## Reused, replaced, removed

### Reused

- `/start`'s route and group (`src/app/(funnel)/start/page.tsx`, public, no app shell) and `StartFlow`'s machinery:
  the step in the address with Back walking it, the answers in local storage, `StartHeader`, `StepTitle`,
  `FIELD_BOX` / `FIELD_INPUT`, `PICKED`, the focus move on a step change, `start_step`'s pattern. Its four 11-26 steps
  are not reused (below).
- `readHandle` (`src/lib/funnel-next/handle.ts`), `ensureAnonymousSession`, `readPickedPlan` / `writePickedPlan`,
  `TRIAL` / `getPlan`, `PaleRing`, `SCALE.dataset`, `flop-to-viral-data.ts` and its stills, the `funnel_events` sink.
- `CheckoutModal`'s `WhopCheckout` (moved to its own file with two new props, `buyerEmail` and `lockBuyerEmail`, and
  an existing session id passed in instead of fetched) and `WHITE_SHEET`.
- `/api/whop/checkout`, the Whop webhook, `whop_email` and `move_paid_anonymous_plan` (12-07 migration), the switch.
- `StartLink` (`src/components/marketing/attila/start-link.tsx`): with v3 on, a visitor's button is a link to `/start`
  (as it was before v2), keeps the plan card's pick, and tracks `landing_start`.

### New

`src/components/funnel-v3/` (goal, account, locked, checkout sheet and its two steps, the flow), `src/lib/funnel-v3/`
(answers, steps, words, dates of the timeline), `funnel_leads`, `POST /api/funnel/lead`, `src/lib/email/` with the
Resend sender, `/api/cron/funnel-mail`, `GET /api/email/unsubscribe`, `trial_reminder_sent_at`, the `funnel_step` and
`trial_started` events.

### Replaced while v3 is on (the code stays until the cleanup PR)

- The landing's `HandleField` (hero and close) and `HandleStart`: the hero and close show `StartLink` buttons.
- `/start`'s v2 redirect to `/`.
- `FunnelCheckout` and the funnel's `CheckoutModal` path (the sheet replaces both for v3).

### Removed in the cleanup PR (after a week on `on`, on the owner's word)

Everything only the handle-first funnel uses: `src/components/funnel-next/` cards `platform`, `is-it-you`, `lens`,
`building`, `build-failed`, `unreadable`, `pay-first`, `funnel-flow.tsx`, `use-funnel.ts`, `funnel-overlay.tsx`;
`src/lib/funnel-next/step.ts`, `facts.ts`, `ip-bucket.ts` (no build runs before paying any more), `GET
/api/funnel/state`, the audience page's locked mode (`locked-card.tsx`, if nothing else uses it), `handle-field.tsx`,
`handle-start.tsx`; the 11-26 `/start` steps (`platform-step`, `niche-step`, `goal-step`, `account-step`) and
`src/lib/onboarding/start-steps.ts` where unused; `FUNNEL_V2`. Part 2 lists what it keeps from `funnel-next`
(unlocking, the account save, the first Test, the Whop return reader). The cleanup PR is listed by `knip` / grep at
the time, not from this list alone.

## Testing

- **Unit (vitest), real logic, mocks only at the network edge:** the step resolver (order, resume, Back, the
  no-account path, the payment-failed return); the timeline's dates (month ends, a locale); the email rule; the lead
  route's validation and upsert against an anonymous user (real database, rolled-back transaction); the checkout
  route's v3 redirect and `supabase_email`; the cron's picks (due / not due / already sent / unsubscribed / paid),
  each stamped once when two runs overlap; the templates hold no digit the data did not give them; the words: no
  "Simulate", no "simulate" as a verb.
- **Playwright on a production build**, one context per viewport (390×844 and 1440×900): landing button → goal →
  account → locked → step 1 → step 2 with Whop stubbed → `/home?funnel=paid`; the no-account path; a reload on each
  step; the browser's Back through the sheet; `FUNNEL_V3=off` leaves the landing and `/start` as today. Screenshots
  of every screen side by side with the v6 boards.
- **Real Mobile Safari** (iOS Simulator, the recipe in memory): the keyboard over the account field keeps Continue in
  view; the sheet over the keyboard on step 1.
- **Live, before anyone else:** `FUNNEL_V3=preview` on production. The owner opens `attilalabs.com/?funnel=v3` inside
  TikTok's in-app browser with a new `+alias` email: Try → goal → @ → locked → email → card → Home. Then one
  abandoned checkout (the mail arrives after an hour) and one declined card. The trial is cancelled afterwards; the
  reminder is checked on a trial whose `trial_ends_at` is moved in the database.
- **Before every merge:** `tsc`, `next build`, the full vitest suite, this funnel's Playwright on a production build.

## Later (owner 2026-12-10: noted, done later)

The build does not wait on these; each is needed before the step named.

1. **Before mail is sent from production:** a Resend account, DNS for attilalabs.com, `RESEND_API_KEY` in Vercel +
   redeploy; the postal address for the mail footer (D2). Until then the sender logs and sends nothing (built so).
2. **Before `FUNNEL_V3=on`:** `LANDING_MOCK_PROOF=off` + redeploy (mock proof is live on the landing, #692; this
   funnel draws none, the landing does); the live walk under Testing.
3. **By 2026-12-17:** the Attila Vercel team stays on Pro (D3); else the 15-minute cron runs daily.
4. **Before launch:** whether Whop mails its own trial reminder (two would be noise); Apple Pay: our domain added
   to Whop.

## Not in this spec

The first run after paying (part 2). Renaming the app's "Simulate" skill to "Test" (its own PR). Apple Pay domain
setup. The landing's own sections. A/B tests (no traffic yet).
