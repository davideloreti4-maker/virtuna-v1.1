/**
 * Moves the hero's phone window (story.tsx) through its story (story-script.ts): one clock, every node written from
 * `storyAt(t)` on each frame, nothing built or rebuilt. Each play starts at `STORY.start` (the clip at 0:01.5) and the
 * clip runs to 0:03 and holds there; it is fetched only when the window is near (`preload`). If the phone will not play
 * it (iOS Low Power Mode refuses autoplay), the tile's still stays and the count, the line and the chat run on.
 * `destroy` puts the server's frame back: the hold (`STORY_HOLD`).
 */
import { EXAMPLE_CLIP } from "../sample";
import { STORY, STORY_END, STORY_HOLD, storyAt, storyTime, type StoryFrame } from "./story-script";

export type StoryHandle = {
  apply(f: StoryFrame): void;
  play(): void;
  pause(): void;
  restart(): void;
  preload(): void;
  finalFrame(): void;
  destroy(): void;
};

export function createStory(win: HTMLElement, { reduced }: { reduced: boolean }): StoryHandle {
  const q = <T extends Element = HTMLElement>(sel: string) => win.querySelector<T>(sel);
  const fade = q("[data-story-fade]")!;
  const s1 = q("[data-story-s1]")!;
  const s2 = q("[data-story-s2]")!;
  const tile = q("[data-story-tile]")!;
  const clip = q<HTMLVideoElement>("[data-story-clip]");
  const count = q("[data-story-count]")!;
  const plot = q("[data-story-plot]")!;
  const readout = q("[data-story-readout]")!;
  const moment = q("[data-story-moment]")!;
  /* the band's Back is not drawn (the window shows no top bar); the press is kept for a band that returns */
  const back = q("[data-story-back]");
  const field = q(".ax-field > p")!;
  const send = q(".ax-send");
  const ask = q('.ax-part[data-k="ask"]')!;
  const answer = q('.ax-part[data-k="answer"]')!;
  const p1 = q("[data-story-p1]")!;
  const p2 = q("[data-story-p2]")!;
  const tail = q(".ax-tail")!;
  const placeholder = field.textContent ?? "";

  let raf = 0;
  let t0 = 0;
  let elapsed = 0;
  let running = false;
  let fetched = false;
  let lastVt = -1;

  /* a part of the thread comes in and lands (app.module.css .ax-part: in = shown, on = risen into place) */
  const part = (el: Element, on: boolean) => {
    el.classList.toggle("in", on);
    el.classList.toggle("on", on);
  };

  /* the clip follows the story's playhead; until it has a frame to show, the tile's still (the picture under it) does */
  const runClip = (f: StoryFrame) => {
    if (!clip) return;
    /* the playhead went back (a new loop, a restart): the clip goes back with it */
    if (fetched && f.vt < lastVt) clip.currentTime = f.vt;
    lastVt = f.vt;
    if (f.playing && running && fetched) {
      if (clip.paused && typeof clip.play === "function") {
        if (Math.abs(clip.currentTime - f.vt) > 0.25) clip.currentTime = f.vt;
        const p = clip.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
    } else if (!clip.paused) {
      clip.pause();
      if (f.vt >= STORY.hold) clip.currentTime = STORY.hold;
    }
    tile.toggleAttribute("data-play", fetched && clip.readyState >= 2 && f.vt > 0);
  };

  const apply = (f: StoryFrame) => {
    fade.style.opacity = String(f.fade);
    count.textContent = f.count;
    plot.style.setProperty("--x", f.x.toFixed(4));
    plot.toggleAttribute("data-play", f.playing);
    plot.toggleAttribute("data-lit", f.bandLit);
    readout.textContent = f.readout;
    moment.toggleAttribute("data-dim", f.playing && !f.momentLit);
    back?.toggleAttribute("data-press", f.backPressed);
    s1.style.transform = `translateX(${Math.round(f.slide * 100)}%)`;
    s2.style.transform = `translateX(${Math.round((f.slide - 1) * 100)}%)`;
    field.textContent = f.typed || placeholder;
    field.toggleAttribute("data-typed", f.typed !== "");
    send?.toggleAttribute("data-ready", f.typed !== "");
    send?.toggleAttribute("data-press", f.sendPressed);
    part(ask, f.asked);
    part(answer, f.p1 !== "");
    p1.textContent = f.p1;
    p2.textContent = f.p2;
    tail.hidden = !f.chips;
    runClip(f);
  };

  const tick = (now: number) => {
    const t = elapsed + (now - t0) / 1000;
    win.dataset.t = storyTime(t).toFixed(2);
    apply(storyAt(t));
    raf = requestAnimationFrame(tick);
  };

  const preload = () => {
    if (fetched || !clip) return;
    fetched = true;
    clip.muted = true;
    clip.preload = "auto";
    clip.src = EXAMPLE_CLIP;
  };

  const handle: StoryHandle = {
    apply,
    preload,
    play() {
      if (running || reduced) return;
      preload();
      running = true;
      t0 = performance.now();
      raf = requestAnimationFrame(tick);
    },
    pause() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
      elapsed += (performance.now() - t0) / 1000;
      clip?.pause();
    },
    restart() {
      elapsed = STORY.start;
      t0 = performance.now();
      win.dataset.t = STORY.start.toFixed(2);
      apply(storyAt(STORY.start));
    },
    finalFrame() {
      apply(STORY_END);
    },
    destroy() {
      cancelAnimationFrame(raf);
      running = false;
      clip?.pause();
      apply(STORY_HOLD);
      delete win.dataset.t;
    },
  };
  /* the thread is drawn landed (story-chat.tsx); the server's result page stands at the hold. Both as the hold draws
     them: the result page unchanged, the chat cleared until the story reaches it. */
  apply(STORY_HOLD);
  return handle;
}
