"use client";

import { memo, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import { BY_SHARE, NAME } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { createAudience, sheetOf, START } from "./audience-engine";

/* The markup, at rest on Fast scrollers (also the final frame). React renders it once; the player moves it. Every field
   the player writes is one text node, so what it writes back on destroy is exactly this. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const s = sheetOf(START);
  return (
    <div ref={rootRef} className="vw">
      <div className="vw-l">
        <div className="vw-lh">
          <b>Groups</b>
          <span>share of your viewers</span>
        </div>
        <div className="vw-rows">
          {BY_SHARE.map((g, i) => (
            <button key={g.name} type="button" className={cn("vw-r", i === START && "on")} data-i={i}>
              <i />
              <b>{g.name}</b> <em>{`${g.share}%`}</em>
            </button>
          ))}
        </div>
      </div>
      <div className="vw-sh">
        <div className="vw-in">
          <div className="vw-top">
            <b data-f="name">{s.name}</b>
            <span className="num" data-f="n">
              {s.count}
            </span>
          </div>
          <svg className="vw-dots" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
            <g fill="none" strokeLinecap="round">
              <path className="pale" data-f="pale" d={s.pale} />
              <path className="ink" data-f="ink" d={s.ink} />
            </g>
          </svg>
          <blockquote data-f="q">{s.quote}</blockquote>
          <dl className="vw-dl">
            <div>
              <dt>Stays for</dt>
              <dd data-f="stay">{s.stay}</dd>
            </div>
            <div>
              <dt>Scrolls when</dt>
              <dd data-f="go">{s.go}</dd>
            </div>
            <div>
              <dt>{`In ${NAME}’s last video`}</dt>
              <dd data-f="last" className={s.gone ? "gone" : undefined}>
                {s.last}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
});

/** 1 · your audience: the groups and the sheet of the open one; it walks through them while it plays, a tap opens one. */
export function AudiencePanel(props: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePanelEngine(ref, createAudience, props);
  return <Markup rootRef={ref} />;
}
