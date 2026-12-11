"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The answer card and its parts (spec §3 rules 1 and 2; skill cards redesign, owner 2026-12-10,
 * `.scratch/sc/SPEC.md` "PR A rules" 1 and 3): ONE container level per result, and at most two
 * actions at its foot, the primary first.
 *
 * Geometry: the card is the surface at radius 16 (`rounded-3xl`, re-valued by the new look) with the
 * resting 1px ring, and an even 16 inside on a phone, 20 on a desk. The top reads 16 / 20 with the
 * first row's own 10 (the header's `pt-2.5`, the video card's grid's): every card opens on a row that
 * carries it, so the card's own top is the rest (6 / 10). The header row is 10 / 2 / 8 around a 21
 * line, 13 / 540 in the secondary ink. The actions are 40 tall, radius 12, 15 / 560 with an 18 icon,
 * as wide as their words and at the card's start on a phone and a desk alike (owner 2026-12-10: a
 * 50 tall bar across the card was louder than the content it acts on).
 */

/** The card (`.card.tq-card`). */
export function AnswerCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      data-answer="card"
      className={cn(
        "rounded-3xl bg-surface px-4 pb-4 pt-1.5 text-foreground shadow-[var(--shadow-rest)] md:px-5 md:pb-5 md:pt-2.5",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The card's foot: at most two actions, the primary then the secondary, 8 apart, at the start; 12
 * under the content on a phone, 16 on a desk (the 40 tall actions need less air than the 50 bar did).
 */
export function AnswerFoot({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 flex flex-wrap items-center gap-2 md:mt-4">{children}</div>;
}

/**
 * Prose in a card: proportional figures, and a hyphenated word kept on one line, as drawn.
 *
 * The new look sets every number tabular on `body`; in Inter that also widens the hyphen
 * ("3 - step"), and the drawing's prose is proportional (only its figures are tabular). A word
 * like "3-step" is never split over two lines in the drawing (`nob()`; its audit counts a split as
 * a fault); words longer than 24 characters may still break, so a long token cannot overflow.
 */
export const PROSE = "proportional-nums";

const HYPHENATED = /(\S+-\S+)/g;

export function keepHyphens(text: string): React.ReactNode {
  const parts = text.split(HYPHENATED);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 && part.length <= 24 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** The card's header row (`.tq-h`): what the card is on the left, a quiet note on the right. */
export function CardHeader({ left, right }: { left: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-0.5 pb-2 pt-2.5 text-meta font-[540] leading-[21px] text-foreground-secondary">
      <span className="min-w-0">{left}</span>
      {right != null && <span className="shrink-0 tabular-nums">{right}</span>}
    </div>
  );
}

/** The arrow at the end of an action that leaves the thread (`I.arrow`, stroke 2.2). */
function ArrowGlyph() {
  return (
    <svg
      aria-hidden
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 opacity-70"
    >
      <path d="M4.5 12h15M13.5 6l6 6-6 6" />
    </svg>
  );
}

/**
 * The shared action's box: 40 tall, radius 12 (`rounded-2xl` under the new look; the Button's own
 * `next:rounded-xl` is 10), 15 / 560, its content's width at the start of its row (`w-fit`,
 * `self-start` in a column). The Button's `md` size is the base; these win over its 44 / 14 / 640
 * through `cn` (the `next:` forms too, or the variant's would stay ahead by specificity). The icon
 * is drawn at 18 whatever size the caller made it.
 */
const ACTION =
  "h-10 min-h-10 w-fit max-w-full shrink-0 self-start gap-2 rounded-2xl px-4 text-ui font-[560] tracking-[-0.011em] next:rounded-2xl next:font-[560] [&_[data-part=action-icon]>svg]:size-[18px]";

type ActionProps = {
  icon?: React.ReactNode;
  label: string;
  onClick?: () => void;
  href?: string;
  /** Ends on the arrow: an action that leaves the thread (the editor, the simulation). */
  trailingArrow?: boolean;
  /** Its accessible description (a failed test's "Couldn't test" on the sheet's Test). */
  describedBy?: string;
  /**
   * Its accessible name when `label` alone says too little out of context (the remix pointer's "Open" is
   * "Open remix of @handle"). It must start with `label`, so the name holds the words on screen.
   */
  ariaLabel?: string;
};

function Action({ variant, icon, label, onClick, href, trailingArrow = false, describedBy, ariaLabel }: ActionProps & { variant: "primary" | "secondary" }) {
  const body = (
    <>
      {icon ? (
        <span data-part="action-icon" className="flex shrink-0">
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 truncate">{label}</span>
      {trailingArrow ? <ArrowGlyph /> : null}
    </>
  );
  // The secondary's tint fill has no edge: the Button's 1px transparent border would shift its words.
  const className = cn(ACTION, icon && "pl-3.5", variant === "secondary" && "next:border-0");

  if (href) {
    return (
      <Button asChild variant={variant} size="md" className={className}>
        <Link href={href} aria-label={ariaLabel} aria-describedby={describedBy}>
          {body}
        </Link>
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant={variant}
      size="md"
      className={className}
      onClick={onClick}
      disabled={!onClick}
      aria-label={ariaLabel}
      aria-describedby={describedBy}
    >
      {body}
    </Button>
  );
}

/**
 * The card's one primary (`cta()`), in the ink. It never shows what an action costs (owner 2026-11-27:
 * no credit cost anywhere in the product). A link with `href`, a button with `onClick`, and disabled
 * with neither. The pack's full-width bar (`wide`) is gone with the 2026-12-10 redesign: every primary
 * is its content's width now.
 */
export function AnswerPrimary(props: ActionProps) {
  return <Action variant="primary" {...props} />;
}

/** The second action beside the primary: the same size, on the sunken tint, in the ink. */
export function AnswerSecondary(props: ActionProps) {
  return <Action variant="secondary" {...props} />;
}
