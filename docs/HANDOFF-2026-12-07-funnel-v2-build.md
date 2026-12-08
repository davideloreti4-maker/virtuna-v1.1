# Handoff 2026-12-07 (evening): the in-app $1 funnel — half built, design question open

**For the next session:** review and improve the funnel design with the owner (first question: handle-first or
teaser-first, below), revise the spec and plan, then build the rest. Nothing of this is live: production has
`FUNNEL_V2` unset (= off), and the branch is not merged.

## Where everything is

| What | Where |
|---|---|
| Branch | `feat/funnel-v2` (pushed), worktree `~/virtuna-v1.1/.claude/worktrees/funnel-redesign` |
| Spec (owner-approved, teaser-first) | `docs/superpowers/specs/2026-12-07-funnel-redesign-design.md` |
| Plan (13 tasks, amended during the build) | `docs/superpowers/plans/2026-12-07-funnel-redesign.md` |
| Build ledger + per-task briefs, reports, reviews | `.superpowers/sdd/2026-12-07-funnel-redesign/` in that worktree (gitignored: this machine only). `progress.md` is the ledger |
| Earlier handoffs | `docs/HANDOFF-2026-12-07-checkout-live-and-funnel-redesign.md` (PR #666), `docs/HANDOFF-2026-12-06-landing-funnel-rework.md` (owner rulings, rules) |
| Memory | `funnel-redesign-2026-12-07`, `checkout-is-white-owner-2026-12-07`, `trial-is-3-days-owner-2026-12-07` |

`main` has moved twice since the branch was cut (`3890f562c` → `a2981994d`; #668 is the landing hero and changes
`src/components/marketing/attila/price-words.ts`). Bring `main` into the branch with a merge (not a rebase: every
commit is already pushed) before Task 11.

## Done today

- **#667 merged and live:** reverted #662, so Whop's `redirect_url` is back and every buyer lands in Attila (the clicked
  action is still lost; the funnel's return address fixes that for funnel buyers).
- **Spec approved** section by section (teaser-first, see the spec). **Plan written** and amended.
- **Built on `feat/funnel-v2`, each task reviewed by an Opus reviewer (spec + quality) with fix rounds:**

| Task | What | Commits | Review |
|---|---|---|---|
| 1 | `FUNNEL_V2` switch (off / preview / on) carried by a `funnel_v2` cookie set in `src/proxy.ts` | `cf70ac4a1` | clean |
| 2 | `funnelStep` (which card), kept answers (`attila.funnel.v1`, incl. `paidAt`, `buildStartedAt`), Whop return reader | `374938dc0`, `aff973641` | clean after 1 fix |
| 3 | Niche tiles from the library: outlier = ≥2× on "vs their usual views"/"vs followers", cover in our bucket; badges and order are Discover's (`badgeOf`, "Biggest jump"); teaser = top TikTok outlier **under 100×** (owner ruling) | `631dd9faf`, `c714274be` | clean after 1 fix |
| 4 | `FUNNEL_WORDS` (no digit anywhere, test-guarded), `teaserLine` from the stored Test ("292 of 1,000 viewers left by 0:03"), `feedLine`, `teaserAction` | `dacefe140` | clean |
| 5 | Migration: `niche_teasers`, `user_subscriptions.whop_email`, `move_paid_anonymous_plan` (service role only; past_due keeps its plan; trial-used stamp survives) + rolled-back check + `getNicheTeasers` | `787081b7d`, `42af66628`, `14bcf2bae` | clean after 2 fixes |
| 6 | `scripts/precompute-niche-teasers.ts` (`--dry-run` / `--niche <key>` / `--all [--force]`; searches with real niche words; pages every library row; stores audiences `createAudience` accepts; reruns skip done niches but refresh tile fields) | `a1384627e` … `1afc9e63d` | clean after 2 fixes |
| 7 | Checkout returns funnel buyers to `/feed?funnel=paid` (`funnel: "v2"`, `CheckoutModal returnUrl`); webhook resolves the user by `whop_membership_id` first; `POST /api/funnel/restore` | `3d8d3e5f3` | **NOT reviewed yet** — buyer-email part deliberately deferred (see owner inputs) |

- **Task 7's implementer reported (unreviewed; full report `task-7-report.md` in the ledger folder):** 82/82 focused
  tests, tsc 0. Open points for its review:
  - `payment.failed` is NOT re-keyed: its `data.id` is a payment id, not a membership. After a plan move, a failed
    renewal records no `past_due` (a later `went_invalid` still ends the plan). Measure where a payment names its
    membership before changing it.
  - `/api/funnel/restore` always answers `none` until the buyer-email write lands (the function matches on `whop_email`).
  - The restore route calls the RPC through an untyped client (the generated DB types lack the new function).
  - `CheckoutModal` passes `returnUrl` to Whop only when set (an empty one would still have been sent); there is no
    permanent test that it is forwarded.
- **Migration APPLIED** to `qyxvxleheckijapurisj` on the owner's word (`apply_migration` "funnel_v2"); the rolled-back check
  ran clean on the real database (every assert held, nothing left behind). `niche_teasers` is **empty**.
- **Paid precompute NOT run.** The free dry run: 13 tiles (Content creation 104, Comedy 80, Business 31, Self-improvement
  27, Fitness 16, Tech 15, Family 13, Education 12, Lifestyle 12, Art 7, Beauty 6, Food 6, Something else 346);
  engine ≈ $0.24 for all 13 Tests (median 1.88¢) + 26 Apify runs (search + download) not priced.

## The open question (decide first, with the owner)

At the end of the session the owner asked: *"im really thinking about switching the lead magnet to users can add their
tiktok / instagram handle and get their audience built, how do we want to funnel it, quiz, payment, platform access
etc? whats the best converting to 1$ trial?"* The session recommended **handle-first** (not yet approved):

| # | Screen | Cost to us |
|---|---|---|
| 1 | Landing: one field "Your TikTok or Instagram handle" + "Build my audience, free" (platform read from what they type: `parseHandle`, Instagram parity PR1) | none |
| 2 | App opens blurred, anonymous; the build starts at once on the server; within seconds their avatar, followers, latest covers ("Reading @you: 20 videos") from the build stream's `evidence` event | 1 build (~$0.05, the code's own estimate in `src/lib/billing/free-build.ts`) |
| 3–5 | Quiz cards while it builds: niche (pre-picked from their videos), goal, "Your feed is ready" (outliers in their niche) | none |
| 6 | Reveal: their audience ring + one fact visible, the rest blurred; "Your latest post, played to them" locked → "See it for $1" | none |
| 7 | White Whop checkout | $1 |
| 8 | Save account (email code) | none |
| 9 | Their latest post's result opens at once (the audience is already built) | 1 Test (~2¢) |

Fallbacks (no handle, private, no posts, Apify cap): the niche path, using the precomputed teasers.

Trade-offs to put to the owner, unmeasured (no traffic yet):
- **For:** a personal "aha" before the price; a handle is a smaller ask than an email; the wait becomes quiz time;
  value seconds after paying.
- **Against / must-haves:** every visitor's build is paid before they pay. The free Apify accounts' $5/month cap covers
  ~100 builds a month at $0.05. Before paid ads: a paid Apify plan, a builds-per-device-per-day cap, and a cheap profile
  check (exists, public, has videos) before the full scrape. Instagram handles need the parity work (until then: niche
  path). This morning's teaser-first design was chosen partly to avoid this per-visitor spend.
- Email before payment: skip (no follow-up emails exist yet). Free browsing before payment: keep blurred; a freemium
  Discover is a separate owner decision.

**What survives either way:** Tasks 1–7 as built (switch, card logic, tiles and teasers as fallback/filler, migration,
checkout return, webhook re-keying, plan move). **What changes for handle-first:** card order (handle first), the build
before payment (with the spend cap), the reveal-and-pay card, `funnelStep`'s rules and tests, the words. Revise the spec
(owner approves), then the plan, then build.

## Owner inputs still needed

1. **The design decision above.**
2. **One real Whop webhook delivery** from the 7 Dec $1 purchases (Whop → Developer → Webhooks → the
   `attilalabs.com/api/webhooks/whop` endpoint → one delivery's JSON, email replaced by `buyer@example.com`). Nothing in
   the code reads the buyer email today; don't guess its path. Saved as
   `src/app/api/webhooks/whop/__tests__/fixtures/delivery-2026-12-07.json`, it unblocks Task 7's `buyerEmailOf` + the
   `whop_email` write (plan Task 7 Steps 1–4, the parts skipped).
3. **The paid precompute**, on the owner's word: `--niche comedy` first (show the stored sentence, the measured cost and
   the Apify usage), then `--all`. Command (from the worktree):
   `/Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh npx tsx scripts/precompute-niche-teasers.ts --niche comedy`
4. **Supabase dashboard**, before `FUNNEL_V2=preview`: anonymous sign-ins ON, manual identity linking ON, the
   "Change email address" template carries `{{ .Token }}` (card 7 uses a 6-digit email code: a confirmation link would
   open Safari and lose the in-app browser's anonymous session). The local `supabase/config.toml` has the first two off.
5. Later: merge (= production deploy), `FUNNEL_V2=preview` on Vercel (needs a redeploy), the owner's live walk from
   TikTok's in-app browser with a new `+alias` email, then `on` once Instagram works.

## Owner rulings today (do not re-open)

- #662 reverted as a stop-gap (#667, live).
- Teaser-first spec approved, cards 4 ("feed is ready") and 5 (teaser + $1) apart. *(Now under review: handle-first.)*
- Card 7 = email **code**; Google only outside TikTok/Instagram in-app browsers (Google blocks sign-in in web views).
- `FUNNEL_V2` = server setting off / preview / on; preview via `/?funnel=v2` cookie, for a live $1 walk on production.
- The webhook stores Whop's buyer email; a paid anonymous plan moves to the account whose email paid.
- Instagram must work "everywhere else on the platform" → the separate Instagram parity session; the funnel stays off
  until Instagram works.
- Teaser = top TikTok outlier under 100× (Discover's own noise rule; 67 of 347 qualifying rows are ≥100× artifacts).
- Migration applied (owner's word).

## Coordination

- **Instagram parity session** ("Instagram parity across the platform", branch `claude/zealous-perlman-9c5d28`; spec
  `docs/superpowers/specs/2026-12-07-instagram-parity-design.md`, its PR1 not merged). Agreed interfaces: the personal
  build takes `platform: "instagram"` on `POST /api/audiences/calibrate` (same stream); `parseHandle(raw, platform?)` →
  `HandleRef | null` (`{ platform, handle }`) in `src/lib/platform/video-link.ts`; `GET /api/account-posts/latest?platform=`
  → `{ url, coverUrl, postedAt }` / 404 `no_posts` (`getLatestPost(supabase, userId, platform)` in
  `src/lib/account-metrics/latest-post.ts`); `POST /api/analyze` `{ input_mode: "video_url", video_url }`; an upload on an
  audience whose platform is `"instagram"` runs as Reels. That session was stopped mid-turn at the end of this one.
- **Landing session** ("Attila landing page rebuild", worktree `~/virtuna-hero-steal`): the owner ruled the landing is
  rebuilt section by section. The funnel touches only `StartLink` (`start-link.tsx`) and `buildPriceWords`
  (`price-words.ts`); "Open Attila" stays for real members; an anonymous session no longer counts as signed in; the
  terms line ("No card to start") must change once the $1 comes before the personal build. A handle-first funnel
  changes what the landing asks for (a handle field again): agree it with that session.

## Deferred minor findings (from the ledger; triage before merge)

- Task 1: `proxy-cookie.test.ts` deletes the env var instead of `vi.stubEnv`; thin off-mode coverage; `cookieAction` takes
  presence not value (`on` + a cookie ≠ "1" → server on / client off); `useFunnelOn` never re-subscribes. On → preview
  keeps the cookie 30 days.
- Task 2: `firstResultId` = any Test, so a signed-in no-plan visitor with an old Test never sees cards; the plan guard
  relies on a niche kept in this browser; `paidAt` never expires and is per browser, not per user; small test gaps.
- Task 3: a teaser test can't tell "most viewed" from "highest multiple" among ≥100× rows; `asDiscoverCard`/`byJump`
  copy Discover code with no parity test; the last-resort teaser fallback has no id tiebreak.
- Task 4: "about two minutes" is a spelled-out number the digit guard can't see; the teaser test computes its expected
  value like the code (pin "292 …" / "191 …").
- Task 5: an anonymous `past_due` purchase is not movable (lookup requires `active`); no assert for the table revoke.
- Task 6: editing `NICHE_WORDS` is invisible to the rerun skip (use `--niche` or `--force`); search words also feed the
  enrichment bio; an empty cost read still prints NaN.
- Carry-overs written into the plan text: Task 8 writes `paidAt` on a succeeded return and on in-modal completion,
  draws a cover badge only when non-null, asserts `teaserAction()`; Task 9 retries the plan move ~30 s while the grant
  lands; Task 10 adds one test that runs `WritableAudienceSchema` on a stored-shape audience.

## How the build ran (keep doing it this way)

`superpowers:subagent-driven-development`: one Opus implementer per task from a brief extracted with the skill's
`scripts/task-brief`, then an Opus reviewer on `scripts/review-package BASE HEAD`, fix rounds by resuming the
implementer, a scoped re-review, the ledger line. Reusable instructions sit in the ledger folder
(`implementer-instructions.md`, `reviewer-instructions.md`, `re-review-instructions.md`, `global-constraints.md`).
Reviews caught real defects every time (a reload showing the price twice, Discover-incompatible badges, a past_due
account losing its plan, audiences too long to copy): keep the reviews.

Commands (from the worktree): vitest `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <paths>`;
tsc `node node_modules/typescript/bin/tsc --noEmit -p .`; the script's typecheck
`node node_modules/typescript/bin/tsc -p scripts/tsconfig.precompute.json`; build with placeholder env
`env NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder node node_modules/next/dist/bin/next build`.

Rules: Opus sub-agents only; `.githooks/post-commit` pushes every commit (check `main` before committing); merging
deploys to production, only on the owner's word; the database is shared by dev and prod (migrations and paid runs only
on the owner's word); never name `.env.local` in a command from a worktree (use `run-with-env.sh`); after any `/clear`,
call `ListAgents` before editing files (a Task 7 implementer may still be finishing its report).

## Also still open from the 12-06 work order

Safari + a real iPhone on the landing; PR #589 (keep Studio and $499; its 7-day trial is against the 3-day ruling); the
"How do I cancel?" answer and proof material from the owner.

## Prompt for the next session

> Continue the Attila $1 funnel. Read `docs/HANDOFF-2026-12-07-funnel-v2-build.md` on branch `feat/funnel-v2`
> (worktree `~/virtuna-v1.1/.claude/worktrees/funnel-redesign`; call ListAgents first), the spec and plan it names, and
> the ledger `.superpowers/sdd/2026-12-07-funnel-redesign/progress.md`. First, with superpowers:brainstorming, review and
> improve the funnel with me: handle-first (the recommendation in the handoff) vs the approved teaser-first, quiz,
> payment, what is free before the $1, cost caps, what converts best to the $1 trial. Ask me one question at a time.
> Then revise the spec for my approval, amend the plan, review Task 7 (`3d8d3e5f3`, unreviewed), and build the rest
> with Opus sub-agents (subagent-driven-development, a review after every task). Ask me before: any migration, any paid
> run, any merge, any FUNNEL_V2 change. I still owe you: the design decision, one Whop webhook delivery JSON, the word
> for the paid precompute, and the three Supabase dashboard settings.
