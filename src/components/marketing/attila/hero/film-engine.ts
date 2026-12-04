/**
 * The hero film's player: a faithful port of the prototype's fx block (landing-2026-11-24/v3/page.js 737–1146) onto the
 * window hero.tsx renders, on the d8 clock (d10/top page.js 575–918): the film opens on the result. The sidebar and Home
 * are the server's markup; this writes the later screens (the wait, the result with Brain and Audience, the chat;
 * film-markup.ts) into the window and moves all of them from one clock (film-script.ts: `liveAt`), on
 * requestAnimationFrame. Every state is a function of that clock: a pause, a resize or the final frame shows exactly
 * that moment. Only the app's own moves.
 *
 * The window is the app's, 1280 x 980 design px wide (from 960 px) or its phone layout 393 x 800, scaled as one piece to
 * the stage's width (hero.module.css does the same with container units; this sets it inline too).
 */
import {
  ASK,
  c01,
  CC,
  CLIP,
  CUE,
  CURVE,
  EASE_OUT,
  FILL0,
  FILLK,
  fmt,
  GLIDE,
  INOUT,
  landedAt,
  LAND,
  LEAD,
  liveAt,
  NAMED_END,
  NCOUNT,
  PAN0,
  PAN_S,
  sceneEnd,
  SETTLE,
  shownAt,
  T,
  tcode,
  TYPED,
} from "./film-script";
import { chatHtml, EV, gone, GROUPS, level, lineY, restWord, resultHtml, RING44, rowsHtml, SIG, VIS } from "./film-markup";

export type Film = {
  play(): void;
  pause(): void;
  destroy(): void;
  /** The result at rest with Audience open (what reduced motion shows). */
  finalFrame(): void;
  /** The count as the result reveals it (1,000, rolling to 460 as the result lands, held to the loop's end); called at
      once with the current value. Returns the unsubscribe. */
  onCount(cb: (n: number) => void): () => void;
};

const PHONE_H = 800;
const f1 = (n: number) => n.toFixed(1);

function q<E extends Element = HTMLElement>(sel: string, r: ParentNode): E {
  const n = r.querySelector<E>(sel);
  if (!n) throw new Error(`hero film: ${sel} is missing`);
  return n;
}
const qa = <E extends Element = HTMLElement>(sel: string, r: ParentNode) => [...r.querySelectorAll<E>(sel)];

/** The parts of the later screens the clock moves (page.js build()'s `el`). */
function grab(A: HTMLElement, B: HTMLElement, C: HTMLElement, d: boolean) {
  return {
    A,
    B,
    C,
    plot: (d ? [540, 104] : [333, 100]) as [number, number],
    typed: q(".fx-typed", A),
    cover: q(".fx-cover", A),
    fitB: q(".fx-fit", B),
    v: B.querySelector("video"),
    n: q(".vf-n", B),
    w: q(".vf-w", B),
    ck: q(".vf-ck", B),
    ln: q<SVGPathElement>(".vf-ln", B),
    co: qa<SVGElement>(".vf-co", B),
    fi: qa<SVGElement>(".vf-fi", B),
    dt: q<SVGCircleElement>(".vf-dt", B),
    sr: q(".vf-sr", B),
    rest: qa(".vf-r", B),
    wt: qa(".vf-sw img", B),
    sh: qa(".vf-sw .vf-sh", B),
    ph: q<SVGElement>(".hf-ph", B),
    chip: q(".hf-chip", B),
    tabs: qa(".vf-tabs span", B),
    pn: qa(".hf-pn", B),
    tt: B.querySelector<HTMLElement>(".vf-tt"),
    cap: B.querySelector<HTMLElement>('.hf-pn[data-k="0"] .hf-cap'),
    lit: q(".hf-bl", B),
    bat: q(".hf-bc", B),
    mline: q(".hf-sg > p", B),
    sig: qa(".hf-sr", B).map((r) => ({
      clip: q<SVGElement>(".hf-sc", r),
      mk: q<SVGElement>(".hf-mk", r),
      dot: q<SVGElement>(".hf-sd", r),
      word: q(".hf-sw", r),
      W: Number(q<SVGElement>("svg", r).getAttribute("width")),
    })),
    wedge: qa<SVGPathElement>(".hf-ring path[data-g]", B),
    rv: q<SVGElement>(".hf-rv", B),
    rlb: q<SVGElement>(".hf-rlb", B),
    rows: q(".hf-rows", B),
    ctyped: q(".hf-cty", C),
    ccover: q(".hf-ccv", C),
    tv: q(".hf-tv", C),
    th: q(".hf-th", C),
    its: qa(".hf-it", C),
    g: qa(".hf-g", C).map((g) => ({ g, a: q<SVGElement>(".hf-ga", g), s: Number(g.dataset.s) })),
  };
}
type Els = ReturnType<typeof grab>;

/** The film when the window's markup is not there: nothing to move. */
const NOOP: Film = { play() {}, pause() {}, destroy() {}, finalFrame() {}, onCount: () => () => {} };

export function createFilm(root: HTMLElement, opts: { reduced: boolean }): Film {
  const stage = root;
  const win = stage.querySelector<HTMLElement>(".hf-win");
  const main = win?.querySelector<HTMLElement>(".hf-main");
  const A = main?.querySelector<HTMLElement>(".fx-a");
  if (!win || !main || !A) return NOOP;
  const tilt = stage.closest<HTMLElement>(".hs-tilt");
  const still = opts.reduced;
  /* the server's first frame, put back by destroy() */
  const first = { win: win.className, home: A.dataset.st ?? "on" };

  let desk: boolean | null = null;
  let el: Els | null = null;
  /* one value per name: the DOM is touched only when a state changes */
  let cur: Record<string, string | number | boolean> = {};
  let sc = 1;
  let hw: number[] = [0];
  let cw: number[] = [0];
  let ih: number[] = [];
  let vh = 0;
  let panY = 0;
  let noPan = false;
  /* the film's clock in seconds (liveAt maps it onto T): it starts on the landing's first frame, held for LEAD */
  let f = -LEAD;
  let running = false;
  let held = false;
  let destroyed = false;
  let raf = 0;
  let rz = 0;
  let last: number | null = null;
  let count = 1000;
  const subs = new Set<(n: number) => void>();

  const put = <V extends string | number | boolean>(k: string, v: V, fn: (v: V) => void) => {
    if (cur[k] !== v) {
      cur[k] = v;
      fn(v);
    }
  };
  const flag = (key: string, node: Element, cls: string, on: boolean) => put(key, on, (v) => node.classList.toggle(cls, v));
  const op = (k: string, node: HTMLElement | SVGElement, v: number) => put(k, v.toFixed(3), (x) => (node.style.opacity = x));
  const emit = (n: number) => {
    if (n === count) return;
    count = n;
    subs.forEach((cb) => cb(n));
  };

  /* the later screens, for one layout */
  const build = (d: boolean) => {
    desk = d;
    cur = {};
    win.classList.toggle("hf-d", d);
    win.classList.toggle("hf-p", !d);
    el?.B.remove();
    el?.C.remove();
    const box = document.createElement("div");
    box.innerHTML = resultHtml(d, still) + chatHtml(d);
    const [B, C] = [box.children[0] as HTMLElement, box.children[1] as HTMLElement];
    main.append(B, C);
    el = grab(A, B, C, d);
    if (el.v) el.v.muted = true;
  };

  /* where things sit, read from the screen with the window's tilt taken off */
  const widthsOf = (node: HTMLElement, words: string) => {
    const tn = node.firstChild;
    const out = [0];
    if (!tn) return out;
    const r = document.createRange();
    const x0 = node.getBoundingClientRect().left;
    for (let n = 1; n <= words.length; n++) {
      r.setStart(tn, 0);
      r.setEnd(tn, n);
      out.push((r.getBoundingClientRect().right - x0) / sc);
    }
    return out;
  };
  /* the widths the last fit was made for: everything fit() measures follows the window's and the stage's width */
  let fitFor = "";
  const widths = () => `${window.innerWidth}:${stage.clientWidth}`;
  const fit = () => {
    fitFor = widths();
    const d = window.innerWidth >= 960;
    if (d !== desk) build(d);
    const e = el!;
    /* phone: the app's own screen, 393 x 800 design px, its content 16 in from every edge (.hf-p .hf-main) */
    const W = d ? 1280 : 393;
    const H = d ? 980 : PHONE_H;
    const MH = d ? 980 : PHONE_H - 32;
    sc = stage.clientWidth / W;
    win.style.width = `${W}px`;
    win.style.height = `${H}px`;
    win.style.transform = `scale(${sc.toFixed(5)})`;
    Object.assign(e.fitB.style, { width: `${d ? 980 : 361}px`, left: `${d ? 26 : 0}px`, top: `${d ? 100 : 0}px` });
    const tw = tilt ? tilt.style.transform : "";
    if (tilt) tilt.style.transform = "none";
    hw = widthsOf(e.typed, TYPED);
    cw = widthsOf(e.ctyped, ASK);
    if (tilt) tilt.style.transform = tw;
    e.its.forEach((n) => n.classList.add("hf-on"));
    ih = e.its.map((n) => n.offsetHeight + parseFloat(n.style.marginTop || "0"));
    vh = e.tv.clientHeight;
    /* the phone's view comes to rest with the Brain panel's caption 10 above the room's bottom, the switch still in view */
    panY = !d && e.tt && e.cap ? Math.max(0, Math.min(e.tt.offsetTop - 14, e.cap.offsetTop + e.cap.offsetHeight - (MH - 10))) : 0;
    /* everything is written again, except the clip: a refit (the fonts arriving) does not send it back to 0:00 */
    cur = cur.vm === undefined ? {} : { vm: cur.vm };
  };

  /* typing is a cover that steps off the words, one letter's width at a time; its left edge is the caret */
  const caret = (cover: HTMLElement, ws: number[]) => (n: number) =>
    (cover.style.transform = `translateX(${((ws[n] ?? 0) + (n ? 0.5 : 0)).toFixed(2)}px)`);

  /* Home at ta seconds into it (-1: not on) */
  const home = (ta: number) => {
    const n = Math.max(0, Math.min(TYPED.length, Math.floor((ta - CUE.type) / CUE.key)));
    flag("a-lit", A, "fx-lit", ta >= CUE.lit);
    flag("a-picked", A, "fx-picked", ta >= CUE.pick);
    flag("a-ready", A, "fx-ready", ta >= CUE.ready);
    flag("a-press", A, "fx-press", ta >= CUE.press && ta < CUE.sent);
    flag("a-sent", A, "fx-sent", ta >= CUE.sent);
    flag("a-idle", A, "fx-idle", ta >= CUE.pick && ta < CUE.sent && (n === 0 || n === TYPED.length));
    put("n", n, caret(el!.cover, hw));
  };

  /* the ring and the rows at vt seconds into the video (-1: at rest) */
  const audienceAt = (vt: number) => {
    const e = el!;
    const key = vt < 0 ? "rest" : String(Math.min(4, [2, 3, 7, 12].filter((b) => vt >= b).length));
    put("au", key, () => {
      e.wedge.forEach((p) => {
        const g = GROUPS[Number(p.dataset.g)]!;
        const out = gone(g, vt);
        const coral = out && g.left === NAMED_END;
        p.style.fill = coral ? "var(--fx-below)" : "var(--fx-ink)";
        p.style.opacity = String(out ? (coral ? 0.42 : 0.13) : 1);
      });
      const end = vt < 0 ? CLIP : sceneEnd(vt);
      e.rv.textContent = String(Math.round((CURVE[end] ?? 0) * 100));
      e.rlb.textContent = vt < 0 ? "stayed" : "watching · " + tcode(end);
      e.rows.innerHTML = rowsHtml(vt);
    });
  };

  /* Brain at vt seconds into the video (-1: at rest, the clip's end); the rows read on quarter seconds, as the app's do */
  const brainAt = (vt: number) => {
    const e = el!;
    const on = vt >= 0;
    const tq = on ? Math.floor(vt * 4) / 4 : CLIP;
    op("lit", e.lit, on ? INOUT(c01((vt - 4.6) / 2.4)) : 0);
    put("bat", on ? "At " + tcode(tq) : "", (v) => (e.bat.textContent = v));
    put("ml", tq, (v) => (e.mline.textContent = `At ${tcode(v)} · the dashed line is at rest`));
    put("sq", on ? tq : -1, () =>
      e.sig.forEach((r, k) => {
        const px = (tq / CLIP) * r.W;
        const lv = level(k, tq);
        r.clip.setAttribute("width", f1(px + 3));
        r.mk.style.opacity = on ? "1" : "0";
        r.mk.setAttribute("transform", `translate(${f1(px)} 0)`);
        r.dot.setAttribute("cx", f1(px));
        r.dot.setAttribute("cy", f1(SIG[k]![2] - lv / 2));
        r.word.textContent = restWord(lv);
      }),
    );
  };

  /* B (the result) at tt on T; returns the beat: b wait, c landed, p playing, br Brain, au Audience */
  const result = (tt: number) => {
    const e = el!;
    const ms = (tt - T.L0) * 1000;
    const land = ms >= 0;
    const w = tt - T.TA - T.GAP;
    const vt = tt >= T.P0 && tt < T.ST ? tt - T.P0 : -1;
    const play = vt >= 0;
    const after = tt >= T.ST;
    const [PW, PH] = e.plot;
    flag("b-land", e.B, "vf-land", land);
    flag("b-play", e.B, "hf-play", play);
    /* the clip keeps running while the result lands: no still frame or play mark over it */
    flag("b-run", e.B, "hf-run", !still && land && tt < T.P0);
    /* the wait: the clock, the strip's tiles filling */
    if (!land) {
      put("ck", tcode(Math.max(0, w)), (v) => (e.ck.textContent = v));
      e.wt.forEach((m, k) => {
        const s = w - (FILL0 + k * FILLK);
        const p = c01(s / 0.7);
        const on = s >= 0;
        const o = p >= 0.7 ? 1 : SETTLE(p / 0.7);
        const scl = 1.15 - 0.15 * SETTLE(p);
        put("wt" + k, on ? `${o.toFixed(3)} ${scl.toFixed(4)}` : "off", () => {
          m.style.opacity = on ? o.toFixed(3) : "0";
          m.style.transform = on ? `scale(${scl.toFixed(4)})` : "";
        });
        put("sh" + k, on, (v) => e.sh[k]!.classList.toggle("off", v));
      });
    }
    /* the count: the landing's roll; while playing the line's value at the playhead; at the stop it settles on the end */
    put("nn", shownAt(tt * 1000), (v) => (e.n.textContent = fmt(v)));
    put("nw", play ? "still watching" : "watched to the end", (v) => (e.w.textContent = "of 1,000 " + v));
    /* the landing: the line draws, its coral, fill, ticks and dot follow, the strip and the rest fade in */
    put("dr", land ? (1 - LAND.draw(ms)).toFixed(4) : "1", (v) => (e.ln.style.strokeDashoffset = v));
    e.co.forEach((nd, k) => op("co" + k, nd, land ? LAND.coral(ms) : 0));
    e.fi.forEach((nd, k) => op("fi" + k, nd, land ? LAND.fill(ms) : 0));
    op("dt", e.dt, land ? LAND.dot(ms) : 0);
    op("sr", e.sr, land ? LAND.strip(ms) : 0);
    e.rest.forEach((nd, k) => op("r" + k, nd, land ? LAND.rest(ms) : 0));
    /* the playhead: a line at its time; the dot and the chip at the end of the scene under it (curve.tsx) */
    if (play) put("px", f1((vt / CLIP) * PW), (v) => e.ph.setAttribute("transform", `translate(${v} 0)`));
    put("se", play ? sceneEnd(vt) : -1, (s) => {
      const end = s < 0 ? CLIP : s;
      const x = (end / CLIP) * PW;
      const v = CURVE[end] ?? 0;
      e.dt.setAttribute("cx", f1(x));
      e.dt.setAttribute("cy", f1(lineY(v * 100, PH)));
      e.chip.textContent = `${Math.round(v * 100)}% · ${tcode(end)}`;
      e.chip.style.left = f1(Math.max(34, Math.min(PW - 34, x))) + "px";
    });
    /* Brain while the video runs from 3.6 s (on a phone once the view is down at the switch); Audience before and after */
    const tab = tt >= (desk ? T.BR : PAN0 + PAN_S + 0.2) && tt < T.ST ? 0 : 2;
    put("tab", tab, (v) => {
      e.tabs.forEach((nd, k) => nd.classList.toggle("on", k === v));
      e.pn.forEach((p) => p.classList.toggle("on", Number(p.dataset.k) === v));
    });
    /* a panel that is not shown stays at rest, so the one that comes in shows its moment at once */
    brainAt(tab === 0 ? vt : -1);
    audienceAt(play && tab === 2 ? vt : -1);
    /* the phone's view pans down to the switch and the panel once Brain is chosen */
    if (!desk) {
      const p = noPan || tt < PAN0 ? 0 : INOUT(c01((tt - PAN0) / PAN_S));
      put("pan", f1(p * panY), (v) => (e.fitB.style.transform = `translateY(${-v}px)`));
    }
    return !land ? "b" : play ? (tab === 0 ? "br" : "p") : after ? "au" : "c";
  };

  /* C (the chat) at tc seconds into it (-1: not on); the thread grows upward from the composer once it is full */
  const thH = (at: number) => VIS.reduce((h, [a, b], i) => h + (at >= a && at < b ? ih[i] ?? 0 : 0), 0) + 8;
  const thY = (tc: number) => {
    const tgt = (at: number) => Math.min(0, vh - thH(at));
    let y = tgt(-1);
    for (const ev of EV) {
      if (tc < ev) break;
      y += (tgt(ev) - y) * EASE_OUT(c01((tc - ev) / GLIDE));
    }
    return y;
  };
  const chat = (tc: number) => {
    const e = el!;
    const on = tc >= 0;
    const n = on ? Math.max(0, Math.min(ASK.length, Math.floor((tc - CC.type) / CC.key))) : 0;
    flag("c-typing", e.C, "hf-typing", on && tc >= CC.type && tc < CC.sent);
    flag("c-ready", e.C, "hf-ready", on && tc >= CC.ready && tc < CC.sent);
    flag("c-press", e.C, "hf-press", on && tc >= CC.press && tc < CC.sent);
    flag("c-idle", e.C, "hf-idle", on && tc >= CC.type && tc < CC.sent && (n === 0 || n === ASK.length));
    put("cn", n, caret(e.ccover, cw));
    e.its.forEach((it, i) => {
      const [a, b] = VIS[i]!;
      put("it" + i, on ? tc >= a && tc < b : a < 0, (v) => it.classList.toggle("hf-on", v));
    });
    put("thy", f1(thY(on ? tc : -1)), (v) => (e.th.style.transform = `translateY(${v}px)`));
    e.g.forEach(({ g, a, s }, k) => {
      const p = on ? c01((tc - CC.score - k * CC.scoreK) / 0.9) : 0;
      put("g" + k, p.toFixed(3), () => {
        a.setAttribute("stroke-dasharray", `${((RING44.A * s) / 100) * SETTLE(p)} ${RING44.C}`);
        a.style.opacity = p > 0 ? "1" : "0";
        g.classList.toggle("hf-done", p > 0);
      });
    });
  };

  const seek = (v: HTMLVideoElement, s: number) => {
    try {
      v.currentTime = s;
    } catch {
      /* not seekable yet: it plays from where it is */
    }
  };
  /* the clip: from its start through the wait and the landing, then from 0:00 again in step with the playhead while the
     video plays. A pause keeps its place. */
  const video = (tt: number, on: boolean) => {
    const v = el?.v;
    if (!v) return;
    const vt = tt - T.P0;
    const pre = on && tt < T.P0;
    const play = on && tt >= T.P0 && tt < T.ST;
    if (!(pre || play)) {
      cur.vm = 0;
      if (!v.paused) v.pause();
      return;
    }
    if (!running) {
      if (!v.paused) v.pause();
      return;
    }
    if (play) {
      if (cur.vm !== 2 || Math.abs(v.currentTime - vt) > 0.3) {
        cur.vm = 2;
        seek(v, vt);
      }
    } else if (cur.vm !== 1) {
      cur.vm = 1;
      seek(v, 0);
    }
    if (v.paused) void v.play().catch(() => {});
  };

  /* the whole window at tt on T (the app's timeline, Home at 0) */
  const step = (tt: number) => {
    const e = el!;
    const s0 = tt < T.TA ? 0 : tt < T.C0 ? 1 : 2;
    const lt = tt - [0, T.TA, T.C0][s0]!;
    const prev = (s0 + 2) % 3;
    const st = [0, 1, 2].map((k) => (k === s0 ? (lt >= T.GAP ? "on" : "pre") : k === prev && lt < T.GONE ? "out" : "pre"));
    [e.A, e.B, e.C].forEach((nd, k) => put("st" + k, st[k]!, (v) => (nd.dataset.st = v)));
    flag("w-home", win, "hf-home", s0 === 0);
    flag("w-new", win, "hf-new", tt >= CUE.sent);
    home(s0 === 0 ? (st[0] === "on" ? lt : -1) : s0 === 1 && st[0] === "out" ? T.TA : -1);
    const beat = result(s0 === 1 ? tt : s0 === 2 ? T.C0 - 1e-3 : 0);
    chat(s0 === 2 ? lt : s0 === 0 && st[2] === "out" ? T.TOTAL - T.C0 : -1);
    put("fx", s0 === 0 ? "a" : s0 === 2 ? "ch" : beat, (v) => (stage.dataset.fx = v));
    video(tt, s0 === 1 && st[1] === "on");
    emit(landedAt(tt * 1000));
  };
  /* no motion: the result at rest with Audience open (on a phone the first card, the sentence and the switch) */
  const rest = () => {
    noPan = true;
    step(T.ST + 1.5);
    noPan = false;
    put("fx", "c", (v) => (stage.dataset.fx = v));
    emit(NCOUNT);
  };
  const paint = () => (held ? rest() : step(liveAt(f)));

  const frame = (now: number) => {
    raf = 0;
    if (!running) return;
    let dt = last == null ? 0 : now - last;
    last = now;
    if (dt > 250) dt = 0; /* asleep: the film waits */
    f += dt / 1000;
    /* the loop comes round to the landing; the hold was the first load's only */
    if (f >= T.TOTAL) f -= T.TOTAL;
    step(liveAt(f));
    /* data-t: the film's clock counted from its first frame, the hold (f + LEAD), in quarter seconds */
    put("clock", (Math.floor((f + LEAD) * 4) / 4).toFixed(2), (v) => (stage.dataset.t = v));
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = null;
    /* the clip holds where it is; video() goes on from there */
    const v = el?.v;
    if (v && !v.paused) v.pause();
  };

  const refit = () => {
    if (destroyed) return;
    if (rz) cancelAnimationFrame(rz);
    rz = requestAnimationFrame(() => {
      rz = 0;
      fit();
      paint();
    });
  };
  /* iOS shows and hides its URL bar with a resize of the height alone: no refit (≈80 Range reads) for that */
  const onResize = () => {
    if (widths() !== fitFor) refit();
  };
  window.addEventListener("resize", onResize);
  /* the fonts arriving change the words' widths, not the window's: always refit */
  void document.fonts?.ready.then(refit);

  stage.dataset.total = T.TOTAL.toFixed(2);
  fit();
  step(liveAt(f));

  return {
    play() {
      if (destroyed || still || running) return;
      held = false;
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
      rest();
    },
    onCount(cb) {
      subs.add(cb);
      cb(count);
      return () => subs.delete(cb);
    },
    destroy() {
      if (destroyed) return;
      stop();
      destroyed = true;
      if (rz) cancelAnimationFrame(rz);
      window.removeEventListener("resize", onResize);
      subs.clear();
      /* back to the server's first frame */
      el?.B.remove();
      el?.C.remove();
      el = null;
      A.dataset.st = first.home;
      A.classList.remove("fx-lit", "fx-picked", "fx-ready", "fx-press", "fx-sent", "fx-idle");
      q(".fx-cover", A).style.transform = "";
      win.className = first.win;
      win.style.width = win.style.height = win.style.transform = "";
      delete stage.dataset.fx;
      delete stage.dataset.t;
      delete stage.dataset.total;
    },
  };
}
