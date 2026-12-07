/*
 * The result page's parts that two panels share, as the app draws them once the first card has scrolled away
 * (result/video-result.tsx `PhoneResult`): the small player pinned at the top (result/compact-player.tsx: the frame of
 * the scene under the playhead, the line with its playhead and readout, the count at the line's end) and the switch
 * (result/panel-switch.tsx). With it, the driver that moves the small player to a second of the clip.
 */
import Image from "next/image";

import { EXAMPLE_CLIP_MOMENT, SAMPLE, scenePic } from "../../sample";
import { changes, CLIP, countAt, fmt, keep, lineAt, lineY, POINTS, sceneEndShareAt, sceneIndexAt, SCENES, SENTENCE, timecode, watchingAt } from "../panel-kit";

/** The small player's plot is 50 tall; drawn for a 393 phone's line (263 wide) and stretched to the box it gets. */
const W = 263;
const H = 50;
const PLOT = lineAt(W, H);
const pct = (x: number) => `${((x / W) * 100).toFixed(3)}%`;
/** Where the dot and the readout stand for scene `i`: the END of the scene, on its stored value (curve.tsx). */
const dotOf = (i: number) => {
  const p = PLOT.dot(i);
  return { left: pct(p.x), top: `${p.y.toFixed(1)}px`, read: `clamp(34px, ${pct(p.x)}, calc(100% - 34px))` };
};
const LAST = SCENES.length - 1;
/** The playhead's place: its box is the plot, moved by the share of the clip that has played. */
const phOf = (t: number) => `translateX(${((Math.min(CLIP, t) / CLIP) * 100).toFixed(3)}%)`;
const readOf = (t: number) => {
  const at = sceneEndShareAt(t);
  return `${at.pct}% · ${timecode(at.at)}`;
};
/** The count's baseline above the line's end (compact-player.tsx `end`): clear of the line there and a little before. */
const END_TOP = Math.min(lineY(POINTS.at(-1)![1], H), lineY(watchingAt(((W - 36) / W) * CLIP), H)) - 9 - 11;

const GLYPH = { play: "M8 5.2v13.6a.6.6 0 0 0 .9.5l11-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5z" } as const;

/**
 * The small player. At rest (no `t`): the first frame, the play mark, the whole line with its dot at the clip's end,
 * and how many of the 1,000 watched to the end. Stopped at second `t`: that scene's frame, the playhead there, the dot
 * and the readout at the end of that scene, the count still watching (the screen then carries `data-moving`).
 * `clip` names the coral stretch's clip path (one per drawing on the page).
 */
export function Compact({ clip, t }: { clip: string; t?: number }) {
  const resting = t === undefined;
  const at = t ?? CLIP;
  const scene = resting ? LAST : sceneIndexAt(at);
  const rest = dotOf(scene);
  return (
    <div className="ax-cp" data-cp="">
      <span className="ax-cpt">
        {SCENES.map((_, k) => (
          <Image key={k} className={k === (resting ? 0 : scene) ? "on" : undefined} src={scenePic(k)} alt="" width={144} height={256} sizes="62px" />
        ))}
        <i className="ax-pm" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d={GLYPH.play} />
          </svg>
          <svg viewBox="0 0 24 24" fill="currentColor">
            <rect x="6.5" y="5" width="3.8" height="14" rx="1.2" />
            <rect x="13.7" y="5" width="3.8" height="14" rx="1.2" />
          </svg>
        </i>
      </span>
      <div className="ax-cpl">
        <div className="ax-plot">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <clipPath id={clip}>
                <rect x={PLOT.clip.x} y={-6} width={PLOT.clip.width} height={H + 12} />
              </clipPath>
            </defs>
            <path d={`M0 ${PLOT.base}H${W}`} stroke="var(--a-line)" />
            <rect x={PLOT.band.x} y={0} width={PLOT.band.width} height={PLOT.base} rx={3} fill="var(--a-below-soft)" />
            <path d={PLOT.fill} fill="var(--a-sunk)" />
            {PLOT.ticks.map((x) => (
              <path key={x} d={`M${x} ${PLOT.base}v-5`} stroke="var(--a-fg3)" strokeWidth={1} />
            ))}
            <path d={PLOT.line} fill="none" stroke="var(--a-fg)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            <path d={PLOT.line} fill="none" stroke="var(--a-below)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" clipPath={`url(#${clip})`} />
          </svg>
          <i className="ax-ph" data-f="ph" style={resting ? undefined : { transform: phOf(at) }} />
          <i className="ax-dot" data-f="dot" style={{ left: rest.left, top: rest.top }} />
          <span className="ax-read" data-f="read" style={{ left: rest.read }}>
            {readOf(at)}
          </span>
          <span className="ax-end" data-f="end" style={{ top: `${END_TOP.toFixed(1)}px` }}>
            {fmt(countAt(at, resting))}
          </span>
        </div>
        <p className="ax-times">
          <span>{timecode(0)}</span>
          <span>{timecode(CLIP)}</span>
        </p>
      </div>
    </div>
  );
}

/**
 * The moment (result/moment.tsx): one row under the result's first card, or alone in its card on a wide window. The
 * frame of the scene the sentence names with its small play mark, the sentence, what happens in that scene (two lines
 * at most), then the words said in it, in quotes (three lines at most): what the viewers who left were hearing.
 */
export function Moment() {
  return (
    <div className="ax-mo">
      <span className="ax-mof">
        <Image src={EXAMPLE_CLIP_MOMENT} alt="" width={128} height={228} sizes="64px" />
        <i aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d={GLYPH.play} />
          </svg>
        </i>
      </span>
      <div>
        <b>{SENTENCE}</b>
        <span>{SAMPLE.moment.description}</span>
        <span data-part="spoken">{`“${SAMPLE.moment.spoken}”`}</span>
      </div>
    </div>
  );
}

/** Brain · Engagement · Audience, one selected (panel-switch.tsx). */
export function Tabs({ on }: { on: "Brain" | "Audience" }) {
  return (
    <div className="ax-tabs3">
      {["Brain", "Engagement", "Audience"].map((label) => (
        <span key={label} className={label === on ? "on" : undefined}>
          {label}
        </span>
      ))}
    </div>
  );
}

/**
 * Moves a small player. `draw(t, resting)` shows second `t` of the clip: the scene's frame, the playhead, the dot and
 * the readout at the end of the scene under it, the count at the line's end; `resting` is the app's rest (the first
 * frame, the dot at the clip's end, the count that watched to the end). Whether the playhead, the readout and the
 * pause mark show is the screen's `data-moving`, which the panel's player sets. Null when the markup is not there.
 */
export function compactOf(root: HTMLElement) {
  const frames = [...root.querySelectorAll<HTMLElement>(".ax-cpt img")];
  const [ph, dot, read, end] = ["ph", "dot", "read", "end"].map((k) => root.querySelector<HTMLElement>(`[data-cp] [data-f="${k}"]`));
  if (frames.length !== SCENES.length || !ph || !dot || !read || !end) return null;
  const restore = keep([ph, dot, read, ...frames], ["style", "class"], [read, end]);
  const w = changes();
  return {
    draw(t: number, resting: boolean) {
      const i = resting ? LAST : sceneIndexAt(t);
      w.put("frame", resting ? 0 : i, (k) => frames.forEach((f, j) => f.classList.toggle("on", j === k)));
      w.put("ph", resting ? "" : phOf(t), (v) => (ph.style.transform = v));
      w.put("dot", i, (k) => {
        const p = dotOf(k);
        dot.style.left = p.left;
        dot.style.top = p.top;
        read.style.left = p.read;
      });
      w.put("read", readOf(resting ? CLIP : t), (v) => (read.textContent = v));
      w.put("end", fmt(countAt(t, resting)), (v) => (end.textContent = v));
    },
    restore() {
      w.forget();
      restore();
    },
  };
}
