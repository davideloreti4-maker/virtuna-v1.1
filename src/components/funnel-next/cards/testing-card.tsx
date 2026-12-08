"use client";

import { useRef } from "react";

import { Button } from "@/components/ui/button";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { CardTitle } from "./card-title";

const w = FUNNEL_WORDS.testing;

/**
 * The first Test runs (spec §1 screen 7), or it did not finish: one sentence and Try again. Both lines are always in
 * the card (a live region added with its words may not be announced), empty when they have nothing to say. Try again
 * goes with the failure, so the focus goes back to the title first (it would otherwise land on the dialog).
 */
export function TestingCard({ isOwn, failed, onRetry }: { isOwn: boolean; failed: boolean; onRetry(): void }) {
  const card = useRef<HTMLDivElement>(null);
  return (
    <div ref={card} className="flex flex-col gap-4">
      <CardTitle>{w.title(isOwn)}</CardTitle>
      <p role="status" data-funnel-testing="" className={failed ? "sr-only" : "text-ui text-foreground-secondary"}>
        {failed ? "" : w.running}
      </p>
      <p role="alert" data-funnel-test-failed="" className={failed ? "text-ui text-foreground" : "sr-only"}>
        {failed ? w.failed : ""}
      </p>
      {failed && (
        <Button
          variant="primary"
          size="lg"
          onClick={() => {
            card.current?.querySelector<HTMLElement>("h2")?.focus();
            onRetry();
          }}
        >
          {w.retry}
        </Button>
      )}
    </div>
  );
}
