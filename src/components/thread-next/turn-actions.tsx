"use client";

import { useEffect, useRef, useState } from "react";

import { IconButton } from "@/components/ui/icon-button";

import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CopyIcon, RetryIcon } from "./answer-icons";
import { useCopyText } from "./sheet-actions";

/**
 * A turn's quiet actions (spec 2026-12-07-chat-regenerate-edit §6.3): Copy · Try again · ‹ k/n ›, under the
 * turn's last part and above the chips. As the film draws Copy (`.acts`): 34 targets in the muted ink, 8 to the
 * left so the first glyph lines up with the text, 4 up into the column's rhythm, the scale's 12 on hover, no
 * accent. A row with nothing in it is not drawn.
 */
export type VersionArrow = "prev" | "next";

export interface VersionNav {
  index: number;
  count: number;
  /** Absent: the arrow is disabled (the first version, a live run, a live replacement). */
  onPrev?: () => void;
  onNext?: () => void;
  /**
   * Read once, as the row mounts: the arrow a flip pressed (a flip remounts the turn), or null. That arrow
   * takes the focus, or the other one when it is now disabled (the flip reached the first or last version).
   */
  takeFocus?: () => VersionArrow | null;
}

const ACTION = "h-[34px] w-[34px] rounded-lg text-foreground-muted disabled:opacity-40";

export function TurnActions({
  copyText,
  onTryAgain,
  nav,
}: {
  /** The turn's whole text (rulings 17); none while live or for a closing line under cards. */
  copyText?: string | null;
  onTryAgain?: () => void;
  nav?: VersionNav | null;
}) {
  const versions = nav && nav.count > 1 ? nav : null;
  const prev = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  // The row's first `takeFocus`, kept: a later render's must not take a press meant for another mount.
  const [takeFocus] = useState(() => versions?.takeFocus);
  useEffect(() => {
    const pressed = takeFocus?.();
    if (!pressed) return;
    const [want, other] = pressed === "prev" ? [prev.current, next.current] : [next.current, prev.current];
    (want && !want.disabled ? want : other)?.focus();
  }, [takeFocus]);
  if (!copyText && !onTryAgain && !versions) return null;
  return (
    <div data-part="turn-actions" className="-ml-2 -mt-1 flex items-center">
      {copyText ? <CopyAction text={copyText} /> : null}
      {onTryAgain ? (
        <IconButton surface="quiet" aria-label="Try again" title="Try again" onClick={onTryAgain} className={ACTION}>
          <RetryIcon aria-hidden size={18} />
        </IconButton>
      ) : null}
      {versions ? (
        <div role="group" aria-label="Versions" className="flex items-center">
          <IconButton
            ref={prev}
            surface="quiet"
            aria-label="Previous version"
            disabled={!versions.onPrev}
            onClick={versions.onPrev}
            className={ACTION}
          >
            <ChevronLeftIcon aria-hidden size={16} />
          </IconButton>
          <span className="min-w-[3ch] text-center text-caption tabular-nums text-foreground-muted">
            {versions.index + 1} / {versions.count}
          </span>
          <IconButton
            ref={next}
            surface="quiet"
            aria-label="Next version"
            disabled={!versions.onNext}
            onClick={versions.onNext}
            className={ACTION}
          >
            <ChevronRightIcon aria-hidden size={16} />
          </IconButton>
        </div>
      ) : null}
    </div>
  );
}

/** Copy: its text; a check and "Copied" for a moment (`useCopyText`, as the script's Copy). */
function CopyAction({ text }: { text: string }) {
  const { copied, copy } = useCopyText(text);
  return (
    <>
      <IconButton surface="quiet" aria-label="Copy" onClick={copy} className={ACTION}>
        {copied ? <CheckIcon aria-hidden data-part="copied-mark" /> : <CopyIcon aria-hidden />}
      </IconButton>
      <span role="status" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </>
  );
}
