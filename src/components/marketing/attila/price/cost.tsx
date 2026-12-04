"use client";

import Image from "next/image";
import { Fragment, memo, type RefObject, useRef } from "react";

import { MARK_PATH_NEXT } from "@/components/brand/maven-logo";
import { cn } from "@/lib/utils";

import { SCENE_LINE, SENTENCE } from "../hero/film-markup";
import { usePaused } from "../pause";
import { CLIP, NAME, tc } from "../platform/panel-kit";
import { Said, Who } from "../platform/panels/chat";
import { ASK, P1, P2 } from "../platform/panels/strategist";
import { usePanelEngine } from "../platform/use-panel-engine";
import p from "../price.module.css";
import { EXAMPLE_CLIP_MOMENT, SAMPLE } from "../sample";
import { useInView, usePrefersReducedMotion } from "../use-in-view";
import { WORDS } from "../words";
import { createCost, HANDFUL_PATHS, MOMENT_BOX, momentAt, SCRIPT_LINES, SHEET } from "./cost-engine";

const O = WORDS.offer;
const W = O.costPieces;
/** The moment's coral stretch is clipped to the named scene (one cost table on the page, so one id). */
const DROP_CLIP = "attila-cost-drop";

/** A line of Attila's answer, a word per span: the player streams them in. */
function Streamed({ text, className }: { text: string; className: string }) {
  return (
    <p className={className}>
      {text.split(" ").map((w, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          <span>{w}</span>
        </Fragment>
      ))}
    </p>
  );
}

/** The strategist: her question and Attila's answer, as the platform story's strategist panel has them. */
function Strategist() {
  return (
    <div className="cs-ap cs-sg">
      <Said>{ASK}</Said>
      <Who />
      <Streamed className="cs-sg-p" text={P1} />
      <Streamed className="cs-sg-p cs-sg-p2" text={P2} />
    </div>
  );
}

/** The script: its length, then its first three timed lines (the remix panel's). */
function Script() {
  return (
    <div className="cs-ap cs-sc">
      <div className="cs-sch">
        <b>{W.script}</b>
        <span>{SAMPLE.remix.length}</span>
      </div>
      {SCRIPT_LINES.map((s) => (
        <div key={s.at} className="cs-sl">
          <span>{s.at}</span>
          <div>
            <p>{s.line}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

/** One group's sheet (the audience panel's open group): its share of the 1,000 as dots, what they say, when they left. */
function Sheet() {
  return (
    <div className="cs-ap cs-au">
      <div className="cs-aut">
        <b>{SHEET.name}</b>
        <span>{SHEET.count}</span>
      </div>
      <svg className="cs-dots" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
        <path className="pale" d={SHEET.pale} />
        {HANDFUL_PATHS.map((d, k) => (
          <path key={k} className="ink" d={d} />
        ))}
      </svg>
      <blockquote>{SHEET.quote}</blockquote>
      <dl>
        <div>
          <dt>{W.scrollsWhen}</dt>
          <dd>{SHEET.go}</dd>
        </div>
        <div>
          <dt>{W.inLast(NAME)}</dt>
          <dd className={SHEET.gone ? "gone" : undefined}>{SHEET.last}</dd>
        </div>
      </dl>
    </div>
  );
}

/** The moment (the hero film's): the frame where they leave, the sentence, the line with its drop. */
function Moment() {
  const g = momentAt(MOMENT_BOX.W, MOMENT_BOX.H);
  return (
    <div className="cs-ap cs-mo">
      <span className="cs-mof">
        <Image src={EXAMPLE_CLIP_MOMENT} alt="" width={360} height={640} sizes="66px" />
        <i aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5.2v13.6a.6.6 0 0 0 .9.5l11-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5z" />
          </svg>
        </i>
      </span>
      <div className="cs-mor">
        <b className="cs-mos">{SENTENCE}</b>
        <span className="cs-mol">{SCENE_LINE}</span>
        <div className="cs-moc">
          <svg width={g.width} height={g.height} viewBox={g.viewBox} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <clipPath id={DROP_CLIP}>
                <rect className="cs-mcr" x={g.clip.x} y="-6" width={g.clip.width} height={g.clip.height} />
              </clipPath>
            </defs>
            <rect className="cs-mco cs-mband" x={g.band.x} y="0" width={g.band.width} height={g.band.height} rx="3" />
            <path className="cs-mfill cs-marea" d={g.area} />
            {g.ticks.map((d, k) => (
              <path key={k} className="cs-mfill cs-mtick" d={d} />
            ))}
            <path className="cs-mln" d={g.line} pathLength={1} strokeDasharray="1" />
            <path className="cs-mco cs-mcol" d={g.line} clipPath={`url(#${DROP_CLIP})`} />
            <circle className="cs-mdt" cx={g.dot.cx} cy={g.dot.cy} r="4" />
          </svg>
        </div>
        <p className="cs-mot">
          <span>{tc(0)}</span>
          <span>{tc(CLIP)}</span>
        </p>
      </div>
    </div>
  );
}

/** Beside each fact, in order: the piece of Attila that does that job. */
const PIECES = [<Strategist key="sg" />, <Script key="sc" />, <Sheet key="au" />, <Moment key="mo" />];

/* The final frame (also the markup without scripts). React renders it once; the player moves it. */
const Markup = memo(function Markup({ rootRef, last }: { rootRef: RefObject<HTMLDivElement | null>; last: string }) {
  return (
    <div className={p.cost}>
      <h3 id="attila-cost" className={p.costTitle}>
        {O.costTitle}
      </h3>
      <div ref={rootRef} className="cs-cmp" role="table" aria-labelledby="attila-cost" data-cost="">
        {O.cost.map((c, k) => (
          <div key={c.what} className="cs-row" role="row">
            <div className={cn("cs-pay", k === O.cost.length - 1 && "cs-never")} role="cell">
              <span>{c.what}</span>
              <b>{c.price}</b>
            </div>
            <div className="cs-att" role="cell">
              {PIECES[k]}
            </div>
          </div>
        ))}
        <div className="cs-row cs-tot" role="row">
          <div className="cs-pay" role="cell" aria-hidden="true" />
          <div className="cs-att" role="cell">
            <span>
              <svg className="amk" viewBox="8.43 19.5 83.14 72" aria-hidden="true">
                <path fill="currentColor" d={MARK_PATH_NEXT} />
              </svg>
              {O.costLastName}
            </span>
            <b>{last}</b>
          </div>
        </div>
      </div>
    </div>
  );
});

/**
 * The cost table's client part: makes its player on the markup (which then shows the start), lets it play while the
 * table is on screen and the page is not paused (pause.ts), and holds the final frame with reduced motion. Wide, the
 * Attila column plays as one as it scrolls in; on a phone each piece plays as it comes into view; once.
 */
function CostFilm({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const reduced = usePrefersReducedMotion();
  const onScreen = useInView(rootRef);
  const paused = usePaused();
  usePanelEngine(rootRef, createCost, { active: onScreen && !paused, reduced });
  return null;
}

/**
 * What creators pay for this today (prototype d10/bottom `#cost`): the four facts and their prices, and beside each, in
 * one ink "Attila" column, the piece of the app that does that job: the strategist's chat, the script, one group's
 * sheet, the moment a third leave. The column ends with Attila and `last` (`priceWords().costLast`). The ranges are
 * never added up.
 */
export function Cost({ last }: { last: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  return (
    <>
      <Markup rootRef={ref} last={last} />
      <CostFilm rootRef={ref} />
    </>
  );
}
