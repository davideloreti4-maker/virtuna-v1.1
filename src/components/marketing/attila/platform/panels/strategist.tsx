"use client";

import { memo, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import app from "../app.module.css";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { CHIPS, Field, Part, Said, SaidVideo, Tail, VideoCard } from "./chat";
import { createStrategist } from "./strategist-engine";
import { ASK, LABEL, P1, P2 } from "./strategist-words";

/* her question and the answer live in strategist-words.ts (plain strings: the hero's phone window draws them too) */
export { ASK, P1, P2 };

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
              <Said edit>{ASK}</Said>
            </Part>
            <Part k="answer">
              <div className="ax-turn">
                <div className="ax-txt">
                  <p data-testid="answer-sentence">{P1}</p>
                  <p data-testid="answer-sentence">{P2}</p>
                </div>
                <Tail chips={CHIPS.chat} copy retry last />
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
