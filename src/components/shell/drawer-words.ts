/** The phone drawer's own words. The rest are reused as the desktop sidebar writes them. */
export const DRAWER_WORDS = {
  /** Every opener's name; not "Open sidebar", which the legacy shell's button is called. */
  openMenu: "Open menu",
  /** The drawer's title, for a screen reader. */
  menu: "Menu",
  /** The round button at the top right: opens the search over chats and places (the palette). */
  search: "Search chats",
  /** Under Recent: opens Library, where every chat is (the Claude app's "View all ›"). */
  viewAll: "View all",
  /** A Recent row whose run goes on in the background, for a screen reader (its spinner is drawn). */
  running: "running",
} as const;
