import { SIDE_NAV_WIDTH } from "./nav-config";

/**
 * The shell's ghosts (loading audit 2026-12-05, L1 and L6): what the new look's chrome shows while it
 * does not know enough to draw itself. Bars carry `.ghost-bar`, the thread outline's own slow light
 * (still under reduced motion). Nothing here is read by a screen reader: there is nothing to read yet.
 * They stand where the real sidebar's parts do (`side-nav.tsx`), so nothing jumps when it takes over.
 */

/** The widths of the ghost rows standing for Recent: titles of uneven length. */
const RECENT_GHOSTS = ["74%", "58%", "82%", "46%", "66%"];

/**
 * Recent while the thread list loads, as the real section: its heading (13 in the grey, an h-8 row 18 under the
 * rows above) and five ghost chats, 32 tall on the 2 gap, their titles' bars where the titles start (11 in).
 */
export function RecentGhosts() {
  return (
    <div aria-hidden data-part="recent-ghosts" className="mt-[18px] flex flex-col gap-0.5">
      <p className="flex h-8 items-center pl-[11px] text-body font-normal text-foreground-secondary">Recent</p>
      {RECENT_GHOSTS.map((width) => (
        <span key={width} className="flex h-8 items-center pl-[11px] pr-2">
          <span className="ghost-bar block h-[11px] rounded-full" style={{ width }} />
        </span>
      ))}
    </div>
  );
}

/** One of the sidebar's rows: the 16 glyph's square at 10 in and a label's bar 10 after it, on the row's 32px line. */
function RowGhost({ width }: { width: string }) {
  return (
    <span className="flex h-8 shrink-0 items-center gap-2.5 pl-2.5 pr-2">
      <span className="ghost-bar block size-4 shrink-0 rounded-md" />
      <span className="ghost-bar block h-[11px] rounded-full" style={{ width }} />
    </span>
  );
}

/** The real sidebar's eight rows: New chat, Search, the four places, Profile, Earn; label widths of their own lengths. */
const NAV_GHOSTS = ["30%", "24%", "22%", "30%", "32%", "28%", "26%", "18%"];

/**
 * The new look's shell while the session is checked (AuthGuard's fallback): the sidebar's panel in its
 * own tone and width with its rows as ghosts, and an empty page beside it. It is drawn on the server
 * too, before the sidebar's saved state is known, so it follows the window as the sidebar does: open from
 * 1100px, nothing below (the real one starts hidden there). On a phone, the page alone. As the real one: the
 * 44 strip at the very top, the first row's box at 49 (3 under the strip and the 2 gap), the account 20 in a 44
 * foot under the line.
 */
export function NextShellSkeleton() {
  return (
    <div aria-busy="true" data-part="shell-skeleton" className="h-dvh overflow-hidden bg-background">
      <div
        aria-hidden
        style={{ "--wide": `${SIDE_NAV_WIDTH}px` } as React.CSSProperties}
        className="fixed inset-y-0 left-0 hidden w-[var(--wide)] flex-col gap-0.5 border-r border-border bg-[var(--color-sidebar)] px-[7px] min-[1100px]:flex"
      >
        <span className="mb-[3px] flex h-11 shrink-0 items-center pl-2.5">
          <span className="ghost-bar block h-4 w-20 rounded-sm" />
        </span>
        {NAV_GHOSTS.map((width, i) => (
          <RowGhost key={i} width={width} />
        ))}
        <RecentGhosts />
        <span className="-mx-[7px] mt-auto flex h-11 shrink-0 items-center gap-2 border-t border-border pl-[15px] pr-[7px]">
          <span className="ghost-bar block size-5 shrink-0 rounded-full" />
          <span className="ghost-bar block h-[11px] w-28 rounded-full" />
        </span>
      </div>
      <p className="sr-only" role="status">
        Loading
      </p>
    </div>
  );
}
