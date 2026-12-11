"use client";

import { useCoverSource } from "@/lib/covers/use-cover-source";
import { cn } from "@/lib/utils";

/**
 * The proven video's cover: its small copy first, then the original (`useCoverSource`), then the empty
 * box. Drawn by the remix card's source row (40 by 56), the source row and the sheet's "Built on" (`slim`:
 * 32 by 57, the video's own 9:16, radius 6; skill cards redesign, owner 2026-12-10) and, until its card is
 * redone, the script card's (`compact`: 32 by 44). Its own module, so none of them imports another for it.
 */
export function ProofCover({ src, compact = false, slim = false }: { src: string | null; compact?: boolean; slim?: boolean }) {
  const { src: shown, onError, readEarlyError } = useCoverSource(src, { thumb: true });
  return (
    <span
      data-part="cover"
      className={cn(
        "relative block shrink-0 overflow-hidden bg-surface-sunken",
        compact ? "h-11 w-8 rounded-md" : slim ? "h-[57px] w-8 rounded-sm" : "h-14 w-10 rounded-md",
      )}
    >
      {shown && (
        // eslint-disable-next-line @next/next/no-img-element -- a stored cover address (it can expire); next/image has nothing to optimise
        <img src={shown} alt="" onError={onError} ref={readEarlyError} className="block size-full object-cover" />
      )}
    </span>
  );
}
