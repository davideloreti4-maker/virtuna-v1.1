"use client";

import { memo, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import app from "../app.module.css";
import { BY_SHARE, countWord, FIRST_GONE, listOf, NAME, SENTENCE, tc } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { CHIPS, Field, Part, Said, SaidVideo, Tail, VideoCard } from "./chat";
import { createStrategist } from "./strategist-engine";

/* what the answer is about: the groups gone by the first drop (0:03) */
const GONE = BY_SHARE.filter((g) => g.goneBy === FIRST_GONE).map((g) => g.name);
const AT = tc(FIRST_GONE);
/** Her question, and the answer in two paragraphs (each sentence ends with a full stop). The price section's cost
    table (price/cost.tsx) shows the same chat. */
export const ASK = `Why did they scroll at ${AT}?`;
export const P1 = `A third left before anything was on screen. You say hello first, and ${countWord(GONE.length)} groups don’t wait: ${listOf(GONE)}.`;
export const P2 = "Open on the receipt instead, and say hello later.";
const LABEL = `A chat in the app, under the result of ${NAME}’s last video (${SENTENCE}). She asks why her viewers scrolled at ${AT}. The answer: a third left before anything was on screen, while she said hello, and ${countWord(GONE.length)} groups did not wait. It suggests opening on the receipt instead.`;

/* The markup, the finished conversation (also the final frame). React renders it once; the player streams the answer.
   Every line the player writes is one text node, so what it writes back on destroy is exactly this. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={rootRef} className={cn(app.app, "ax-screen")} role="group" aria-label={LABEL}>
      <div className="ax-thread">
        <div className="ax-view">
          <div className="ax-col">
            {/* the thread of her video: her turn is its tile, the answer its result card (thread-next/video-answer.tsx) */}
            <SaidVideo />
            <div className="ax-turn">
              <VideoCard id="attila-ask-line" />
            </div>
            <Part k="ask">
              <Said>{ASK}</Said>
            </Part>
            <Part k="answer">
              <div className="ax-turn">
                <div className="ax-txt">
                  <p data-testid="answer-sentence">{P1}</p>
                  <p data-testid="answer-sentence">{P2}</p>
                </div>
                <Tail chips={CHIPS.chat} copy last />
              </div>
            </Part>
          </div>
        </div>
        <Field />
      </div>
    </div>
  );
});

/** Your strategist: under her video's result she asks why they scrolled, and the answer streams in as the app's does. */
export function StrategistPanel(props: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePanelEngine(ref, createStrategist, props);
  return <Markup rootRef={ref} />;
}
