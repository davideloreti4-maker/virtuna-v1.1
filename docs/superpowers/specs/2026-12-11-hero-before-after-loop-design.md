# Hero: the before/after loop (replaces the 604 → 2M cards)

Owner 11 Dec 2026, after a review of pamelys.com's hero: "we need to make something like that for our video comparison
instead of the static cards", "dont use the current example video ill use my own results with before and after i have
diffrent pairs too", and on the sketch (canvas KvDxSrGCvmzA8zCtFgHaaS, v2 "Side panels"): "yes thats what i meant",
"the real one needs to be better", "we can continue without it" (his pairs and tests are not ready).

## What it is

One object in the hero that plays the product's story on a loop, a pair at a time (up to three pairs, ~9 s each):

| beat | ms | what moves |
|---|---|---|
| result | first paint, held 2,600 | Before │ After side by side, views over each, "N of 1,000 stayed" under each |
| closing | 550 | the After slides back behind the Before (ease) |
| swap | 240 | (from the second round) the Before fades, the next pair takes its place |
| solo | 450 | the Before alone in the middle, its clip from 0:00 |
| test | 2,000 | panels pop in beside it: the audience ring (wedges go dark at their group's leave time, the centre counts down), the still-watching line drawing with the app's chip at its head; the groups card at 0.45 |
| tested | 1,000 | the moment card lands ("A third leave by 0:03.") |
| tuck | 300 | the panels tuck in toward the phone |
| split → result | held 4,500 | 0.6 s spring (cubic-bezier(.3,1.25,.4,1)): the Before moves left, the After slides out right from behind it, its clip from 0:00 |

The panels are the app's own result pieces, cut down: the audience ring (ring-layout's 1,000 dots, the hero film's
`ringRows`), the line with its chip (mini-curve geometry), the Left / Stayed rows (audience-panel), the moment sentence
(the app's `shareWord` + `tcode`). Nothing sits on the picture. Coral only on the wedges and rows of the groups that left
in the named moment (as the hero film); the line stays ink (owner 2026-12-09 v12).

## Where

- Phone (< 960): headline → loop → button. The line under the headline is hidden on phones so the button stays in the
  ~740 px TikTok's in-app browser shows (headline ~270, loop 356, button 52).
- From 960: two columns, the headline, line and buttons left, the loop right (both in the first screen at 1440 × 900).
- The strip of real posts (formats.tsx) stays under the hero.

## Data

`hero-loop/loop-data.ts`: per pair the two posts (TikTok link, views, clip, still) and Attila's tests (the before:
still-watching points, groups with shares and leave times, the moment's second; the after: points). Until the owner's
pairs arrive the file holds EXAMPLES marked `mock`: empty phones (owner 2026-12-11: "remove the videos completely just
empty placeholder until i have the posts and deploy"), made-up views and tests. They go through the page's house rule
(proof-gate.ts): drawn where mocks are allowed (production too while LANDING_MOCK_PROOF is not "off"), always under the
visible "Example" tag; with the switch off the loop draws nothing until a real pair is here. "Before" / "After" only for
a pair posted in that order (`inOrder`, read from the TikTok ids).

## Motion rules

Reduced motion, the page's pause, or off screen: the result frame, clips hold their stills. Loops only while near the
screen. The first frame is the server's (no layout shift); the first pair's stills are hinted high, its clips start as
soon as the page runs, the other pairs' clips load one pair ahead.

## Not in this change

The funnel's own pages (funnel-v3 locked screen, checkout sheet) keep reading `flop-to-viral-data.ts`. Shipped with example pairs on the owner's word (2026-12-11).
