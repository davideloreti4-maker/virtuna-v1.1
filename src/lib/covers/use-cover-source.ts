"use client";

import { useCallback, useMemo, useState } from "react";

import { coverThumbUrl } from "./thumb";

/**
 * The address a cover's <img> shows, and what to do when it fails: with `thumb` (a card drawn small),
 * the cover's small copy first, then the original; without, the original. When every address has
 * failed, `src` is null and the caller shows its tile. A new cover starts over.
 *
 * A copy can be missing (a cover rehosted before copies existed and not yet backfilled, or a copy that
 * failed to store), so the original stays the fallback rather than an error.
 */
export function useCoverSource(
  src: string | null | undefined,
  { thumb = false }: { thumb?: boolean } = {},
): { src: string | null; onError: () => void } {
  const chain = useMemo(() => {
    if (!src) return [];
    const small = thumb ? coverThumbUrl(src) : null;
    return small && small !== src ? [small, src] : [src];
  }, [src, thumb]);
  const key = chain.join("\n");
  // How many of this cover's addresses have failed (keyed, so a new cover starts at 0).
  const [failed, setFailed] = useState<{ key: string; count: number }>({ key, count: 0 });
  const count = failed.key === key ? failed.count : 0;
  const onError = useCallback(() => setFailed((f) => ({ key, count: (f.key === key ? f.count : 0) + 1 })), [key]);
  return { src: chain[count] ?? null, onError };
}
