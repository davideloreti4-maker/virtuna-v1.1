"use client";

import { memo, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import { MARKS } from "../../trust-marks";
import app from "../app.module.css";
import { AUDIENCE_RING, BY_SHARE, dotsPath, fmt, NAME, ringOf } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { createAudience, OPEN, sheetOf, WORDS_APP as W } from "./audience-engine";
import { ARROW } from "./chat";

/* the page's ring (audience-next/ring-card.tsx): the app's own layout, the groups largest first, a dot a viewer, at
   full size on its own card at the top of the page */
const RING = ringOf(BY_SHARE, AUDIENCE_RING);
const TIKTOK = MARKS.TikTok;
const Tiktok = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {TIKTOK && <path fill="currentColor" fillRule={TIKTOK.evenOdd ? "evenodd" : undefined} d={TIKTOK.d} />}
  </svg>
);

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
   The page from its top, as the app draws it (spec 2026-12-07-audience-ring-first): the ring's card, the account it was
   read from with More at its right, the main button, then "Who they are" with its ten rows open. */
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
        <div className="ax-rstage">
          <div className="ax-ring" style={{ width: RING.size, height: RING.size }}>
            <svg width={RING.size} height={RING.size} viewBox={`0 0 ${RING.size} ${RING.size}`} aria-hidden="true">
              {RING.wedges.map((wedge, i) => (
                <g key={BY_SHARE[i]!.name} data-wedge={BY_SHARE[i]!.name} className={i === OPEN ? undefined : "dim"} strokeWidth={RING.dotR * 2}>
                  <path className="ax-wi" d={dotsPath(wedge.dots)} />
                </g>
              ))}
            </svg>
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
        <div className="ax-srcc">
          <span className="ax-face">
            {NAME.charAt(0)}
            <i>
              <Tiktok />
            </i>
          </span>
          <div>
            <b>{W.yourAccount}</b>
            <span>
              <Tiktok />
              {W.source}
            </span>
          </div>
          {/* the page's More (audience-next/audience-menu.tsx): three dots on its round button */}
          <span className="ax-rb" data-glyph="more">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="6" cy="12" r="1.6" />
              <circle cx="12" cy="12" r="1.6" />
              <circle cx="18" cy="12" r="1.6" />
            </svg>
          </span>
        </div>
        <span className="ax-pri">
          <span>
            <span>{W.tryVideo}</span>
          </span>
          {ARROW}
        </span>
        <div className="ax-groups">
          <div className="ax-gh">
            <b>{W.whoTheyAre}</b>
            <span>{W.shareOf}</span>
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
