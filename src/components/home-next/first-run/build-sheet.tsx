"use client";

import { useState } from "react";

import { BuildingRing, EvidenceCard, StepMark } from "@/components/audience-next/building-view";
import { AnswerSheet } from "@/components/thread-next/answer-sheet";
import { Button } from "@/components/ui/button";
import type { Face } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import { sheetOf, type SheetView } from "@/lib/funnel-v3/first-run-state";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
import { cn } from "@/lib/utils";

import { initialsOf } from "../greeting";
import { useFirstRun } from "./first-run-provider";

const W = FIRST_RUN_WORDS.sheet;
/** A step's state for a screen reader, as the audience's own building view says it. */
const STEP_WORD = { done: AUDIENCE_STRINGS.stepDone, now: AUDIENCE_STRINGS.stepNow, next: AUDIENCE_STRINGS.stepNext } as const;

/**
 * The build sheet (spec part 2; the v6 board's sheet): the face with its ring ("1,000 simulated viewers" in it once
 * ready), the three steps with their marks, the line, the evidence card (own account only), one ink button. A bottom
 * sheet on a phone, the centred dialog 560 wide from 768 (`AnswerSheet`). When nothing builds (`sheet.stopped`: no
 * build yet, a thin build, a failed one not retried) the status line is the title and "Done" the whole sheet: no ring,
 * no steps, no promise.
 */
export function BuildSheetView({
  open,
  onOpenChange,
  sheet,
  face,
  onAction,
  returnFocus = null,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  sheet: SheetView;
  face: Face;
  onAction(action: "close" | "result"): void;
  /** What had the focus when the sheet opened: it gets it back on close. */
  returnFocus?: HTMLElement | null;
}) {
  return (
    <AnswerSheet open={open} onOpenChange={onOpenChange} title={sheet.title} returnFocus={returnFocus}>
      {!sheet.stopped && (
        <>
          <div className="mt-4">
            <BuildingRing
              lit={sheet.lit}
              face={face}
              centre={
                sheet.ready ? (
                  <>
                    <span className="text-stat font-bold leading-8 tracking-[-0.045em] text-foreground tabular-nums">{W.viewers}</span>
                    <span className="text-meta text-foreground-secondary">{W.viewersWord}</span>
                  </>
                ) : undefined
              }
            />
          </div>
          <ol className="mt-5 flex flex-col gap-3 px-1">
            {sheet.steps.map((s) => (
              <li
                key={s.name}
                data-step={s.at}
                className={cn("flex items-center gap-3 text-ui", s.at === "next" ? "text-foreground-secondary" : "text-foreground", s.at === "now" && "font-semibold")}
              >
                <StepMark at={s.at} />
                <span className="min-w-0 break-words">{s.name}</span>
                <span className="sr-only"> ({STEP_WORD[s.at]})</span>
              </li>
            ))}
          </ol>
          <p className="mt-4 px-1 text-meta text-foreground-secondary">{sheet.line}</p>
          {sheet.evidence && (
            <div className="mt-4">
              <EvidenceCard whose="your" count={sheet.evidence.count} covers={sheet.evidence.covers} />
            </div>
          )}
        </>
      )}
      <Button type="button" variant="primary" size="lg" className="mt-5 w-full" onClick={() => onAction(sheet.button.action)}>
        {sheet.button.label}
      </Button>
    </AnswerSheet>
  );
}

/** The sheet with the provider's state; mounted once in the shell (the status line, the face and a toast open it). */
export function BuildSheet() {
  const f = useFirstRun();
  const open = f.sheetOpen;
  // The opener (the status line, the face, a toast's View), read in the render that opens the sheet, before the sheet
  // moves the focus to its heading: it gets the focus back on close. (Only ever in the browser: the sheet opens on a
  // tap, never while the server renders.)
  const [wasOpen, setWasOpen] = useState(open);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpener(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  }
  if (!f.read) return null;
  const fr = f.read;
  const face: Face = { initial: initialsOf(fr.build?.displayName || fr.handle || "You").slice(0, 1), picture: fr.build?.avatarUrl ?? null };
  return (
    <BuildSheetView
      open={open}
      onOpenChange={(o) => (o ? f.openSheet() : f.closeSheet())}
      sheet={sheetOf(fr, f.local)}
      face={face}
      onAction={(a) => (a === "result" ? f.openResult() : f.closeSheet())}
      returnFocus={opener}
    />
  );
}
