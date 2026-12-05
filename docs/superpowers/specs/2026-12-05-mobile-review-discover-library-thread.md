# Phone review: Discover, Library, an open thread (2026-12-05)

New look only (`NEXT_PUBLIC_NEW_LOOK`). Flag off renders as before. The same critical phone review phone
Home had the same day (spec `2026-12-05-home-phone-skills-card-and-carousel.md`), for the next screens a
creator opens. Signed in (the e2e account), 390×844 and 360×740, light and dark, one browser context per
viewport opened at that size. Measured, not eyeballed: `main.scrollWidth === innerWidth` on all 24
screen/size/theme frames (it was), real line counts (Range rects), elements against the viewport, the
shade's alpha where a card's words start.

## Rulings

| # | Question | Ruling |
|---|----------|--------|
| 1 | Discover's and Library's top (search, tabs or chips) scrolls away with the list: after one swipe no tab, no search and no drawer without scrolling all the way back, and iOS's tap-the-clock-to-top does not work (the page scrolls inside `<main>`) | **A bar on scroll-up** (`PlaceBar`, `components/shell/place-bar.tsx`): once the header has left the screen, a run of 24 px up slides in a compact bar (the opener, the place's name, Search, and the place's own row: Discover's underline tabs from #632, a second set with ids of its own; Library's chips); a run of 8 px down takes it away; it goes as the header comes back. The name is a button: back to the top. Search takes the page to its top and hands the focus to the place's own search inside the tap. A tab or chip in the bar switches the page itself. Mounted only once the header has left; `inert` while hidden. Opaque, the band's 16 fade below it. Phone only. 99 px tall on Discover, 102 on Library. |
| 2 | The in-thread request card ("Name a niche or a competitor to scan", `components/thread/input-request-block.tsx`) is still the legacy card; in light its field and button have no visible edge | **Its own new-look part, a separate task.** Not patched under the flag (CLAUDE.md). |

## Fixed directly (clear defects)

| Screen | Defect, measured | Fix |
|--------|------------------|-----|
| Thread (and every pushed page: a video's page) | Text scrolled under the phone's 46 px band was cut flat, mid-letter; the docked field has a 24 px fade above it, the band had none | A 16 px fade below the band (`next-shell.tsx`, `data-part="band-fade"`), shown only while the screen under it is scrolled, so it never dims what sits under the band at rest (a video's cover is 9 below it, a thread's first turn 12) |
| Discover (and Home's carousel, a video's page: one shade) | A card's spoken line starts 65 px up the 151 px shade (43%), where one straight 82%→0 fade was 47% black: white over a white burned-in caption 3.6:1 ("Mabenta sa school!" unreadable) | The shade holds 62% to its half: 65% where the line starts, 6.9:1 (`cover-look.ts`, pinned by `cover-look.test.ts`) |
| Library | At 360 a row with a gauge read "2 scripts · simulated 1d …": its wrap was set for `max-[360px]`, which in Tailwind v4 is `width < 360`, so 360 itself was left out | The quiet line in pieces on a phone (`QuietLine`, `chat-row.tsx`): it breaks only between "2 scripts" and "simulated 1d ago", no "·" left at a line's edge, one DOM form (the text and what a reader hears are as before); from 768 the plain cut line, as before |

## The review, ranked

### Discover (`/feed`)
1. **Top scrolls away** (ruling 1).
2. **Words over busy covers** (fixed: contrast). Still open: where a video has its own burned-in caption at the
   foot, our line and theirs overlap and the caption ghosts through even at 65% black. Only putting the line
   *under* the cover ends that; a layout change for the owner, not made.
3. A cut handle leaves a gap before its count ("@ryanhdlo…  · 116.4M"): the ellipsis keeps the box's width.
   Inherent to `text-overflow`; left.
4. The pull offer's line "Read live." is internal vocabulary; owner's words to pick.
5. Watchlist wraps "162.3M followers ·" / "2 proven": the "·" stays at the line's end, the opposite of
   Library's rule. Deliberate (code comment); left.
6. Fine: filter sheet, Collections, Watchlist, search, empty search, a video's page (reviewed before #632
   moved Discover to underline tabs and a scoped search; the bar was rebuilt on #632) (once warm, Save is ready
   in ~150 ms; the grey Save in a cold dev shot was the compile).

### Library (`/library`)
1. **Top scrolls away** (ruling 1).
2. **"simulated 1d …" at 360** (fixed).
3. Fine: the chips' sideways row with the chosen chip in view, the row menu sheet, search, Saved, Show more.
   (The e2e account's rows are test data: duplicates and probe titles are not the design.)

### An open thread
1. **Text cut flat under the band** (fixed).
2. **The legacy request card in light** (ruling 2: its own part, later).
3. At 360 the field's toolbar cuts the audience's handle ("@kanekall…") while Skills keeps its word.
   Designed (the handle gives way); left.
4. The Skills sheet's last row, "Read a file: Reads a person from a screenshot", is the one line not
   verb-first in the second person ("See how your audience reacts"); owner's words to pick.
5. Fine: the field growing with a long message, the Skills and Audience sheets, the jump button, the
   hook/script/simulation cards at both widths.

## Not changed

- The Home's Recent rows draw their own quiet line (`home-screen.tsx`), one line, cut; not reviewed here.
- The drawer now gives the focus back to the opener on the screen (the bar's, while it is there); the
  header's is still the first in the page.

## Verification

tsc, the shell/discover-next/library-next/home-next/thread-next suites and the guards (radius, type scale,
no pills, tokens, contrast), a production build, and signed-in looks at 390×844 and 360×740, light and
dark, before and after, plus Library's table at 1280×800 (unchanged).
