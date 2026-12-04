/**
 * The audience around the window (the prototype's page.js 1058–1108, 2026-12-03 round 3; the owner: "add some dots in
 * the background ... as texturing"). The page's dot grid (24 px, a dot at 12, 12 of every square, measured from the
 * landing's root) is the ground; around the window the same grid points are drawn a little stronger on a canvas behind
 * it, fading out with distance from the window, cream where the ink band runs under it. When the film's count drops
 * (1,000 → 460 as the result lands) a matching share of them (54%) turns coral for a moment, then fades to nothing, the
 * way viewers leave in the app; when the loop starts again (the count goes back up) they come back quietly. With reduced
 * motion the dots sit at rest and none turn coral. Nothing is ever drawn over the window's rectangle.
 */
import { c01, EASE_OUT, NCOUNT } from "./film-script";

const INK = "25, 25, 24";
const CREAM = "236, 231, 222";
const CORAL = "255, 99, 99";
/** the share of the 1,000 who leave (0.54) */
const GONE = 1 - NCOUNT / 1000;
/** a coral flash: 0.25 s up, then 1.05 s fading out */
const FLASH = 1.3;
/** coming back at the loop's start */
const BACK = 1.6;

type Dot = { x: number; y: number; f: number; ink: boolean; r: number; thr: number; tau: number };

export function createAudienceDots(
  canvas: HTMLCanvasElement,
  win: HTMLElement,
  film: { onCount(cb: (n: number) => void): () => void },
  opts: { reduced: boolean },
): { destroy(): void } {
  const g = canvas.getContext("2d");
  const hero = canvas.parentElement;
  if (!g || !hero) return { destroy() {} };
  const tilt = win.closest<HTMLElement>(".hs-tilt");
  const hs = tilt?.parentElement ?? win.parentElement;
  /* the page's grid starts at the landing's root (landing.module.css .root) */
  const origin = canvas.closest<HTMLElement>("[data-landing]") ?? document.documentElement;
  const calm = opts.reduced;

  let dots: Dot[] = [];
  let W = 0;
  let H = 0;
  let dpr = 1;
  let lastN: number | null = null;
  let backAt = -Infinity;
  let raf = 0;
  let destroyed = false;
  /* a seeded shuffle: the same viewers leave every loop */
  const rnd = ((n: number) => () => (n = (n * 16807) % 2147483647) / 2147483647)(20251203);
  const now = () => performance.now() / 1000;

  /* the dots whose turn the count's share gone has reached leave at `at` (-Infinity: long gone, no flash) */
  const leave = (n: number, at: number) => {
    const share = 1 - n / 1000;
    for (const d of dots) if (d.tau === Infinity && share >= d.thr) d.tau = at;
  };

  const layout = () => {
    const hr = hero.getBoundingClientRect();
    const or = origin.getBoundingClientRect();
    const was = tilt ? tilt.style.transform : "";
    if (tilt) tilt.style.transform = "none";
    const w = win.getBoundingClientRect();
    if (tilt) tilt.style.transform = was;
    const L = w.left - hr.left;
    const R = w.right - hr.left;
    const T = w.top - hr.top;
    const B = w.bottom - hr.top;
    const inkFrom = hs ? hs.getBoundingClientRect().top - hr.top + hs.offsetHeight / 2 : Infinity;
    W = hero.clientWidth;
    H = Math.round(B + 200);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const x0 = (((12 - (hr.left - or.left)) % 24) + 24) % 24;
    const y0 = (((12 - (hr.top - or.top)) % 24) + 24) % 24;
    /* a dot that already left (or is leaving) keeps its moment across a relayout */
    const prev = new Map(dots.map((d) => [`${d.x},${d.y}`, d.tau]));
    dots = [];
    for (let y = y0; y < H; y += 24)
      for (let x = x0; x < W; x += 24) {
        if (x > L - 1 && x < R + 1 && y > T - 1 && y < B + 1) continue; /* under the window: never drawn */
        const ox = Math.max(0, L - x, x - R);
        const oy = Math.max(0, T - y, y - B);
        const reach = Math.hypot(ox / 230, oy / (y < T ? 130 : 150));
        const f = Math.pow(Math.max(0, 1 - reach), 1.4);
        if (f < 0.04) continue;
        dots.push({ x, y, f, ink: y > inkFrom, r: rnd(), thr: Infinity, tau: Infinity });
      }
    /* the first 54% in the shuffled order leave, each once the count's share gone reaches its turn */
    const order = dots.map((d, i) => [d.r, i] as const).sort((p, q) => p[0] - q[0]);
    const n = Math.round(dots.length * GONE);
    order.forEach(([, i], k) => {
      const d = dots[i]!;
      d.thr = k < n ? (k + 0.5) / dots.length : Infinity;
      d.tau = prev.get(`${d.x},${d.y}`) ?? Infinity;
    });
    /* new dots take the count as it stands, without a flash */
    if (lastN != null) leave(lastN, -Infinity);
    canvas.dataset.dots = String(dots.length);
    canvas.dataset.leave = String(n);
  };

  const draw = (s: number) => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const back = EASE_OUT(c01((s - backAt) / BACK));
    let gone = 0;
    let coral = 0;
    for (const d of dots) {
      let a = d.f * (d.ink ? 0.2 : 0.26);
      let col = d.ink ? CREAM : INK;
      let rad = 1.1;
      if (!calm && s >= d.tau) {
        const u = s - d.tau;
        gone++;
        if (u < 0.25) {
          col = CORAL;
          a = 0.3 + 0.3 * (u / 0.25);
          rad = 1.3;
          coral++;
        } else if (u < FLASH) {
          col = CORAL;
          a = 0.6 * (1 - EASE_OUT((u - 0.25) / 1.05));
          rad = 1.3 - 0.2 * ((u - 0.25) / 1.05);
          coral++;
        } else a = 0;
      } else if (!calm && d.thr !== Infinity) a *= back; /* the loop starts again: they come back */
      if (a < 0.01) continue;
      g.fillStyle = `rgba(${col}, ${a.toFixed(3)})`;
      g.beginPath();
      g.arc(d.x, d.y, rad, 0, 6.2832);
      g.fill();
    }
    canvas.dataset.gone = String(gone);
    canvas.dataset.coral = String(coral);
    return !calm && (back < 1 || coral > 0);
  };

  /* drawn on a frame while anything moves (a flash, the way back), then idle */
  const tick = () => {
    raf = 0;
    if (destroyed) return;
    if (draw(now())) raf = requestAnimationFrame(tick);
  };
  const ask = () => {
    if (!raf && !destroyed) raf = requestAnimationFrame(tick);
  };

  /* the film's count: a drop sends the matching share away, a rise is the loop starting again (they come back). The
     first count is where the film stands: the viewers already gone are gone without a flash. */
  const onCount = (n: number) => {
    const s = now();
    if (lastN == null) {
      backAt = n < 1000 ? -Infinity : s;
      leave(n, -Infinity);
    } else if (n > lastN) {
      backAt = s;
      for (const d of dots) d.tau = Infinity;
    }
    leave(n, s);
    lastN = n;
    ask();
  };

  layout();
  const off = calm ? () => {} : film.onCount(onCount);
  ask();
  const relayout = () => {
    if (destroyed) return;
    layout();
    ask();
  };
  const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(relayout);
  ro?.observe(hero);
  void document.fonts?.ready.then(relayout);

  return {
    destroy() {
      destroyed = true;
      off();
      ro?.disconnect();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
