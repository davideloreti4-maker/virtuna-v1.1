/**
 * The scroll-in player (a port of the prototype's players, landing-2026-11-24/d10/bottom/page.js 1–123: `add`, `begin`,
 * `arm`), shared by the price's app pieces and the cost table's. A track plays once, from when its element scrolls into
 * view (its top past 76% of the screen), and every frame of it is a function of its own time `t`, seconds since it
 * started, so a pause holds exactly that moment.
 *
 * Added, a track shows its start (`render(0)`). `play()` lets the tracks run and watches for the ones still to come;
 * `pause()` holds every track where it is and stops watching. `finalFrame()` shows every track's end (reduced motion)
 * and nothing plays after it; `destroy()` stops everything. Putting the server's markup back is the caller's
 * (panel-kit `keep`). One requestAnimationFrame clock, running only while a started track has time left.
 *
 * Also the app's curves and durations (film-script.ts), for the engines that draw the tracks.
 */
import { c01, CC, DRAW, EASE_OUT, SETTLE } from "../hero/film-script";
import { rafClock } from "../platform/panel-kit";

export { c01, DRAW, EASE_OUT, SETTLE };

/** The app's durations, in seconds: a part comes in, goes out, a line draws or a count rolls, a ring fills. */
export const IN = 0.42;
export const OUT = 0.24;
export const LINE = 1.5;
export const RING = 0.9;
/** The step between two scores filling in turn (the film's CC.scoreK). */
export const STEP = CC.scoreK;

/** 0 → 1 from `at`, over `d` seconds, eased out. */
export const fade = (t: number, at: number, d = IN) => EASE_OUT(c01((t - at) / d));
/** A count's roll (count.ts: ease-out cubic), 0 → 1 as `q` goes 0 → 1. */
export const roll = (q: number) => 1 - Math.pow(1 - c01(q), 3);

/** A part that comes in: at opacity `o`, `dy` px below its place. At its rest (opacity `rest`, no shift) nothing is
    written on it, not even an empty style attribute, so a track's last frame is the server's markup exactly. */
export function paint(el: HTMLElement | SVGElement, o: number, dy = 0, rest = 1) {
  el.style.opacity = Math.abs(o - rest) < 0.001 ? "" : o.toFixed(3);
  el.style.transform = Math.abs(dy) < 0.005 ? "" : `translate3d(0, ${dy.toFixed(2)}px, 0)`;
  if (el.getAttribute("style") === "") el.removeAttribute("style");
}

/** The observer margin that reports an element's top past 76% of the screen (the prototype's). */
export const START_MARGIN = "0px 0px -24% 0px";

/** One part that plays once: `el` starts it as it scrolls in; `render(t)` draws it `t` seconds in, 0..dur. */
export type Track = { name: string; el: Element; dur: number; render(t: number): void };

export type ScrollPlayer = { add(t: Track): void; play(): void; pause(): void; finalFrame(): void; destroy(): void };

export function createScrollPlayer(): ScrollPlayer {
  type State = { track: Track; t: number; started: boolean; done: boolean };
  const tracks: State[] = [];
  let playing = false;
  let ended = false; /* finalFrame() or destroy(): nothing plays again */
  let io: IntersectionObserver | null = null;

  const clock = rafClock((dt) => {
    let more = false;
    for (const s of tracks) {
      if (!s.started || s.done) continue;
      s.t = Math.min(s.track.dur, s.t + dt / 1000);
      if (s.t >= s.track.dur) s.done = true;
      s.track.render(s.t);
      if (!s.done) more = true;
    }
    if (!more) clock.stop();
  });
  const running = () => tracks.some((s) => s.started && !s.done);
  const begin = (s: State) => {
    if (s.started) return;
    s.started = true;
    if (playing) clock.start();
  };
  const stopWatching = () => {
    io?.disconnect();
    io = null;
  };
  /* watch every track still to come; one already in view is reported at once */
  const watch = () => {
    const waiting = tracks.filter((s) => !s.started);
    if (!waiting.length) return;
    if (typeof IntersectionObserver === "undefined") {
      waiting.forEach(begin);
      return;
    }
    io ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          tracks.filter((s) => s.track.el === e.target).forEach(begin);
          io?.unobserve(e.target);
        }
      },
      { rootMargin: START_MARGIN, threshold: 0 },
    );
    for (const s of waiting) io.observe(s.track.el);
  };

  const pause = () => {
    playing = false;
    clock.stop();
    stopWatching();
  };

  return {
    add(track) {
      const s: State = { track, t: ended ? track.dur : 0, started: ended, done: ended };
      tracks.push(s);
      track.render(s.t);
      if (playing) watch();
    },
    play() {
      if (ended || playing) return;
      playing = true;
      watch();
      if (running()) clock.start();
    },
    pause,
    finalFrame() {
      pause();
      ended = true;
      for (const s of tracks) {
        s.t = s.track.dur;
        s.started = true;
        s.done = true;
        s.track.render(s.t);
      }
    },
    destroy() {
      pause();
      ended = true;
    },
  };
}
