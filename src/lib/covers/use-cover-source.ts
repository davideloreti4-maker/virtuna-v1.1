"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { coverThumbUrl } from "./thumb";

/**
 * The address a cover's <img> shows, and what to do when it fails: with `thumb` (a card drawn small),
 * the cover's small copy first, then the original; without, the original. When every address has
 * failed, `src` is null and the caller shows its tile. A new cover starts over.
 *
 * A copy can be missing (a cover rehosted before copies existed and not yet backfilled, or a copy that
 * failed to store), so the original stays the fallback rather than an error.
 *
 * `readEarlyError` is the <img>'s `ref`, beside `onError`. A server-drawn <img> can fail before React
 * listens for its error (it fires once, before hydration, and React does not replay it): mounted
 * already complete and 0 wide, it failed, and `readEarlyError` takes it as its `onError` (measured on
 * /dev/answers: the broken-picture glyph, never the fallback). Each <img> is read once, when it mounts
 * (StrictMode attaches a client ref twice), and only after a load was tried (`currentSrc`): a lazy
 * picture not yet asked for is not a failure. The legacy `CoverFill` does not pass it on purpose: its
 * callers are all flag-off screens, which draw exactly as before.
 */
export function useCoverSource(
  src: string | null | undefined,
  { thumb = false }: { thumb?: boolean } = {},
): { src: string | null; onError: () => void; readEarlyError: (img: HTMLImageElement | null) => void } {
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
  // The <img>s already read on mount.
  const read = useRef<WeakSet<HTMLImageElement> | null>(null);
  const readEarlyError = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return;
      const seen = (read.current ??= new WeakSet());
      if (seen.has(img)) return;
      seen.add(img);
      if (img.complete && img.naturalWidth === 0 && img.currentSrc) onError();
    },
    [onError],
  );
  return { src: chain[count] ?? null, onError, readEarlyError };
}
