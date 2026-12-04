"use client";

import Image from "next/image";
import { memo, type ReactNode, type RefObject, useRef } from "react";

import { cn } from "@/lib/utils";

import { SAMPLE } from "../../sample";
import { countWord, listOf, NAME } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { Said, SEND_ICON, SIM_ICON, Who } from "./chat";
import { ASK, ASK2, createRemix, dash, TRACK_DASH } from "./remix-engine";

const SOURCE = SAMPLE.proven[0]!;
const SHOWN = SAMPLE.proven.slice(0, 3);
const LABEL = `A chat with Attila: ${NAME} remixes a video that got ${countWord(SOURCE.times)} times its creator’s average views. Attila gives the hook and its four beats, a timed script, then five openings scored on her viewers: ${listOf(SAMPLE.hooks.map((h) => String(h.score)))}.`;

/** A message or an answer in the thread; the player brings it in. */
const Part = ({ k, children }: { k: string; children: ReactNode }) => (
  <div className="ch-in on" data-k={k}>
    <div>{children}</div>
  </div>
);
/** One part of an answer; it takes its room as it arrives, the way a streamed answer grows. */
const Step = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cn("ch-st on", className)}>
    <div>{children}</div>
  </div>
);

function Gauge({ score }: { score: number }) {
  return (
    <div className="ch-g">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle className="tr" cx="20" cy="20" r="16" style={{ strokeDasharray: TRACK_DASH }} />
        <circle className="ar" cx="20" cy="20" r="16" style={{ strokeDasharray: dash(score) }} />
      </svg>
      <b>{score}</b>
    </div>
  );
}

/* The markup at the end of the exchange (also the final frame). React renders it once; the player moves it. Every field
   the player writes is one text node, so what it writes back on destroy is exactly this. */
const Markup = memo(function Markup({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={rootRef} className="ch" role="group" aria-label={LABEL}>
      <div className="ch-th">
        <div className="ch-col">
          <Part k="u0">
            <Said>Find proven meal prep videos</Said>
          </Part>
          <Part k="m0">
            <Who />
            <div className="ch-pv">
              {SHOWN.map((p) => (
                <div key={p.img} className="ch-pc">
                  <Image src={`/landing/${p.img}.jpg`} alt="" width={240} height={300} sizes="(min-width: 1024px) 200px, 110px" />
                  <b>{p.title}</b>
                  <span>{p.by}</span>
                  <em>
                    <i>▲</i> {p.times}× <s>usual</s>
                  </em>
                </div>
              ))}
            </div>
          </Part>
          <Part k="u1">
            <Said>{ASK}</Said>
          </Part>
          <Part k="m1">
            <Who />
            <div className="ch-card ch-rx">
              <div className="ch-src">
                <Image src={`/landing/${SOURCE.img}.jpg`} alt="" width={76} height={100} />
                <p>
                  <b>{SOURCE.by}</b>
                  <span>{`${SOURCE.times}× their average · ${SAMPLE.remix.views} views`}</span>
                </p>
              </div>
              <Step>
                <p className="ch-rq">{`“${SAMPLE.remix.source}”`}</p>
              </Step>
              {SAMPLE.remix.beats.map((beat, i) => (
                <Step key={beat}>
                  <p className="ch-bt">
                    <i>{i + 1}</i>
                    {beat}
                  </p>
                </Step>
              ))}
              <Step>
                <span className="ch-go">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M7 3.5h7.5L19 8v11a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z" />
                    <path d="M14.5 3.5V8H19" />
                    <path d="M9 12.5h6M9 16h4" />
                  </svg>
                  <b>Script it</b>
                </span>
              </Step>
            </div>
          </Part>
          <Part k="u2">
            <Said>Script it</Said>
          </Part>
          <Part k="m2">
            <Who />
            <div className="ch-card ch-sc">
              <div className="ch-sch">
                <b>Script</b>
                <span className="num">{SAMPLE.remix.length}</span>
              </div>
              <Step>
                <div className="ch-sl">
                  <span className="num">0:00</span>
                  <div>
                    <p>{SAMPLE.hooks[0]?.text}</p>
                    <span className="ch-sim">
                      {SIM_ICON}
                      Simulate the opening
                    </span>
                  </div>
                </div>
              </Step>
              {SAMPLE.remix.script.map((s) => (
                <Step key={s.at}>
                  <div className="ch-sl">
                    <span className="num">{s.at}</span>
                    <div>
                      <p>{s.line}</p>
                    </div>
                  </div>
                </Step>
              ))}
            </div>
          </Part>
          <Part k="u3">
            <Said>{ASK2}</Said>
          </Part>
          <Part k="m3">
            <Who />
            <div className="ch-card ch-hk">
              <div className="ch-hkh">
                <span>Would stop to watch</span>
                <span>of every 100 viewers</span>
              </div>
              {SAMPLE.hooks.map((hk) => (
                <Step key={hk.score} className="ch-hr">
                  <Gauge score={hk.score} />
                  <p>{hk.text}</p>
                </Step>
              ))}
            </div>
          </Part>
        </div>
      </div>
      <div className="ch-cmp">
        <div className="ch-f">
          <span className="ch-tx ch-empty">
            <span>Message Attila</span>
          </span>
          <i className="ch-send">{SEND_ICON}</i>
        </div>
        <div className="ch-sk">
          {["Simulate", "Hooks", "Script", "Remix", "More"].map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
      </div>
    </div>
  );
});

/** 5 · make it yours: proven videos, the remix, the script, then five openings scored on her viewers, typed out in the app's chat. */
export function RemixPanel(props: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  usePanelEngine(ref, createRemix, props);
  return <Markup rootRef={ref} />;
}
