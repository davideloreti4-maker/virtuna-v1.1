/**
 * The phone's top band in the new look: what every top bar stands in (`PlaceTopBar`, the shell's pushed header,
 * the editor's header) and what <main> keeps free above the page (`--mobile-nav-band`, set by `NextShell`).
 *
 * Owner 2026-12-10, after #732: "the button is to close to top", on every app page. The bars stood in the legacy
 * band (`MOBILE_NAV_BAND`, 46: the old burger's 10 + 36) with their 44 buttons centred in it, 1 under the page's
 * top; in Safari nothing else is above the page but Safari's own status strip (`env(safe-area-inset-top)` is 0
 * there). So the bar has room of its own above its buttons now, and the page moves down by the same amount: it
 * stands under the buttons where it stood before. The legacy shell keeps its 46.
 */

/** Above the bar's buttons, below the safe area. */
export const BAR_ROOM = 12;

/** The bar's row: the 44 glass buttons. */
const BAR_ROW = 44;

/** Under the row: the 1 the legacy band left there, so the page keeps its place under the buttons. */
const BAR_FOOT = 1;

/** The band, below the safe area: 57. */
export const PHONE_BAND = BAR_ROOM + BAR_ROW + BAR_FOOT;

/**
 * Under the band, every phone page's first line (its first ink: the tabs' words, a list's first chip or
 * row, a card's edge, a section's name) stands 24 under the bar's buttons, as in the Claude app's lists
 * (22 to 26 measured on Projects, Recents and Artifacts). Owner 2026-12-11: the room under the top bar was
 * "way too big" and not the same from page to page (it ran from 12 to 41). Each page sets the room above
 * its first part so that its ink lands there (within 2); Home is centred and keeps its own.
 */
export const PAGE_FIRST_LINE = 24;
