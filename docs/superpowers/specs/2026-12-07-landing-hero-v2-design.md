# Landing hero v2: design

**Date:** 2026-12-07 · **Owner rulings from:** hero brainstorm session (worktree `landing-page-hero-brainstorm-b6e826`)
**Replaces:** the hero shipped in PR #668 (`hero.tsx`, `hero/hero.module.css`, `words.ts` → `hero`)
**Scope:** the hero only, from the pill down to the app window's caption. Everything under the hero is rebuilt later,
one section at a time. The funnel after the button belongs to the funnel session and does not change here.

## Why

The live hero follows VolumeReel's skeleton but does not convert like it:

- **The headline and the picture sell different things.** The headline says "steal", but there is no video
  anywhere in the hero.
- **Too many numbers.** Thirteen figures come before the product appears. VolumeReel's first screen has two.
- **The headline wraps to six lines on a phone.** The first screen is all text, and the button sits at the very bottom.
- **The counter looks like a different font.** It is a `<b>` inside a weight-600 headline. Tailwind's preflight
  (`b { font-weight: bolder }`) renders it at weight 900.

## Settled

| Decision | Ruling |
|---|---|
| Buyer | Creators. TikTok and Instagram ad traffic, phone first. The UGC-reactions library is a collection inside "steal", not the hero's pitch |
| Positioning | "Steal → test" (ruled earlier the same day) |
| Assets | All owner-verified, held in another codebase. Includes the 10M dataset and "the model is trained on it" |
| Counter | The dataset grows 10–20K videos a day. The counter ticks at 10,000/day, the low end, so it never overstates |

## The hero, top to bottom

### 1. Pill (announcement style)

- **Words (owner follow-up, round 2, 2026-12-07):** a small **New** tag, then "Test your video on 1,000 audience
  clones", then a chevron, on phones and desktop alike. Accessible name: "New Test your video on 1,000 audience
  clones".
  - "1,000" is `count(SCALE.viewersPerTest)`, never typed: `words.ts` `hero.pill.text` is
    `(viewers) => "Test your video on ${viewers} audience clones"`.
  - Replaces "Test on 1,000 clones of your audience" (round 1), which replaced "Clone your audience". The line under
    the headline no longer says the test (§3), so the pill does.
  - Owner ruling (round 2 fix): "Test your video on 1,000 clones of your audience" could not stand on one line on any
    phone (unwrapped 379.7 px at 13 px, 368.1 at 12.5; the room inside the gutters is 328–361), so the words were
    cut to "audience clones".
- **Tap:** scrolls to the app window (`#clone`, a new id on the window's caption).
- **Form:**
  - One line at 360, 375 and 390 px. 13 px text (12.5 px under 380 px, never less; 14 px from 960 px), 28 high,
    fully round. The height is its padding round the New tag (4 px top and bottom; 5 px and 30 high from 960 px), not
    a fixed height, so a wrapped line would show as a taller pill instead of spilling out of it. The e2e counts the
    line boxes of the words after the tag (one distinct top) at 393 and at 360/375/390.
  - **Room to spare under 380 px (review, round 2):** with 12.5 px text the pill also draws in its sides (4 / 6),
    its gaps (4) and the tag's sides (5), 12 px in all, so a fallback-font flash or a phone's text scaling does not
    wrap it. The height stays 28, so the light's 13.5 px radius stays concentric. The e2e asserts at least 12 px of
    room left inside the gutters at 360/375/390.
  - **Measured (round 2, "audience clones"):** one line, 28 high: at 360 310.9 wide (room 328, 17.1 to spare), at
    375 310.9 (32.1 to spare), at 390 and 393 332.7 at 13 px (25.3 and 28.3 to spare); one line from 960 px
    (352.3 × 30).
  - Fill `rgba(255,255,255,.04)` with a 10% hairline. The hairline goes to 16% on hover.
  - **The words carry it (round 2):** `var(--text)`, weight 500, `letter-spacing: -0.006em`.
  - **The New tag is quiet (round 2; the solid cream fill outweighed the words):** its word in `var(--text)` on a faint
    fill (`rgba(255,255,255,.08)`) inside a 1 px `rgba(255,255,255,.10)` inset ring; 11 px, weight 600,
    `letter-spacing: 0.01em`, normal case.
  - The chevron is `var(--mute)` and nudges 2 px right on hover (only under `(hover: hover)`).
- **The light (owner follow-up, 2026-12-07):** a short highlight laps the hairline once every 4 s, linear, forever,
  at an even speed: the same length and the same speed on the straights and round the ends.
  - White at 55%, never the accent: the counter holds it. No glow, no blur, no shadow spread.
  - The static 10% hairline stays underneath, so the border is always visible.
  - Built as an `aria-hidden` inline `<svg>` over the pill (no `<title>`) holding one `<rect>` that traces the border
    0.5 px in: geometry in CSS (`x`/`y` 0.5px, `calc(100% - 1px)`, `rx` half the rect's height: 13.5 px, 14.5 px from
    960 px), `pathLength="100"`, a 1 px round-capped stroke dashed `9 91`, its `stroke-dashoffset` animated 0 → −100.
  - The rect also carries the `rx="13.5"` attribute (round 2): Safari before 17.4 ignores the CSS `rx`. The CSS still
    wins where it is supported (measured 14.5 px from 960 px).
  - Owner ruling, fix round 1: the first build, a conic gradient turned round the pill's centre, crawled along the
    long edges and whipped round the ends on a 311 × 28 pill. The SVG stroke replaced it.
  - Reduced motion: the svg is not shown; only the hairline. The page's pause control (`data-paused`) holds it.
- **Colour:** no accent anywhere in it.

### 2. Headline and live counter

- **Words:** "**10,283,914** viral videos you can steal" / grey: "to get your next post to 1M views." ("1M" replaced
  "1 million", owner 2026-12-07 after hero v2 shipped; a no-break space keeps "1M views" together.)
- **Size: the calm pass, measured earlier the same day.** 36 px on phones, 60 px from 960 px, weight 560.
  - **34 px under 360 px (owner 2026-12-07, after hero v2 shipped):** at 36 px with "1 million" the headline broke to
    five lines below 358 px, on the owner's 357-wide phone too ("to get your / next post to / 1 million views."), six
    at 344. Measured on the live page: 34 px under 360 keeps four lines at 357 and at 344; nothing from 360 up
    changes. The e2e holds four lines at most at 344 and 357.
  - Measured with this headline: 6 → 4 lines on phones, 4 → 2 on desktop.
  - The owner asked for this pass to be folded into the rebuild.
- **The counter's type matches the headline exactly:** `font-weight: inherit` and `letter-spacing: inherit` (no
  more weight 900).
  - Tabular figures stay, so the centred line does not shift as digits change. In Inter they are the same glyphs,
    just evenly spaced.
  - If the screenshot pass still shows the number as a different face, drop tabular figures.
- **The counter's value:**
  - `value(t) = floor(SCALE.dataset + SCALE.datasetPerDay × (t − SCALE.datasetSince) / 1 day)`
  - New `scale.ts` fields: `datasetSince: "2026-12-06T00:00:00Z"` (the day the owner gave the figure) and
    `datasetPerDay: 10_000` (owner: "10–20k"; the low end). Comments carry the source, like the other fields.
- **The counter's motion:**
  - The server writes the counted figure, 10,283,914, so the number is true before any script runs and never more
    than the real one. Rendering `value(now)` on the server would differ from the client's first render and break
    hydration on a static page.
  - Once mounted, the client counts up to `value(now)` over about 2.4 s, easing out, from the highest round figure
    under it. It never starts with fewer digits than the figure has.
  - After that it adds 1 every `86,400,000 / datasetPerDay` ms, about every 8.6 s, and keeps going while the page
    is open, for at most `SCALE.datasetMaxDays` (90) days after `datasetSince`; then it holds until someone recounts
    (owner 2026-12-07).
  - It pauses while the tab is hidden and catches up on return.
- **The counter's colour (owner follow-up, 2026-12-07):** the live figure is in the accent, made premium.
  - **An owner exception to the one-accent rule:** the counter is now the hero's one accent element (with the brand
    mark). The pill's light is white for that reason.
  - A vertical gradient clipped to the glyphs (`background-clip: text`, `-webkit-background-clip: text` kept for
    older WebViews, transparent fill): top `#ff9e93` (a lit coral), middle `#ff6363` (`--coral`, the app's
    `--color-accent`), bottom `#e84f4f` (`--color-accent-active`). Local custom properties on `.figure`. No glow, no
    text-shadow. The darkest stop reads on `#111` at 36–60 px.
  - The server's markup is already painted, so there is no colour change at hydration.
- **The roll (owner follow-up, 2026-12-07):**
  - Once the page runs, the moving copy is written one `<span>` per character, each painting its own gradient, so a
    character that moves keeps its paint.
  - On each live tick (after the 2.4 s run), only the digits that changed roll in: up from 0.35em under the line while
    they fade in, 380 ms, ease-out. The digits that did not change and the commas do not move. On a carry (…19 → …20)
    both changed digits roll.
  - The page's pause control holds the ticking (fix round 1); the figure catches up on play, as after a hidden tab.
  - The opening run writes plainly every frame and never rolls. Tabular figures keep the line's width still.
- **Reduced motion:** no run, no ticking and no roll. The figure is set once to `value(now)` on mount.
- **Screen readers:**
  - They get the rendered figure once, through the existing visually hidden copy.
  - The moving copy stays `aria-hidden`.

### 3. The line under the headline, opening with TikTok's icon (VolumeReel's "Pingo AI" pattern)

- **Words (owner follow-up, 2026-12-07):**

  > [TikTok icon] **@paula.eatss** had 767 followers when one video hit 3.8 million views. Stop guessing. Steal what
  > already works and make it yours.

  - A period after "Stop guessing", so "Steal" opens its own sentence (owner, round 2). Not "simulated": the owner
    asked for it, it was declined because she has never used Attila, and the owner kept the real fact.

  - The handle, 767 and 3.8 million all come from `LEDGER[0]`, never typed. The handle is `handleOf(LEDGER[0])`
    (`ledger-data.ts`): `@` plus the post link's first path segment without its `@`.
  - The handle is in the full text tone (`var(--text)`) at weight 500 inside the muted line: words, not a link.
  - The line ends after "make it yours.": the test moved to the pill (§1).
  - **The data rule changes (owner ruling 2026-12-07):** `ledger-data.ts` said no creator's name or handle in the
    page's words. This line now names `LEDGER[0]`'s handle; the ledger section itself still names nobody, and nobody
    is shown as a user of Attila.
- **Icon:** TikTok's app icon, inline. A rounded square with a black fill and the white glyph with its cyan and red
  offsets. 22 px on desktop, 20 px on phones, lowered to sit on the text's baseline. `role="img"`
  `aria-label="TikTok"`.
- **Measured** with a 22 px icon at the current line style (16/23 phone, 19/28 desktop): 4 lines on phones, 3 on
  desktop. The shorter line (2026-12-07): 3 lines at 390, 4 at 360, 2 on desktop. Round 2's words: the same. At
  Task 9's line style (16/27 phone, 19/30 desktop): the same.

### 4. The covers row (VolumeReel's row of app icons)

- **What it is:** six overlapping **rounded-square** covers of real viral posts, each at least 1M views, with small
  text beside them: "41.7B views generated by creators" (owner follow-up, round 2, 2026-12-07; it replaced "41.7B
  views on the videos in the library", which replaced "Creators are pulling millions of views with these formats").
  - `41.7B` is `short(SCALE.views)`, counted in the library, never typed: `hero.covers.line` is
    `(views) => "${views} views generated by creators"`.
  - **"By creators" is true:** the library's videos were made by creators and earned those views. **Never "for
    creators"**: that would claim Attila produced them (the owner's first suggestion, "46.1B views generated for
    creators", was declined for that, and 46.1B has no source in `scale.ts`). `words.test.ts` guards every word of the
    hero, its functions' too, against "for creators".
  - Measured: 2 lines beside the covers at 360, 390 and 393, 1 line on desktop.
- **Why squares:** they read as videos. Circles would read as users, and a row of users was declined as implied
  endorsement.
- **Covers:**
  - 32 px on phones and desktop, radius 8, overlapping by 12 px, 8 px gap to the text. At 36 px the text wrapped to
    3 lines on phones; 32/12/8 keeps it to 2 at 360–390 px (fix round, 2026-12-07).
  - Each sits on a 2 px ring in the page's own colour. No names, no handles.
- **Text:** 14 px, muted. On phones it wraps to at most two lines beside the covers.
- **Source:**
  - Real public TikTok posts from the library: `outlier_teardowns` with `source_pool = 'scraped'`,
    `status = 'extracted'`, `views >= 1_000_000`, and a cover already in our `covers` bucket.
    - `scraped_videos` holds no stored cover.
    - The `curated` pool is excluded: those rows were seeded from the Sandcastles corpus and are never shown verbatim.
  - The row is decorative for screen readers (`aria-hidden`). Its line of text says what it is.
  - Exported once to `public/landing/r1.webp` … `r6.webp`. 2×, square crop, about 6 KB each.
  - A data file (`cover-row-data.ts`) holds for each: its picture path, views and post URL. Same rules as
    `ledger-data.ts`: real rows only, numbers as counted, no handle in page words.
  - Picked for visual variety. The owner can swap any of them after the screenshot pass.
- **Read-only access:** the posts are read from the production DB with SELECT only. The project may be paused: check
  it first.

### 5. Button

- **Words:** "Try Attila for $1". The price comes from `priceWords().headerAction`, so `$1` still follows `TRIAL`.
- **Signed in:** "Open Attila", with the arrow and no price.
- **Form:**
  - Fully round.
  - Phones: full width, height 52. Desktop: content width, height 48.
  - Light fill (the landing's own `--action`, as today) with `--on-action` text, 17 px, weight 560.
  - "$1" set apart in weight 650 (VolumeReel's "for **$99**"). `StartLink` splits the label around `TRIAL.price`, so
    the words stay one string in `price-words.ts`.
  - A 16 px arrow after the label moves 2 px right on hover and press.
  - Press and focus keep today's `.btn` rules (`scale(.985)`; a 2 px outline with an offset). No glow, no accent.
- **Matching buttons:**
  - The header button gets the same shape and the price set apart, at its own size, with no arrow.
  - The phone bar (`float-start.tsx`) gets the same shape and words.
  - The desktop "See how it works" button keeps its words and takes the round shape.
- **Where the change lives:** `start-link.tsx`, which renders every action, so all of them change together.

### 6. Removed from the hero

| What | Where it lives today |
|---|---|
| The view-count chips and their caption | `.posts`; `words.hero.posts` |
| The terms line under the button | `<p className={h.terms}>{priceWords().heroTerms}</p>` |
| The three figures: 41.7B · 1,000 · 2 min | `data-hero-figures`; `words.hero.stats`, `words.hero.minutes` |

**`heroTerms` itself stays in `price-words.ts`.** The funnel session's spec rewrites it behind `FUNNEL_V2`. Keeping
the function and removing only its use avoids a conflict. The funnel session will be told the hero no longer shows a
terms line, and the function can be deleted once that lane lands.

### 7. Picture caption

- **Words:** "**Your audience, cloned.** By a model trained on 10 million viral videos."
- **The number:** "10 million" is `Math.floor(SCALE.dataset / 1e6)`, so it stays a rounded-down form of the
  `scale.ts` figure.
- **The window under it is unchanged.**

## Order, top to bottom

Pill → headline → line under it → covers row → button → (desktop: "See how it works" beside it) → caption → window.
The floating phone bar still stands in for the button whenever no main button, the window or a price card is on
screen.

**Spacing, round 3 (owner 2026-12-07, Task 9: "way more stacked" than volumereel.com on the same ~357 × 780 phone):**
VolumeReel's rhythm on phones. Its line under the headline runs 16 px on about 28 and its blocks stand about 28–40 apart;
its first screen shows no picture. So the line opens up, the gaps step up, and on a ~664-tall first screen (390 × 664)
the caption and the window start under the fold; on a taller phone (390 × 844, the owner's 357 × 780) the caption
still shows. Desktop takes a light touch only. Every value is on the landing's spacing steps (4 / 8 /
12 / 16 / 20 / 24 / 28 / 32 / 36 / 40 / 48 / 56 / 64 / 72 / 80 / 96).

| | Phone | ≥960 px |
|---|---|---|
| `.hero` top padding | 40 (round 2: 36; was 28) | 64 (round 2; was 48) |
| `.pill` bottom margin | 28 (round 2: 20; was 16) | 28 (round 2; was 22; its own rule, so desktop does not follow phone retunes) |
| `.sub` line height | 27 at 16 px (was 23) | 30 at 19 px (was 28) |
| `.sub` top margin | 28 (round 2: 20; was 16) | 32 (round 2: 28; was 22) |
| `.covers` top margin | 32 (round 2: 24; was 18) | 32 (round 2: 28; was 22) |
| `.go` top margin | 40 (round 2: 28; was 22) | 40 (round 2: 36; was 28) |
| `.clone` top margin | 96 (was 32) | 56 (unchanged) |

- **The caption's 96 on phones:** the caption's top must clear a 390×664 first screen, so it has to sit at least 113 px
  lower than it did. 96 is the step that does it with the gaps above at their targets; any smaller step leaves the
  caption's title on screen. That move is also what the page pays at 393, so the slack under the budget is small.
- **The line's 27, not VolumeReel's 28:** 27 (1.69) keeps the air; the hard floor is 26.

Measured (Task 9, one browser context per viewport, created at that size):
- The button ends at 569.9 of 664 at 390×664 and at 596.9 of 640 at 360×640. At 390×664 the caption starts at 665.9,
  just under the fold; at 360×640 at 692.9.
- At 390×844, the blocks' tops and bottoms: pill 96–124, headline 152–298.9, line 326.9–407.9 (3 lines), covers
  439.9–477.9, button 517.9–569.9, caption 665.9–715.9, window from 735.9.
- The page is 6,988 px at 393 (budget 7,000, unchanged; it was 6,873).
- At 1440×900 the window's top is at 697 px (0.77 of a screen; bound 1.25; it was 681).
- Line counts held: the line in 3 lines at 390, 4 at 360 and 357, 2 on desktop; the covers' words in 2 on phones; the
  pill on one line at 360, 375 and 390.

Round 2 (owner, "give the hero a bit more space") raised each gap about a quarter to a third and admitted 36 as a step,
which the page already uses for vertical rhythm (the ledger's and the receipts' lists, the close's action, the price's
reminder). With its values the button ended at 519 of 664 at 390×664 and at 542 of 640 at 360×640, the page was 6,873
px at 393, and the window's top at 1440×900 was at 681 px.

## Rules this design keeps

- Figures come only from `scale.ts`, `ledger-data.ts` and the new `cover-row-data.ts`, never typed into words.
- No invented claims: no accuracy figure, no user count, no "trusted by".
- Accent: none in the hero. The Attila mark in the header is the only one.
- Flag-off rendering elsewhere in the app is untouched. This is the landing, which is new-look only.

## Tests

- **Update** `landing.test.tsx`, `words.test.ts`, `pictures.test.ts`, `start-link.test.tsx` and `float-start.test.tsx`
  where they assert the chips, the terms line, the figures or the button's shape and words. Never delete an
  assertion that still describes the page.
- **Add, counter:** server markup holds the counted figure; `value()` is monotonic and rounds down; one tick per
  `86,400,000 / datasetPerDay` ms (fake timers); no run and no ticking under reduced motion; the visually hidden
  copy holds one figure.
- **Add, covers row:** six entries, each `views >= 1_000_000`, every picture served from `public/landing`, no handle
  in rendered text.
- **Update** the e2e landing spec's hero assertions, and its 393 px page budget (7,250 px) if the hero shrinks.

## Verification (before any PR)

1. `tsc`, landing unit tests, the landing e2e project against a dev server, then `next build`.
2. Screenshots from one Playwright context per viewport, created at that size: 390×664, 390×844 and 1440×900, first
   and second screen each. The owner sees the six covers in this pass.
3. Counter on a production build:
   - `textContent` read at 0 s and at 20 s shows exactly the expected ticks.
   - The computed `font-weight` of the number equals the H1's.
4. Re-measure the phone page length against the VolumeReel yardstick (≤ 8.3 screens at 390×844).
5. Stop the dev server as soon as looking is done.
