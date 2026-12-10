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
