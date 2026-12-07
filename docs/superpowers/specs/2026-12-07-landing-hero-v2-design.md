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

- **Words (owner follow-up, 2026-12-07):** a small **New** tag, then "Test on 1,000 clones of your audience", then a
  chevron. Accessible name: "New Test on 1,000 clones of your audience".
  - "1,000" is `count(SCALE.viewersPerTest)`, never typed: `words.ts` `hero.pill.text` is
    `(viewers) => "Test on ${viewers} clones of your audience"`.
  - Replaces "Clone your audience". The line under the headline no longer says the test (§3), so the pill does.
- **Tap:** scrolls to the app window (`#clone`, a new id on the window's caption).
- **Form:**
  - One line at 360, 375 and 390 px. 13 px text, 28 high, fully round. The height is its padding round the New tag
    (4 px top and bottom; 5 px and 30 high from 960 px), not a fixed height, so a wrapped line would show as a taller
    pill instead of spilling out of it. The e2e counts the line boxes of the words after the tag (one distinct top)
    at 393 and at 360/375/390.
  - Fill `rgba(255,255,255,.04)` with a 10% hairline. The hairline goes to 16% on hover.
  - The New tag is a cream fill with ink text, 11 px, weight 600.
- **The light (owner follow-up, 2026-12-07):** a short highlight laps the hairline once every 4 s, linear, forever,
  at an even speed: the same length and the same speed on the straights and round the ends.
  - White at 55%, never the accent: the counter holds it. No glow, no blur, no shadow spread.
  - The static 10% hairline stays underneath, so the border is always visible.
  - Built as an `aria-hidden` inline `<svg>` over the pill (no `<title>`) holding one `<rect>` that traces the border
    0.5 px in: geometry in CSS (`x`/`y` 0.5px, `calc(100% - 1px)`, `rx` half the rect's height: 13.5 px, 14.5 px from
    960 px), `pathLength="100"`, a 1 px round-capped stroke dashed `9 91`, its `stroke-dashoffset` animated 0 → −100.
  - Owner ruling, fix round 1: the first build, a conic gradient turned round the pill's centre, crawled along the
    long edges and whipped round the ends on a 311 × 28 pill. The SVG stroke replaced it.
  - Reduced motion: the svg is not shown; only the hairline. The page's pause control (`data-paused`) holds it.
- **Colour:** no accent anywhere in it.

### 2. Headline and live counter

- **Words (unchanged):** "**10,283,914** viral videos you can steal" / grey: "to get your next post to 1 million views."
- **Size: the calm pass, measured earlier the same day.** 36 px on phones, 60 px from 960 px, weight 560.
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

  > [TikTok icon] **@paula.eatss** had 767 followers when one video hit 3.8 million views. Stop guessing: steal what
  > already works and make it yours.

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
  desktop. The shorter line (2026-12-07): 3 lines at 390, 4 at 360, 2 on desktop.

### 4. The covers row (VolumeReel's row of app icons)

- **What it is:** six overlapping **rounded-square** covers of real viral posts, each at least 1M views, with small
  text beside them: "41.7B views on the videos in the library" (owner follow-up, 2026-12-07; it replaced "Creators
  are pulling millions of views with these formats").
  - `41.7B` is `short(SCALE.views)`, counted in the library, never typed: `hero.covers.line` is
    `(views) => "${views} views on the videos in the library"`.
  - **Not the owner's wording, by the controller's ruling:** the owner suggested "46.1B views generated for
    creators". "Generated for creators" would claim Attila produced those views, and there are no users yet; 46.1B
    has no source in `scale.ts`. The counted figure and plain words stand instead; never "generated" or "for
    creators".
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
