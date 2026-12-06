# Handoff, 6 Dec 2026: loading states, skill cards, and the score question

The owner asked (5 Dec) to test and improve every loading state and to compare the old look's skill
cards and simulation tab with the new look's for user value. That work is done and live. Its next
step is an **engine change the owner has not yet approved**: make the simulation's numbers steady
before any score is shown.

The full review, with old-vs-now tables per loading state, card and simulation section, a ranked
next-steps list and all 263 captures, is on the owner's page **"Old vs new: loading, cards and what to
do next"**: https://claude.ai/artifact/XmeDbse7VPpx8wpdbtHeyy. The design record is
`docs/superpowers/specs/2026-12-05-loading-and-depth-design.md`.

## Shipped (all squash-merged to `main`, live on attilalabs.com)

| PR | What |
|---|---|
| #636 | New-look loading: visible skeletons in light and dark, `NextShellSkeleton`, one loading look per route, slow light on every placeholder, sidebar ghosts, field waits in the new style. Waits draw real data: the running simulation shows the post, "Who is watching" and the right frame count; the account read shows its two real steps and fills its outline. Restored card actions: remix Copy / link / Save, Save on script and account, account video links, idea proof and "Write hooks". |
| #640 | The result page's moment quotes the words said in the scene viewers leave (`verbatim.segments`). |
| #641 | Every scene keeps a picture: `GET /api/analysis/[id]` re-signs stored filmstrip frames (they were 30-day links); scenes with none get stills cut from the creator's own file (`useFileFrames`). |
| #642 | The chat's composed card in the new look, with its closing line (built in a side session). |
| #562 | Talking videos keep their audience: the fold asked for 10 viewers but plans repeat archetypes (side session). Live, **not yet seen on a real prod run**. |
| #643 | Card gaps: script "Format · topic", "Built on @handle", "Why each beat works"; idea sheet "Topic" and "Why it works". |

## The finding that blocks a score (owner wants "a specific score and breakdown" back)

The video headline ("461 of 1,000 watched to the end") is **10 simulated viewers**, 6 of them weighted
15% each (`wave3/fold.ts`, one qwen3.6-plus call). Measured on prod rows of identical files (grouped by
`storage.objects.metadata->>'eTag'`), free, with the page's own code:

- one file, 12 runs: finish 31–66% (sd 9), still watching at 3 s 52–81%, average watch 15.7–20.3 s of 29 s
- another file, 3 runs: finish 7%, 81%, 80% ("Half leave by 0:07" vs "Most watch to the end")

A score on this would swing like the old grader's (29 vs 82 on one clip; ruled out 19 Nov). Proposal
put to the owner, **not yet answered**: run the audience step 3× in parallel and combine (a run costs
~0.7¢ in `cost_cents`; adds <1¢, no wait), re-run the 12-run file to confirm, then build the score and
breakdown (hook / middle / end / average watch / where most leave) with its margin. Memory:
`video-headline-is-ten-viewers`.

## Ranked next steps (the review page has the evidence)

1. Steady numbers (above). Needs the owner's OK: engine change plus a few paid runs.
2. One real talking-video upload on prod to confirm #562. The owner runs it (Claude does not sign in to
   prod with the e2e password).
3. Score and breakdown from the simulation, after 1.
4. "Ask about this simulation" on the result page (the old look had it; the endpoint is live).
5. Who leaves by where they came from (new viewers / followers / niche / outside), from `slot_type`.
6. Before/after on a re-tested edit (result spec §5b), after 1.
7. Close the outcome loop ("Posted it?" → real vs predicted): fills the account read's track record,
   which is always empty (`reconciliations` has no rows).
8. Small: a ghost bar for the chat title while it loads, an outline for Explore's wait, the old caveats
   on Read / Profile read / Predict (hard-coded in the legacy renderers), the running result screen's
   counting clock ("0:40").

Held, not dropped: hook rewrites and the craft read's fixes (same unstable grader).

## Rulings that still bind

No counting clock in chat waits; no invented step; accent ~none; flag off renders as before; the sheet's
"never" list (fraction, band, scroll quote, target, rank, seed line, channel); a generated card's band
is the writer's projection, never presented as measured. Owner skipped the "Took 0:32" receipt.

## How this was verified, and how to do it again

- Signed-in dev server: `.claude/launch.json` config `new-look` (port 3017; gitignored, per worktree).
  The e2e password is not in `.env.local`, and Claude does not type it: reuse an existing session cookie
  (`state.json` with a later `expires`) or ask the owner to sign in.
- Playwright scripts and the noise scripts lived in the old worktree's gitignored `.scratch/`
  (`loading-audit/*.mjs`, `score-noise/*.mts`, run with `node_modules/.bin/tsx --tsconfig tsconfig.json`
  after `set -a; . ./.env.local; set +a`).
- vitest needs `NODE_OPTIONS=--no-experimental-webstorage` on Node 25.

Not verified: the old look (flag off) in a browser after #636; iPhone Safari for file stills; any of
#562 / #642 in a live prod run.
