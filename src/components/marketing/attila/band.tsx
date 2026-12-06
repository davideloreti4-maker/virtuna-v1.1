import Image from "next/image";
import { Fragment, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { BandFilm } from "./band/band-film";
import { BEST, bandLine, HOURS, LINE_BOX, RING_TRACK, ringDash } from "./band/band-script";
import b from "./band/band.module.css";
import { SENTENCE } from "./hero/film-markup";
import styles from "./landing.module.css";
import { EXAMPLE_CLIP_POSTER } from "./sample";
import { MARKS } from "./trust-marks";
import { WORDS } from "./words";

/** "a, b and c" */
function list(names: readonly string[]) {
  return names.map((n, i) => (
    <Fragment key={n}>
      {i === 0 ? " " : i === names.length - 1 ? " and " : ", "}
      <Mark name={n} />
    </Fragment>
  ));
}

function Mark({ name }: { name: string }) {
  const m = MARKS[name];
  return (
    <span>
      {m && (
        <svg className={styles.tm} viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" fillRule={m.evenOdd ? "evenodd" : undefined} d={m.d} />
        </svg>
      )}
      {name}
    </span>
  );
}

/** One step of a card: its dot, the line down to the next step (not after the last), its words, what it shows. */
function Step({ k, title, children }: { k: 1 | 2 | 3; title: string; children?: ReactNode }) {
  return (
    <li className={`bd-st bd-s${k}`}>
      <i className="bd-dot" aria-hidden="true">
        <i />
      </i>
      {k < 3 && (
        <span className="bd-seg" aria-hidden="true">
          <span />
        </span>
      )}
      <p className={k === 3 ? "bd-stt bd-big" : "bd-stt"}>{title}</p>
      {children}
    </li>
  );
}

/** The example clip's first frame, as a phone-shaped thumbnail. */
const Poster = () => <Image src={EXAMPLE_CLIP_POSTER} alt="" width={44} height={78} />;

/** Attila's line for the example video: drawn, the drop at 0:03 in coral, the end dot (band-script bandLine). */
function Line() {
  const { w: W, h: H } = LINE_BOX;
  const L = bandLine();
  const f1 = (n: number) => n.toFixed(1);
  const stroke = { fill: "none", strokeLinecap: "round", strokeLinejoin: "round", vectorEffect: "non-scaling-stroke" } as const;
  return (
    <div className="bd-crv" aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs>
          <clipPath id="attila-band-drop">
            <rect x={f1(L.drop.x)} y="-6" width={f1(L.drop.w)} height={H + 12} />
          </clipPath>
          <clipPath id="attila-band-draw">
            <rect className="bd-rv" x="-2" y="-6" width={W + 4} height={H + 12} />
          </clipPath>
        </defs>
        <path d={`M0 ${H - 0.5}H${W}`} stroke="rgba(255,255,255,0.1)" vectorEffect="non-scaling-stroke" />
        <rect className="bd-co" x={f1(L.soft.x)} y="0" width={f1(L.soft.w)} height={H} rx="3" fill="rgba(255,98,80,0.16)" />
        <path className="bd-fi" d={L.fill} fill="rgba(255,255,255,0.06)" />
        <path className="bd-ln" d={L.line} stroke="#efefef" strokeWidth="2" clipPath="url(#attila-band-draw)" {...stroke} />
        <path className="bd-co" d={L.line} stroke="#ff5f4c" strokeWidth="2.5" clipPath="url(#attila-band-drop)" {...stroke} />
      </svg>
      <span className="bd-dt" style={{ top: `${f1(L.endY - 5)}px` }} />
    </div>
  );
}

/**
 * Everyone else against Attila, two cards drawn at their final frame (the prototype's d10/top page.html `.cmp`):
 * everyone else posts, waits two days on a flat views line, and it flopped; Attila shows the video to the 1,000, fixes
 * the opening and is done. `BandFilm` (client) plays it once from the start when it comes into view. No figure on
 * either card that the example account does not have.
 */
function Comparison() {
  const { why } = WORDS;
  const [old, us] = why.rows;
  return (
    <div className={b.box}>
      <BandFilm />
      <div className={b.cmp} data-band="">
        <div className="bd-side bd-old" role="group" aria-label={old.label}>
          <div className="bd-sh">
            <p>{old.label}</p>
            <span className="bd-clk" role="timer" aria-label={why.hoursLabel}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="8.25" />
                <path className="bd-hnd" d="M10 10V5" />
              </svg>
              <b className="bd-hrs">{why.hours(HOURS)}</b>
            </span>
          </div>
          <ol className="bd-steps">
            <Step k={1} title={old.steps[0]}>
              <div className="bd-vis bd-v-post" aria-hidden="true">
                <span className="bd-ph">
                  <Poster />
                </span>
                <span className="bd-pill">
                  <span className="bd-p0">{old.steps[0]}</span>
                  <span className="bd-p1">{why.posted}</span>
                </span>
              </div>
            </Step>
            <Step k={2} title={old.steps[1]}>
              <div className="bd-vis bd-v-wait" aria-hidden="true">
                <span className="bd-ax">{why.views}</span>
                <div className="bd-chart">
                  <span className="bd-base" />
                  <span className="bd-flat" />
                  <span className="bd-run">
                    <span className="bd-head" />
                  </span>
                </div>
                <p className="bd-tl">
                  <span>{why.posted}</span>
                  <span>{why.hours(HOURS)}</span>
                </p>
              </div>
            </Step>
            <Step k={3} title={old.steps[2]} />
          </ol>
        </div>
        <div className="bd-side bd-new" role="group" aria-label={us.label} data-done="">
          <div className="bd-sh">
            <p>{us.label}</p>
            <span className="bd-done">
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M3.5 8.4 6.6 11.4 12.6 4.8" />
              </svg>
              {why.done}
            </span>
          </div>
          <ol className="bd-steps">
            <Step k={1} title={us.steps[0]}>
              <div className="bd-vis bd-v-test">
                <span className="bd-tb" aria-hidden="true">
                  <Poster />
                </span>
                <div className="bd-mc">
                  <Line />
                  <p className="bd-say">{SENTENCE}</p>
                </div>
              </div>
            </Step>
            <Step k={2} title={us.steps[1]}>
              <div className="bd-vis bd-v-fix">
                <div className="bd-hk">
                  <div className="bd-g44" aria-hidden="true">
                    <svg viewBox="0 0 44 44">
                      <g transform="rotate(120 22 22)" fill="none" strokeWidth="4" strokeLinecap="round">
                        <circle cx="22" cy="22" r="18" stroke="rgba(255,255,255,0.17)" strokeDasharray={RING_TRACK} />
                        <circle className="bd-ga" cx="22" cy="22" r="18" stroke="#efefef" strokeDasharray={ringDash(1)} />
                      </g>
                    </svg>
                    <b>{BEST.score}</b>
                  </div>
                  <div>
                    <p className="bd-q">{BEST.text}</p>
                    <p className="bd-qs">{why.testedAgain(BEST.score)}</p>
                  </div>
                </div>
              </div>
            </Step>
            <Step k={3} title={us.steps[2]} />
          </ol>
        </div>
      </div>
    </div>
  );
}

/** The ink band under the hero's window: the example's label, the trust line, and why now. */
export function Band() {
  const { why, trust } = WORDS;
  return (
    <section id="why" className={cn(styles.band, styles.ink)} data-ink="" aria-labelledby="attila-why">
      <div className={styles.bandIn}>
        <p className={styles.note}>{WORDS.hero.example}</p>
        <div className={styles.trust}>
          <p>
            {trust.reads}
            {list(trust.platforms)}
          </p>
          <p>
            {trust.builtOn}
            {list(trust.models)}
          </p>
        </div>
        <div className={styles.wn}>
          <h2 id="attila-why">{why.title}</h2>
          <p className={styles.wnLine}>{why.body}</p>
          <Comparison />
        </div>
      </div>
    </section>
  );
}
