"use client";

import Image from "next/image";
import { memo, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import { provenPic, SAMPLE } from "../../sample";
import { NAME } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { createDiscover } from "./discover-engine";

const PROVEN = SAMPLE.proven;
/* the second row starts where the first row's second half does */
const BACK = [...PROVEN.slice(4), ...PROVEN.slice(0, 4)];

function Track({ list, back }: { list: typeof PROVEN; back?: boolean }) {
  /* each row twice over, so its drift loops without a seam; the second copy is hidden from readers */
  const cards = [...list.map((c) => [c, false] as const), ...list.map((c) => [c, true] as const)];
  return (
    <div className={cn("dv-tr", back && "dv-back")} aria-hidden={back || undefined}>
      {cards.map(([c, dup], i) => (
        <article key={i} className="dv-c" aria-hidden={dup || undefined}>
          <div className="dv-i">
            <Image src={provenPic(c.img)} alt="" fill sizes="(min-width: 1024px) 160px, 136px" />
          </div>
          <h3>{c.title}</h3>
          <div className="dv-f">
            <span>
              <b>
                <i>▲</i> {c.times}×
              </b>{" "}
              usual
            </span>
            <em>Remix</em>
          </div>
        </article>
      ))}
    </div>
  );
}

/* The markup at rest (also the final frame). React renders it once; the player moves the rows. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={rootRef} className="dv" role="group" aria-label={`Proven videos in ${NAME}’s niche`}>
      <Track list={PROVEN} />
      <Track list={BACK} back />
    </div>
  );
});

/** 4 · what's blowing up in her niche: proven videos, the app's Home row, drifting by while the chapter plays. */
export function DiscoverPanel(props: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePanelEngine(ref, createDiscover, props);
  return <Markup rootRef={ref} />;
}
