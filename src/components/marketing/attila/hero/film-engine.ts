/**
 * The hero film's player. The window and its whole screen are the server's markup (hero.tsx writes film-markup.ts's
 * strings), finished and at rest; this builds nothing and never rewrites a tree. It moves that screen the way the app's
 * result page moves while its video plays, from one clock on requestAnimationFrame (film-script.ts `frameAt`):
 * the playhead along the line and the readout over it, the count under the video, the ring's groups and their rows, the
 * Brain tab's signals. Every write is a text node, an attribute or a transform, made only when its value changes, and
 * every state is a function of the clock: a pause, a resize or the final frame shows exactly that moment.
 *
 * Two layouts stand in the markup, the app's wide window and its phone screen; the stylesheet shows one (from 960 px the
 * wide one) and scales it to the stage. The engine drives the one that shows, and puts the clip in its tile.
 */
import { EXAMPLE_CLIP, EXAMPLE_CLIP_FIRST } from "../sample";
import { centreAt, GROUPS, LEFT, level, lineY, lookOf, momentLine, restWord, SIG, STAYED, stayedWord, wordOf } from "./film-data";
import { c01, CLIP, countAt, countWords, CURVE, FILM, fmt, frameAt, INOUT, sceneEnd, tcode, type Frame, type Layout } from "./film-script";

export type Film = {
  play(): void;
  pause(): void;
  destroy(): void;
  /** The result at rest with Audience open (what reduced motion shows; the server's own frame). */
  finalFrame(): void;
};

/** From this window width the wide layout shows (hero.module.css holds the same number). */
const WIDE = 960;
const REST: Frame = { beat: "rest", vt: -1, brain: false };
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

/** The parts of one layout the clock moves. The phone's screen ends above the switch: its lists here are empty. */
function grab(B: HTMLElement) {
  const svg = q<SVGElement>(".vf-curve", B);
  return {
    B,
    PW: Number(svg.getAttribute("width")),
    PH: Number(svg.getAttribute("height")),
    pic: q(".vf-tile > .vf-pic", B),
    n: q(".vf-n", B),
    w: q(".vf-w", B),
    ph: q<SVGElement>(".hf-ph", B),
    dt: q<SVGElement>(".vf-dt", B),
    chip: q(".hf-chip", B),
    tabs: qa(".vf-tabs span", B),
    pn: qa(".hf-pn", B),
    lit: B.querySelector<HTMLElement>(".hf-bl"),
    bat: B.querySelector<HTMLElement>(".hf-bc"),
    mline: B.querySelector<HTMLElement>(".hf-sg > p"),
    sig: qa(".hf-sr", B).map((r) => ({
      clip: q<SVGElement>(".hf-sc", r),
      mk: q<SVGElement>(".hf-mk", r),
      dot: q<SVGElement>(".hf-sd", r),
      word: q(".hf-sw", r),
      W: Number(q<SVGElement>("svg", r).getAttribute("width")),
    })),
    wedge: qa<SVGElement>(".hf-ring [data-g]", B),
    rv: B.querySelector<SVGElement>(".hf-rv"),
    rlb: B.querySelector<SVGElement>(".hf-rlb"),
    rows: qa(".hf-rows li", B).map((li) => ({ li, em: q("em", li) })),
    head: qa(".hf-rows h4", B)[1] ?? null,
  };
}
type Els = ReturnType<typeof grab>;

/** The film when the window's markup is not there: nothing to move. */
const NOOP: Film = { play() {}, pause() {}, destroy() {}, finalFrame() {} };

export function createFilm(root: HTMLElement, opts: { reduced: boolean }): Film {
  const stage = root;
  const lay: Record<Layout, HTMLElement | null> = {
    desk: stage.querySelector<HTMLElement>(".hf-main.hf-d"),
    phone: stage.querySelector<HTMLElement>(".hf-main.hf-p"),
  };
  if (!lay.desk || !lay.phone) return NOOP;
  const still = opts.reduced;

  let layout: Layout | null = null;
  let el: Els | null = null;
  /* one value per name: the DOM is touched only when a state changes */
  let cur: Record<string, string | number | boolean> = {};
  /* the clip, in the showing layout's tile, over the tile's picture (none with reduced motion) */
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

  /* Brain at vt seconds into the video (-1: at rest, the clip's end); the rows read on quarter seconds, as the app's do */
  const brain = (e: Els, vt: number) => {
    if (!e.lit) return;
    const on = vt >= 0;
    const tq = on ? Math.floor(vt * 4) / 4 : CLIP;
    /* the render at 0:07 comes up over the rest as that moment arrives */
    put("lit", (on ? INOUT(c01((vt - 4.6) / 2.4)) : 0).toFixed(3), (v) => (e.lit!.style.opacity = v));
    put("bat", on ? `At ${tcode(tq)}` : "", (v) => text(e.bat!, v));
    put("ml", momentLine(tq), (v) => text(e.mline!, v));
    put("sq", on ? tq : -1, () =>
      e.sig.forEach((r, k) => {
        const px = (tq / CLIP) * r.W;
        const lv = level(k, tq);
        r.clip.setAttribute("width", f1(px + 3));
        r.mk.style.opacity = on ? "1" : "0";
        r.mk.setAttribute("transform", `translate(${f1(px)} 0)`);
        r.dot.setAttribute("cx", f1(px));
        r.dot.setAttribute("cy", f1(SIG[k]![2] - lv / 2));
        text(r.word, restWord(lv));
      }),
    );
  };

  /* the ring and the rows at vt seconds into the video (-1: at rest): they change when the playhead enters a scene */
  const audience = (e: Els, vt: number) => {
    if (!e.rv) return;
    put("au", vt < 0 ? -1 : sceneEnd(vt), () => {
      e.wedge.forEach((p) => p.setAttribute("data-st", lookOf(GROUPS[Number(p.getAttribute("data-g"))]!, vt)));
      const c = centreAt(vt);
      text(e.rv!, String(c.pct));
      text(e.rlb!, c.label);
      e.rows.forEach(({ li, em }, i) => {
        const g = ROWS[i]!;
        li.className = lookOf(g, vt);
        text(em, wordOf(g, vt));
      });
      if (e.head) text(e.head, stayedWord(vt));
    });
  };

  /* the screen at one moment */
  const paint = (e: Els, fr: Frame) => {
    const { vt } = fr;
    const play = vt >= 0;
    put("play", play, (v) => e.B.classList.toggle("hf-play", v));
    /* the count: at rest the viewers who watched to the end; while the video plays, the line's value at the playhead */
    put("n", countAt(vt), (v) => text(e.n, fmt(v)));
    put("w", countWords(vt), (v) => text(e.w, v));
    /* the playhead: a line at its time; the dot and the readout at the end of the scene under it (curve.tsx) */
    if (play) put("px", f1((vt / CLIP) * e.PW), (v) => (e.ph.style.transform = `translateX(${v}px)`));
    put("se", play ? sceneEnd(vt) : -1, (s) => {
      const end = s < 0 ? CLIP : s;
      const x = (end / CLIP) * e.PW;
      const v = CURVE[end] ?? 0;
      e.dt.setAttribute("cx", f1(x));
      e.dt.setAttribute("cy", f1(lineY(v * 100, e.PH)));
      text(e.chip, s < 0 ? "" : `${Math.round(v * 100)}% · ${tcode(end)}`);
      e.chip.style.transform = `translateX(${f1(Math.max(34, Math.min(e.PW - 34, x)))}px) translateX(-50%)`;
    });
    /* the switch: Audience, and Brain for its beat. The chosen panel replaces the other at once, as in the app. */
    const tab = fr.brain ? 0 : 2;
    put("tab", tab, (v) => {
      e.tabs.forEach((nd, k) => nd.classList.toggle("on", k === v));
      e.pn.forEach((p) => p.classList.toggle("on", Number(p.dataset.k) === v));
    });
    /* a panel that is not shown stays at rest, so the one that comes in shows its moment at once */
    brain(e, tab === 0 ? vt : -1);
    audience(e, tab === 2 ? vt : -1);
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
         starts somewhere else (the window crossed 960 px mid-play) is sought, out of sight. */
      cur.vm = 1;
      if (!over && !v.seeking && Math.abs(v.currentTime - vt) > 0.3) order(v, vt);
    } else if (!over && !v.seeking && Math.abs(v.currentTime - vt) > 0.3) {
      /* drifted while playing: back into step, in view (the frame it holds stays until the new one is there) */
      seek(v, vt);
    }
    /* in view once it runs: its seek landed, it has a frame, and it has moved on from where this play began */
    if (!shown && fresh && !v.paused && !v.seeking && v.readyState >= 2 && v.currentTime > 0) show(true);
    /* a browser that refuses to play (a phone saving power) is not asked again every frame: the tile then holds the
       clip's first frame while the rest of the screen moves. A play cut short by the film's own pause is not a refusal. */
    if (v.paused && !over && !refused) {
      void v.play().catch((e: unknown) => {
        if ((e as { name?: string } | null)?.name === "NotAllowedError") refused = true;
      });
    }
  };

  const step = () => {
    const fr = held || !layout ? REST : frameAt(layout, f);
    paint(el!, fr);
    clip(fr.vt);
  };

  /* the layout that shows; true when it changed. The one left behind goes back to rest. */
  const bind = () => {
    const next: Layout = window.innerWidth >= WIDE ? "desk" : "phone";
    if (next === layout) return false;
    if (el) {
      paint(el, REST);
      el.n.removeAttribute("data-film-count");
    }
    layout = next;
    el = grab(lay[next]!);
    cur = {};
    /* the count the film is driving (the browser checks read it) */
    el.n.setAttribute("data-film-count", "");
    if (!still) {
      if (!video) {
        video = document.createElement("video");
        video.muted = true;
        video.setAttribute("muted", "");
        video.setAttribute("playsinline", "");
        video.preload = "auto";
        video.poster = EXAMPLE_CLIP_FIRST;
        video.style.opacity = "0";
        for (const name of CLIP_EVENTS) video.addEventListener(name, landed);
        video.src = EXAMPLE_CLIP;
      }
      /* over the tile's picture, which stays painted under it; under the shade and the control */
      el.pic.after(video);
    }
    const total = FILM[next].total;
    f %= total;
    stage.dataset.total = total.toFixed(2);
    return true;
  };

  const frame = (now: number) => {
    raf = 0;
    if (!running || !layout) return;
    let dt = last == null ? 0 : now - last;
    last = now;
    if (dt > 250) dt = 0; /* asleep: the film waits */
    f += dt / 1000;
    /* the loop comes round to the rest */
    const total = FILM[layout].total;
    if (f >= total) f -= total;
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

  /* the window's width crossing 960 px changes the layout; nothing else about a resize concerns the film (the window is
     scaled by the stylesheet) */
  const onResize = () => {
    if (!destroyed && bind()) step();
  };
  window.addEventListener("resize", onResize);

  bind();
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
      window.removeEventListener("resize", onResize);
      /* back to the server's frame */
      if (el) {
        paint(el, REST);
        el.n.removeAttribute("data-film-count");
      }
      if (video) {
        for (const name of CLIP_EVENTS) video.removeEventListener(name, landed);
        video.remove();
      }
      video = null;
      el = null;
      delete stage.dataset.fx;
      delete stage.dataset.t;
      delete stage.dataset.total;
    },
  };
}
