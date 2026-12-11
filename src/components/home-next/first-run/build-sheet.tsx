"use client";

import { useMemo, useState } from "react";

import { Face } from "@/components/audience-next/face";
import { AudienceRing } from "@/components/result/audience-ring";
import { equalRing } from "@/components/result/running-ring";
import { AnswerSheet } from "@/components/thread-next/answer-sheet";
import { Button } from "@/components/ui/button";
import { AUDIENCE_RING, type Face as FaceModel } from "@/lib/audience-next/audience-model";
import { sheetOf, type SheetView } from "@/lib/funnel-v3/first-run-state";
import type { WedgeLook } from "@/lib/result/ring-layout";

import { initialsOf } from "../greeting";
import { useFirstRun } from "./first-run-provider";

/**
 * The audience's own building ring (`BuildingRing`'s ten equal wedges, lit 0, 3, 7, 10), drawn at its 286 layout and
 * sized by its box: 176 here, so the sheet is one progress and its words, not a ring that fills the phone. The face
 * (48) in its hole, building and ready alike: the hole (about 76 across) holds no words (the ready "1,000 simulated
 * viewers" crowded the dots there, seen at 390 and 1440); they stand under the ring.
 */
const { layout: RING } = equalRing(10, AUDIENCE_RING.r1, AUDIENCE_RING.R, 1000);

function SheetRing({ lit, face }: { lit: number; face: FaceModel }) {
  const looks = useMemo(() => RING.wedges.map((w, i): WedgeLook => ({ on: i < lit ? w.dots.length : 0, coral: false, outline: false })), [lit]);
  return (
    <div data-building-ring="" data-lit={lit} className="relative mx-auto size-[176px] shrink-0 [&_svg]:size-full">
      <AudienceRing layout={RING} looks={looks} />
      <Face face={face} size={48} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
    </div>
  );
}

/**
 * The build sheet (spec part 2; design pass 2026-12-11, F6). A bottom sheet on a phone, the centred dialog 560 wide
 * from 768 (`AnswerSheet`), its title the sheet's heading.
 *
 *   Building your audience                          building: the ring (the face in it), the step it is on, bold,
 *          ( ring )                                 "Step 2 of 3 · 12 videos read" quiet, how long; Look around
 *     Watching your videos
 *   Step 2 of 3 · 12 videos read
 *   About two minutes. It keeps going if you close Attila. We'll email you when it's ready.
 *   [ Look around ]
 *
 *   Your audience is ready                          ready: the same figure, the ring full; "1,000 simulated viewers"
 *          ( ring )                                 in the step's place, what it was built from in the count's (and
 *    1,000 simulated viewers                        the first Test's state while it is on its way); one button
 *   Built from 12 of your videos.
 *   [ See your first result ]
 *
 * Stopped (`sheet.stopped`): the title, its reason under it, Done; no ring. The ring and its words are centred as one
 * figure; a stopped sheet's line stands under its title, at its left.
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
  face: FaceModel;
  onAction(action: "close" | "result"): void;
  /** What had the focus when the sheet opened: it gets it back on close. */
  returnFocus?: HTMLElement | null;
}) {
  return (
    <AnswerSheet open={open} onOpenChange={onOpenChange} title={sheet.title} returnFocus={returnFocus}>
      {sheet.stopped ? (
        <p data-sheet-line="" className="mt-2 px-0.5 text-pretty text-ui text-foreground-secondary">
          {sheet.line}
        </p>
      ) : (
        <div className="flex flex-col items-center text-center">
          <div className="mt-5">
            <SheetRing lit={sheet.lit} face={face} />
          </div>
          {sheet.caption && (
            <div data-sheet-caption="" className="mt-4">
              {/* Said when it changes (the next step; building to ready, the sheet open); the line under it is not
                  (its count changes with every poll). */}
              <p role="status" aria-live="polite" className="text-ui font-semibold text-foreground">
                {sheet.caption.name}
              </p>
              <p className="mt-0.5 text-balance text-meta text-foreground-secondary tabular-nums">{sheet.caption.detail}</p>
            </div>
          )}
          {sheet.line && (
            <p data-sheet-line="" className="mt-3 text-balance text-meta text-foreground-secondary">
              {sheet.line}
            </p>
          )}
        </div>
      )}
      <Button type="button" variant="primary" size="lg" className="mt-6 w-full" onClick={() => onAction(sheet.button.action)}>
        {sheet.button.label}
      </Button>
    </AnswerSheet>
  );
}

/** The sheet with the provider's state; mounted once in the shell (the status line and the face open it). */
export function BuildSheet() {
  const f = useFirstRun();
  const open = f.sheetOpen;
  // The opener (the status line, the face), read in the render that opens the sheet, before the sheet moves the
  // focus to its heading: it gets the focus back on close. (Only ever in the browser: the sheet opens on a tap, never
  // while the server renders.)
  const [wasOpen, setWasOpen] = useState(open);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpener(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  }
  if (!f.read) return null;
  const fr = f.read;
  const face: FaceModel = { initial: initialsOf(fr.build?.displayName || fr.handle || "You").slice(0, 1), picture: fr.build?.avatarUrl ?? null };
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
