/**
 * The hero's window on phones (under 960 px; spec 2026-12-08-hero-test-story-design.md): two of the app's own screens
 * for the example account, at 1:1. Screen 1 is the result page (/simulation/[id]) as a phone draws it: the band, her
 * video, the count, the line, the moment. Screen 2 is her chat: her video's tile, the video card, her question, the
 * answer and the field: the tour's own parts (platform/panels/chat.tsx), so they stay the app's.
 *
 * The server draws screen 1 at the hold, whole (`STORY_HOLD`: 0:03, 670 still watching, the named scene and the moment
 * lit): never an empty window, and the drop is there at first glance, with or without scripts. Screen 2 waits off to the
 * left with its band; its thread is drawn in the browser once the window is a screen away (story-chat.tsx, through
 * story-player.tsx). story-engine.ts moves both. Nothing inside is a link or a control: it is a picture, and its label
 * tells the whole story.
 */
import { cn } from "@/lib/utils";

import app from "../platform/app.module.css";
import { ASK, P1, P2 } from "../platform/panels/strategist-words";
import { lineY, SCENE_LINE, SENTENCE } from "./film-data";
import { PICS } from "./film-markup";
import { CLIP, CURVE, NAMED, SCENES } from "./film-script";
import { STORY_HOLD as HOLD } from "./story-script";
import s from "./story.module.css";


/* the line (result/curve.tsx), drawn to stretch to its box: x in thousandths of the clip, y in the box's 70 px */
const W = 1000;
const H = 70;
const BASE = H - 4;
const xAt = (t: number) => (t / CLIP) * W;
const LINE = CURVE.map((v, t) => `${t ? "L" : "M"}${xAt(t).toFixed(1)} ${lineY(v * 100, H).toFixed(1)}`).join("");
const [N0, N1] = SCENES[1]!;
const TICKS = SCENES.slice(1)
  .map(([t0]) => `M${xAt(t0).toFixed(1)} ${BASE}v-5`)
  .join("");

/** The window's words for a screen reader: the whole story, from the example's numbers. */
export function storyLabel(): string {
  return (
    `Attila on a phone, with an example account’s last video. The video plays to 1,000 simulated viewers: at 0:03, ` +
    `670 are still watching. ${SENTENCE} She asks: ${ASK} The answer: ${P1} ${P2}`
  );
}

export function Story() {
  return (
    <div className={s.win} data-story-window="" role="img" aria-label={storyLabel()}>
      <div className={s.fade} data-story-fade="" aria-hidden="true">
        <div className={s.screen} data-story-s1="">
          <div className={s.page}>
            <div className={s.card}>
              <div className={s.tile} data-story-tile="">
                {/* eslint-disable-next-line @next/next/no-img-element -- the clip's frame at the hold's scene (0:02), served as it is */}
                <img src={PICS.moment} width={360} height={640} alt="" loading="lazy" decoding="async" />
                <video data-story-clip="" muted playsInline preload="none" />
              </div>
              <p className={s.count}>
                <span className={s.n} data-story-count="">
                  {HOLD.count}
                </span>
                <span>of 1,000 still watching</span>
              </p>
              <div className={s.plot} data-story-plot="" data-lit={HOLD.bandLit ? "" : undefined}>
                <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                  <defs>
                    <clipPath id="attila-story-band">
                      <rect x={xAt(N0)} y={-6} width={xAt(N1) - xAt(N0)} height={H + 12} />
                    </clipPath>
                  </defs>
                  <path d={`M0 ${BASE}H${W}`} stroke="rgba(255,255,255,0.14)" />
                  <rect className={s.named} x={xAt(N0)} y={0} width={xAt(N1) - xAt(N0)} height={BASE} />
                  <path d={`${LINE}L${W} ${BASE}L0 ${BASE}Z`} fill="rgba(255,255,255,0.06)" />
                  <path d={TICKS} stroke="rgba(255,255,255,0.4)" />
                  <path d={LINE} fill="none" stroke="#efefef" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  <path
                    d={LINE}
                    fill="none"
                    stroke="#ff5f4c"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    clipPath="url(#attila-story-band)"
                  />
                </svg>
                <span className={s.ph} />
                <span className={s.chip} data-story-readout="">
                  {HOLD.readout}
                </span>
              </div>
              {/* the scenes under the line (the app's scene strip, as the film draws it): a tile per scene on the line's
                  time axis, the named one washed in the app's coral */}
              <div className={s.strip} aria-hidden="true">
                {SCENES.map(([t0, t1], k) => (
                  <span
                    key={k}
                    style={{ left: `${(t0 / CLIP) * 100}%`, width: `calc(${((t1 - t0) / CLIP) * 100}% - ${k < SCENES.length - 1 ? 3 : 0}px)` }}
                    data-named={k === NAMED ? "" : undefined}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a scene's frame, 24 px tall */}
                    <img src={PICS.scene(k)} alt="" loading="lazy" decoding="async" />
                  </span>
                ))}
              </div>
              <p className={s.times}>
                <span>0:00</span>
                <span>0:29</span>
              </p>
            </div>
            <div className={s.moment} data-story-moment="">
              {/* eslint-disable-next-line @next/next/no-img-element -- the named scene's frame, served as it is */}
              <img src={PICS.moment} width={360} height={640} alt="" loading="lazy" decoding="async" />
              <span>
                <b>{SENTENCE}</b>
                <span>{SCENE_LINE}</span>
              </span>
            </div>
          </div>
        </div>

        <div className={cn(s.screen, s.chat)} data-story-s2="">
          {/* the thread: story-chat.tsx, drawn in the browser when the window comes near */}
          <div className={cn(app.app, s.thread)} data-story-thread="" />
        </div>
      </div>
    </div>
  );
}
