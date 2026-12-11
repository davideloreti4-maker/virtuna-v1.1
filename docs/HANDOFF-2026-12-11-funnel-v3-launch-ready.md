# Handoff: funnel v3 → launch-ready (2026-12-11, for a fresh session)

The owner's words (2026-12-11): "do a couple quick fixes from the screenshot and then handoff into fresh context do all the
todo and get the funnel launch ready … ill do my todo's later".

## Read first

1. This file.
2. `docs/HANDOFF-2026-12-11-funnel-v3-part2.md`: what was built, how it was verified, the merge with main, and what a merge
   changes in production.
3. The screens as they are today (production build of the merged tree, test data):
   `.scratch/funnel-v3-screens/1-before-paying-phone.png`, `2-after-paying-phone.png`, `3-other-states-phone.png`,
   `4-desktop.png`.
4. The owner's three marked-up screenshots: `.scratch/funnel-v3-screens/feedback-2026-12-11/`. They are `1-goal-and-account.png`,
   `2-toasts.png` and `3-build-sheet.png`.
5. Project memory `funnel-v3-quiz-paywall-2026-12-10.md` (in `~/.claude/projects/-Users-davideloreti-virtuna-v1-1/memory/`).

## Where things are

- **PR #744 (draft, MERGEABLE):** https://github.com/davideloreti4-maker/virtuna-v1.1/pull/744
  - Worktree `~/virtuna-funnel-v3`, branch `docs/funnel-v3-spec`.
  - It holds parts 1 and 2, with origin/main `70787974f` merged in (`3782629aa`).
  - This handoff is one local commit ahead of origin.
- **Both migrations are APPLIED to production** (12-11, `funnel_v3_leads` + `funnel_v3_builds`, checks passed). Never apply
  them again.
- `FUNNEL_V3` is not set in production, so the funnel is off. The site and Home render as today; this was checked.
- **Commits:** always `git -c core.hooksPath=/dev/null commit …`. The post-commit hook pushes to the PUBLIC repo.
- **Pushing:** push verified fix commits to #744's branch. The owner asked for the PR (12-11) and "get the funnel launch
  ready". **Never merge #744.** Merging deploys, and that is the owner's step after his to-dos.
- **Before you push:** `git fetch` and `git rev-list --count HEAD..origin/main`. If main moved, merge it in again; never
  rebase this branch.

## Job 1: the owner's design feedback (2026-12-11)

Verbatim:

> on the first 2 pages add nice icons to the options and for instagram + tiktok, everywere remove read only attila never.. -
> change the cta on 3 remvoe the $1, what the right cta here, start my trial, buld my audience etc. and maybe we add a
> subcribtion selector as page on on checkout? improve the ui design on the popup [toasts] this doesnt seem nice, make the
> screen match the rest of the platform better [build sheet] and improve the ui and ux. add more nice ui proof and case
> study on the checkout page. in general keep the noise low, all the pages dont feel smooth and clean yet, it needs to be
> easy and no friction.

### The fixes, with where they live

**F1. Icons on pages 1 and 2.**
- Goal options "More views" / "More sales": `src/components/funnel-v3/goal-screen.tsx`.
- The TikTok / Instagram toggle: `account-screen.tsx`. The same component runs compact on Home's inline account step.
- The app already uses Phosphor: `locked-screen.tsx:3` imports `TrendUp`, `Handbag`, `TiktokLogo`, `InstagramLogo`. Reuse
  that set, in the same weight and size as the app's icons. Keep it monochrome (accent dosage rule in CLAUDE.md).

**F2. Remove "Read only. Attila never posts for you." everywhere.**
- `FUNNEL_V3_WORDS.account.readOnly`, `src/lib/funnel-v3/words.ts:21`.
- Remove every render of it and its tests.
- `git grep "never posts"` for any other copy.

**F3. The locked screen's CTA: no "$1".** Today it reads "Build my audience for $1" (`words.ts:37`). The abandoned mail's
button repeats it (`mail-words.ts:10`). The owner asks what the right CTA is.
- **Recommendation:** "Build my audience". It finishes the headline "Your audience is ready to build".
- The line under the button carries the price once: "$1 for 3 days, then $49/mo. Cancel anytime." Today it reads "3-day
  trial, then $49/mo…" and never says $1 before the sheet.
- Checkout step 1's button: "Start my trial".
- Spec D1 still holds: Whop draws its own pay button, so "Start my trial" can only be ours on the email step.
- Decide it yourself (see "How to run Job 1") and say why in the results message.

**F4. "Maybe" a plan selector as checkout page 1.**
- The server already takes `planId: starter | pro | studio` with `trial` (`src/app/api/whop/checkout/route.ts:55`).
- Production has the env NAMES `WHOP_TRIAL_PLAN_ID_{STARTER,PRO,STUDIO}`; their values were not checked.
- Plans: Creator $49, Pro $99, Studio $499 a month, each with the $1 / 3-day trial (`src/lib/pricing.ts`).
- Prototype it, and compare it with the friction he asked to avoid ("easy and no friction"):
  - **(a)** its own first step;
  - **(b)** a compact choice inside step 1, Creator preselected (one tap to change).
- Recommend (b) unless the screens say otherwise.
- If it's built, everything downstream must follow the chosen plan:
  - step 1's dated timeline ("Creator, $49/mo");
  - the trial reminder mail;
  - the "already paying" guard;
  - the webhook's tier.
- Decide it yourself after the review (see "How to run Job 1"), and say why in the results message.

**F5. The toasts** (`feedback-2026-12-11/2-toasts.png`): "doesn't seem nice, make the screen match the rest of the
platform better".
- There are three top toasts: "Trial started · $1 paid", "Your simulated audience is ready · View" and "Your first result
  is in". Words: `src/lib/funnel-v3/first-run-words.ts:65-68`. Fired by `first-run-provider.tsx` (~l.258-265) through the
  app's shared toast.
- On the phone they cover Menu and New chat for 5 s (an open owner item, which this fixes).
- **Direction ("keep the noise low"):**
  - Drop "Trial started"; the status line under the greeting already says it.
  - Say "ready" and "result in" in Home's own status line and card, not as banners.
  - Keep at most one quiet notice, and only when the buyer is on another page.
  - Whatever stays must look like the rest of the new look, never cover the top bar, and follow `docs/DESIGN-SYSTEM.md`
    ("Next look").

**F6. The build sheet** (`feedback-2026-12-11/3-build-sheet.png`, `src/components/home-next/first-run/build-sheet.tsx`):
"improve the ui and ux".
- **Today:** a big dot ring; three checked steps; "Your first result is in. It's on Home."; a "From your videos · 12 read"
  card with a thumbnail; "See your first result".
- **Problems:**
  - The ring dominates.
  - Finished steps are noise once done.
  - "12 read" is unclear.
  - The title, the line and the button say the same thing three times.
- **Direction:**
  - While building: one clear progress, the current step, and roughly how long it takes.
  - When ready: a title, one line saying what it was built from, and one action.
  - The ring smaller, or the platform's own audience visual.
- The stopped (thin / failed) sheet needs the same pass.

**F7. Proof and a case study on the checkout page.**
- **Real proof only.** Memory: the paywall's proof must be real, and `LANDING_MOCK_PROOF` is still unset (mock ON) in
  production.
- The real case: @meals.with.sierra, the same hook posted twice, 604 → 2M (UGC test ep1). It is already on the landing and
  under the locked screen ("Same hook. Posted twice.").
- `src/components/funnel-v3/example-result.tsx` is the locked screen's labelled Example.
- Fit a short proof strip / case card into step 1 of the sheet (`checkout-sheet.tsx`) without making it long.
- No invented reviews, testimonials or counts. "Built on 10,283,914 analyzed videos" was already on the page; check where
  the number comes from before repeating it.

**F8. A smoothness and noise pass on every page.** Fewer words and fewer elements per screen, the same spacing, and smooth
transitions between steps. Things already seen:
- The header says "2 quick questions" but shows three segments.
- The account step shows the @ field and then a preview card that repeats the @.
- First-run Home stacks the first-Test card, "Test a video you haven't posted" and Find/Plan/Post.
- Memory to honour: `feedback_clean_clear_visuals` (plain statements, fewer sections, nothing over the picture, no
  AI-sounding words) and the owner's earlier "make it clean and clear … platform accurate".

### How to run Job 1 (owner 2026-12-11: review it yourself and decide)

The owner does not want to be asked during Job 1. For every fix, F1–F8:

1. **Review it through three lenses before deciding:**
   - **UI design:** does it match the rest of the new-look platform and `docs/DESIGN-SYSTEM.md`? Is it monochrome and
     quiet, with consistent spacing?
   - **UX:** fewest taps and fewest words, no friction, every state handled (loading, error, phone keyboard, a short
     phone screen).
   - **Perception:** what a cold TikTok/IG visitor feels at each step. Does it look premium and trustworthy, is the price
     clear and not scary, does it sound human and not AI-written, does anything feel like a trap?
2. **Look at real renders before and after:** production build, phone 390×844 and desktop 1440×900.
3. **Decide and build.** Where there are options (the CTA, the plan selector (a)/(b) or none, the toasts, the build sheet,
   the checkout proof), pick the one the review supports. Write each decision and its one-line reason in the ledger.
4. **At the end, send the owner the finished screens** (before/after overview sheets), plus the list of decisions with
   their reasons. He reviews the result, not options.

House preferences that apply (memory): `feedback_clean_clear_visuals` (plain statements, fewer sections, nothing laid
over the picture), `feedback_decide_and_proceed`, and the earlier "make it clean and clear … platform accurate". A big
layout change still needs real captures before and after (`feedback_home_stays_as_before`). The v6 prototype artifact, for
reference: https://claude.ai/artifact/Pn1ZwmEujxsTc8QbEqe8oj.

- **Process:**
  - `superpowers:brainstorming` for the design pass (answer its questions yourself, from this file and the memory), then a
    short plan.
  - Subagents per memory `feedback_opus_subagents` (read it before the first spawn): opus implementers, sonnet reviewers,
    at most two workers.
- **Verify every change:**
  - Unit tests of the touched files, tsc, `next build`.
  - Both funnel e2e specs; update their copy and shot assertions.
  - New overview sheets (`tools/sheets.cjs`) and the flag-off look, all on a production build.
  - **Build the e2e once with production's flags too: `NEXT_PUBLIC_CONCEPT_V8` unset.** Production has it off, and every
    e2e so far ran with it on.

## Job 2: launch-ready to-dos

### The owner's (TickTick → Maven, tag `funnel-v3`, 10 tasks; he does them later; don't redo, remind)

1. Resend: add attilalabs.com and send Claude the DNS records.
2. Supabase Auth: custom SMTP via Resend (`smtp.resend.com`, 465, user `resend`, password = API key, sender
   `hello@attilalabs.com`), then raise the email rate limit. **Critical:** per Supabase's docs, the built-in email only
   delivers to org team members, so buyers get no codes without it.
3. Vercel (Attila team, project `maven`): `RESEND_API_KEY` + `MAIL_POSTAL_ADDRESS`, both production.
4. Merge #744, then tell Claude (post-deploy check + probes).
5. Vercel Pro before 2026-12-17 (the `*/15` cron fails every deploy on Hobby).
6. Supabase "Change email address" template → "Confirm your email for Attila".
7. `LANDING_MOCK_PROOF=off` before `FUNNEL_V3=on`.
8. `FUNNEL_V3=preview`, then a real $1 walk in TikTok's in-app browser.
9. Four small design calls: the toast over the menu; the thin build's 3 lit arcs; "Use a different @"; the skills card cut
   at 375×667. F5/F6 may settle some of them.
10. An inbox for `hello@attilalabs.com` (replies bounce).

### Claude's, in order

1. **When he sends Resend's records:** add them to Vercel DNS (`vercel dns add attilalabs.com …` with `--scope attila16`;
   the CLI's default login is the new account). Check them with `dig`. He clicks Verify.
2. **After he merges #744 (the deploy takes ~4 min):**
   - Live Home is unchanged; the screens match `tools/run/flag-off-base-e4c1d6f7d-member-phone.png`.
   - The scheduled `/api/cron/funnel-mail` answers 200 with its `ran` counts in the runtime logs (`CRON_SECRET` is set).
     Read SCHEDULED fires, never a manual curl.
   - The Whop webhook logs are clean.
3. **The probes before `preview`** (plan part 2, "Later" 2-3):
   - **(a)** The confirm link in a second browser. This needs his SMTP and template first.
   - **(b)** One real build through `POST /api/builds/run` for a throwaway user: time `queued → done` and its Apify cost.
     The Apify account is the free one, $5/mo cap: check it first.
4. **claim-account and link-return** don't use the shared `safeNext` (fixed in #744 for login and `/auth/callback`).
   Check their redirect validation against `//` and `/\` paths.
5. **Optional, on his word (a production DB change):** `revoke select on public.funnel_leads from anon`. It's the GraphQL
   advisor finding; RLS already returns anon zero rows.

## Facts found 2026-12-11 (don't re-measure)

- **Production env (names only, checked 12-11):** run `vercel link --yes --project maven --scope attila16` in a scratch
  dir, then `vercel env ls production --scope attila16`.
  - **Missing:** `RESEND_API_KEY`, `MAIL_POSTAL_ADDRESS`, `FUNNEL_V3`, `LANDING_MOCK_PROOF` (unset = mock proof ON),
    `NEXT_PUBLIC_CONCEPT_V8` (unset = off).
  - **Set:** `CRON_SECRET`, `NEXT_PUBLIC_NEW_LOOK`, `NEXT_PUBLIC_AMBIENT_V2`, `BILLING_ENFORCE_QUOTA`, every `WHOP_*`
    (the three trial plan ids included).
  - `HomeNext` (the first run's home) needs only `NEW_LOOK` + `AMBIENT_V2` (`composer.tsx:3916`, `:4734`).
- **The sender:** `MAIL_FROM = "Attila <hello@attilalabs.com>"`, `src/lib/email/send.ts:5`.
- **attilalabs.com DNS:** on Vercel (`ns1/ns2.vercel-dns.com`), with no MX and no TXT.
- **Supabase project:** `virtuna-v1.1` = `qyxvxleheckijapurisj` (eu-west-1). Migrations go through the connector's
  `apply_migration`, as earlier ones did. Main's `20261210120000` column exists, though the list doesn't record it.

## Tools (`.scratch/funnel-v3-screens/tools/`, git-ignored, on disk here)

- **`run-e2e.sh`:**
  - Builds the branch with the e2e env, then runs part 2's first run, part 1's checkout, the landing suite and the flag-off
    look.
  - It binds every server to 127.0.0.1 and stops each one.
  - Logs go to `tools/run/`.
  - It takes ~15 min: the landing suite alone is ~11 min, with 11 known stale failures that match a main build.
  - Run it in the background and wait in the foreground. A background dev server dies when the turn ends.
- **`sheets.cjs`:** overview sheets from `test-results/` into `.scratch/funnel-v3-screens/`.
- **`flag-off-look.cjs <label> <baseUrl> <outDir>`:** `/home` signed in through a stand-in Supabase on `:54321`, for a member
  and an anonymous user, on phone and desktop. It asserts no `/api/funnel/*` request and no first-run element.
