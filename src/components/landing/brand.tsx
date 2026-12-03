import {
  LOCKUP_MARK_TRANSFORM_NEXT,
  LOCKUP_NEXT,
  LOCKUP_VIEWBOX_NEXT,
  LOCKUP_WORD_TRANSFORM_NEXT,
  MARK_PATH_NEXT,
  WORDMARK_PATH_NEXT,
} from "@/components/brand/maven-logo";
import { cn } from "@/lib/utils";

/**
 * The /trial page's logo: the Attila lockup (the mark and ATTILA in Krona One, as outlines), the same
 * drawing as the app's `MavenLogo`. Cream, not accent: on this page coral in the fixed nav would compete
 * with the CTA beside it at every scroll position, so the mark takes the text colour too.
 */
export function Wordmark({ className }: { className?: string }) {
  const height = 18.5; // capitals 12px tall, as the 17px wordmark it replaces
  return (
    <span className={cn("flex items-center text-[color:var(--lp-fg)]", className)}>
      <svg
        width={(height * LOCKUP_NEXT.width) / LOCKUP_NEXT.height}
        height={height}
        viewBox={LOCKUP_VIEWBOX_NEXT}
        fill="currentColor"
        className="shrink-0"
        aria-hidden="true"
      >
        <path d={MARK_PATH_NEXT} transform={LOCKUP_MARK_TRANSFORM_NEXT} />
        <path d={WORDMARK_PATH_NEXT} transform={LOCKUP_WORD_TRANSFORM_NEXT} />
      </svg>
      <span className="sr-only">Attila</span>
    </span>
  );
}
