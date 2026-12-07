# Handoff 2026-12-06: landing, `/start` and paywall rework

Scope the owner set: TikTok/Instagram traffic → landing `/` → `/start` → the $1 trial payment → onboarding.
Everything inside the app after that belongs to other sessions.

## State right now (2026-12-07): merged and live

- **Merged and deployed.** PR #649, squash commit `cfc983eb2` on `main`, 2026-12-07 08:55 UTC, on the owner's word.
  The worktree `~/virtuna-v1.1/.claude/worktrees/hello-3dcf32` and its branch `claude/hello-3dcf32` are done with;
  start new work from `main` in a fresh worktree.
- Gate on the merged commit: `next build` passes; `tsc` 0 errors; Playwright landing spec 78 of 78 on a production
  build; vitest 20,288 passed with 2 load flakes outside this change (`feed/read-degradation`, one Library focus
  test), each passing alone three times out of three.
- Checked on https://attilalabs.com at 1440 and 390 right after the deploy: the new hero and "Start for $1"; the
  film with no empty tile in 965 and 593 composited frames; the six panels as built; the three plan cards with
  Studio; the logo wall as ruled; no placeholder text; no console errors; no failed requests; no sideways scroll;
  a typed handle lands on `/start?step=niche` with TikTok picked (text that cannot be a TikTok handle opens the
  first step, as designed).
- **The Audience panel was redrawn before the merge.** Main (#645) rebuilt the app's Audience page; the panel now
  draws it at "Who they are": the small ring (the app's `RING_SCALE`, 0.63) over or beside the ten rows, the open
  group's row tinted, the sheet over it. `__tests__/app-words.test.ts` holds its words and its scale to the app's.
- The panels are drawings of app screens. When `main` changes `src/components/audience-next`, `result`,
  `thread-next` or `discover-next`, run the tests in `src/components/marketing/attila` and compare the panels with
  the app: the words test catches a renamed string, not a moved layout.
- Not checked anywhere: Safari and a real phone (every recording is Chromium); a real $1 checkout.
- Review pictures, before and live: `.scratch/landing-review/` in the old worktree (gitignored, this machine only).

## To start the next session (copy and paste)

```
The landing + /start + paywall rework is MERGED and LIVE (PR #649, commit cfc983eb2 on main, 2026-12-07).
Read docs/HANDOFF-2026-12-06-landing-funnel-rework.md first and treat its "Owner rulings" and "Rules this work
rests on" as settled. Scope is TikTok/Instagram traffic → landing → /start → the $1 trial payment → onboarding.

Start in a fresh worktree from main. Do these in order, asking me before each:
1. Walk a real $1 checkout on https://attilalabs.com: Creator first, then Studio. Check the "Unlocking your
   trial…" state and that the action I clicked runs afterwards. I do the payment steps myself.
2. Check the landing in Safari and on a real iPhone: the hero film (the video tile must never be empty), the six
   panels, the handle field into /start.
3. PR #589 (7-day trial): make sure it keeps Studio offered and its public-plans guard allows Studio and $499.
4. Ask me for the "How do I cancel?" answer and the proof material (creators, screenshots, numbers, a rating).

The landing's panels copy app screens. If main changed src/components/audience-next, result, thread-next or
discover-next, run the tests in src/components/marketing/attila and compare the panels with the app.

Tools for looking at the page are in the handoff ("How to look at it"). Use only Opus sub-agents. After any
/clear, call ListAgents before editing files. Merging deploys to production: never merge without my word.
```

## The three items the first session left: done 2026-12-06 and 07 (second session)

1. **Hero film.** The tile can no longer be empty: its picture stays painted under the clip, and the clip is shown
   (opacity only) once it is running. The tile's picture is now the clip's true first frame
   (`public/landing/creator-f0.webp`, `EXAMPLE_CLIP_FIRST` in `sample.ts`): `creator.webp` turned out to be frame 30
   (about 0:01.2), so every play start used to cut to another pose. Measured on a production build with
   `film-probe.mjs` (every composited frame): 1,092 frames at 1440 and 703 at 390, three play starts each, 0 flat
   tiles, and the frame before and after each start is the same picture.
2. **Panels at 390 and in the 680 stage.** Found and fixed: thread tops sliced (a 32 px fade at the top of a
   thread's view); the strategist losing her question and the answer's first line on a phone (the engine now holds
   the thread from the top, question first, when the finished answer is too long for the frame); the group sheet
   covering the ring (phone frame 560 instead of 400, and the wide dialog stands 24 px above the frame's foot, under
   the ring); Brain's "above rest" running out of its card on phones (the row mirrors the app's narrow layout: name
   96, the curve scaled to what is left); Discover's second row cut at the stage's foot (it fades); the foot fade
   dimming the message field of the two chat panels (off there); tablets 640 to 1023 take the 640 stage height.
   Cost: the platform is 3,731 px at 393 (was 3,571); the page is 18.7 phone screens (was 18.5).
3. **Playwright landing spec.** Run on a production build: 78 tests. Three failed on the first run, all in the
   spec, none in the page (the FAQ count formula predated the reorder; the brain's pixel check assumed a light
   stage). See "State right now" for the last run.

## What was built

Landing (`src/components/marketing/attila/`):

- **Hero:** first line "10,283,914 videos analyzed" counting up once (`count-up.tsx`, figure in `scale.ts`);
  headline "See the exact second viewers scroll away." + grey "Before you post."; a TikTok handle field with
  "Start for $1" (`handle-start.tsx`, a plain GET form to `/start`); under it "Free setup: 3 questions, about
  2 minutes, no card. $1 at your first test: …" (`price-words.ts` `actionTerms`); then the proof slots.
- **Hero film v2** (`hero.tsx`, `hero/*`): the app's result screen only, server-rendered finished result as the first
  frame, no Home/wait/chat scenes, no tilt, no pan. Loop: rest → play → Brain (desktop only) → rest; 10 s desktop,
  7 s phone (was 26.6 s). Window 1292×1004 design px on desktop, 393×840 on phone (drawn 262×560).
- **Logo wall** (`logos.ts`, `band.tsx` `Wall`): Made for TikTok, Instagram, YouTube · Built on Qwen, Gemini ·
  Coming soon Claude, ChatGPT · A product of Attila Labs · Coming soon to the App Store.
- **Tour** (`platform/**`): six panels redrawn from the real app screens, test first ("Test the video. Then make the
  next one."); one stylesheet of the app's tokens (`platform/app.module.css`); `__tests__/app-words.test.ts` runs the
  app's real functions on the example account.
- **Ledger** (`ledger.tsx`, `ledger-data.ts`): eight real library posts with followers, views, multiple and a link;
  one line with the library's size.
- **How it works** (`method.tsx`): "It's a simulation." in four ruled cells, including what it can't do.
- **Proof slots** (`proof.tsx`, `proof-data.ts`): results cards, receipts wall, founder block, rating, creators count.
- **Pricing** (`price.tsx`, `price-words.ts`): "Test 5 videos for $1."; a ruled "What $1 gets you" strip; three cards
  (Creator, Pro, Studio) that lead with videos tested a month, an example month, and "$1 today, then $X a month"
  under each button; the compare table folded behind "Compare every feature".
- **FAQ** reordered and rewritten; close line states what is free and what the first test costs.

`/start` (`src/components/start/`, `src/lib/onboarding/`): `?handle=` preselects TikTok and opens on step 2;
`?plan=` is stored (`src/lib/paywall/picked-plan.ts`, key `attila.plan.v1`); the false trial-email promise is gone.

Paywall (`src/lib/paywall/`, `src/components/app/reading-limit-dialog.tsx`, `checkout-modal.tsx`): checkout uses the
picked plan (Studio too); after `checkout_paid` it waits for the plan to land (polls `/api/subscription`, 25 s cap)
and runs the action the user clicked; the wall says what the dollar buys.

Analytics: new funnel event `landing_start` (`where`, and whether a handle was typed).

## Owner rulings (2026-12-06). Do not re-open

- Headline as above. Price on every button. A terms line under the hero button.
- No guarantee on the page.
- **Studio ($499) is on the landing.** The Whop trial id for Studio will be set later by the owner; the landing ships
  with the card regardless.
- **Gemini stays on the wall** as "Built on". No key work is wanted.
- Claude and ChatGPT are being added by the owner: on the wall as "Coming soon" until the code calls them.
- Company is **Attila Labs** (not Numen Machines). "Coming soon to the App Store" is on the wall, words only.
- Hero number: the owner's dataset count is 10,283,914 (held outside this app's database).
- Proof: "use mock everywhere for now". The owner will supply real creators, screenshots, own numbers, a rating.
- Privacy and terms pages: left out for now.
- The compare table is folded (my recommendation, accepted by silence; say so if asked).
- The owner works by voice, wants Hormozi-style conversion AND an Attio-grade premium feel, wants only UI the app
  really has, and allowed Fable and Opus sub-agents.

## Rules this work rests on (each has a test)

- **Declined twice:** "#1" / "best" claims, and OpenAI/Anthropic logos as "Built on". `words.test.ts` bans rank
  claims; `logos.test.ts` lets a model be "Built on" only while `src/` calls it, and goes red (by design) the day
  Claude or ChatGPT is called, telling you to move the cell to kind `model`.
- **Proof is real-only in production.** A slot renders only with `NEXT_PUBLIC_PROOF_PREVIEW=true` (dashed, tagged
  PLACEHOLDER). Never set that flag in Production. Never type an invented name, quote or number into `proof-data.ts`.
- **Numbers have one home.** Counts in `scale.ts` (with the SQL that produced them; `dataset` is the owner's figure),
  prices and trial terms only via `price-words.ts` from `src/lib/pricing.ts`. `words.ts` may not contain a typed
  price, "N days" or "N credits".
- **Only real app UI** in the film and panels. The audit that drove this found no landing imitation matched the app.
- Ledger: scraped-pool rows only, no creator handle in page words, the "no connection to Attila" note stays.
- An earlier ruling removed a "trial track" (Today / then / cancel box) from pricing: do not re-add one.
- Team seats and API access are NOT real in the app: `TEAM_SEATS_LIVE = false` in `price-words.ts`; API never claimed.

## Open items

- **PR #589 (7-day trial, yearly) conflicts with this work.** It marks Studio `offered: false` and adds a
  `public-plans` guard that bans "Studio", "$499" and `PLANS` in marketing folders. The owner now wants Studio ON:
  #589 must keep Studio offered and its guard must allow it. Its `trial-words` guard and two paywall tests are also
  expected to clash (which wall a creator with an audience sees on a first Test). The landing follows `pricing.ts`
  automatically for 7 days / 100 credits ("Test 10 videos for $1.").
- Untested against a real checkout: the paywall's "Unlocking your trial…" state and replay; a Studio pick. Until
  `WHOP_TRIAL_PLAN_ID_STUDIO` is set, a Studio "Start for $1" ends at the $499 plan (checkout shows the true price).
- Page length in production: 16.4 screens desktop, 18.5 phone; pricing alone is six phone screens. Cutting the three
  app pieces under the cards (`price/pieces.tsx`) on phones would save about one.
- Copy still old on the path: the Home paywall variant ("9 more people to write for"), `trialRequiredMessage` and
  `credit-gate.ts` sentences, the checkout modal's wording. Left because #589 rewrites those files.
- A "How do I cancel?" FAQ answer needs the real cancel path from the owner.
- The hero handle field is TikTok-only (the audience build reads TikTok); an Instagram visitor may type an IG handle.
- From the MinoAI teardown, not built: show the visitor's own avatar, follower count and weakest video back to them
  in `/start` before the email step.
- Before paid traffic: the free audience build runs on the $5/month Apify cap; no privacy/terms pages; the trial
  reminder email does not exist (`REMINDER_EMAIL_LIVE = false`).
- No measured accuracy exists (no backtest); the page promises none.
- "Numen Machines" remains in two legacy footers (flag-off pages), deliberately untouched.

## How to look at it (the Browser pane cannot screenshot while hidden)

- `.claude/launch.json` (gitignored) has two servers: `landing-preview` (dev, port 3011, proof preview ON) and
  `landing-prod` (`next start`, port 3012, needs a build made with the same three `NEXT_PUBLIC_*` placeholders).
  Start with `preview_start`, stop as soon as you are done looking.
- Build as visitors get it: `rm -rf .next && NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
  NEXT_PUBLIC_SUPABASE_ANON_KEY=preview-only-not-a-key node node_modules/next/dist/bin/next build`.
- `.scratch/landing-tools/` (gitignored): `capture.mjs <url> <outDir> <desktop|mobile> [tiles]` (viewport tiles + page
  text + measurements), `record.mjs <url> <outDir> <mode> <seconds> <intervalMs> <scrollY> <cols>` (a frame sheet:
  the only way to judge motion), `flow.mjs <outDir>` (landing → `/start` checks; its port is hardcoded to 3011).
  Added in the second session: `film-probe.mjs <url> <outDir> <desktop|mobile> [seconds]` (every frame the
  compositor draws, the hero tile measured in each, `starts.jpg` with the frames round each play start; a
  screenshot sheet can miss a one-frame fault, this cannot) and `panels.mjs <url> <outDir>
  <mobile|desktop|tablet|stacked|w360> [times] [only]` (the six panels at a few moments each, one sheet).
- A sub-agent started before a `/clear` keeps running and keeps writing files. Call `ListAgents` before editing.
- Tests on Node 25 need `NODE_OPTIONS=--no-experimental-webstorage`. Never `pkill` vitest.
- Any shell command naming `.env.local` is denied here; the placeholders above are enough for public pages.

## References studied (captures in the old session's scratchpad, may be gone)

volumereel.com, sandcastles.ai, getstanley.ai, attio.com, contenthooks.ai (MinoAI). What each taught is in the
memory note `landing-offer-rework-2026-12-06`.
