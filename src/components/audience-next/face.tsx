"use client";

import { useCallback, useState } from "react";

import { PlatformBadge, PlatformLogo, platformIdOf } from "@/components/brand/platform-logo";
import type { Face as FaceModel } from "@/lib/audience-next/audience-model";
import { platformName } from "@/lib/audience-next/audience-words";
import { cn } from "@/lib/utils";

/** The initial's font size on a face of `size`. Its box (`leading-none`: one em tall, centred on the face) holds the
 *  whole letter, a Q's tail included, with room above and below the capital. */
const letterSize = (size: number): number => Math.round(size * 0.4);
/** How far the badge hangs past the face's right edge: the gap beside a face is as small as 4 px (the pill under
 *  360 px), so sideways it hangs no further than it always has. */
const BADGE_HANG = 2;

export interface BadgePlace {
  /** The badge's diameter. */
  size: number;
  /** The ring around it, in the surface's colour, so it reads apart from the face. */
  ring: number;
  /** How far it hangs past the face's right edge, and past its bottom edge. */
  right: number;
  bottom: number;
}

/**
 * Where a face's platform badge sits. Its box, the ring included, stays below the initial's box at every size
 * (spec 2026-12-06 §7), so the badge never covers the letter: on the old 22 px face a 14 px badge on the corner
 * hid it whole (Compare, the pill). It hangs down as far as the letter needs.
 */
export function badgePlace(size: number): BadgePlace {
  const badge = Math.min(18, Math.max(10, Math.round(size * 0.35)));
  const ring = size < 32 ? 1.5 : 2;
  const letterBottom = (size + letterSize(size)) / 2;
  const bottom = Math.max(BADGE_HANG, Math.ceil(letterBottom + ring + badge - size));
  return { size: badge, ring, right: BADGE_HANG, bottom };
}

/** A letter tile's corners: the design system's radii, by the face's size. */
const tileRadius = (size: number): number => (size <= 24 ? 6 : size <= 36 ? 8 : size <= 48 ? 12 : 16);

/**
 * An audience's face: its picture, round, or its initial on a plain tile. The picture is decorative (`alt=""`:
 * the name always stands beside it). A picture address can expire, so the `<img>` removes itself on error and the
 * tile with the initial shows instead, never a broken image (the old screen's rule, `calibration-progress.tsx`).
 *
 * An image that failed before the page woke up fired its error before React listened for it: on mount, one
 * that has finished loading with no width is taken as failed too. The picture is the connected account's
 * stored copy, else the one the audience keeps for another creator; the building state shows the one the read
 * delivers.
 *
 * A face with a platform carries that platform's badge at its bottom-right corner, outside the initial's box
 * (`badgePlace`) and outside the face's own element, which clips.
 */
export function Face({ face, size, className }: { face: FaceModel; size: number; className?: string }) {
  const platform = platformIdOf(face.platform);
  if (!platform) return <FaceBody face={face} size={size} className={className} />;
  const badge = badgePlace(size);
  return (
    <span data-face-wrap="" className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      <FaceBody face={face} size={size} />
      <span className="absolute inline-flex" style={{ right: -badge.right, bottom: -badge.bottom }}>
        <PlatformBadge platform={platform} size={badge.size} className={badge.ring === 2 ? undefined : "ring-[1.5px]"} />
      </span>
    </span>
  );
}

/**
 * A line that names a platform ("TikTok · read 14 Aug · 12 videos", "Another creator · TikTok"), with the
 * platform's mark before its name. The words stay one run of text nodes in the element (the mark is an
 * element between them), so the line reads and matches exactly as the words alone.
 */
export function PlatformLine({ line, platform }: { line: string; platform: FaceModel["platform"] }) {
  const id = platformIdOf(platform);
  const name = id ? platformName(id) : null;
  const at = name ? line.indexOf(name) : -1;
  if (!id || at < 0) return <>{line}</>;
  return (
    <>
      {line.slice(0, at)}
      <PlatformLogo platform={id} size={12} className="mr-1 inline-block align-[-1px]" />
      {line.slice(at)}
    </>
  );
}

/** A " · " line that breaks only between its parts: each part's own spaces do not break, and the dot keeps
 *  to the part before it ("TikTok · read 25 Nov ·" / "12 videos", never "read 25" / "Nov"). For a line that
 *  may wrap (the source card's); a truncated one (the switcher's) has no use for it. */
export function unbroken(text: string): string {
  return text
    .split(" · ")
    .map((part) => part.replace(/ /g, "\u00a0"))
    .join("\u00a0· ");
}

function FaceBody({ face, size, className }: { face: FaceModel; size: number; className?: string }) {
  // The address that failed; a new address is tried again.
  const [failed, setFailed] = useState<string | null>(null);
  const picture = face.picture && face.picture !== failed ? face.picture : null;
  const failedEarly = useCallback((img: HTMLImageElement | null) => {
    if (img && img.complete && img.naturalWidth === 0) setFailed(img.getAttribute("src"));
  }, []);
  return (
    <span
      data-face={picture ? "picture" : "letter"}
      className={cn("relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-surface-sunken", picture && "rounded-full", className)}
      style={{ width: size, height: size, borderRadius: picture ? undefined : tileRadius(size) }}
    >
      <span aria-hidden data-face-letter="" className="font-[650] leading-none text-foreground-secondary" style={{ fontSize: letterSize(size) }}>
        {face.initial}
      </span>
      {picture && (
        // A new element per address, so the check above runs for each.
        // eslint-disable-next-line @next/next/no-img-element -- an address that expires, not a static asset
        <img
          key={picture}
          ref={failedEarly}
          src={picture}
          alt=""
          className="absolute inset-0 size-full object-cover"
          onError={() => setFailed(picture)}
        />
      )}
    </span>
  );
}
