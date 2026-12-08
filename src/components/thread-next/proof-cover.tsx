"use client";

import { useCoverSource } from "@/lib/covers/use-cover-source";
import { cn } from "@/lib/utils";

/**
 * The proven video's cover, 40 by 56 (32 by 44 `compact`, the script card's strip): its small copy first,
 * then the original (`useCoverSource`), then the empty box. Drawn by the remix card's source row, the source
 * strip and the sheet's "Built on"; its own module, so none of them imports another for it.
 */
export function ProofCover({ src, compact = false }: { src: string | null; compact?: boolean }) {
  const { src: shown, onError, readEarlyError } = useCoverSource(src, { thumb: true });
  return (
    <span data-part="cover" className={cn("relative block shrink-0 overflow-hidden rounded-md bg-surface-sunken", compact ? "h-11 w-8" : "h-14 w-10")}>
      {shown && (
        // eslint-disable-next-line @next/next/no-img-element -- a stored cover address (it can expire); next/image has nothing to optimise
        <img src={shown} alt="" onError={onError} ref={readEarlyError} className="block size-full object-cover" />
      )}
    </span>
  );
}
