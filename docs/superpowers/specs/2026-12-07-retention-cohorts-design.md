# Retention line as cohorts of 100, and TikTok Studio's numbers — 2026-12-07

Owner feedback: "the watchtime line / retention is really unrealistic on the videos. Most viewers always
leave in the first seconds and it gets progressively less (a curve). We are also missing important metrics
that users know from TikTok Studio (watch time, engagement etc.)."

## Diagnosis (measured, free, with the page's own code)

| run | engine | clip | 0:01 | 0:02 | 0:03 | end | avg watch |
|---|---|---|---|---|---|---|---|
| prod 72nJbcM-2b5S (fixture plays-talking) | 3.27.0 | 12 s | 100 | 100 | 100 | 73 | 83% |
| prod 511jA2Tu33v7 | 3.27.0 | 26 s | 100 | 100 | 100 | 82 | 85% |
| fixture plays-steady | 3.27.0 | 29 s | 100 | 100 | 85 | 70 | 80% |
| fixture plays-split | 3.27.0 | 9.5 s | 100 | 100 | 100 | 80 | 89% |

1. Ten simulated viewers, each staying or leaving once (weights ~19/19/19/19/6/6/3/3/3/1.5): a few steps.
2. The first scene is the 0–3 s hook zone and no per-scene swipe lands in it. The tough crowd's own
   `scroll_past_second` is 2.8 s on both prod runs; its swipe flag sits on scene 1.
3. Eight or nine of the ten archetypes are built to like watching; the prompt asks for an ORDER of drop-off,
   never for how many of a For You audience swipe.

## Rulings (AskUserQuestion)

- **Cohorts of 100** (engine change): each viewer also answers how many of 100 people like them still watch
  at 1 s, 2 s and the end of each segment. Prompt wording only ("most people decide in the first one or two
  seconds"), no number. Rejected: page-only exact seconds; a published benchmark curve.
- **Watch time** off the line: average watch time, watched full video, total play time per 1,000 views,
  when most stopped watching.
- **Counts per 100** for likes, comments, shares, saves, follows, stored beside the 0–100 intents; shown only
  after the owner saw two paid test runs → **Likes and New followers only** (comments/shares/saves came to
  14–26 per 1,000 views, several times what posts usually get).
- **Score formula unchanged**: new runs score lower (61 → 55 and 68 → 50 on the two test clips).
- Traffic source not offered: `heatmap.weights` is a fixed default mix, not simulated.

## Paid test (2 runs, 2.6¢, `scripts/measure-fold-plays.ts`, engine 3.29.0)

Cohort answers on 10 of 10 viewers in all six plays.

| clip | 0:01 | 0:02 | 0:03 | end | avg watch | per 1,000 views: likes / comments / shares / saves / follows |
|---|---|---|---|---|---|---|
| 12 s | 78 | 68 | 68 | 46 | 7.4 s | 63 / 14 / 18 / 23 / 7 |
| 26 s | 82 | 73 | 70 | 50 | 15.8 s | 87 / 16 / 26 / 26 / 8 |

## Build

- Engine 3.29.0 (rollback 3.28.0): `still_watching_early`, `still_watching`, `per_100` on
  `heatmap.personas`; a malformed cohort answer is dropped, never filled; plays combined point by point.
- Page: `Audience.line` (dense, drawn and read between scenes) beside `Audience.points` (scene ends, the
  old contract); a cohort run is drawn as a monotone curve; groups lit by the share of their people still
  watching and "Most left by" once under half; a cohort sentence rule (a scene losing 15+ points is named).
  Old rows render exactly as before.
- Watch time card on top of the Audience tab; "Per 1,000 views" card (Likes, New followers) on top of
  Engagement, only for cohort runs.
