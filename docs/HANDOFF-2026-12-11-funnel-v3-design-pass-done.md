# Handoff: funnel v3, design pass done, waiting on the owner's to-dos (2026-12-11)

Follows `docs/HANDOFF-2026-12-11-funnel-v3-launch-ready.md` (Job 1 + Job 2). Read this one first.

## Where things are

- Worktree `~/virtuna-funnel-v3`, branch `docs/funnel-v3-spec`, draft PR #744. **Never merge it**: merging deploys, and
  the merge is the owner's step (TickTick → Maven, tag `funnel-v3`).
- Commits always with `git -c core.hooksPath=/dev/null commit` (the hook pushes to the PUBLIC repo).
- origin/main merged in twice today: `3b5993baf` (be7564245: #742, #743, #745, #746) and `4f6be7ef8` (3d831e2a8:
  #747, #748, #749, #750, #751, #753). The chat route's conflict: #746's router keeps the branch's plan-aware `sealed` (every
  `isSealedVisitor(user)` in that route, the router's own two included).

## Job 1: done

The owner's 2026-12-11 feedback (F1-F8), reviewed and decided without asking him (his instruction). Every decision and its
reason: `docs/superpowers/specs/2026-12-11-funnel-v3-launch-ready-design.md`.

Commits: `179fbc00b` (decisions), `6f15fe8f5` (before paying), `93313113c` (first run), `46a6e86db` (redirect test).

Screens (git-ignored, on disk): before `.scratch/funnel-v3-screens/before-2026-12-11/`, after
`.scratch/funnel-v3-screens/{1..5}-*.png` (5 = the 375×667 phone). Sheets: `tools/sheets.cjs`; runner
`tools/run-e2e-2.sh [A|B|AB]` (A: e2e flags + flag-off look; B: production's flags, `NEXT_PUBLIC_CONCEPT_V8` unset).

### Verification (production builds, placeholder env, servers on 127.0.0.1, stopped)

| Check | Result |
|---|---|
| tsc | 0 |
| eslint, 37 touched files | 0 errors |
| Full unit suite (alone, before the second merge) | 23,874 passed, 6 failed. `type-scale`: its three offenders are main's `shell/` files (phone-sheet, place-top-bar, pushed-header), none of this branch's. `library-posted` (1) and `edit/agent` context + loop (4): under a machine load of ~30 from other sessions; each passes when run alone (library-posted 2× here and at `3b5993baf`; loop and context alone). |
| After merging main `3d831e2a8` | tsc 0; funnel-v3, first-run, home-next, paywall, toast, funnel-next tests: 68 files / 843 passed |
| e2e first run, CONCEPT_V8 on / unset (re-run after the second merge too) | 13/13 / 13/13 |
| e2e checkout (part 1), CONCEPT_V8 on / unset (same) | 22/22 / 22/22 |
| Flag-off look (FUNNEL_V3 unset, member + anon, phone + desktop) | 200, no `/api/funnel/*`, no first-run element, no page error |
| 375×667 | skills card: result whole, building whole, niche left out, account step left out (never cut) |

Not run: the landing suite (its 11 known stale failures; nothing in this pass touches the landing).

### Left open from the pass

- **Pro / Studio trial checkout in production is unverified.** The plan row asks the server for `pro` / `studio`, which
  reads `WHOP_TRIAL_PLAN_ID_PRO` / `_STUDIO` (names set in production; values not checkable, Vercel env is
  write-only). The landing's Pro/Studio cards already use them. Check once with the owner's real walk.
- The app paywall's refused sentence (`src/components/app/checkout-modal.tsx`) still has its em dash; the funnel's
  copy of it now uses a full stop. Outside the funnel (popup-polish lane).
- The toast's own look (countdown line, ✕) is the popup-polish lane's step 3; this pass only moved it under the phone's
  top bar.

## Job 2: state

Done:
1. **Resend DNS:** the owner added Resend's records himself (DKIM `resend._domainkey` TXT, `send` and `rsend` CNAMEs to
   Resend's MX/SPF; public resolvers answer). Claude added `_dmarc` TXT `v=DMARC1; p=none;` (monitoring only; remove
   with `vercel dns rm <id> --scope attila16`). TickTick task 1 ticked.
4. **claim-account / link-return redirects:** they need no `safeNext` of their own. The claim link leaves only through
   `/auth/callback` (`safeNext`), and the failed return is rebuilt from an `/audience/<id>` path. Pinned against `//`,
   `/\` and absolute paths by `src/lib/funnel-next/__tests__/link-return.test.ts` (7 tests).
- The owner's design-calls checklist (TickTick task "Funnel v3: 4 small design calls") is settled by the pass: toast
  under the bar, thin ring pale, "Add your account instead", 375×667 never cut. Left for him to tick after he sees
  the screens.

Waiting on the owner (TickTick, in order; these block Claude's steps):
- Supabase custom SMTP via Resend + higher email rate limit (buyers get no codes without it).
- Vercel `RESEND_API_KEY` + `MAIL_POSTAL_ADDRESS` (production), before the merge.
- Merge #744, then tell Claude.
- Vercel Pro before 2026-12-17.
- Supabase "Change email address" template.
- `LANDING_MOCK_PROOF=off` before `FUNNEL_V3=on`.
- `FUNNEL_V3=preview` + a real $1 walk in TikTok's in-app browser (also try a Pro pick once).
- An inbox for hello@attilalabs.com.

Claude's, after the merge (from the launch-ready handoff, unchanged): post-deploy check (live Home unchanged; the
scheduled `/api/cron/funnel-mail` 200 with its counts in the runtime logs; Whop webhook logs clean); probe (a) the
confirm link in a second browser (needs SMTP + template); probe (b) one real build through `POST /api/builds/run` for a
throwaway user (time + Apify cost; check the free Apify account's $5 cap first). Optional on his word:
`revoke select on public.funnel_leads from anon`.

## Update, 2026-12-11 ~13:40

- main merged in a third time (`e24ed1da2`, main `67f7651fb`: #752, #755, #756). #756 makes Studio $399; the funnel reads
  prices from `pricing.ts`, only its tests' strings changed (`1dca83391`). tsc 0; related tests 85 files / 1,222 passed;
  type, radius and drift guards green; e2e with production's flags: first run 13/13, checkout 22/22.
- PR #744 is still a DRAFT (the owner thought it was merged): "Ready for review", then merge.
- Production env (names only): `RESEND_API_KEY` set (12-11). `MAIL_POSTAL_ADDRESS` NOT set, kept open on the owner's
  word: only the abandoned-checkout mail waits on it (`abandoned-mail.ts`); the code, ready and reminder mails send
  without it.
- Supabase rate limits set by the owner (emails 200/h, anonymous 200/h). Recommended to him: "Minimum interval per
  user" 45 s (the app's resend cooldown, `RESEND_COOLDOWN_SECONDS`), not 1 s; and Resend's paid plan before paid
  traffic (the free plan caps at about 100 mails a day). Whether he did either: not known.
