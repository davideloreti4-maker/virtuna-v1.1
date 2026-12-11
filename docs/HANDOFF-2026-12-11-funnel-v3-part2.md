# Handoff: funnel v3 part 2 (the first run after paying): built and verified, waiting on the owner (2026-12-11)

## Where things are

- Worktree `~/virtuna-funnel-v3`, branch `docs/funnel-v3-spec`, head = this handoff's commit. The branch is based on
  `e4c1d6f7d` and holds both parts: part 1 to `7766d9066`, part 2 from there on.
- **Every commit is LOCAL ONLY** (`git -c core.hooksPath=/dev/null commit`; the post-commit hook pushes to the PUBLIC
  repo). The branch is not on the remote. No push, PR or merge without the owner's word.
- Specs: `docs/superpowers/specs/2026-12-10-funnel-v3-checkout-design.md` (part 1) and
  `docs/superpowers/specs/2026-12-10-funnel-v3-first-run-design.md` (part 2).
- Plans: `docs/superpowers/plans/2026-12-10-funnel-v3-checkout.md` (18 tasks) and
  `docs/superpowers/plans/2026-12-10-funnel-v3-first-run.md` (22 tasks). **Both are done.**
- Part 2 ledger: `.superpowers/sdd/2026-12-10-funnel-v3-first-run/progress.md` (git-ignored, on disk here only). It
  holds every ruling, every deferred minor (`grep "minor (deferred"`) and every owner note (`grep OWNER`).

## Part 2: what was built (behind `FUNNEL_V3`, off by default)

After the $1, the buyer goes straight to Home and the audience builds on the server, whether or not the tab is open:

- `audience_builds` + `20261210160000_funnel_v3_builds.sql`.
- The build is queued on the trial grant (`onTrialStarted`).
- `POST /api/builds/run` is the runner. `runCalibration` is shared with `/api/audiences/calibrate`, and every write
  names its user.
- Progress is written on the build's row.
- The 15-minute cron also restarts stalled builds and sends the ready mails it missed.

Home's first run, on the phone and desktop:

- The face ring, the status line and the first Test card.
- A niche card when there is no account; an upload row when the latest post can't be tested.
- The build sheet, and the sidebar's Audience row.

The first Test runs in the browser when the audience is ready. Other pieces:

- A Test sent from the field waits for the buyer's audience and is not run on General.
- The ready mail signs the buyer in only when the address is the lead's own confirmed one.
- `/auth/confirm` signs a mail's link in by its token hash in any browser, and answers HEAD so a mail scanner never
  spends the token.
- The email confirm line, and the plan move: on for v3's confirm sheet only.
- An anonymous buyer's Settings has "Manage on Whop".
- Whop's failed or canceled return goes back to the locked screen.

57 part-2 commits (`7766d9066..HEAD`, this handoff included); 98 on the branch since `e4c1d6f7d`.

## Task 22, final verification (2026-12-11)

| Check | Result |
|---|---|
| `npx tsc --noEmit -p .` | 0 errors |
| `next build` (e2e recipe env, placeholder Supabase) | ok, 139/139 pages |
| Full unit suite (`NODE_OPTIONS=--no-experimental-webstorage npx vitest run`, run alone) | 23,581 passed / 5 failed. Each failure was read, then sorted below. |
| eslint on the 144 TS files part 2 touched | 0 errors; 7 warnings, all present at the part 1 base, byte for byte |
| Playwright, part 2 (`--project=funnel-v3-first-run`, FUNNEL_V3=preview) | 10/10 |
| Playwright, part 1 (`--project=funnel-v3`, same build and server) | 18/18 |
| Playwright, landing (`--project=landing`, FUNNEL_V3 unset, FUNNEL_V2=preview) | 67 passed, 11 failed, 3 skipped. **The same 11 fail on a build of the base `e4c1d6f7d`**, test for test (stale landing checks: the pill ×3, proof, first screen). |
| FUNNEL_V3 unset, `/home` signed in (member + anonymous, 390×844 + 1440×900) | 200; no `/api/funnel/*` request, no first-run element, no page error. **All four screenshots are byte-identical to a build of `e4c1d6f7d`** with the same stand-in. |

The 5 suite failures:

1. `session-401-coverage`: a real regression from Task 18. The poll's URL put a template inside a path segment, which
   the 401 guard cannot resolve. **Fixed in `909559089`**: the path is one literal; same request.
2. and 3. `audiences/__tests__/route.test.ts` (calibrate success + A7): a stale test from Task 3's `runCalibration`
   refactor. It mocked `createAudience` / `updateAudience`, while the pipeline now calls `createAudienceAs` /
   `updateAudienceAs`. As a result, the route answered "couldn't save your audience", and the thin/failure tests'
   "nothing written" checks passed vacuously. **Fixed in `906657a1c`**: the test mocks the `…As` writes and pins the
   session user. Not a product bug (tsc is clean; the real module exports both).
4. `type-scale` (`shell/place-top-bar.tsx` `text-[17px]`): fails the same way on `e4c1d6f7d`. Not this branch's.
5. `library-posted` (focus after "Add posted link"): passes alone, both here and on the base. A load flake.

After the two fixes, the affected files pass: 12 files / 162 tests. tsc is 0 and eslint is clean. The full suite was
not re-run after the fixes, because both fixes are confined to one test file and one fetch line.

Not verified here (from the plan, unchanged):

- `/auth/confirm` with a real `email_change` token in a second browser (probe a).
- A real build through `POST /api/builds/run` on Vercel: `after()` to `maxDuration` 300, time and cost (probe b).
- The ready mail's magic link (`generateLink`'s `hashed_token` comes from the docs).
- The plan move end to end.
- Real Mobile Safari.
- The field's upload hold in a real browser (it needs a storage stand-in; unit-tested only).

## 🔴 origin/main moved: the branch no longer merges cleanly

Five commits landed on main after `e4c1d6f7d`: #735, #737 and #738 (phone), #739 (engine) and #741 (usage meter phase
4). A dry merge (`git merge-tree --write-tree HEAD origin/main`) conflicts in 7 files:

- **Billing (#741, "the weekly usage meter is the only meter")**:
  - Files: `credit-gate.ts`, `quota.ts`, `tools/chat/route.ts`, `route-wiring.test.ts`, `route-meter-gate.test.ts`,
    and `credit-gate-usd.test.ts` (deleted on main, modified here).
  - #741 removed `BILLING_METER` and the `cost` argument. Its `chatGate` still skips EVERY anonymous user.
  - The final fix wave's `e27c3cab1` made only a SEALED anonymous visitor skip (so a $1 buyer's chat is metered).
  - Resolution: main's signature without `cost`, plus the `sealed` argument and rule; main's legacy
    `/api/analyze/[id]/chat` (now gated by #741) passes its own `sealed`; the branch's usd test cases move into main's
    replacement test.
- **`shell/next-shell.tsx`**: main changed the phone page's top edge (#735/#737/#738). The branch only wraps the shell
  in `FirstRunProvider` and adds `<BuildSheet />`. Resolution: take main's file, wrap it again.

After resolving: tsc, the full suite, and both funnel e2e runs again.

## What a merge to main changes in production, whatever FUNNEL_V3 says

Every merge to main deploys.

- **Run with the flag off:**
  - The Whop webhook's `onTrialStarted` runs for every trial and reads `funnel_leads`.
  - The 15-minute cron's four jobs read `funnel_leads` / `audience_builds`.
  - Each read sits in its own try, so without the migrations they log errors and break nothing. **Apply both migrations
    before the merge**: `20261210150000` and its check, then `20261210160000` and its check
    (`supabase/checks/20261210_funnel_v3_*_check.sql`).
- **Live behaviour changes:**
  - A paying anonymous user (today's v2 $1 buyers) is no longer sealed (`7d91bcf59`).
  - That user's chat is metered like a member's (`e27c3cab1`).
  - `/auth/confirm` exists.
  - `safeNext` refuses `//` paths.
- **The `*/15` cron:** a Hobby plan rejects the whole deploy. Keep the Attila team on Pro after 2026-12-17.
- **`RESEND_API_KEY`:** setting it turns on the trial reminder for every $1 trial.

## Owner's list (from part 1 and part 2; nothing here blocks the code)

1. The migrations, above.
2. Resend account + DNS for attilalabs.com + `RESEND_API_KEY`; `MAIL_POSTAL_ADDRESS`. No mail is sent before both.
3. Supabase "Change email address" template → "Confirm your email for Attila" (plan part 2, "Later" 4).
4. `LANDING_MOCK_PROOF=off` before `FUNNEL_V3=on`.
5. Before `preview`: probe (a), the confirm link, and probe (b), one real build through the runner.
6. Production has `NEXT_PUBLIC_AMBIENT_V2` and `NEXT_PUBLIC_CONCEPT_V8`? The new Home (and so the first run) needs both.
7. Calls left to the owner (ledger `OWNER`):
   - A shared toast covers Menu/New chat on the phone for 5 s.
   - A thin build's face ring still shows 3 lit arcs.
   - The thin niche's secondary button still says "Use a different @".
   - The skills card foot is cut on a 375×667 phone.
   - An email can be squatted with password sign-up before the trial moves there (pre-existing).
   - Live main has the same `safeNext` hole (a separate quick PR was offered).
8. A live walk in TikTok's in-app browser under `FUNNEL_V3=preview`.

## Next session

1. The owner's word on: resolving main's conflicts (recommended: merge `origin/main` into the branch, no history
   rewrite), then push + a PR (parts 1 and 2 together, 98 commits; or split).
2. After the merge into the branch: tsc, the full suite, both funnel e2e runs (recipe in
   `e2e/funnel-v3-first-run.spec.ts`'s header), the landing suite.
3. Commit/push only on his word. Merging to main = deploying: the migrations first.
