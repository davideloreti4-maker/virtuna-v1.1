"use client";

import Image from "next/image";
import { memo, type RefObject, useRef } from "react";

import { usePaused } from "../pause";
import { Said, Who } from "../platform/panels/chat";
import { usePanelEngine } from "../platform/use-panel-engine";
import p from "../price.module.css";
import { EXAMPLE_CLIP_POSTER, provenPic } from "../sample";
import { useInView, usePrefersReducedMotion } from "../use-in-view";
import { WORDS } from "../words";
import { createPieces, END_PCT, GAUGE, gaugeDash, HOOKS, PROVEN, RING_TRACK, ringDash } from "./pieces-engine";

const W = WORDS.offer.pieces;

/* the app's line icons (film-markup `I`), 24 x 24 */
const Icon = ({ d, width = 2 }: { d: string; width?: number }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const EXPAND = "M14 4.5h5.5V10M10 19.5H4.5V14M19.5 4.5 13.5 10.5M4.5 19.5l6-6";
const ARROW = "M5 12h14M13 6l6 6-6 6";
const PULSE = "M3.5 12h3.6l2.2-4.6 4.2 9.2 2.2-4.6h4.8";

/** The result: the video, the ring of who watch to the end, Open simulation (the chat's result card). */
function Result() {
  const c = GAUGE.size / 2;
  return (
    <div className="ap ap-res">
      <div className="ap-top">
        <span className="ap-v">
          <Image src={EXAMPLE_CLIP_POSTER} alt="" width={432} height={768} sizes="96px" />
        </span>
        <div className="ap-gau">
          <svg viewBox={`0 0 ${GAUGE.size} ${GAUGE.size}`} aria-hidden="true">
            <g transform={`rotate(120 ${c} ${c})`} fill="none" strokeWidth={GAUGE.stroke} strokeLinecap="round">
              <circle className="ap-gtr" cx={c} cy={c} r={GAUGE.r} strokeDasharray={GAUGE.track} />
              <circle className="ap-gar" cx={c} cy={c} r={GAUGE.r} strokeDasharray={gaugeDash(1)} />
            </g>
          </svg>
          <p>
            <b>
              <span className="ap-gn">{END_PCT}</span>
              <small>%</small>
            </b>
            <span>{W.watchToEnd}</span>
          </p>
        </div>
      </div>
      <div className="ap-open">
        <Icon d={EXPAND} />
        <b>{W.open}</b>
        <Icon d={ARROW} />
      </div>
    </div>
  );
}

/** The hooks: "Would stop to watch", three openings, each ring filled to its score (the chat's hooks card). */
function Hooks() {
  return (
    <div className="ap ap-hk">
      <div className="ap-hkt">
        <span>{W.wouldStop}</span>
        <span>{W.per100}</span>
      </div>
      {HOOKS.map((h) => (
        <div key={h.text} className="ap-hr">
          <div className="ap-ring">
            <svg viewBox="0 0 44 44" aria-hidden="true">
              <g transform="rotate(120 22 22)" fill="none" strokeWidth="4" strokeLinecap="round">
                <circle className="ap-rtr" cx="22" cy="22" r="18" strokeDasharray={RING_TRACK} />
                <circle className="ap-rar" cx="22" cy="22" r="18" strokeDasharray={ringDash(h.score, 1)} />
              </g>
            </svg>
            <i aria-hidden="true">
              <Icon d={PULSE} />
            </i>
            <b>{h.score}</b>
          </div>
          <p>{h.text}</p>
        </div>
      ))}
    </div>
  );
}

/** The niche: the ask, Attila, three proven videos with their creators and how far over their usual views they went. */
function Proven() {
  return (
    <div className="ap ap-pv">
      <Said>{W.ask}</Said>
      <Who />
      <div className="ap-pvg">
        {PROVEN.map((v) => (
          <div key={v.img} className="ap-pvc">
            <Image src={provenPic(v.img)} alt="" width={360} height={640} sizes="(min-width: 1024px) 90px, 30vw" />
            <b>{v.title}</b>
            <span>{v.by}</span>
            <em>
              <i aria-hidden="true">▲</i> {v.times}× <span>{W.usual}</span>
            </em>
          </div>
        ))}
      </div>
    </div>
  );
}

/* The final frame (also the markup without scripts). React renders it once; the player moves it. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const [a, b, c] = W.captions;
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
 * is on screen and the page is not paused (pause.ts), and holds the final frame with reduced motion. Each piece starts
 * as it scrolls in (the player's own watch: wide, the card as one; on a phone, piece by piece) and plays once.
 */
function PiecesFilm({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const reduced = usePrefersReducedMotion();
  const onScreen = useInView(rootRef);
  const paused = usePaused();
  usePanelEngine(rootRef, createPieces, { active: onScreen && !paused, reduced });
  return null;
}

/**
 * Three real pieces of the app under the plan cards (prototype d10/bottom `.card.trial`): the result ring at 46% with
 * Open simulation, three openings scored, three proven videos in the niche, each under its caption. All of it from the
 * example account (sample.ts).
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
