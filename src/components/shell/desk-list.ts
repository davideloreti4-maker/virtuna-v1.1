/*
 * The desktop list pages' frame, Claude desktop's (owner 2026-12-11, spec 2026-12-11-desk-lists-home-design §3.1),
 * measured on the owner's shots #05 (Recents) and #06 (Projects), window 1468 × 859, CSS px:
 * - The title: Claude's serif, 18 of capitals, regular, #efefef, its capitals' top at y 63.5. Ours: Inter 24 regular
 *   (17.4 of capitals) on a 32 line from y 57, so its capitals' top is at 63 (measured 62.0 from y 56, fix wave).
 * - The tab line: the words 15 regular, every tab in the ink (no grey for the others), 27 to 28 between them, their
 *   capitals' top at 108.5; the current tab's 1.5 line under its word alone (y 126.5 to 128). No line under the row.
 * - At the line's end (x 1354): a search icon (its glyph 14 wide, in the ink) in a 28 box, a grey pill (white 15%,
 *   #3b3b3b), a white one (#efefef, its words #191919), 28 tall, 8 apart, radius 8, centred on the tabs' words (y 114).
 *   With no tabs (#06) they stand on the title's line.
 *
 * Each page keeps its own header (it carries the phone's behaviour too) and adds these from md. What lands on an
 * element the phone also draws is `md:` forms only, so the phone stays pixel-identical; the pills and the quiet text
 * button are drawn only from md (inside a `hidden md:flex` box), so they are plain. Tailwind builds only what it reads
 * in the source: every class is written out.
 */

/** A place's header from md: the title's 32 line starts at y 57 (its capitals at 63), and 5 under it the tab line
 *  (from y 94, as before: the title is 1 lower, its foot 1 less). A page whose title's line is its only line sets its
 *  own foot after this (`md:pb-…`). */
export const DESK_HEAD = "md:pt-[57px] md:pb-[5px]";

/** The title from md: 24 regular on 32, -0.01em. The tracking is important: the global `h1` rule is unlayered and the
 *  phone's heading keeps an inline -0.035em. */
export const DESK_TITLE = "md:text-2xl md:font-normal md:leading-8 md:tracking-[-0.01em]!";

/** The tab line from md: 44 tall (the open search field's height, so opening it moves nothing), its parts centred, 8
 *  between them. A tab's capitals then start 14.5 down it (y 108.5 under a `DESK_HEAD` title). On a phone it draws no
 *  box (`contents`): what it holds stands in the page's column exactly as before. */
export const DESK_LINE = "max-md:contents md:flex md:h-11 md:items-center md:gap-2";

/** The row of tabs from md: 28 between the words, no line under the row. */
export const DESK_TABS = "md:gap-7 md:border-b-0";

/**
 * One tab from md: the word alone (no fill, rim or box), 15 regular on 21 in the ink whether current or not, 4 under
 * the word; the current one (`aria-pressed` on Library's toggles, `aria-selected` on Discover's tabs) draws a 1.5 line
 * at its foot, the word's width. The line is the `::before`: a Chip's `::after` is its 44 touch area on touch
 * (`.tap-44`, unlayered). The weight is important: dark remaps a Chip's `font-[560]` from unlayered rules.
 */
export const DESK_TAB =
  "md:relative md:h-auto md:px-0 md:pb-1 md:bg-transparent md:shadow-none md:text-ui md:leading-[1.4] md:font-normal! md:text-foreground md:before:absolute md:before:inset-x-0 md:before:bottom-0 md:before:h-[1.5px] md:before:bg-foreground md:before:opacity-0 md:aria-pressed:before:opacity-100 md:aria-selected:before:opacity-100";

/** The actions from md, at the end of the tab line (or of the title's line, with no tabs), 8 apart. */
export const DESK_ACTIONS = "md:ml-auto md:flex md:items-center md:gap-2";

/** The actions' box on a TAB line from md, 2 higher: each tab keeps 4 of room under its word for its line
 *  (`DESK_TAB`'s `md:pb-1`), so a tab's word sits 2 above the 44 line's centre, where a centred box stands. A centred
 *  box with a 4 margin under it rises 2, onto the words' centre (y 114 at 1470, Claude's icon and pills). Layout only,
 *  no transform. Not part of `DESK_ACTIONS`: on a title's line (Audience, no tabs) the actions already match Claude. */
export const DESK_ON_TABS = "md:mb-1";

/** The page's one white action (Claude's "New session"): 28 tall, 10 at the sides (Claude's "Select" is 59 wide for
 *  its 39 of word), radius 8, 14 at 480. A desk's only. Each of these three takes a 44 touch area on a tablet
 *  (`tap-44`, its `::after`, coarse pointers only; none of them draws an `::after` of its own). */
export const DESK_PILL =
  "tap-44 inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-lg bg-action px-2.5 text-reading font-[480] text-action-foreground transition-[background-color,scale] duration-150 hover:bg-action/90 motion-safe:active:scale-[0.98]";

/** A grey one (Claude's "Select"): the same frame on white 15% (`bg-active`, #3b3b3b over the page). A desk's only. */
export const DESK_PILL_QUIET =
  "tap-44 inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-lg bg-active px-2.5 text-reading font-[480] text-foreground transition-[background-color,scale] duration-150 hover:bg-foreground/20 motion-safe:active:scale-[0.98]";

/** A quiet text button on the line (Discover's order, "Most viewed ⌄"): the same 28 frame, no fill until hovered or
 *  open, its words in the ink as the icons beside it (Claude desktop's tab line is all ink). A desk's only. */
export const DESK_QUIET =
  "tap-44 inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-reading font-[480] text-foreground transition-colors duration-150 hover:bg-hover data-[state=open]:bg-hover";
