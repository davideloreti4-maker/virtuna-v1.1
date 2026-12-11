import { timecode } from "@/lib/result/format";

/**
 * Small shared parts of the remix page (variant C, design pass 2026-12-11): the card's label and padding, a beat's
 * times, the result's chevron, and the plain words the page writes.
 */

/** A card's label (the result's "Score", at the 13 the page's labels keep). */
export const LABEL = "text-meta font-medium text-foreground-secondary";

/** A card's padding: the result's phone cards (18 at the sides) and its desktop first card (22). */
export const CARD = "px-[18px] pb-[18px] pt-[18px] md:px-[22px] md:pb-[22px] md:pt-[22px]";

/** A beat's times, "0:04–0:09". */
export const beatTimes = (beat: { start: number; end: number }) => `${timecode(beat.start)}–${timecode(beat.end)}`;

/** The result's "Who left >" chevron. */
export function Chevron() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  );
}

/** ["Diapers", "A raw onion"] as "Diapers for a raw onion". */
export function swapLine([theirs, yours]: readonly [string, string]): string {
  return `${theirs} for ${lowerFirst(yours)}`;
}

/** "Home cooks" as "home cooks", in the middle of a sentence; an acronym ("UGC creators") stays as it is. */
export function lowerFirst(text: string): string {
  return /^\p{Lu}\p{Lu}/u.test(text) ? text : `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

/** Whose the original is, in a sentence: "@tom's original", or "the original" when the run names no one. */
export const originalOf = (handle: string | null) => (handle ? `@${handle}'s original` : "the original");
