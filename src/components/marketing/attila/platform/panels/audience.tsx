"use client";

import { memo, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import app from "../app.module.css";
import { AUDIENCE_RING, BY_SHARE, dotsPath, fmt, NAME, ringOf } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { createAudience, OPEN, RING_SCALE, sheetOf, WORDS_APP as W } from "./audience-engine";

/* the page's ring (audience-next/ring-card.tsx): the app's own layout, the groups largest first, a dot a viewer; the
   page draws it small (RING_SCALE of its 286 box), its centre's words outside the scaling at their own size */
const RING = ringOf(BY_SHARE, AUDIENCE_RING);
const SMALL = Math.round(RING.size * RING_SCALE);

/** One group's sheet, as the app's details sheet holds it (audience-next/group-sheet.tsx): its name, its count of the
    1,000, its own line in quotes, then "How they judge a video" and "Seen in your numbers". */
export function GroupSheet({ i, className }: { i: number; className?: string }) {
  const s = sheetOf(i);
  return (
    <div className={cn("ax-sheet", className)}>
      <i className="ax-grab" aria-hidden="true" />
      <p className="ax-st">{s.name}</p>
      <p className="ax-sn">{s.count}</p>
      <p className="ax-sq">{s.quote}</p>
      <div className="ax-sp">
        <p className="ax-sl">{W.judge}</p>
        <p>{s.judge}</p>
      </div>
      <div className="ax-sp">
        <p className="ax-sl">{W.seen}</p>
        <p>{s.seen}</p>
      </div>
    </div>
  );
}

/* The markup with the group's sheet open (also the final frame). React renders it once; the player closes and opens it.
   The page is drawn scrolled on to "Who they are" (audience-next/groups-card.tsx), its ten rows open: the ring beside
   the rows in a wide frame, over them in a narrow one. What stands above it on the page (who the audience is, the
   read, the actions) is further up. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const open = sheetOf(OPEN);
  return (
    <div
      ref={rootRef}
      className={cn(app.app, "ax-screen ax-aud")}
      role="img"
      aria-label={`${NAME}’s audience in the app: 1,000 simulated viewers in ten groups. The group ${open.name} is open: ${open.count}. ${open.quote}`}
      data-sheet="open"
    >
      <div className="ax-pg">
        <div className="ax-groups">
          <div className="ax-gh">
            <b>{W.whoTheyAre}</b>
            <span>{W.shareOf}</span>
          </div>
          <div className="ax-gb">
            <div className="ax-lead">
              <div className="ax-rsm" style={{ width: SMALL, height: SMALL }}>
                <div className="ax-ring" style={{ width: RING.size, height: RING.size, transform: `scale(${RING_SCALE})` }}>
                  <svg width={RING.size} height={RING.size} viewBox={`0 0 ${RING.size} ${RING.size}`} aria-hidden="true">
                    {RING.wedges.map((wedge, i) => (
                      <g key={BY_SHARE[i]!.name} data-wedge={BY_SHARE[i]!.name} className={i === OPEN ? undefined : "dim"} strokeWidth={RING.dotR * 2}>
                        <path className="ax-wi" d={dotsPath(wedge.dots)} />
                      </g>
                    ))}
                  </svg>
                </div>
                <p className="ax-rc ax-swap">
                  <span className="a">
                    <b>{W.ringTotal}</b>
                    <span>{W.ringUnit}</span>
                  </span>
                  <span className="b">
                    <b>{fmt(BY_SHARE[OPEN]!.share * 10)}</b>
                    <span className="nm">{open.name}</span>
                  </span>
                </p>
              </div>
            </div>
            <ul>
              {BY_SHARE.map((g, i) => (
                <li key={g.name}>
                  <span className={cn("ax-gr", i === OPEN && "on")} data-row={g.name}>
                    <i />
                    <span>
                      <b>{g.name}</b>
                      <span>{`“${g.quote}”`}</span>
                    </span>
                    <em>{`${g.share}%`}</em>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <i className="ax-scrim" />
      <GroupSheet i={OPEN} />
    </div>
  );
});

/** Your audience: who her 1,000 viewers are on the app's Audience page, and one group's sheet opening over it. */
export function AudiencePanel(props: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePanelEngine(ref, createAudience, props);
  return <Markup rootRef={ref} />;
}
