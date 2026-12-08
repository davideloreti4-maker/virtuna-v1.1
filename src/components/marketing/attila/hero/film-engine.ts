/**
 * The hero film's player. The window and its whole screen are the server's markup (hero.tsx writes film-markup.ts's
 * strings), finished and at rest; this builds nothing and never rewrites a tree. It moves that screen the way the app's
 * result page moves while its video plays, from one clock on requestAnimationFrame (film-script.ts `frameAt`):
 * the playhead along the line and the readout over it, the count under the video, the ring's groups and their rows.
 * Every write is a text node, an attribute or a transform, made only when its value changes, and
 * every state is a function of the clock: a pause or the final frame shows exactly that moment.
 *
 * The markup holds one layout, the app's wide window; the stylesheet shows it from 960 px (under that the stage is not
 * displayed, so the film never comes into view) and scales it to the stage. The engine drives it, and puts the clip in
 * its tile.
 */
import { EXAMPLE_CLIP, EXAMPLE_CLIP_FIRST } from "../sample";
import { centreAt, GROUPS, LEFT, lineY, lookOf, PLOT, STAYED, stayedWord, wordOf } from "./film-data";
import { CLIP, countAt, countWords, CURVE, FILM, fmt, frameAt, sceneEnd, tcode, type Frame } from "./film-script";

export type Film = {
  play(): void;
  pause(): void;
  destroy(): void;
  /** The result at rest with Audience open (what reduced motion shows; the server's own frame). */
  finalFrame(): void;
};

const REST: Frame = { beat: "rest", vt: -1 };
/** The clip's own events that say it has a frame for where it stands: its data arrived, a seek landed, it runs. */
const CLIP_EVENTS = ["loadeddata", "seeked", "playing"] as const;
/** The rows in the order the panel lists them. */
const ROWS = [...LEFT, ...STAYED];
const f1 = (n: number) => n.toFixed(1);

function q<E extends Element = HTMLElement>(sel: string, r: ParentNode): E {
  const n = r.querySelector<E>(sel);
  if (!n) throw new Error(`hero film: ${sel} is missing`);
  return n;
}
const qa = <E extends Element = HTMLElement>(sel: string, r: ParentNode) => [...r.querySelectorAll<E>(sel)];
/** New words in a node that holds only words: its text node is changed, not replaced. */
const text = (node: Element, v: string) => {
  const t = node.firstChild;
  if (t && t.nodeType === 3 && !t.nextSibling) t.nodeValue = v;
  else node.textContent = v;
};

/** The parts of the screen the clock moves. */
function grab(B: HTMLElement) {
  return {
    B,
    pic: q(".vf-tile > .vf-pic", B),
    n: q(".vf-n", B),
    w: q(".vf-w", B),
    ph: q<SVGElement>(".hf-ph", B),
    dt: q<SVGElement>(".vf-dt", B),
    chip: q(".hf-chip", B),
    wedge: qa<SVGElement>(".hf-ring [data-g]", B),
    rv: q<SVGElement>(".hf-rv", B),
    rlb: q<SVGElement>(".hf-rlb", B),
    rows: qa(".hf-rows li", B).map((li) => ({ li, em: q("em", li) })),
    /* the second list's heading: "Stayed" at rest, "Watching" while the video plays */
    head: q(".hf-rows h4 ~ h4", B),
  };
}

/** The film when the window's markup is not there: nothing to move. */
const NOOP: Film = { play() {}, pause() {}, destroy() {}, finalFrame() {} };

export function createFilm(root: HTMLElement, opts: { reduced: boolean }): Film {
  const stage = root;
  const page = stage.querySelector<HTMLElement>(".hf-main");
  if (!page) return NOOP;
  const still = opts.reduced;

  const el = grab(page);
  /* one value per name: the DOM is touched only when a state changes */
  const cur: Record<string, string | number | boolean> = {};
  /* the clip, in the tile, over the tile's picture (none with reduced motion) */
  let video: HTMLVideoElement | null = null;
  /* the clip stands where the film last sent it: that seek has landed and it has a frame there */
  let fresh = false;
  /* the clip is in view (its opacity); otherwise the tile shows its picture, which is always painted under the clip */
  let shown = false;
  /* the film's clock in seconds: 0 is the start of the rest */
  let f = 0;
  let running = false;
  let held = false;
  let destroyed = false;
  let raf = 0;
  let last: number | null = null;
  /* the browser refused to play the clip */
  let refused = false;

  const put = <V extends string | number | boolean>(k: string, v: V, fn: (v: V) => void) => {
    if (cur[k] !== v) {
      cur[k] = v;
      fn(v);
    }
  };

  /* the ring and the rows at vt seconds into the video (-1: at rest): they change when the playhead enters a scene */
  const audience = (vt: number) => {
    put("au", vt < 0 ? -1 : sceneEnd(vt), () => {
      el.wedge.forEach((p) => p.setAttribute("data-st", lookOf(GROUPS[Number(p.getAttribute("data-g"))]!, vt)));
      const c = centreAt(vt);
      text(el.rv, String(c.pct));
      text(el.rlb, c.label);
      el.rows.forEach(({ li, em }, i) => {
        const g = ROWS[i]!;
        li.className = lookOf(g, vt);
        text(em, wordOf(g, vt));
      });
      text(el.head, stayedWord(vt));
    });
  };

  /* the screen at one moment */
  const paint = (fr: Frame) => {
    const { vt } = fr;
    const play = vt >= 0;
    put("play", play, (v) => el.B.classList.toggle("hf-play", v));
    /* the count: at rest the viewers who watched to the end; while the video plays, the line's value at the playhead */
    put("n", countAt(vt), (v) => text(el.n, fmt(v)));
    put("w", countWords(vt), (v) => text(el.w, v));
    /* the playhead: a line at its time; the dot and the readout at the end of the scene under it (curve.tsx) */
    if (play) put("px", f1((vt / CLIP) * PLOT.w), (v) => (el.ph.style.transform = `translateX(${v}px)`));
    put("se", play ? sceneEnd(vt) : -1, (s) => {
      const end = s < 0 ? CLIP : s;
      const x = (end / CLIP) * PLOT.w;
      const v = CURVE[end] ?? 0;
      el.dt.setAttribute("cx", f1(x));
      el.dt.setAttribute("cy", f1(lineY(v * 100, PLOT.h)));
      text(el.chip, s < 0 ? "" : `${Math.round(v * 100)}% · ${tcode(end)}`);
      el.chip.style.transform = `translateX(${f1(Math.max(34, Math.min(PLOT.w - 34, x)))}px) translateX(-50%)`;
    });
    /* the panel under the switch: Audience, its ring and rows moving with the video */
    audience(vt);
    put("fx", fr.beat, (v) => (stage.dataset.fx = v));
  };

  const seek = (v: HTMLVideoElement, s: number) => {
    try {
      v.currentTime = s;
    } catch {
      /* not seekable yet: it plays from where it is */
    }
  };
  /* The tile is never empty. Its picture (the server's own: the still the page shows before any script) is always
     painted and nothing hides it. The clip lies over it and is shown, by its opacity and nothing else, only while the
     video plays and the clip is known to be running from the right place; hidden, seeking or without a frame it paints
     nothing and the picture shows. At rest the tile is the picture, as it is before the film starts. The clip's source
     is set once; it is only ever sought with currentTime, never loaded again. */
  const show = (on: boolean) => {
    shown = on;
    if (video) video.style.opacity = on ? "1" : "0";
  };
  /* a seek across a cut (the stop; a play that starts away from where the clip stands): the clip goes out at once and
     is not shown again before the seek has landed, so no frame from somewhere else is ever seen */
  const order = (v: HTMLVideoElement, s: number) => {
    fresh = false;
    show(false);
    seek(v, s);
  };
  /* the clip says a seek is done or its data is there: it has the frame for where it stands */
  const landed = () => {
    const v = video;
    if (!destroyed && v && !v.seeking && v.readyState >= 2) fresh = true;
  };
  /* the clip: in step with the playhead while the video plays, back on its first frame at rest (player.tsx). A pause
     of the film keeps its place. */
  const clip = (vt: number) => {
    const v = video;
    if (!v) return;
    if (vt < 0) {
      if (!v.paused) v.pause();
      /* the stop: out at once (the tile is its picture again) and, out of sight, back to 0:00 for the next play */
      put("vm", 0, () => order(v, 0));
      return;
    }
    if (!running) {
      if (!v.paused) v.pause();
      return;
    }
    const over = Number.isFinite(v.duration) && vt > v.duration;
    if (cur.vm !== 1) {
      /* the play starts. The clip has stood on 0:00 since the stop, so it just plays: no seek here. Only a play that
         starts somewhere else is sought, out of sight. */
      cur.vm = 1;
      if (!over && !v.seeking && Math.abs(v.currentTime - vt) > 0.3) order(v, vt);
    } else if (!over && !v.seeking && Math.abs(v.currentTime - vt) > 0.3) {
      /* drifted while playing: back into step, in view (the frame it holds stays until the new one is there) */
      seek(v, vt);
    }
    /* in view once it runs: its seek landed, it has a frame, and it has moved on from where this play began */
    if (!shown && fresh && !v.paused && !v.seeking && v.readyState >= 2 && v.currentTime > 0) show(true);
    /* a browser that refuses to play (a device saving power) is not asked again every frame: the tile then holds the
       clip's first frame while the rest of the screen moves. A play cut short by the film's own pause is not a refusal. */
    if (v.paused && !over && !refused) {
      void v.play().catch((e: unknown) => {
        if ((e as { name?: string } | null)?.name === "NotAllowedError") refused = true;
      });
    }
  };

  const step = () => {
    const fr = held ? REST : frameAt(f);
    paint(fr);
    clip(fr.vt);
  };

  const frame = (now: number) => {
    raf = 0;
    if (!running) return;
    let dt = last == null ? 0 : now - last;
    last = now;
    if (dt > 250) dt = 0; /* asleep: the film waits */
    f += dt / 1000;
    /* the loop comes round to the rest */
    if (f >= FILM.total) f -= FILM.total;
    step();
    /* data-t: the film's clock, in quarter seconds */
    put("clock", (Math.floor(f * 4) / 4).toFixed(2), (v) => (stage.dataset.t = v));
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = null;
    /* the clip holds where it is; clip() goes on from there */
    if (video && !video.paused) video.pause();
  };

  /* the count the film is driving (the browser checks read it) */
  el.n.setAttribute("data-film-count", "");
  if (!still) {
    const v = document.createElement("video");
    v.muted = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.preload = "auto";
    v.poster = EXAMPLE_CLIP_FIRST;
    v.style.opacity = "0";
    for (const name of CLIP_EVENTS) v.addEventListener(name, landed);
    v.src = EXAMPLE_CLIP;
    video = v;
    /* over the tile's picture, which stays painted under it; under the shade and the control */
    el.pic.after(v);
  }
  stage.dataset.total = FILM.total.toFixed(2);
  step();

  return {
    play() {
      if (destroyed || still || running) return;
      held = false;
      refused = false;
      running = true;
      raf = requestAnimationFrame(frame);
    },
    pause() {
      if (!destroyed) stop();
    },
    finalFrame() {
      if (destroyed) return;
      stop();
      held = true;
      step();
    },
    destroy() {
      if (destroyed) return;
      stop();
      destroyed = true;
      /* back to the server's frame */
      paint(REST);
      el.n.removeAttribute("data-film-count");
      if (video) {
        for (const name of CLIP_EVENTS) video.removeEventListener(name, landed);
        video.remove();
      }
      video = null;
      delete stage.dataset.fx;
      delete stage.dataset.t;
      delete stage.dataset.total;
    },
  };
}
