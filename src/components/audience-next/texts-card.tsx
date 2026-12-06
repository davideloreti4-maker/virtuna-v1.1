"use client";

import { useId } from "react";

import { Card } from "@/components/ui/card";
import type { AudiencePage, SplitText } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";

/**
 * What works with them / What falls flat (spec 3.2.7; 2026-12-06-audience-insight-first, 4): the read's two
 * texts, each whole in its own card, in the primary colour; side by side from a body of 560. A missing text
 * is left out (the screen draws no block with both missing).
 */

const S = AUDIENCE_STRINGS;

function Text({ heading, text }: { heading: string; text: SplitText }) {
  const headingId = useId();
  return (
    <Card className="px-4 py-4">
      <section aria-labelledby={headingId}>
        <h2 id={headingId} className="text-title font-[650] text-foreground">
          {heading}
        </h2>
        <p className="mt-1.5 break-words text-ui text-foreground">{text.rest === null ? text.first : `${text.first} ${text.rest}`}</p>
      </section>
    </Card>
  );
}

export function TextsCard({ texts }: { texts: AudiencePage["texts"] }) {
  return (
    <div className="grid gap-3 @min-[560px]:grid-cols-2">
      {texts.works && <Text heading={S.works} text={texts.works} />}
      {texts.flat && <Text heading={S.flat} text={texts.flat} />}
    </div>
  );
}
