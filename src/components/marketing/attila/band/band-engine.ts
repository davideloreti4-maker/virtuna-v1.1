/**
 * The band's player (a port of the prototype's createBand, landing-2026-11-24/d10/top/page.js 956–1146), made on the
 * comparison's server markup (band.tsx), which is the final frame. Made, it shows the start; `play()` runs its clock
 * once to the end (BAND.end), `pause()` holds it where it is. Every part is a function of the clock (`render`), so a
 * pause holds exactly that moment. `finalFrame()` jumps to the end (reduced motion); `destroy()` puts the server markup
 * back and leaves nothing scheduled. The parts are found by their plain class names (`bd-*`).
 */
import { c01, EASE_OUT, LAND } from "../hero/film-script";
import { rafClock } from "../platform/panel-kit";
import { WORDS } from "../words";
import { BAND, BEST, COUNT_FOR, DIM, HOURS, IN, LINE_BOX, RING_FOR, STEP, TURNS } from "./band-script";

export type Band = { play(): void; pause(): void; finalFrame(): void; destroy(): void };

const NOOP: Band = { play() {}, pause() {}, finalFrame() {}, destroy() {} };

/** `onEnd`: the band has played to its end (not called by `finalFrame`). */
export function createBand(root: HTMLElement, { onEnd }: { onEnd?: () => void } = {}): Band {
  const old = root.querySelector<HTMLElement>(".bd-old");
  const nu = root.querySelector<HTMLElement>(".bd-new");
  if (!old || !nu) return NOOP;
  const served = root.innerHTML;
  const all = (el: HTMLElement, s: string) => [...el.querySelectorAll<HTMLElement>(s)];
  const one = (el: HTMLElement, s: string) => el.querySelector<HTMLElement>(s);
  const side = (el: HTMLElement) => ({
    dots: all(el, ".bd-st > .bd-dot > i"),
    segs: all(el, ".bd-st > .bd-seg > span"),
    tt: all(el, ".bd-stt"),
  });
  const O = {
    ...side(old),
    p0: one(old, ".bd-p0"),
    p1: one(old, ".bd-p1"),
    pill: one(old, ".bd-pill"),
    hand: old.querySelector<SVGElement>(".bd-hnd"),
    hrs: one(old, ".bd-hrs"),
    flat: one(old, ".bd-flat"),
    run: one(old, ".bd-run"),
    head: one(old, ".bd-head"),
  };
  const N = {
    ...side(nu),
    draw: nu.querySelector<SVGRectElement>(".bd-rv"),
    co: [...nu.querySelectorAll<SVGElement>(".bd-co")],
    fi: nu.querySelector<SVGElement>(".bd-fi"),
    dt: one(nu, ".bd-dt"),
    say: one(nu, ".bd-say"),
    hk: one(nu, ".bd-hk"),
    slot: one(nu, ".bd-slot"),
    num: nu.querySelector<SVGElement>(".bd-slot .ax-g-n"),
    done: one(nu, ".bd-done"),
  };

  type Styled = HTMLElement | SVGElement | null | undefined;
  const op = (n: Styled, v: number) => n && (n.style.opacity = v >= 1 ? "1" : v.toFixed(3));
  const tf = (n: Styled, v: string) => n && (n.style.transform = v);
  /* comes in: fades up from a few px lower */
  const rise = (n: Styled, p: number, dy = 6) => {
    op(n, p);
    tf(n, p < 1 ? `translateY(${((1 - p) * dy).toFixed(2)}px)` : "");
  };
  const lit = (n: Styled, on: boolean) => op(n, on ? 1 : DIM);
  const fill = (n: Styled, p: number) => tf(n, `scale(${p.toFixed(3)})`);
  const segp = (n: Styled, p: number) => tf(n, `scaleY(${p.toFixed(4)})`);
  /* the verdict at the end of a row: dim until its moment, then up to full */
  const verdict = (n: Styled, tb: number, t0: number, p: number) => op(n, tb >= t0 ? DIM + (1 - DIM) * p : DIM);

  const render = (tb: number) => {
    const inP = (t0: number) => EASE_OUT(c01((tb - t0) / IN));

    /* everyone else: post; the clock runs through 48 hours and the views line stays flat; it flopped (each card's first
       step is lit from the start, as the CSS has it) */
    fill(O.dots[0], inP(0));
    tf(O.pill, tb >= STEP.press && tb < STEP.posted ? "scale(0.94)" : "");
    const pp = inP(STEP.posted);
    op(O.p0, 1 - pp);
    op(O.p1, pp);
    segp(O.segs[0], EASE_OUT(c01((tb - STEP.posted) / (BAND.clockFrom - STEP.posted))));
    const w = c01((tb - BAND.clockFrom) / (BAND.clockTo - BAND.clockFrom)); /* a clock: time passes at one rate */
    fill(O.dots[1], inP(BAND.clockFrom));
    lit(O.tt[1], tb >= BAND.clockFrom);
    tf(O.hand, `rotate(${(w * TURNS * 360).toFixed(1)}deg)`);
    if (O.hrs) O.hrs.textContent = WORDS.why.hours(Math.floor(w * HOURS + 1e-6));
    tf(O.flat, `scaleX(${w.toFixed(4)})`);
    tf(O.run, w < 1 ? `translateX(${((w - 1) * 100).toFixed(2)}%)` : "");
    op(O.head, tb >= BAND.clockFrom ? 1 : 0);
    segp(O.segs[1], w);
    const fp = inP(BAND.flopAt);
    fill(O.dots[2], fp);
    verdict(O.tt[2], tb, BAND.flopAt, fp);

    /* Attila: shown to the 1,000 (the line draws, the drop at 0:03), the new opening simulated, post */
    fill(N.dots[0], inP(0));
    const ms = tb * 1000;
    N.draw?.setAttribute("width", ((LINE_BOX.w + 4) * LAND.draw(ms)).toFixed(1));
    N.co.forEach((n) => op(n, LAND.coral(ms)));
    op(N.fi, LAND.fill(ms));
    op(N.dt, LAND.dot(ms));
    rise(N.say, LAND.rest(ms));
    segp(N.segs[0], EASE_OUT(c01((tb - STEP.line) / (STEP.test2 - STEP.line))));
    fill(N.dots[1], inP(STEP.test2));
    lit(N.tt[1], tb >= STEP.test2);
    rise(N.hk, inP(STEP.opening));
    /* the opening's score lands: its slot comes in and its number counts up from 0, as a landing score does in the app */
    op(N.slot, inP(STEP.ring));
    const counted = String(Math.round(BEST.score * (1 - (1 - c01((tb - STEP.ring) / COUNT_FOR)) ** 3)));
    if (N.num && N.num.textContent !== counted) N.num.textContent = counted;
    segp(N.segs[1], EASE_OUT(c01((tb - (STEP.ring + RING_FOR)) / (STEP.hit - STEP.ring - RING_FOR))));
    const hp = inP(STEP.hit);
    fill(N.dots[2], hp);
    verdict(N.tt[2], tb, STEP.hit, hp);
    rise(N.done, inP(BAND.attilaDone), 4);
    nu.toggleAttribute("data-done", tb >= BAND.attilaDone);

    root.toggleAttribute("data-ended", tb >= BAND.end);
    root.dataset.t = tb.toFixed(2);
  };

  let tb = 0;
  let destroyed = false;
  const clock = rafClock((dt) => {
    tb = Math.min(BAND.end, tb + dt / 1000);
    render(tb);
    if (tb < BAND.end) return;
    clock.stop();
    onEnd?.();
  });

  /* made, it waits at its start */
  render(0);

  return {
    play() {
      if (destroyed || tb >= BAND.end) return;
      clock.start();
    },
    pause() {
      clock.stop();
    },
    finalFrame() {
      if (destroyed) return;
      clock.stop();
      tb = BAND.end;
      render(tb);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clock.stop();
      root.innerHTML = served;
      root.removeAttribute("data-ended");
      delete root.dataset.t;
    },
  };
}
