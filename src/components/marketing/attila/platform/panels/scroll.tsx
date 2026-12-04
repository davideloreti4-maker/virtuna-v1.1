"use client";

import Image from "next/image";
import { memo, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import { EXAMPLE_CLIP_POSTER } from "../../sample";
import { BY_SHARE, capital, CLIP, countWord, END, FIRST_GONE, fmt, NAME, tc } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { COLS, createScroll, headAt, rowAt, rowLabel, rowPaths, ROWS } from "./scroll-engine";

const LABEL = (() => {
  const early = BY_SHARE.filter((g) => g.goneBy === FIRST_GONE).length;
  const later = BY_SHARE.filter((g) => g.goneBy !== null && g.goneBy !== FIRST_GONE)
    .sort((a, b) => (a.goneBy ?? 0) - (b.goneBy ?? 0))
    .map((g) => `${g.name} by ${tc(g.goneBy ?? CLIP)}`);
  return `${NAME}’s ${CLIP}-second video playing to her 1,000 viewers in ${countWord(BY_SHARE.length)} groups. ${capital(countWord(early))} groups are gone by ${tc(FIRST_GONE)}, ${later.join(", ")}. ${END} watch to the end.`;
})();

/* the video's end: the server's frame and the final one */
const AT_END = ROWS.map((r) => {
  const { here, hot } = rowAt(r, CLIP);
  return { r, here, paths: rowPaths(r, here, hot) };
});
const TOTAL_AT_END = AT_END.reduce((sum, x) => sum + x.here, 0);

/* The markup at the video's end. React renders it once; the player moves it. Every field the player writes is one text
   node, so what it writes back on destroy is exactly this. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const h = headAt(CLIP);
  return (
    <div ref={rootRef} className="dp" role="img" aria-label={LABEL}>
      <div className="dp-top">
        {/* the clip's poster (its first frame), as the prototype's still shows it; the player lays the clip over it */}
        <div className="dp-vid">
          <Image src={EXAMPLE_CLIP_POSTER} alt="" fill sizes="64px" />
        </div>
        <div className="dp-c">
          <p className="dp-n">
            <b className="num" data-f="n">
              {fmt(TOTAL_AT_END)}
            </b>
            <span data-f="ns">{h.line}</span>
          </p>
          <div className="dp-bar">
            <i data-f="bar" style={{ width: h.bar }} />
          </div>
          <p className="dp-ax num">
            <span data-f="t">{h.time}</span>
            <span>{tc(CLIP)}</span>
          </p>
        </div>
      </div>
      <div className="dp-rows">
        {AT_END.map(({ r, here, paths }) => (
          <div key={r.name} className="dp-r">
            <span className="n">{r.name}</span>
            <span className={cn("s num", here === 0 && "out")}>{rowLabel(r, here)}</span>
            <svg viewBox={`0 0 ${COLS} 5`} aria-hidden="true">
              <g fill="none" strokeLinecap="round" strokeWidth="0.64">
                <path className="gone" data-f="gone" d={paths.gone} />
                <path className="hot" data-f="hot" d={paths.hot} />
                <path className="ink" data-f="ink" d={paths.ink} />
              </g>
            </svg>
          </div>
        ))}
      </div>
      <p className="dp-say">
        <b data-f="at">{h.at}</b>
        <span data-f="say">{h.say}</span>
      </p>
    </div>
  );
});

/** 2 · the second they scroll: the ten groups as blocks of dots, leaving as her video plays. */
export function ScrollPanel(props: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePanelEngine(ref, createScroll, props);
  return <Markup rootRef={ref} />;
}
