"use client";

import Image from "next/image";
import { memo, type RefObject, useRef } from "react";

import { EXAMPLE_CLIP_MOMENT, SAMPLE } from "../../sample";
import { BY_SHARE, CLIP, countWord, END, FIRST_GONE, listOf, NAME, tc } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { Said, SEND_ICON, SIM_ICON, Who } from "./chat";
import { createStrategist } from "./strategist-engine";

/** Share still watching at second t (the curve, read between its whole seconds). */
const watching = (t: number) => {
  const k = Math.max(0, Math.min(CLIP, t));
  const i = Math.min(CLIP - 1, Math.floor(k));
  const a = SAMPLE.curve[i] ?? 0;
  const b = SAMPLE.curve[i + 1] ?? a;
  return a + (b - a) * (k - i);
};

/* what the answer is about: the groups gone by the first drop (0:03), and how many of the 1,000 left by then */
const GONE = BY_SHARE.filter((g) => g.goneBy === FIRST_GONE).map((g) => g.name);
const LEFT = Math.round((1 - (SAMPLE.curve[FIRST_GONE] ?? 1)) * 1000);
const AT = tc(FIRST_GONE);
/** Her question, and Attila's answer in two typed lines (each sentence ends with a full stop). The price section's cost
    table (price/cost.tsx) shows the same chat. */
export const ASK = `Why did they scroll at ${AT}?`;
export const P1 = `A third left before anything was on screen. You say hello first, and ${countWord(GONE.length)} groups don’t wait: ${listOf(GONE)}.`;
export const P2 = "Open on the receipt instead, and say hello later.";
const LABEL = `${NAME} asks Attila why her viewers scrolled at ${AT} of her last video. Attila answers: a third left before anything was on screen, while she said hello, and ${countWord(GONE.length)} groups did not wait. It suggests opening on the receipt instead.`;

/* the curve: the share still watching over the clip, its first seconds in coral */
const X = (t: number) => (t / CLIP) * 290;
const Y = (v: number) => 8 + (1 - v) * 150;
const pts = (from: number, to: number) => {
  let d = "";
  for (let t = from; t <= to + 1e-6; t += 0.5) d += `${d ? " L" : "M"}${X(t).toFixed(1)} ${Y(watching(t)).toFixed(1)}`;
  return d;
};

/* The markup, the finished conversation (also the final frame). React renders it once; the player streams the answer.
   Every line the player writes is one text node, so what it writes back on destroy is exactly this. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={rootRef} className="sg" role="group" aria-label={LABEL}>
      <div className="sg-th">
        <div className="sg-ctx">
          <Image src={EXAMPLE_CLIP_MOMENT} alt="" width={72} height={96} />
          <p>
            <b>{`A third leave by ${AT}.`}</b>
            <span>{`Your last video. ${END} of 1,000 watched to the end.`}</span>
          </p>
        </div>
        <Said className="sg-q">{ASK}</Said>
        <div className="sg-in on">
          <div>
            <Who />
            <p className="sg-p" data-testid="answer-sentence">
              {P1}
            </p>
            <div className="sg-st on">
              <div>
                <div className="sg-curve" aria-hidden="true">
                  <svg viewBox="0 0 290 100" preserveAspectRatio="none" aria-hidden="true">
                    <rect className="band" x="0" y="0" width={X(FIRST_GONE).toFixed(1)} height="100" />
                    <path className="area" d={`${pts(0, CLIP)} L290 100 L0 100 Z`} />
                    <path className="ln" d={pts(FIRST_GONE, CLIP)} />
                    <path className="hot" d={pts(0, FIRST_GONE)} />
                  </svg>
                  <span style={{ left: 0 }}>0:00</span>
                  <span className="lb">{`${AT} · ${LEFT} left`}</span>
                  <span style={{ right: 0 }}>{tc(CLIP)}</span>
                </div>
              </div>
            </div>
            <p className="sg-p sg-p2" data-testid="answer-sentence">
              {P2}
            </p>
            <div className="sg-st on">
              <div>
                <div className="sg-fix">
                  <p>{`“${SAMPLE.hooks[0]?.text ?? ""}”`}</p>
                  {/* starting a simulation is the page's one action: a plain link to /start */}
                  <a className="ch-sim" href="/start">
                    {SIM_ICON}
                    Simulate the new opening
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="sg-cmp">
        <span>Message Attila</span>
        <i className="ch-send">{SEND_ICON}</i>
      </div>
    </div>
  );
});

/** 6 · your strategist: the result and the question at the top; the answer, the curve and the fix stream in under them. */
export function StrategistPanel(props: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePanelEngine(ref, createStrategist, props);
  return <Markup rootRef={ref} />;
}
