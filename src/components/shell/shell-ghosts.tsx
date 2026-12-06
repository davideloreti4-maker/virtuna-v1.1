import { SIDE_NAV_RAIL, SIDE_NAV_WIDTH } from "./nav-config";

/**
 * The shell's ghosts (loading audit 2026-12-05, L1 and L6): what the new look's chrome shows while it
 * does not know enough to draw itself. Bars carry `.ghost-bar`, the thread outline's own slow light
 * (still under reduced motion). Nothing here is read by a screen reader: there is nothing to read yet.
 */

/** The widths of the ghost rows standing for Recent: titles of uneven length. */
const RECENT_GHOSTS = ["74%", "58%", "82%", "46%", "66%"];

/** Recent while the thread list loads: its label and five ghost rows on the rows' own 34px lines. */
export function RecentGhosts() {
  return (
    <div aria-hidden data-part="recent-ghosts" className="mt-5 flex flex-col gap-0.5">
      <p className="mx-2.5 mb-1 text-label font-[560] leading-5 text-foreground-secondary">Recent</p>
      {RECENT_GHOSTS.map((width) => (
        <span key={width} className="flex h-[34px] items-center px-2.5">
          <span className="ghost-bar block h-[11px] rounded-full" style={{ width }} />
        </span>
      ))}
    </div>
  );
}

/** One of the sidebar's rows: a glyph's square and a label's bar, on the row's 34px line. */
function RowGhost({ width }: { width: string }) {
  return (
    <span className="flex h-[34px] shrink-0 items-center gap-[10px] px-2.5">
      <span className="ghost-bar block size-[18px] shrink-0 rounded-md" />
      <span className="ghost-bar block h-[11px] rounded-full max-[1099px]:hidden" style={{ width }} />
    </span>
  );
}

/** The four places, Profile and Earn: label widths of their own lengths. */
const NAV_GHOSTS = ["34%", "42%", "44%", "38%", "36%", "26%"];

/**
 * The new look's shell while the session is checked (AuthGuard's fallback): the sidebar's panel in its
 * own tone and width with its rows as ghosts, and an empty page beside it. It is drawn on the server
 * too, before the sidebar's saved width is known, so it takes the sidebar's starting width from the
 * window as the sidebar does (the rail below 1100px). On a phone, the page alone.
 */
export function NextShellSkeleton() {
  return (
    <div aria-busy="true" data-part="shell-skeleton" className="h-screen overflow-hidden bg-background">
      <div
        aria-hidden
        style={{ "--rail": `${SIDE_NAV_RAIL}px`, "--wide": `${SIDE_NAV_WIDTH}px` } as React.CSSProperties}
        className="fixed inset-y-0 left-0 hidden w-[var(--rail)] flex-col gap-0.5 border-r border-border bg-[var(--color-sidebar)] px-2 pb-2 pt-3 md:flex min-[1100px]:w-[var(--wide)]"
      >
        <span className="mb-2 flex h-[38px] items-center px-2.5">
          <span className="ghost-bar block h-4 w-4 rounded-sm min-[1100px]:w-20" />
        </span>
        <span className="mb-1 flex h-[34px] items-center gap-[10px] pl-[7px]">
          <span className="ghost-bar block size-6 shrink-0 rounded-full" />
          <span className="ghost-bar block h-[11px] w-[30%] rounded-full max-[1099px]:hidden" />
        </span>
        {NAV_GHOSTS.map((width, i) => (
          <RowGhost key={i} width={width} />
        ))}
        <span className="max-[1099px]:hidden">
          <RecentGhosts />
        </span>
        <span className="-mx-2 mt-auto flex items-center gap-2.5 border-t border-border px-3.5 pt-3.5">
          <span className="ghost-bar block size-8 shrink-0 rounded-full" />
          <span className="ghost-bar block h-[11px] w-28 rounded-full max-[1099px]:hidden" />
        </span>
      </div>
      <p className="sr-only" role="status">
        Loading
      </p>
    </div>
  );
}
