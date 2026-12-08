"use client";

import { memo, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import { SAMPLE } from "../../sample";
import app from "../app.module.css";
import { countWord, listOf, NAME } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { CHIPS, Field, HOOKS_ASK, HooksCard, Part, RemixCard, Said, SCRIPT_ASK, ScriptCard, Tail } from "./chat";
import { createRemix, LINK } from "./remix-engine";

const SOURCE = SAMPLE.proven[0]!;
const LABEL = `A chat in the app: ${NAME} remixes a video that got ${countWord(SOURCE.times)} times its creator’s average views. She gets her own hook and the format in four steps, then the script, then five hooks. She simulates all five on her viewers: ${listOf(SAMPLE.hooks.map((h) => String(h.score)))} out of 100 would stop to watch.`;

/* The markup at the end of the exchange (also the final frame). React renders it once; the player moves it. Every field
   the player writes is one text node, so what it writes back on destroy is exactly this. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={rootRef} className={cn(app.app, "ax-screen")} role="group" aria-label={LABEL}>
      <div className="ax-thread">
        <div className="ax-view">
          <div className="ax-col">
            {/* the Remix skill with the video's link: her turn is the link (thread-next/user-turn.tsx) */}
            <Part k="u0">
              <Said>{LINK}</Said>
            </Part>
            <Part k="m1">
              <div className="ax-turn">
                <RemixCard />
                <Tail chips={CHIPS.remix} />
              </div>
            </Part>
            <Part k="u1">
              <Said edit>{SCRIPT_ASK}</Said>
            </Part>
            <Part k="m2">
              <div className="ax-turn">
                <ScriptCard />
                <Tail chips={CHIPS.script} retry />
              </div>
            </Part>
            <Part k="u2">
              <Said edit>{HOOKS_ASK}</Said>
            </Part>
            <Part k="m3">
              <div className="ax-turn">
                <HooksCard hooks={SAMPLE.hooks} />
                <Tail chips={CHIPS.hooks} retry last />
              </div>
            </Part>
          </div>
        </div>
        <Field />
      </div>
    </div>
  );
});

/** Make it yours: a proven video's link in the app's chat, then the remix, the script, and five hooks simulated on her viewers. */
export function RemixPanel(props: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePanelEngine(ref, createRemix, props);
  return <Markup rootRef={ref} />;
}
