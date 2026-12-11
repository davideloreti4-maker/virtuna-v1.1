# Handoff: funnel v3 build — part 1 done, part 2 next (2026-12-10)

## Where things are

- Worktree `~/virtuna-funnel-v3`, branch `docs/funnel-v3-spec`, rebased on origin/main `e4c1d6f7d`.
- **Every commit is LOCAL ONLY.** The repo's post-commit hook auto-pushes to the PUBLIC GitHub repo, so every commit
  here is made with the hook off: `git -c core.hooksPath=/dev/null commit …` (owner's ruling, 2026-12-10). Never a
  plain `git commit`, never `git push`, until the owner says so.
- Specs (approved 2026-12-10, D1–D4 = Claude's recommendations):
  `docs/superpowers/specs/2026-12-10-funnel-v3-checkout-design.md` (part 1) and `…-first-run-design.md` (part 2).
- Plans: `docs/superpowers/plans/2026-12-10-funnel-v3-checkout.md` (part 1, 18 tasks, **DONE**) and
  `…-first-run.md` (part 2, 22 tasks, **NOT STARTED**; written by an Opus agent, reviewed; it assumes part 1 is in).
- Part 1 ledger (every ruling, deferred minor, note): `.superpowers/sdd/2026-12-10-funnel-v3-checkout/progress.md`
  (git-ignored; on disk in this worktree only). Shared rules for subagents:
  `.superpowers/sdd/2026-12-10-funnel-v3-checkout/constraints.md`: copy it into part 2's workspace and replace its
  "Plan Global Constraints" with part 2's.

## Part 1: what was built (behind `FUNNEL_V3`, off by default = today's site unchanged)

`/start` under v3: goal → account → locked → white 2-step checkout (email, then Whop's form with the email locked)
→ `/home?funnel=paid`. Plus `funnel_leads` + `POST /api/funnel/lead`, the checkout route's v3 return, the webhook's
`onTrialStarted`, Resend sender + layout + one-click unsubscribe, the abandoned-checkout mail and the trial reminder
on a 15-minute cron, `funnel_step` / `trial_started` events, Playwright on a production build (18/18).

Verified: tsc 0; `next build` ok (placeholder env); unit suite 23,211 passed / 1 failed (pre-existing, below);
funnel-v3 e2e 18/18; final whole-branch review (3 Important) → one fix wave (8 items, `d15ea6f8b..a53855b96`) → re-review: all addressed, nothing new broken. Head after part 1: `a53855b96`.

## Changes part 2's plan must know (decided during part 1; part 2's plan text predates some)

- Migration versions: part 1 = `20261210150000_funnel_v3_leads.sql` (main already has a `20261210120000`), part 2
  = `20261210160000_funnel_v3_builds.sql` (already renamed in part 2's plan). Neither is applied anywhere.
- `funnel_leads` RLS: select-own only; ALL writes via the service client. The abandoned claim is per ADDRESS (opt-out
  and one mail), excludes an address that paid elsewhere, 1–73 h window. Reminder claim: active paid tier, not
  `cancel_at_period_end`, Pacific date, live Whop check before sending, batch 10.
- `FUNNEL_CRON_JOBS` order: `[trialReminderJob, abandonedMailJob]` (a test pins the first two); part 2 APPENDS.
- `GET /api/email/unsubscribe` no longer writes (shows a button); `POST` writes (one-click + the form).
- `sendMail({ …, key?, unsubscribeHref? })`, `mailLayout`, `appUrl`, `unsubscribeHref`: as part 2's plan names them.
- `onTrialStarted` also stamps onboarding (new `src/lib/onboarding/onboarding-stamp.ts`, shared with
  `stampOnboardingComplete`), so a member who paid is not sent from /home to /start. Part 2 extends it to queue the
  build.
- `/start` (v3) sends ANY paying session to `/home`; `POST /api/whop/checkout` answers 409 `already_paying` for a v3
  caller who pays; the sheet's paid path uses `location.replace`.
- Kept answers `attila.funnel.v3`: tagged with the session's user; on paid only the EMAIL is cleared (goal/platform/
  handle stay as the fallback if the lead write failed).
- `WHITE_SHEET` is unchanged (the modal); the sheet uses its own `SHEET_STYLE`.
- Testing house rules learned: component tests need `/** @vitest-environment happy-dom */`; mocks referenced in a
  `vi.mock` factory come from `vi.hoisted`; prefer the real `__funnelBuffer` over mocking `track`.
- Production build / e2e run on placeholder env only (no `.env` in the worktree; never read one):
  see `.superpowers/sdd/2026-12-10-funnel-v3-checkout/task-17-report.md` for the exact commands.
- Part 2 plan's own spec-deviation 4 already adds "Manage on Whop" to an anonymous buyer's Settings (the funnel
  promises "Cancel anytime in Settings").

## Known failures that are NOT this branch's

- `type-scale.test.ts` flags `shell/place-top-bar.tsx` `text-[17px]` (identical at origin/main).
- 11 landing e2e (`e2e/landing-attila.spec.ts`, v3 off) are stale against main's landing (memory: ~10 since #715/#717).

## Deferred (not done; owner / part 2 / later)

Member's step-1 email prefill+lock and the own-email confirmation one-liner; the "paid on another account" mail exclusion only sees v3 buyers (`whop_email` is written only by `onTrialStarted`); a paying member whose onboarding stamp write fails loops /start↔/home (database outage only); the sheet's `pressed` reset; timeouts on
sign-in and lead writes; a possible double `trial_started`; two same-address leads due in one run both mailed; a
`git grep`-able full list is in the ledger (`minor (deferred` lines).

## Owner, later (nothing here blocks building)

1. Apply `20261210150000` then run its check (`supabase/checks/20261210_funnel_v3_leads_check.sql`) in the SQL
   editor; later part 2's `20261210160000` + its check.
2. Resend account + DNS for attilalabs.com + `RESEND_API_KEY`; `MAIL_POSTAL_ADDRESS` (the abandoned mail sends nothing
   until both are set). Setting the key turns on the trial reminder for EVERY $1 trial, whatever `FUNNEL_V3` says:
   apply the migration first.
3. Vercel: the `*/15` cron makes a Hobby plan reject the whole deploy — keep the Attila team on Pro after 2026-12-17.
4. Supabase "Change email address" template (part 2's confirm link), `LANDING_MOCK_PROOF=off` before `FUNNEL_V3=on`.
5. Probes before `preview` (part 2): the confirm link in a second browser; one real build through the runner.
6. Live walk in TikTok's in-app browser under `FUNNEL_V3=preview`; whether Whop mails its own trial reminder.

## Next session: what to do

Execute part 2's plan with superpowers:subagent-driven-development on this branch: Opus subagents only, at most two
at a time, one implementer per task + a task review + fix rounds, a ledger in `.superpowers/sdd/2026-12-10-funnel-v3-
first-run/progress.md`, then a final whole-branch review and one fix wave. Commit only with the hook off; no push.
Then a handoff and the owner's word on commit/push/PR.
