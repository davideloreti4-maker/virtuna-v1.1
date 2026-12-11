"use client";

import { useId, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";

import { Card } from "@/components/ui/card";
import type { AudiencePage, SplitText } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";

/**
 * What works with them / What falls flat / Interests (spec 3.2.7; 2026-12-07-audience-ring-first, 6): one
 * card. Each text is its first sentence and, when there is more, an inline "More" that shows the rest in
 * place and takes the focus to it; under them the read's interests as chips, each cut on its chip. A missing
 * part is left out (the screen draws no card with all three missing).
 */

const S = AUDIENCE_STRINGS;

/** The focus lands on a text that is not a control: no ring (the app-wide outline is unlayered: inline). */
const NO_RING: CSSProperties = { outline: "none" };

function Text({ heading, text }: { heading: string; text: SplitText }) {
  const headingId = useId();
  const textId = useId();
  const restRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const more = () => {
    flushSync(() => setOpen(true));
    restRef.current?.focus();
  };
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="text-title font-[650] text-foreground max-md:text-lead max-md:font-normal!">
        {heading}
      </h2>
      <p id={textId} className="mt-1 break-words text-ui text-foreground-secondary">
        {text.first}
        {text.rest !== null && " "}
        {text.rest !== null &&
          (open ? (
            <span ref={restRef} tabIndex={-1} style={NO_RING}>
              {text.rest}
            </span>
          ) : (
            // Spoken "More, What works with them": two of them sit on the card.
            <button
              type="button"
              aria-expanded={false}
              aria-controls={textId}
              aria-describedby={headingId}
              onClick={more}
              className="font-[620] text-foreground"
            >
              {S.more}
            </button>
          ))}
      </p>
    </section>
  );
}

function Interests({ interests }: { interests: readonly string[] }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="text-title font-[650] text-foreground max-md:text-lead max-md:font-normal!">
        {S.interests}
      </h2>
      <ul aria-labelledby={headingId} className="mt-2 flex flex-wrap gap-1.5">
        {interests.map((interest) => (
          <li key={interest} className="inline-flex h-7 min-w-0 max-w-full items-center rounded-lg bg-surface-sunken px-2.5 text-meta font-[560] text-foreground">
            <span className="truncate">{interest}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TextsCard({ texts, interests }: { texts: AudiencePage["texts"]; interests: readonly string[] }) {
  return (
    <Card className="flex flex-col gap-4 px-4 py-4 max-md:px-5">
      {texts.works && <Text heading={S.works} text={texts.works} />}
      {texts.flat && <Text heading={S.flat} text={texts.flat} />}
      {interests.length > 0 && <Interests interests={interests} />}
    </Card>
  );
}
