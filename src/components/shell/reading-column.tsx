import type * as React from "react";

/**
 * The column of a reading-width page (Profile, Settings): the places' frame (Library's, Discover's,
 * Audience's, Earn's: 1012 with 16 at the sides, 44 above the heading on a desk), with the content kept to
 * 688 from its left edge rather than centred. Moving between the sidebar's rows, the page's heading stands
 * where every other page's does and never jumps sideways (2026-12-05: Profile's and Settings' stood 146 to
 * the right, measured x=500 against 354). On a phone the 688 is wider than the screen: the column is the
 * screen less 20 either side, its first card 26 under the bar's buttons (the Claude app's Settings, owner
 * 2026-12-10; the rows' look is `you-next/row-parts`).
 */
export function ReadingColumn({ busy, children }: { busy?: boolean; children: React.ReactNode }) {
  return (
    <div aria-busy={busy || undefined} className="mx-auto flex w-full max-w-[1012px] flex-col px-4 pb-12 pt-1 max-md:px-5 max-md:pt-[25px] md:pb-16 md:pt-11">
      <div className="flex w-full max-w-[688px] flex-col">{children}</div>
    </div>
  );
}
