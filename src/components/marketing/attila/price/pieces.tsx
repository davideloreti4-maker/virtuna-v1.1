"use client";

import { memo, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import { usePaused } from "../pause";
import app from "../platform/app.module.css";
import { HooksCard, VideoCard } from "../platform/panels/chat";
import { DISCOVER, VideoCard as ProvenCard } from "../platform/panels/discover";
import { usePanelEngine } from "../platform/use-panel-engine";
import p from "../price.module.css";
import { SAMPLE } from "../sample";
import { useInView, usePrefersReducedMotion } from "../use-in-view";
import { WORDS } from "../words";
import { createPieces, HOOKS, PROVEN } from "./pieces-engine";

/** The result: the app's own card for a simulated video in a chat (thread-next/video-answer.tsx), whole: the picture,
    the gauge, the small line with its two ends, the sentence, "Open simulation". */
function Result() {
  return (
    <div className={cn(app.app, "ap")}>
      <VideoCard id="attila-piece-line" />
    </div>
  );
}

/** The hooks: the app's hook pack (thread-next/pack-answer.tsx) with the line under it. It arrives not simulated; the
    numbers stand only after "Simulate all 3" (pieces-engine.ts). */
function Hooks() {
  return (
    <div className={cn(app.app, "ap ax-turn")}>
      <HooksCard hooks={HOOKS} />
    </div>
  );
}

/** The niche: the top of Discover's grid, filtered to her niche (discover-next/videos-panel.tsx): the line that counts
    it, the order, and the first two cards, two to a row as the app sets them at this width. */
function Proven() {
  return (
    <div className={cn(app.app, "ap")}>
      <div className="ax-count">
        <b>{DISCOVER.count([DISCOVER.niche], SAMPLE.proven.length)}</b>
        <em>{DISCOVER.order}</em>
      </div>
      <ul className="ax-grid">
        {PROVEN.map((v) => (
          <li key={v.img}>
            <ProvenCard video={v} sizes="(min-width: 1024px) 160px, 44vw" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/* The final frame (also the markup without scripts). React renders it once; the player moves it. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const [a, b, c] = WORDS.offer.pieces.captions;
  return (
    <div ref={rootRef} className={p.pieces} data-pieces="">
      <div className="ap-pcs">
        <figure className="ap-pc">
          <Result />
          <figcaption>{a}</figcaption>
        </figure>
        <figure className="ap-pc">
          <Hooks />
          <figcaption>{b}</figcaption>
        </figure>
        <figure className="ap-pc">
          <Proven />
          <figcaption>{c}</figcaption>
        </figure>
      </div>
    </div>
  );
});

/**
 * The pieces' client part: makes their player on the markup (which then shows the start), lets it play while the card
 * is on screen and the page is not paused (pause.ts), and holds the final frame with reduced motion. The hooks piece
 * starts as it scrolls in and plays once; the other two are still, as those parts are in the app.
 */
function PiecesFilm({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const reduced = usePrefersReducedMotion();
  const onScreen = useInView(rootRef);
  const paused = usePaused();
  usePanelEngine(rootRef, createPieces, { active: onScreen && !paused, reduced });
  return null;
}

/**
 * Three real pieces of the app under the plan cards: a simulated video's card, a hook pack, the top of Discover's grid,
 * each under its caption. All of it from the example account (sample.ts), drawn by the same parts as the platform's
 * panels (platform/app.module.css).
 */
export function Pieces() {
  const ref = useRef<HTMLDivElement | null>(null);
  return (
    <>
      <Markup rootRef={ref} />
      <PiecesFilm rootRef={ref} />
    </>
  );
}
