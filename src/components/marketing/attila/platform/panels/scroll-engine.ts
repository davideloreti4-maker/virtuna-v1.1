/**
 * The second they scroll: the result of Nia's video in the app, playing (result/video-result.tsx, the page scrolled to
 * its Audience panel). The small player runs along the line; in the ring a group's wedge empties when the scene it
 * leaves in ends, coral for the groups gone in the scene the sentence names and pale for the others; its row turns
 * from "Watching" to "Left by 0:03". At the end the page is at rest: 460 watched to the end, 46% stayed.
 *
 * One clock, on requestAnimationFrame: a pass plays the video's 29 seconds in 11 (the first three, the story, get 36%
 * of the time), holds the page at rest for 3, then plays again. The DOM is written only when something changes, and
 * what moves every frame (the playhead) moves by transform.
 */
import { changes, CLIP, IN_APP_ORDER, keep, rafClock, ringCentreAt, rowAt, ROWS_LEFT, ROWS_STAYED } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";
import { compactOf } from "./result";

/** A pass: the video's 29 seconds in DUR, then the page at rest for the remainder (ms). */
export const DUR = 11000;
export const PASS = DUR + 3000;

/** A moment of the pass (0..1) as a second of the video. */
export const warp = (k: number) => (k < 0.36 ? (k / 0.36) * 3.3 : 3.3 + ((k - 0.36) / 0.64) * (CLIP - 3.3));

/** The Audience panel's words (result/audience-panel.tsx): the two headings and the caption under the rows. */
export const LEFT = "Left";
export const headingAt = (atEnd: boolean) => (atEnd ? "Stayed" : "Watching");
export const CAPTION = "One simulated viewer per group.";

export function createScroll(root: HTMLElement): PanelEngine {
  const compact = compactOf(root);
  const wedges = IN_APP_ORDER.map((g) => root.querySelector<SVGElement>(`[data-wedge="${g.name}"]`));
  const rows = [...ROWS_LEFT, ...ROWS_STAYED].map((g) => {
    const li = root.querySelector<HTMLElement>(`[data-group="${g.name}"]`);
    return { g, li, word: li?.lastElementChild ?? null };
  });
  const [pct, lbl, h2] = ["pct", "lbl", "h2"].map((k) => root.querySelector<HTMLElement>(`.ax-panel [data-f="${k}"]`));
  if (!compact || wedges.some((x) => !x) || rows.some((r) => !r.li || !r.word) || !pct || !lbl || !h2) return NOOP_ENGINE;
  const restore = keep([root, ...wedges.map((x) => x!), ...rows.map((r) => r.li!)], ["class", "data-look", "data-moving"], [pct, lbl, h2, ...rows.map((r) => r.word!)]);
  const w = changes();

  /** Draws second T of the video; `resting` is the page at rest (the clip's end, nothing moving). */
  const draw = (T: number, resting: boolean) => {
    const t = resting ? CLIP : T;
    w.put("moving", !resting, (v) => root.toggleAttribute("data-moving", v));
    compact.draw(t, resting);
    IN_APP_ORDER.forEach((g, i) => w.put(`w${i}`, g.goneBy !== null && t >= g.goneBy, (v) => wedges[i]!.classList.toggle("out", v)));
    rows.forEach((r, i) => {
      const at = rowAt(r.g, t);
      w.put(`l${i}`, at.look, (v) => r.li!.setAttribute("data-look", v));
      w.put(`r${i}`, at.word, (v) => (r.word!.textContent = v));
    });
    const centre = ringCentreAt(t, resting);
    w.put("pct", String(centre.pct), (v) => (pct.textContent = v));
    w.put("lbl", centre.label, (v) => (lbl.textContent = v));
    w.put("h2", headingAt(t >= CLIP), (v) => (h2.textContent = v));
  };

  let t = 0; /* the clock, ms; play() starts a pass from the top */
  let destroyed = false;
  const clock = rafClock((dt) => {
    t += dt;
    const f = t % PASS;
    if (f >= DUR) draw(CLIP, true);
    else draw(warp(f / DUR), false);
  });

  /* made, it waits at the start: everyone watching */
  draw(0, false);

  return {
    play() {
      if (destroyed || clock.running) return;
      t = 0;
      clock.start();
    },
    pause() {
      clock.stop();
    },
    finalFrame() {
      if (destroyed) return;
      clock.stop();
      draw(CLIP, true);
    },
    destroy() {
      if (destroyed) return;
      clock.stop();
      destroyed = true;
      /* back to the server's markup: the page at rest */
      w.forget();
      compact.restore();
      restore();
    },
  };
}
