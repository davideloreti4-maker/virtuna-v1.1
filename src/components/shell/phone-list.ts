/**
 * A list on a phone, as the Claude iOS app draws its Projects and Recents lists (measured 2026-12-11
 * on the owner's iPhone shots `e6b78635` and `643b4381`, 414 wide): the rows stand on the page, with no
 * card and no lines between them; each row is 71 tall, its mark 24 square with its centre 40 in from
 * the screen's edge, beside the first line; the title 17 at 68 in, the quiet line under it 15, a step
 * dimmer. Phone only (`max-md:`): from 768 the lists keep their own look.
 *
 * The page's own side room is 16, so the parts are placed from there: the mark 12 further in (28 to
 * 52), the words 16 after it (68), the last thing at the end of a row centred 38 in from the right
 * (Claude's spinner and dot).
 */

/** The list's box loses its card: no ground, rim, corners or inner room. */
export const LIST_FLAT = "max-md:rounded-none max-md:bg-transparent max-md:px-0 max-md:py-0 max-md:shadow-none";

/** No lines between the rows. */
export const LIST_NO_LINES = "max-md:divide-y-0";

/** A row: 71 tall (14 + 22 + 2 + 20 + 13), its mark and words from the top. */
export const LIST_ROW = "max-md:min-h-[71px] max-md:items-start max-md:gap-4 max-md:pb-[13px] max-md:pt-[14px]";

/** The mark: 24 square with no rim, 12 in from the page's room, its centre on the middle of the title's
 *  capitals (Inter 17 on 22: 11 down the line, so 1 above the line's top). */
export const LIST_MARK = "max-md:-mt-px max-md:ml-3 max-md:size-6 max-md:rounded-sm max-md:shadow-none max-md:[&_svg]:size-4";

/** A person's picture in the mark's place: the same 24 and place, round; its initial at 11 (`text-caption`). */
export const LIST_FACE = "max-md:-mt-px max-md:ml-3 max-md:size-6 max-md:text-caption max-md:[&_svg]:size-4";

/** Trailing pictures (a creator's covers, 48 tall): their right edge 30 in from the screen's, as Claude's
 *  spinner; centred on the row, 2 of each end let into its room, so a row with covers is 71 as the rest. */
export const LIST_TRAIL = "max-md:-my-0.5 max-md:mr-3.5 max-md:self-center";

/** A card in a list of cards (Claude's Artifacts list, `854ff616`): its picture 12 in from the card's edge, the
 *  words 16 after it, the picture centred on the two lines (not on the first, as in a plain row). */
export const CARD_ROOM = "max-md:p-3";
export const CARD_HEAD = "max-md:items-center max-md:gap-4";

/** The title: 17 on 22, regular (dark mode's weight remap needs the `!`). */
export const LIST_NAME = "max-md:text-lead max-md:leading-[22px] max-md:font-normal! max-md:tracking-normal";

/** The quiet line under it: 15 on 20, its baseline 22 under the title's; the page's ink at 53% (#888 on
 *  the phone's ground, as Claude's). */
export const LIST_LINE = "max-md:mt-[2px] max-md:text-ui max-md:leading-5 max-md:text-foreground/53";
