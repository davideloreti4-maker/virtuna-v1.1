/**
 * Panel 1, your audience: the ten groups and the sheet of the open one (a port of the prototype's s5.js panel 1). While
 * it plays it walks through the groups one at a time; a tap opens a group at once and holds it a while. The sheet keeps
 * the height of the tallest group, so nothing under it moves as it walks.
 *
 * One clock, on requestAnimationFrame, moves only while playing: the group to show next is due at a time on it, and a
 * change of group fades the sheet out on the old one and back in on the new one (SWAP ms). The DOM is written only
 * when something changes.
 */
import { BY_SHARE, dotsPath, FIRST_GONE, fmt, rnd, tc } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";

/** The group it opens on and comes back to: the first, by share, of the groups gone by 0:03 (Fast scrollers, the people
    behind "a third leave by 0:03"). */
export const START = BY_SHARE.findIndex((g) => g.goneBy === FIRST_GONE);
/** A group's turn while it walks, the hold after a tap, the sheet's fade (ms). */
export const STEP = 4200;
export const HOLD = 12000;
export const SWAP = 220;

/* the 1,000 as a strip of dots (100 x 10), every viewer given to a group at random once (s5.js, seed 11) */
const OWNER = (() => {
  const cells: number[] = [];
  BY_SHARE.forEach((g, i) => {
    for (let k = 0; k < g.share * 10; k++) cells.push(i);
  });
  const r = rnd(11);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [cells[i], cells[j]] = [cells[j]!, cells[i]!];
  }
  return cells;
})();
const cell = (k: number): [number, number] => [(k % 100) + 0.5, Math.floor(k / 100) + 0.5];

/** Everything the sheet shows for group i (the server markup and the player both draw from this). */
export function sheetOf(i: number) {
  const g = BY_SHARE[i] ?? BY_SHARE[START]!;
  return {
    name: g.name,
    count: `${fmt(g.share * 10)} of 1,000 viewers`,
    quote: `“${g.quote}”`,
    stay: g.staysFor,
    go: g.scrollsWhen,
    last: g.goneBy === null ? "Stayed to the end" : `Gone by ${tc(g.goneBy)}`,
    /** the first to go are the ones the page is about: their line is coral */
    gone: g.goneBy === FIRST_GONE,
    pale: dotsPath(OWNER.flatMap((o, k) => (o === i ? [] : [cell(k)]))),
    ink: dotsPath(OWNER.flatMap((o, k) => (o === i ? [cell(k)] : []))),
  };
}

export function createAudience(root: HTMLElement): PanelEngine {
  const rows = [...root.querySelectorAll<HTMLElement>(".vw-r")];
  const sheet = root.querySelector<HTMLElement>(".vw-sh");
  const inner = root.querySelector<HTMLElement>(".vw-in");
  const top = root.querySelector<HTMLElement>(".vw-top");
  const get = (k: string) => root.querySelector<Element>(`[data-f="${k}"]`);
  const [fName, fCount, fQuote, fStay, fGo, fLast, pale, ink] = ["name", "n", "q", "stay", "go", "last", "pale", "ink"].map(get);
  if (!sheet || !inner || !top || !fName || !fCount || !fQuote || !fStay || !fGo || !fLast || !pale || !ink || rows.length !== BY_SHARE.length)
    return NOOP_ENGINE;
  const sheetStyle = sheet.getAttribute("style");

  let cur = START; /* the open group (its row is lit) */
  let shown = START; /* the group in the sheet (the old one while it fades out) */
  let written = START; /* the group whose words are in the DOM */
  let t = 0; /* the clock, ms; it moves only while playing */
  let swapAt = 0;
  let nextAt = STEP;
  let fading = false;
  const lit = rows.map((r) => r.classList.contains("on"));
  let running = false;
  let destroyed = false;
  let raf = 0;
  let fitRaf = 0;
  let last: number | null = null;

  const write = (i: number) => {
    const s = sheetOf(i);
    fName.textContent = s.name;
    fCount.textContent = s.count;
    fQuote.textContent = s.quote;
    fStay.textContent = s.stay;
    fGo.textContent = s.go;
    fLast.textContent = s.last;
    fLast.classList.toggle("gone", s.gone);
    pale.setAttribute("d", s.pale);
    ink.setAttribute("d", s.ink);
    written = i;
  };
  const paint = () => {
    rows.forEach((r, k) => {
      const on = k === cur;
      if (lit[k] !== on) {
        lit[k] = on;
        r.classList.toggle("on", on);
      }
    });
    const swapping = running && shown !== cur && t - swapAt < SWAP;
    if (!swapping) shown = cur;
    if (written !== shown) write(shown);
    if (fading !== swapping) {
      fading = swapping;
      inner.classList.toggle("sw", swapping);
    }
  };
  const pick = (i: number) => {
    if (i === cur) return;
    cur = i;
    swapAt = t;
  };

  /* the sheet keeps one height, the tallest of the ten (measured by writing each in turn) */
  const fit = () => {
    if (destroyed) return;
    if (sheet.style.minHeight) sheet.style.minHeight = "";
    let tall = 0;
    for (let i = 0; i < BY_SHARE.length; i++) {
      write(i);
      tall = Math.max(tall, sheet.offsetHeight);
    }
    write(shown);
    if (tall > 0) sheet.style.minHeight = `${tall}px`;
  };
  const refit = () => {
    if (fitRaf || destroyed) return;
    fitRaf = requestAnimationFrame(() => {
      fitRaf = 0;
      fit();
    });
  };
  /* the sheet's width follows the window (the head row has its width and a fixed height, so the fit does not feed back) */
  let fw = top.clientWidth;
  const ro =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          if (top.clientWidth !== fw) {
            fw = top.clientWidth;
            refit();
          }
        });
  ro?.observe(top);
  void document.fonts?.ready.then(refit);

  const onTap = (e: Event) => {
    const r = (e.target as Element | null)?.closest?.(".vw-r");
    const i = r ? rows.indexOf(r as HTMLElement) : -1;
    if (destroyed || i < 0) return;
    pick(i);
    nextAt = t + HOLD;
    paint();
  };
  root.addEventListener("click", onTap);

  const frame = (now: number) => {
    raf = 0;
    if (!running) return;
    let dt = last == null ? 0 : now - last;
    last = now;
    if (dt > 250) dt = 0; /* asleep: the walk waits */
    t += dt;
    if (t >= nextAt) {
      pick((cur + 1) % rows.length);
      nextAt = t + STEP;
    }
    paint();
    raf = requestAnimationFrame(frame);
  };
  const stop = () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = null;
    paint(); /* a fade under way ends on the new group */
  };

  fit();

  return {
    play() {
      if (destroyed || running) return;
      running = true;
      nextAt = Math.max(nextAt, t + STEP);
      raf = requestAnimationFrame(frame);
    },
    pause() {
      if (!destroyed) stop();
    },
    finalFrame() {
      if (destroyed) return;
      stop();
      cur = START;
      nextAt = t + STEP;
      paint();
    },
    destroy() {
      if (destroyed) return;
      stop();
      destroyed = true;
      root.removeEventListener("click", onTap);
      ro?.disconnect();
      if (fitRaf) cancelAnimationFrame(fitRaf);
      fitRaf = 0;
      /* back to the server's markup */
      cur = START;
      paint();
      if (sheetStyle === null) sheet.removeAttribute("style");
      else sheet.setAttribute("style", sheetStyle);
    },
  };
}
