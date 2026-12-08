import { cn } from "@/lib/utils";

import type { Platform } from "./proof-data";
import x from "./sections.module.css";
import { MARKS } from "./trust-marks";
import { WORDS } from "./words";

/** A platform's mark (trust-marks.ts), for a card's corner. */
export function PlatformMark({ name, className }: { name: Platform; className?: string }) {
  const m = MARKS[name];
  if (!m) return null;
  return (
    <svg className={className} viewBox="0 0 24 24" role="img" aria-label={name}>
      <path fill="currentColor" fillRule={m.evenOdd ? "evenodd" : undefined} d={m.d} />
    </svg>
  );
}

/** A person's picture, or their initials on grey where there is none (every mock). */
export function Face({ src, initials, size, className }: { src?: string; initials: string; size: number; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- a small face from the creator; lazy and low priority
    <img className={cn(x.face, className)} src={src} alt="" width={size} height={size} loading="lazy" decoding="async" fetchPriority="low" />
  ) : (
    <i className={cn(x.face, className)} style={{ width: size, height: size }} aria-hidden="true">
      {initials}
    </i>
  );
}

/** "Maya R." → "MR" */
export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0] ?? "")
    .join("")
    .replace(/[^A-Za-z]/g, "")
    .slice(0, 2)
    .toUpperCase();

/** The mark on a mock entry ("Example"), so nobody mistakes it for a real one: drawn on every mock, in every environment. */
export function MockTag({ className }: { className?: string }) {
  return <i className={cn(x.mock, className)}>{WORDS.trust.mock}</i>;
}

/** The small ↗ after a link that opens the original elsewhere. */
export const OUT = (
  <svg className={x.out} viewBox="0 0 16 16" aria-hidden="true">
    <path d="M5 11 11 5M6 5h5v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
