/*
 * Claude desktop's menu (owner 2026-12-11, spec 2026-12-11-popup-polish-part2), measured on its chat "…" menus, its
 * composer "+" menu and its model picker (project memory claude-desktop-dialogs-measured-2026-12-11):
 * - The surface: the floating tone (#303030 in dark) with a 1px line at white 4%, radius 12 (`rounded-2xl` is 12 under
 *   the new look's radius scale), 6 at the sides and 4 at the top and the foot, the floating layer's soft fall.
 * - A row: 28 tall, 8 in, radius 8, the word 14 regular in the ink, a 16 icon in the light grey 8 before it; white
 *   7.5% under the pointer or the keyboard's highlight, never the app's focus ring (its unlayered `:focus-visible`
 *   outline drew a white frame round the first row the moment a menu opened: `outline-none!`). A shortcut or a
 *   value at the right in 13 grey.
 * - No ✕ in a desktop menu, as Claude's: Escape and a press outside close it.
 * - A two-line row (the model picker's): about 46 tall, the name 14 over a line in 13 grey.
 * - A separator: 1px white 10%, 4 above and below, from the rows' words to their end.
 * - A destructive row: the word and its icon in the app's red (the delete confirm's `text-error`).
 *
 * Desktop only. A menu that draws the SAME markup on a phone (as a sheet's rows) takes the `md:` forms below, so its
 * phone look stays exactly as it is; a menu whose desktop branch is its own markup takes the plain forms. Tailwind only
 * builds a class it can read in the source, so both forms are written out in full.
 */

/** The menu's surface. Pass to a `PopoverContent` / `DropdownMenuContent` (which bring their own position and motion).
 *  Both shadows are important: the primitives carry `shadow-md`, which twMerge keeps beside an arbitrary shadow and
 *  Tailwind emits after it; among the important ones the `dark:` form still wins by specificity. A `PopoverContent`
 *  also brings `p-4`: pass `p-0` before this. */
export const DESKTOP_MENU =
  "rounded-2xl border-0 bg-float px-1.5 py-1 text-foreground shadow-[var(--shadow-float)]! dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04),0_4px_8px_rgba(0,0,0,0.08),0_12px_28px_-2px_rgba(0,0,0,0.24)]!";

/** A one-line row: 28 tall, the word 14 regular, a 16 icon in the light grey. */
export const DESKTOP_MENU_ITEM =
  "flex h-7 w-full cursor-default items-center gap-2 rounded-lg px-2 text-left text-sm font-normal text-foreground outline-none focus-visible:outline-none! transition-colors duration-150 hover:bg-hover focus-visible:bg-hover data-[highlighted]:bg-hover disabled:opacity-40 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-foreground/80";

/** A two-line row: the name 14 over a line in 13 grey, about 46 tall. Put the two lines in a `min-w-0` block. */
export const DESKTOP_MENU_ITEM_TWO =
  "flex min-h-[46px] w-full cursor-default items-center gap-2 rounded-lg px-2 py-1 text-left text-sm font-normal text-foreground outline-none focus-visible:outline-none! transition-colors duration-150 hover:bg-hover focus-visible:bg-hover data-[highlighted]:bg-hover disabled:opacity-40 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-foreground/80";

/** The grey line under a two-line row's name. */
export const DESKTOP_MENU_LINE = "block text-meta text-foreground-secondary";

/** A shortcut or a value at a row's right. */
export const DESKTOP_MENU_TRAIL = "ml-auto shrink-0 pl-4 text-meta text-foreground-secondary";

/** A separator between groups of rows. */
export const DESKTOP_MENU_SEPARATOR = "mx-2 my-1 h-px bg-foreground/10";

/** A destructive row (Delete): add to the row's classes. */
export const DESKTOP_MENU_DESTRUCTIVE = "text-error [&>svg]:text-error";

/* The `md:` forms, for a menu whose phone sheet draws the same markup. */

export const MD_DESKTOP_MENU =
  "md:rounded-2xl md:border-0 md:bg-float md:px-1.5 md:py-1 md:text-foreground md:shadow-[var(--shadow-float)]! md:dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04),0_4px_8px_rgba(0,0,0,0.08),0_12px_28px_-2px_rgba(0,0,0,0.24)]!";

export const MD_DESKTOP_MENU_ITEM =
  "md:flex md:h-7 md:min-h-0 md:w-full md:cursor-default md:items-center md:gap-2 md:rounded-lg md:px-2 md:py-0 md:text-left md:text-sm md:font-normal md:text-foreground md:outline-none md:focus-visible:outline-none! md:transition-colors md:duration-150 md:hover:bg-hover md:focus-visible:bg-hover md:data-[highlighted]:bg-hover md:[&>svg]:size-4 md:[&>svg]:shrink-0 md:[&>svg]:text-foreground/80";

export const MD_DESKTOP_MENU_ITEM_TWO =
  "md:flex md:min-h-[46px] md:w-full md:cursor-default md:items-center md:gap-2 md:rounded-lg md:px-2 md:py-1 md:text-left md:text-sm md:font-normal md:text-foreground md:outline-none md:focus-visible:outline-none! md:transition-colors md:duration-150 md:hover:bg-hover md:focus-visible:bg-hover md:data-[highlighted]:bg-hover md:[&>svg]:size-4 md:[&>svg]:shrink-0 md:[&>svg]:text-foreground/80";

export const MD_DESKTOP_MENU_SEPARATOR = "md:mx-2 md:my-1 md:h-px md:bg-foreground/10";
