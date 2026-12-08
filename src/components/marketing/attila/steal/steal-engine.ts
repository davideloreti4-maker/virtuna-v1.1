/**
 * Section 1's player: one requestAnimationFrame clock that writes `stealAt(t)` (steal-script.ts) to the window's
 * screens (steal-screens.tsx). Only transforms, opacity, a few words and one attribute are written; nothing is laid
 * out frame by frame. The measures it needs (how far Discover's grid and the video's page scroll, how far the thread
 * rises for the card, where the view closes in) are read once when it is made, from the window as drawn.
 */
import { LABELS } from "../platform/panels/chat";
import { rafClock } from "../platform/panel-kit";
import { FINAL, LOOP, stealAt, type StealState } from "./steal-script";

export type WindowEngine = { play(): void; pause(): void; restart(): void; finalFrame(): void; destroy(): void };
export const NOOP: WindowEngine = { play() {}, pause() {}, restart() {}, finalFrame() {}, destroy() {} };

const PRESS = 0.97;

export function createSteal(win: HTMLElement): WindowEngine {
  const q = <T extends Element = HTMLElement>(k: string) => win.querySelector<T & HTMLElement>(`[data-sx="${k}"]`);
  const all = q("all");
  const disc = q("disc");
  const grid = q("grid");
  const picked = win.querySelector<HTMLElement>("[data-steal-card]");
  const video = q("video");
  const vscroll = q("vscroll");
  const remix = q("remix");
  const scrim = q("scrim");
  const sheet = q("sheet");
  const typed = q("typed");
  const caret = q("caret");
  const go = q("go");
  const chat = q("chat");
  const zoom = q("zoom");
  const title = q("title");
  const col = q("col");
  const link = q("link");
  const card = q("card");
  const slot = card?.querySelector<HTMLElement>(".ax-slot");
  const label = slot?.querySelector<HTMLElement>("[data-slot-label]");
  const arc = slot?.querySelector<SVGElement>(".ax-g-v");
  const num = slot?.querySelector<SVGElement>(".ax-g-n");
  const parts = card ? [...card.querySelectorAll<HTMLElement>(".ax-land")] : [];
  const needed = [all, disc, grid, picked, video, vscroll, remix, scrim, sheet, typed, caret, go, chat, zoom, title, col, link, card, slot, label, arc, num];
  if (needed.some((n) => !n)) return NOOP;

  /* the measures, from the window as drawn */
  const gridMax = Math.max(0, grid!.scrollHeight - disc!.clientHeight + 12);
  const vMax = Math.max(0, Math.min(96, vscroll!.scrollHeight - vscroll!.clientHeight + 24));
  const cs = getComputedStyle(col!);
  const gap = parseFloat(cs.rowGap || "14") || 14;
  /* before the card: the thread stands lower by the card and its gap, so her link sits at the foot of the view */
  const riseBy = card!.offsetHeight + gap;
  /* once the card is in: its top held just under the view's top (a card taller than the view shows its source, her
     hook, the slot and the steps; its foot runs under the field, as a long answer does) */
  const viewH = col!.parentElement?.clientHeight ?? 0;
  const endAt = Math.max(0, card!.offsetHeight + (parseFloat(cs.paddingBottom) || 0) - viewH + 4);
  const shiftAt = (rise: number) => (1 - rise) * riseBy + rise * endAt;
  /* each landing part's step: its ax-lN class */
  const stepOf = (el: HTMLElement) => Number(/ax-l(\d)/.exec(el.className)?.[1] ?? 0);

  let last = "";
  const write = (v: StealState) => {
    const key = JSON.stringify(v);
    if (key === last) return;
    last = key;
    all!.style.opacity = v.all.toFixed(3);
    grid!.style.transform = `translateY(${(-gridMax * v.gridScroll).toFixed(1)}px)`;
    picked!.style.transform = v.cardPress ? `scale(${PRESS})` : "";
    disc!.style.transform = `translateX(${(-25 * v.video).toFixed(2)}%)`;
    video!.style.transform = `translateX(${(100 * (1 - v.video)).toFixed(2)}%)`;
    vscroll!.style.transform = `translateY(${(-vMax * v.videoScroll).toFixed(1)}px)`;
    remix!.toggleAttribute("data-press", v.remixPress);
    scrim!.style.opacity = (0.6 * v.sheet).toFixed(3);
    sheet!.style.transform = `translateY(${(110 * (1 - v.sheet)).toFixed(2)}%)`;
    if (typed!.textContent !== v.typed) typed!.textContent = v.typed;
    caret!.style.opacity = v.caret ? "1" : "0";
    go!.style.transform = v.goPress ? `scale(${PRESS})` : "";
    chat!.style.transform = `translateX(${(100 * (1 - v.chat)).toFixed(2)}%)`;
    link!.style.opacity = v.link.toFixed(3);
    link!.style.transform = `translateY(${(6 * (1 - v.link)).toFixed(1)}px)`;
    card!.style.visibility = v.card ? "" : "hidden";
    col!.style.transform = `translateY(${shiftAt(v.rise).toFixed(1)}px)`;
    for (const p of parts) {
      const u = v.parts[stepOf(p)] ?? 1;
      p.style.opacity = u.toFixed(3);
      p.style.transform = `translateY(${(6 * (1 - u)).toFixed(1)}px)`;
    }
    title!.style.opacity = v.title.toFixed(3);
    slot!.style.transform = v.slotPress ? `scale(${PRESS})` : "";
    slot!.setAttribute("data-g", v.gauge);
    const words = v.gauge === "done" ? LABELS.wouldStop : LABELS.simulateHook;
    if (label!.textContent !== words) label!.textContent = words;
    arc!.setAttribute("stroke-dasharray", `${v.value} 100`);
    if (num!.textContent !== String(v.value)) num!.textContent = String(v.value);
    zoom!.style.transform = v.zoom === 1 ? "" : `scale(${v.zoom.toFixed(4)})`;
  };

  let t = 0;
  const clock = rafClock((dt) => {
    t = (t + dt / 1000) % LOOP;
    write(stealAt(t));
  });
  /* made, it stands at its start: Discover, whole (only a loop that wraps fades in) */
  const START: StealState = { ...stealAt(0), all: 1 };
  write(START);
  {
    /* the view closes in round the hook's slot where it stands at the end, across the window's middle */
    const z = zoom!.getBoundingClientRect();
    const r = slot!.getBoundingClientRect();
    const y = r.top + r.height / 2 - z.top - shiftAt(0) + shiftAt(1);
    zoom!.style.transformOrigin = `50% ${Math.round(y)}px`;
  }

  return {
    play() {
      clock.start();
    },
    pause() {
      clock.stop();
    },
    restart() {
      t = 0.3;
      write(START);
    },
    finalFrame() {
      clock.stop();
      write(FINAL);
    },
    destroy() {
      clock.stop();
    },
  };
}
