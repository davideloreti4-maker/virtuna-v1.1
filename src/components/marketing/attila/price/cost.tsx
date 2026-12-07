"use client";

import { Fragment, memo, type RefObject, useRef } from "react";

import { MARK_PATH_NEXT } from "@/components/brand/maven-logo";
import { cn } from "@/lib/utils";

import { usePaused } from "../pause";
import app from "../platform/app.module.css";
import { OPEN } from "../platform/panels/audience-engine";
import { GroupSheet } from "../platform/panels/audience";
import { ScriptCard } from "../platform/panels/chat";
import { Moment } from "../platform/panels/result";
import { ASK, P1, P2 } from "../platform/panels/strategist";
import { usePanelEngine } from "../platform/use-panel-engine";
import p from "../price.module.css";
import { useInView, usePrefersReducedMotion } from "../use-in-view";
import { WORDS } from "../words";
import { createCost } from "./cost-engine";

const O = WORDS.offer;

/** A paragraph of the answer, a word per span: the player streams them in. */
function Streamed({ text }: { text: string }) {
  return (
    <p className="cs-sg-p">
      {text.split(" ").map((w, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          <span>{w}</span>
        </Fragment>
      ))}
    </p>
  );
}

/** The strategist: her question and the answer under it, as the app's chat draws a plain answer (no name above it). */
function Strategist() {
  return (
    <div className={cn(app.app, "cs-ap cs-sg")}>
      <div className="ax-you">
        <p>{ASK}</p>
      </div>
      <div className="ax-txt">
        <Streamed text={P1} />
        <Streamed text={P2} />
      </div>
    </div>
  );
}

/** The script: the app's script card, whole (thread-next/script-answer.tsx): its length, Copy and Save, every beat
    under its name, "Simulate the opening", "Add your take", "How to film it". */
function Script() {
  return (
    <div className={cn(app.app, "cs-ap cs-sc")}>
      <ScriptCard />
    </div>
  );
}

/** One group's sheet, as the app opens it over the Audience page (audience-next/group-sheet.tsx). */
function Sheet() {
  return (
    <div className={cn(app.app, "cs-ap cs-au")}>
      <GroupSheet i={OPEN} className="alone" />
    </div>
  );
}

/** The moment: the result's sentence in its own card, as on a wide window (result/first-block.tsx), with the scene's
    frame, what happens in it and the words said in it (result/moment.tsx). The line is another card in the app. */
function Moments() {
  return (
    <div className={cn(app.app, "cs-ap cs-mo")}>
      <div className="ax-moc">
        <Moment />
      </div>
    </div>
  );
}

/** Beside each fact, in order: the piece of Attila that does that job. */
const PIECES = [<Strategist key="sg" />, <Script key="sc" />, <Sheet key="au" />, <Moments key="mo" />];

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
              {/* the last fact has no price elsewhere: the column's end says Attila's */}
              {c.price !== null && <b>{c.price}</b>}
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
 * What creators pay for this today: the four facts and their prices, and beside each, in one "Attila" column, the
 * piece of the app that does that job, drawn as the app draws it: the strategist's chat, the script card, one group's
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
