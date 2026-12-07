# Handoff, 7 Dec 2026: steady video numbers and the score

Continues `docs/HANDOFF-2026-12-06-loading-cards-scores.md` (its step 1 and step 3 are done). The
owner asked for "a score and breakdown creators can trust". The numbers had to be made steady first.
All of it is merged and live: PR #644, squash `eb2dd4dee`, engine 3.27.0, on attilalabs.com.

## What shipped (#644)

| Part | What | Where |
|---|---|---|
| Three plays | The audience step makes three model calls at once (`FOLD_PLAYS`, seeds 7, 8, 9) and gives each viewer their middle result. A failed play is left out; the audience is lost only when all fail. `FOLD_PLAYS=1` makes the old single call. | `src/lib/engine/wave3/fold.ts`, `fold-plays.ts` |
| Final-scene rule | A viewer still watching when the LAST scene starts counts as watching to the end (owner ruling 6 Dec). A swipe in the final scene alone is taken off every play. A one-scene clip is left alone. | `watchedThroughFinalScene` in `fold-plays.ts` |
| Plays kept | Every play's leaving seconds are stored on `heatmap.plays`. Old rows have none and keep their numbers. | `aggregator.ts`, `engine/types.ts` |
| Score card | One card on the video result (new look): the score (share who watch to the end, `headlineOf`), then Hook 0:03, Middle, End, Average watch, Most leave. Each number carries its range over the plays ("Simulated 3 times: between 70% and 71%."). Rows with fewer than two plays say "Simulated once, so there is no range." Phone: under the moment. Desktop: under the line's card. | `src/components/result/score-card.tsx`, `src/lib/result/breakdown.ts`, `playAudiencesOf` in `curve.ts` |
| Measuring script | `run` (PAID, capped at 14 runs) records every play of a stored file; `report` (free) prints what 1, 3 and 5 plays would have shown with the page's own code; `report --raw` reads the plays without the final-scene rule. | `scripts/measure-fold-plays.ts` |

## What was measured (engine 3.25.0, 14 paid runs, 72 plays, about 25 cents)

"Watched to the end", the same file every time:

| | 1 play, no rule (before) | 3 plays | 3 plays + rule (live) |
|---|---|---|---|
| 29 s file, 36 plays | 46–71%, sd 6.6 | 51–71%, sd 4.3 | 65–71%, sd 2.5 |
| 9.5 s file, 30 plays | 2–81%, sd 25 | 17–80%, sd 21 | 65–81%, sd 6.3 |

- Both parts are needed: the rule with one play leaves the 9.5 s file at 17–84%.
- Five plays add nothing once the rule is in. Plays at temperature 0.7 were noisier, so plays are plain repeats.
- No added wait (plays take 11–22 s side by side). Cost: 0.76 → 1.45 cents on the 29 s file, 0.42 → 0.77 on
  the 9.5 s file, by the engine's own recorded prices (not checked against the DashScope bill).
- The stored prod runs of 3.23.0 are not a baseline: #562's prompt moved the 29 s file from about 51% to about 70%.
- The recorded plays are in this worktree's gitignored `.scratch/fold-plays/*.jsonl` (the only copy; three
  files, about 380 kB). Copy them out before removing the worktree
  `video-results-scoring-stability-44e545`. Two were turned into fixtures:
  `src/lib/result/__tests__/fixtures/plays-steady.json` and `plays-split.json`
  (`/dev/result?fixture=plays-steady`).

## What is still loose

1. **No real prod run on 3.27.0 has been looked at.** The first one should have three plays:
   `select id, engine_version, jsonb_array_length(heatmap->'plays') from analysis_results order by created_at desc limit 5;`
   and its page should show the Score card with a range. The owner uploads (Claude does not type the e2e password).
2. **The short file still flips one heavy viewer** (65 vs 80; its sentence reads "Most watch to the end." in
   47 of 60 combinations and "They leave bit by bit." in 13). The range on the card says so.
3. **Hook at 0:03 steps between 71% and 85%** on the 29 s file (9 of 62 combinations): one heavy viewer leaves
   just before or just after 0:03. "Most leave" can be a near-tie and then reads "1 of 3 times".
4. **What the rule gives up:** the last scene is about a sixth of a clip (median 17% over 19 prod audiences,
   38% at most). A real exit there now counts as watching to the end (7 of 84 leavers in those rows).
5. **The Engagement tab's "Of 1,000 viewers" card repeats three of the Score card's numbers.** Left alone: the
   owner ruled on 25 Nov that the tabs stay as they were. His call whether to fold them together.
6. Not checked: iPhone Safari; DashScope limits with three video calls per run and several users at once;
   the cost against the real bill.
7. From the earlier handoff, untouched: one real talking-video upload to confirm #562; "Ask about this
   simulation"; who leaves by where they came from (`slot_type`); before/after on a re-tested edit (now
   possible: the numbers are steady enough and carry a range); the outcome loop; the small fixes.

## How to verify, and traps met

- Paid measuring: `ENV_FILE=~/virtuna-v1.1/.env.local ~/virtuna-v1.1/scripts/run-with-env.sh node_modules/.bin/tsx
  --tsconfig tsconfig.json scripts/measure-fold-plays.ts run --spend-ok --label A --path <storage path> --runs N
  --plan 0:7,0:8,0:9`. It writes no row. The owner wants few runs; ask first.
- Signed-in screenshots with no password: `.claude/launch.json` (gitignored) that sources the trunk env and
  runs `next dev -p 3027` with `NEXT_PUBLIC_NEW_LOOK=true`; then `node scripts/result-shots.cjs --cookies <file>
  --no-frames --full --base http://127.0.0.1:3027 --fixture plays-split --view phone|desktop`. The cookie file is
  the `cookies` ARRAY of a saved Playwright state with a live session (6 Dec: worktree
  `discover-library-ui-ux-589dbf/e2e/auth/state.json`). The script dies unless
  `.scratch/next-look/part2/frames/ZVDugmW7mxzm/` exists (empty is fine). Stop the server when done.
- A fresh worktree installs with `pnpm install --frozen-lockfile` (there is no `package-lock.json`).
- Any shell command that names the worktree's own `.env.local` is denied; sourcing the trunk's works.
- vitest: `beforeEach(() => mock.mockReset())` RETURNS the mock, and vitest calls what a `beforeEach` returns as
  cleanup, so the stub is invoked once more with no arguments after every test. Use a block body.
- The first prod build of #644 failed on the Google Fonts flake ("next/font/google queries have exactly one
  entry"); `vercel --scope attila16 redeploy <deployment id>` of the same commit went Ready. The Vercel MCP is not
  authorized for the team; the CLI is.
- The full suite times out 1 to 4 files at 5 s when other sessions load the machine (load average 20 to 70).
  Run the failing file alone before believing it.

## Rulings that bind (new on 6 Dec, with the earlier ones still in force)

- The score is the share who watch to the end. No graded score comes back.
- Still watching when the last scene starts = watched to the end.
- Three plays, each viewer's middle result; every number on the Score card shows its range.
- Merge only on the owner's word; merging deploys.
