# Hero: new title + "604 → 2M" section under the hero's button

Owner-approved sketch, 9 Dec 2026. Build exactly this, nothing else.

- Sketch: the owner's design canvas, board B (private)
- Sketch source, local: `.scratch/hero-vs/sketch-board.dc.html` (plain HTML + a small logic class; every size,
  colour and string below is taken from it)
- Sketch renders at 390 px: `.scratch/hero-vs/sketch-full-390.png` (whole board), `.scratch/hero-vs/sketch-first-screen-390.png`
  (the ~740 px TikTok's in-app browser shows)
- The lines as the app's MiniCurve draws them at 150 × 56: `.scratch/hero-vs/curves-10.json`

## Scope

Two changes to the live landing (`src/components/marketing/attila/`), on phone and desktop:

1. **The hero's title** changes. Nothing else in the hero changes: the pill, the @paula.eatss line, the handle field,
   the "Try for $1" button and the strip under it (`<Formats />`) stay as they are.
2. **A new section** goes directly under the hero's button: between `<div className={h.go}>…</div>` and `<Formats />`
   in `hero.tsx`.

Out of scope (owner: "the rest leave it out for now"): no breakdown under the cards (the sketch's six-row
Hook/Watch time/Finish/Shares/Saves/Comments block: owner dropped it, 9 Dec); no other section is removed, moved or reworded; the handle field
stays; no terms line; no real Attila runs; no copy beyond what is written here. Do not commit or push: the repo is
public and every commit pushes (post-commit hook). Leave the work uncommitted in this worktree for the owner.

## 1. Hero title

- Text: **"Know if your video will go viral"** `<br>` **"before you post it."** The second half in the quiet grey the
  title already uses for `titleEnd`. The words "go viral" in the accent the live title gives its count today.
- Words in `words.ts` (`hero.title`, `hero.titleEnd`), keeping the comment style of that file.
- `<DatasetCount />` leaves the h1. Keep the component if anything else uses it; otherwise leave it in place unused
  only if removing it touches other files' tests in ways outside this scope (say which).
- The h1 stays one block of text (the existing comment about largest paint / LCP), same class `h.h1`, same sizes.
- Update the tests that assert the old title.

## 2. The section ("flop to viral")

A new component, e.g. `src/components/marketing/attila/flop-to-viral.tsx` (+ its CSS module or the hero module, as
the codebase does), data in `flop-to-viral-data.ts`. Column centred, as wide as the hero's `.go` block
(`max-width: 380px`), on every width. Margin-top 28 from the button.

### Data (stand-ins: NOT real Attila runs)

The videos and views are real; every Attila number below is made up for the sketch. So the entry is a mock:
`mock: true`, and the section goes through the house rule in `proof-gate.ts`: decided server-side with
`shown()` / `mockAllowed()` (a client part gets the entry already filtered), drawn only where mocks are allowed,
and it carries the visible **"Example"** tag (`proof-parts.tsx` `MockTag`; `proof.test.tsx` checks every mock carries
it). With `LANDING_MOCK_PROOF=off` in production the whole section disappears. Put the tag small, top-right above
the header row, as the other mock sections place theirs.

Provenance comment in the data file, the way `cover-row-data.ts` does it: both posts are @meals.with.sierra's, the
same hook posted twice; views as counted on TikTok on 3 Dec 2026; the 2M post was posted FIRST, the 604 one later
(so the page never says "before"/"after"); clips are the first 10 s of each post, 288 × 512 H.264, muted; the creator's
OK is still owed before real traffic.

- `https://www.tiktok.com/@meals.with.sierra/video/7714176216823090446`: 604 views
- `https://www.tiktok.com/@meals.with.sierra/video/7707372427768040717`: 2M views

| | flop (left) | hit (right) |
|---|---|---|
| views label | "604 views" | "2M views" |
| under it | "Flopped" | "Went viral" |
| clip / poster | `/landing/vs/flop.mp4` / `flop.webp` | `/landing/vs/hit.mp4` / `hit.webp` |
| scene frames (0–3, 3–6, 6–10 s) | `/landing/vs/flop-0/1/2.webp` | `/landing/vs/hit-0/1/2.webp` |
| score | 32 | 79 |
| sentence | "Half leave by 0:03." | "Most watch to the end." |
| line points `[s, % still watching]`, clip 10 s | `[0,100] [1,85] [2,70] [3,51] [5,45] [7,35] [10,29]` | `[0,100] [1,95] [3,85] [6,80] [10,76]` |
| end label | "29% stayed" | "76% stayed" |
| marked scene (coral) | scene 0 (0–3 s) | none |

The assets are already in `public/landing/vs/` (untracked).

### Layout, top to bottom (sizes at 390 wide; tokens: ink `--text` #efefef, muted 57%, quiet 40%, surface #1f1f1f, hairline 10%, coral `--color-below` / `-text`)

1. **Header row**: two columns (1fr 1fr, gap 10), each centred: the views label 22/26, weight 700, -0.03em, ink;
   under it the word ("Flopped" / "Went viral") 13/18, weight 500, muted. Between the columns, centred on the
   labels' line, one arrow 40 × 20 (viewBox 0 0 48 20, path `M3 10H42M35 3.5 42 10 35 16.5`, ink, stroke 2.6,
   round caps and joins). No colour on the header: both labels and the arrow are ink.
2. **Two cards** 12 under it: grid 1fr 1fr, gap 10. Each card: surface, radius 16, 1 px hairline ring, padding 6.
   - **Video**: 250 tall, radius 11, `object-fit: cover`, muted, autoplay, loop, playsinline, its poster; at its
     foot-left (10 / 8 in) the handle "@meals.with.sierra" 11/14, weight 500, white, a soft text shadow. Nothing else
     on the video. Follow `strip-clips.tsx` for how landing clips start, pause with the page's pause control
     (`[data-paused]`) and behave with reduced motion.
   - **Body** (padding 12 / 6 / 8): the score "32" 34/34, weight 700, -0.04em, then "/100" 13/16, weight 640, quiet,
     on one baseline (gap 3). No "Score" label.
   - **Retention line**, 12 under: the app's MiniCurve geometry (`src/components/thread-next/mini-curve.tsx`: the
     monotone path, 3 px inside top and bottom, `y = 3 + (1 − pct/100)·(h − 6)`), as wide as the card's inside
     (150 at 390; measure it), 56 tall. Draw: the area under the line in ink at 5%, a hairline base, the line in ink 2 px
     round. **No coral, no band, no ticks, no dots.** The end label ("29% stayed" / "76% stayed") 11 px, weight 650, ink,
     right-aligned 6 in from the right edge, under the line (`y = yEnd + 14.5` / `+ 15`). Reuse or export the curve
     helpers rather than copying them.
   - **The moving point**: a playhead on the line that follows its own video: x = `currentTime / duration × width`,
     y = the line's y at that x (on the drawn curve, not a straight interpolation). A dot r 3.5 ink with a halo r 7 ink at
     16%. Moves every frame while the video plays (requestAnimationFrame), wraps with the loop.
   - **Scene strip**, 6 under the line, 30 tall, on the same time axis: the app's `SceneStrip` rules
     (`src/components/result/scene-strip.tsx`): one tile per scene (0–3, 3–6, 6–10), as wide as its time less a
     3 px gap (none after the last), never under 5; its frame repeated to fill (copies = round(width / (height · 0.62)),
     at least 1), cropped `object-position: 50% 14%`; radius 8; the strip tile surface and ring. The flop's scene 0 carries
     the app's coral mark (coral wash 35% + 2 px inset coral ring). A **playhead marker** at the point's x: a 2 px ink
     bar from 3 above the strip to 3 below it, 1 px dark ring. Tiles the video has not reached yet sit at 40% opacity
     (250 ms fade).
   - **Sentence**, 8 under the strip: 13/17, weight 600. The flop's in the coral text colour, the hit's in ink.
### Motion

- On first view of the section (the landing's `use-in-view.ts`), once: the scores count 0 → value over 2 s (ease-out
  cubic); each line draws from the left (stroke-dashoffset).
- The point and the strip's playhead run off the videos' real time all the time the videos play.
- Reduced motion: no count, no draw: the final state; videos follow the landing's reduced-motion rule.

### Accessibility

Each card is a labelled region ("The 604-view video", "The 2M-view video"); the videos have labels; the moving parts
are `aria-hidden`.

## Done when

- `NODE_OPTIONS=--no-experimental-webstorage pnpm test` for the landing's tests passes (run the landing folder, not
  two whole suites at once), plus typecheck and lint. New tests: the section is not drawn when mocks are not allowed;
  the Example tag is there when it is; the line/point math (the point's y equals the curve's y at its x; the tile widths).
- Looked at in a real browser (Chrome, which plays H.264), dev server started with
  `-H 127.0.0.1` and placeholder Supabase values (`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399
  NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder`; never read or copy `.env*`), opened at `http://localhost:<port>/`:
  screenshots at 390 × 844 (first screen and the section), 320 and 430 wide, and 1440 desktop, compared side by side
  with `.scratch/hero-vs/sketch-full-390.png`; the point and the strip's playhead checked at two different video
  times; no horizontal overflow. Stop the dev server afterwards.
- Nothing committed or pushed. Report the changed files and the screenshots' paths.
