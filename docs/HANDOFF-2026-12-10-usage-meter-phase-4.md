# HANDOFF 2026-12-10 — usage meter phase 4 (remove the credit meter): ship it as a PR

## The job for the next session

Phase 4 is BUILT, REVIEWED and CHECKED, all of it **staged, nothing committed**. The owner chose (2026-12-10):
**commit, push, open a pull request. Do NOT merge**: merging to `main` deploys production (~4 min), and that needs his
word again.

So: fold in the newest `main` → re-run the checks → commit → push → open the PR → report the URL. Then stop.

## Where everything is

- Worktree: `/Users/davideloreti/virtuna-v1.1/.claude/worktrees/usage-meter-phase4`
- Branch: `claude/usage-meter-phase4`, local only (never pushed). Its ref was moved to origin/main `e4c1d6f7d` with no
  commit; the whole change sits in the index on top of it (66 files incl. this doc). `.env.local` is in the worktree
  (gitignored; never read it).
- Plan: `docs/superpowers/plans/2026-12-10-usage-meter-phase-4.md`. Spec: `docs/superpowers/specs/2026-12-08-usage-meter-design.md`
  (§12 "Phase 4 as built" appended = the PR description's core).
- SDD ledger, per-task reports and reviews (gitignored): `.superpowers/sdd/2026-12-10-usage-meter-phase-4/` —
  `progress.md` (read first), `final-review.md`, `final-fix-report.md`, `task-7-report.md` (checks + live check),
  `task7-suite.log`, `task7-shots/`.

## What the branch does (one paragraph for the PR)

The weekly dollar meter (live in prod behind `BILLING_METER=usd` since 2026-12-09) becomes the only meter: the credit
meter, the `BILLING_METER` flag and every `cost` parameter are gone; the verdict, `/api/subscription`'s `usage` and the
402 carry a percentage and a reset instant only (no `used` / `limit` / `cost`; wire slug `credit_quota_exceeded`
unchanged); `reading_events` still gets one row per delivered action (the entitlements count them) with `credits: 0`
(column is NOT NULL DEFAULT 10; no DDL); the client reads one usage shape and one 402 shape; no skill shows a price;
the landing's price words no longer build the unused credit cards (visible words byte-identical to live);
`pricing.ts` has `BILLABLE_ACTIONS` instead of `CREDIT_COSTS` and no credit export. The legacy
`/api/analyze/[id]/chat` is now gated (`chatGate`) and metered, walls a sealed anonymous visitor (403
`verdict_sealed`, a pre-existing hole the final review found), and counts a turn only when its answer saved.

## Checks already run (on the tree folded onto `e4c1d6f7d`)

- tsc 0; eslint: 0 new errors/warnings vs main (main itself has 37 errors / 38 warnings, so `--max-warnings=0` fails on
  main too: gate on "no new").
- vitest: 22,923 pass, **1 fail = `type-scale.test.ts` on `shell/place-top-bar.tsx` `text-[17px]`, which fails on main
  too (#732/#733); this branch touches neither file.**
- `pnpm build` 0.
- Local live check vs the shared DB (e2e account, `USAGE_BUDGET_OVERRIDE_USD` test budget): Hooks pack wrote a
  `reading_events` row with `credits = 0`; the chat turn at the budget got a 402 `{percentUsed:100, resetsAt,
  reason:"allowance"}` with no `used`/`limit`/`cost`; text kept, nothing saved; spend $0.0734.

## Step by step

1. `cd /Users/davideloreti/virtuna-v1.1/.claude/worktrees/usage-meter-phase4`; `git status --short | head`;
   `git rev-parse HEAD` (expect `e4c1d6f7d…`); `git ls-remote --heads origin claude/usage-meter-phase4` (expect nothing).
2. **Commit the staged work** (hooks off, so the auto-push hook does not push a half state):
   `git -c core.hooksPath=/dev/null commit -m "refactor(billing): the weekly usage meter is the only meter (usage meter phase 4)"`
   with a body summarising the paragraph above. No user ids, emails, tokens or storage paths in the message (public repo).
3. **Fold in main**: `git fetch origin`; `git rev-list --count HEAD..origin/main` (it was 3 at 15:30 CET: #735/#737/#738,
   overlapping only `src/components/settings-next/plan-card.tsx`; a merge-tree dry run was clean);
   `git -c core.hooksPath=/dev/null merge origin/main`. If it conflicts, resolve keeping both sides' intent and say so.
4. **Re-run the checks** (one at a time, never two suites at once):
   - `pnpm exec tsc --noEmit -p tsconfig.json; echo "tsc exit ${pipestatus[1]:-$?}"`
   - eslint: no new errors/warnings vs main on the changed files.
   - `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run --testTimeout 30000` — only `type-scale.test.ts` may fail,
     and only if it still fails on main; any other failure: re-run that file alone before calling it red; a real failure
     stops the release, report it with its output.
   - `pnpm build`.
5. **Push**: `git push -u origin claude/usage-meter-phase4` (HTTPS remote). No force-push.
6. **Open the PR** against `main` with `gh pr create`: title as the commit; body = the paragraph above + the spec §12
   bullets + the checks with their numbers + the live check's numbers + "Rollback: revert the PR (the prod env var
   `BILLING_METER` is ignored by this code, so nothing else to undo)". Report the URL to the owner. **Do not merge.**
7. Update the project memory file `usage-meter-owner-2026-12-08.md` (and its MEMORY.md line) with the PR number.

## After he says "merge" (not before)

1. Merge (squash, as the repo does) → wait for the production deploy (~4 min) to be READY on attilalabs.com.
2. Live probe as on 2026-12-10: sign in as e2e (`e2e-test@virtuna.local`, password in the 2026-08 handoff docs) →
   `GET /api/subscription` usage is exactly `{percentUsed, resetsAt, enforced, inTrial}`. Paid row + wall: a temporary
   `user_subscriptions` row for e2e (`virtuna_tier='starter'`, `status='active'`, **no** `whop_membership_id`, so the
   06:00 UTC `sync-whop` cron cannot touch it) → /settings shows "This week · Resets Monday 1:00 AM · N% used"; a
   temporary delivered `usage_costs` row of $1.75 for e2e (`env='production'`, provider `qwen`, model named as a manual
   check) → a chat send gets the 402 and "You've hit this week's limit"; then **delete both rows** and re-probe
   (free, 100%, null). One `reading_events` row from a real delivered action shows `credits = 0`.
3. Delete `BILLING_METER` from the Vercel `maven` project's production env (nothing reads it any more; no redeploy needed).
4. Remove the worktree when the PR is merged (`git worktree remove` deletes its gitignored files: the SDD workspace and
   the `.env.local` copy; the copy is disposable, the reports are not needed once merged).

## Open decisions for the owner (not in this PR)

- **Daily Reading caps** in `/api/analyze` (`starter` 50, `pro` 150 a day, INFRA-01) were sized for the credit meter; a
  heavy day can now hit them before the weekly budget, and a paying customer gets a 429 "Daily analysis limit reached",
  not the wall. Recommendation: keep them for now (they are the runaway-loop guard) and revisit with the first real
  paid week's data, together with the budget re-check.
- Budget re-check: tie it to the first real paid week, not 2026-12-15 (prod has had no real traffic: $0.36 total).
- Later, on his word: drop `reading_events.credits` and `public.credits_used_since` (SQL editor, never `supabase db push`).
- Deferred cleanups (all CAN-WAIT per the final review, listed in the ledger): always-null `priceOf` / `picked.price`
  props in the new-look field; old-look static "credits" copy (dies with the old look); stale comments naming
  `TRIAL.credits` (`webhooks/whop/route.ts:239`, `lib/whop/config.ts:67`, …); 35 chat-route tests that pass the gate only
  through its fail-open path (fakes without `.from`).

## Rules that bit this work

- Never read `.env*`. Tests need `NODE_OPTIONS=--no-experimental-webstorage`. Never `pkill -f vitest`.
- Every commit in a Maven worktree auto-pushes (`.githooks/post-commit`) to a PUBLIC repo: use
  `git -c core.hooksPath=/dev/null` until the push is meant.
- Read refs with `git rev-parse`; co-sessions move `main` underneath you: `git fetch` + re-measure before merging.
- Sub-agents: `model: "opus"` only (owner 2026-12-07); no re-review agent for a small fix.
