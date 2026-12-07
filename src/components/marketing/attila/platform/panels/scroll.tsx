"use client";

import { memo, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import app from "../app.module.css";
import { capital, CLIP, countWord, dotsPath, END, FIRST_GONE, IN_APP_ORDER, NAME, NAMED_SCENE, RESULT_RING, ringCentreAt, ringOf, rowAt, ROWS_LEFT, ROWS_STAYED, tc } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { Compact, Tabs } from "./result";
import { CAPTION, createScroll, headingAt, LEFT } from "./scroll-engine";

const LABEL = (() => {
  const early = ROWS_LEFT.filter((g) => g.goneBy === FIRST_GONE).length;
  const later = ROWS_LEFT.filter((g) => g.goneBy !== FIRST_GONE).map((g) => `${g.name} by ${tc(g.goneBy ?? CLIP)}`);
  return `The result of ${NAME}’s ${CLIP}-second video in the app, playing to her 1,000 viewers in ${countWord(IN_APP_ORDER.length)} groups. ${capital(countWord(early))} groups are gone by ${tc(FIRST_GONE)}, ${later.join(", ")}. ${END} watch to the end.`;
})();

/* the ring beside the rows (result/audience-panel.tsx `DESKTOP_RING`): the app's own layout, a dot a viewer */
const RING = ringOf(IN_APP_ORDER, RESULT_RING.side);

/** A group's row as the panel lists it: its dot, its name, its word at second `t`. */
function Row({ name, t }: { name: string; t: number }) {
  const g = IN_APP_ORDER.find((x) => x.name === name)!;
  const r = rowAt(g, t);
  return (
    <li data-group={name} data-look={r.look}>
      <i className={r.heavy ? undefined : "lt"} />
      <span>{name}</span>
      <span>{r.word}</span>
    </li>
  );
}

/* The markup at rest, the video's end (also the final frame). React renders it once; the player moves it. Every field
   the player writes is one text node, so what it writes back on destroy is exactly this. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const centre = ringCentreAt(CLIP, true);
  return (
    <div ref={rootRef} className={cn(app.app, "ax-screen ax-res")} role="img" aria-label={LABEL}>
      <Compact clip="attila-scroll-drop" />
      <Tabs on="Audience" />
      <div className="ax-panel">
        <div className="ax-au">
          <div className="ax-stage">
            <div className="ax-ring" style={{ width: RING.size, height: RING.size }}>
              <svg width={RING.size} height={RING.size} viewBox={`0 0 ${RING.size} ${RING.size}`} aria-hidden="true">
                {RING.wedges.map((wedge, i) => {
                  const g = IN_APP_ORDER[i]!;
                  const d = dotsPath(wedge.dots);
                  return (
                    <g key={g.name} data-wedge={g.name} className={g.goneBy === null ? undefined : "out"} strokeWidth={RING.dotR * 2}>
                      <path className={cn("ax-wg", g.goneBy === NAMED_SCENE[1] && "coral")} d={d} />
                      <path className="ax-wi" d={d} />
                    </g>
                  );
                })}
              </svg>
              <p className="ax-rc">
                <b>
                  <span data-f="pct">{centre.pct}</span>
                  <small>%</small>
                </b>
                <span data-f="lbl">{centre.label}</span>
              </p>
            </div>
          </div>
          <div className="ax-rowsc">
            <p className="ax-rh">{LEFT}</p>
            <ul>
              {ROWS_LEFT.map((g) => (
                <Row key={g.name} name={g.name} t={CLIP} />
              ))}
            </ul>
            <p className="ax-rh" data-f="h2">
              {headingAt(true)}
            </p>
            <ul>
              {ROWS_STAYED.map((g) => (
                <Row key={g.name} name={g.name} t={CLIP} />
              ))}
            </ul>
            <p className="ax-cap">{CAPTION}</p>
          </div>
        </div>
        <p className="ax-cap">{CAPTION}</p>
      </div>
    </div>
  );
});

/** The second they scroll: her video's result in the app, playing. The small player, and the Audience panel under it. */
export function ScrollPanel(props: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePanelEngine(ref, createScroll, props);
  return <Markup rootRef={ref} />;
}
