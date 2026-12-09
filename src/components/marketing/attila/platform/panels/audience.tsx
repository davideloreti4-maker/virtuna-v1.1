"use client";

import { memo, type RefObject } from "react";

import { cn } from "@/lib/utils";

import { MARKS } from "../../trust-marks";
import app from "../app.module.css";
import { AUDIENCE_RING, BY_SHARE, dotsPath, NAME, ringOf } from "../panel-kit";
import { ROWS_FIRST, WORDS_APP as W } from "./audience-engine";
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

/* The page at rest (also the final frame). React renders it once; the player scrolls it.
   The page from its top, as the app draws it (spec 2026-12-07-audience-ring-first): the ring's card, the account it was
   read from with More at its right, the main button, then "Who they are": its first four rows and "All 10", as the
   page stands before anyone opens the rest (audience-next/groups-card.tsx). */
export const AudienceScreen = memo(function AudienceScreen({ rootRef }: { rootRef?: RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={rootRef}
      className={cn(app.app, "ax-screen ax-aud")}
      role="img"
      aria-label={`${NAME}’s audience in the app: 1,000 simulated viewers in ten groups, then who they are, each group in its own words.`}
    >
      <div className="ax-pg">
        <div className="ax-rstage">
          <div className="ax-ring" style={{ width: RING.size, height: RING.size }}>
            <svg width={RING.size} height={RING.size} viewBox={`0 0 ${RING.size} ${RING.size}`} aria-hidden="true">
              {RING.wedges.map((wedge, i) => (
                <g key={BY_SHARE[i]!.name} data-wedge={BY_SHARE[i]!.name} strokeWidth={RING.dotR * 2}>
                  <path className="ax-wi" d={dotsPath(wedge.dots)} />
                </g>
              ))}
            </svg>
            <p className="ax-rc">
              <b>{W.ringTotal}</b>
              <span>{W.ringUnit}</span>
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
            {BY_SHARE.slice(0, ROWS_FIRST).map((g) => (
              <li key={g.name}>
                <span className="ax-gr" data-row={g.name}>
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
          <p className="ax-all">{W.all(BY_SHARE.length)}</p>
        </div>
      </div>
    </div>
  );
});
