/** @vitest-environment happy-dom */
import { act, cleanup, render, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SceneStrip } from "@/components/result/scene-strip";
import { curvePath, curveScale, MiniCurve } from "@/components/thread-next/mini-curve";
import type { VideoModel } from "@/lib/result/types";

import { FlopToViral } from "../flop-to-viral";
import { endLabelY, LINE_H, LINE_W_FALLBACK, pointAt, sceneTiles, segmentsOf, STRIP_H, yOnLine } from "../flop-to-viral-board";
import { FLOP_TO_VIRAL, type VsEntry } from "../flop-to-viral-data";
import { handleOf } from "../ledger-data";
import { setPaused } from "../pause";
import { WORDS } from "../words";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const E = FLOP_TO_VIRAL;
const RUNS = [E.flop, E.hit] as const;

/** The two lines as the approved sketch drew them (the app's MiniCurve at 150 × 56, .scratch/hero-vs/curves-10.json). */
const SKETCH = {
  flop: "M0.00 3.00C5.00 5.50 10.00 8.00 15.00 10.50C20.00 13.00 25.00 15.17 30.00 18.00C35.00 20.83 40.00 26.09 45.00 27.50C55.00 30.32 65.00 29.47 75.00 30.50C85.00 31.53 95.00 34.33 105.00 35.50C120.00 37.25 135.00 37.50 150.00 38.50",
  hit: "M0.00 3.00C5.00 3.83 10.00 4.67 15.00 5.50C25.00 7.17 35.00 9.39 45.00 10.50C60.00 12.17 75.00 12.33 90.00 13.00C110.00 13.89 130.00 14.33 150.00 15.00",
};

/** The drawn line's y at x by brute force: every piece sampled finely, the sample nearest x. */
function sampledY(d: string, x: number): number {
  let best = { dx: Infinity, y: 0 };
  for (const [x0, y0, x1, y1, x2, y2, x3, y3] of segmentsOf(d)) {
    for (let i = 0; i <= 20000; i++) {
      const t = i / 20000;
      const u = 1 - t;
      const bx = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
      const by = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
      if (Math.abs(bx - x) < best.dx) best = { dx: Math.abs(bx - x), y: by };
    }
  }
  return best.y;
}

/** A strip tile as drawn: where it starts, how wide, how many copies of its frame. */
const tileOf = (el: HTMLElement) => ({ left: parseFloat(el.style.left), width: parseFloat(el.style.width), copies: el.querySelectorAll("img").length });

/** Every observer the page makes, so a test can say what is on screen. */
function stubObservers() {
  const made: { cb: IntersectionObserverCallback; els: Element[] }[] = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      rec: { cb: IntersectionObserverCallback; els: Element[] };
      constructor(cb: IntersectionObserverCallback) {
        this.rec = { cb, els: [] };
        made.push(this.rec);
      }
      observe(el: Element) {
        this.rec.els.push(el);
      }
      unobserve() {}
      disconnect() {
        this.rec.els = [];
      }
      takeRecords() {
        return [];
      }
    },
  );
  /** Everything observed comes on screen. */
  const allInView = () =>
    act(() => {
      for (const o of [...made]) if (o.els.length) o.cb(o.els.map((target) => ({ target, isIntersecting: true }) as unknown as IntersectionObserverEntry), {} as IntersectionObserver);
    });
  return { allInView };
}

/** A clip at `t` of `dur` seconds (happy-dom plays nothing). */
function setClip(v: HTMLVideoElement, t: number, dur = 10) {
  Object.defineProperty(v, "currentTime", { configurable: true, get: () => t });
  Object.defineProperty(v, "duration", { configurable: true, get: () => dur });
}

const translateOf = (el: Element) => {
  const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(el.getAttribute("transform") ?? "");
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
};

describe("the pair under the hero's button: a mock, through the gate", () => {
  it("is not drawn where mocks are not allowed: nothing at all, no tag", () => {
    const { container } = render(<FlopToViral allowMock={false} />);
    expect(container.innerHTML).toBe("");
  });

  it("is not drawn in production with LANDING_MOCK_PROOF=off, and is (tagged) while the switch is on", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("LANDING_MOCK_PROOF", "off");
    const off = render(<FlopToViral />);
    expect(off.container.innerHTML).toBe("");
    off.unmount();
    vi.stubEnv("LANDING_MOCK_PROOF", "");
    const on = render(<FlopToViral />);
    expect(on.container.querySelector("[data-vs][data-mock]")).not.toBeNull();
  });

  it("carries its visible Example tag where it is drawn: small, over the header row, not hidden from anyone", () => {
    const { container } = render(<FlopToViral allowMock />);
    const root = container.querySelector<HTMLElement>("[data-vs]")!;
    expect(root).toHaveAttribute("data-mock");
    const tag = within(root).getByText(WORDS.trust.mock);
    expect(tag.tagName).toBe("I");
    expect(tag.closest("[aria-hidden='true'], [hidden]")).toBeNull();
    // first, before the header row's views
    expect(root.firstElementChild!.contains(tag)).toBe(true);
    expect(tag.compareDocumentPosition(within(root).getAllByText(WORDS.flop.views(E.flop.views))[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("draws a real entry with no tag, whatever the switch says (replacing the data file is the whole change)", () => {
    const real: VsEntry = { ...E, mock: undefined };
    const { container } = render(<FlopToViral entry={real} allowMock={false} />);
    expect(container.querySelector("[data-vs]")).not.toBeNull();
    expect(container.querySelector("[data-mock]")).toBeNull();
    expect(within(container).queryByText(WORDS.trust.mock)).toBeNull();
  });
});

describe("the pair: what it draws and says", () => {
  it("heads each post with its views and one word, one arrow between them, no colour", () => {
    const { container } = render(<FlopToViral allowMock />);
    const head = container.querySelector("[data-vs] [data-head]")!;
    expect(head.textContent).toBe(`${WORDS.flop.views("604")}${WORDS.flop.flopped}${WORDS.flop.views("2M")}${WORDS.flop.viral}`);
    const arrow = head.querySelector("svg")!;
    expect(arrow).toHaveAttribute("aria-hidden", "true");
    expect(arrow.querySelector("path")).toHaveAttribute("d", "M3 10H42M35 3.5 42 10 35 16.5");
  });

  it("gives each post a labelled region: its clip (labelled, muted, waiting for the page to load), its @, its score and sentence", () => {
    const { container } = render(<FlopToViral allowMock />);
    for (const run of RUNS) {
      const card = within(container).getByRole("region", { name: WORDS.flop.card(run.views) });
      const video = card.querySelector("video")!;
      expect(video).toHaveAttribute("aria-label", WORDS.flop.video(handleOf(run), run.views));
      expect(video.getAttribute("src")).toBeNull();
      expect(video.dataset.src).toBe(run.clip);
      expect([video.muted, video.loop, video.getAttribute("preload")]).toEqual([true, true, "none"]);
      expect(video).toHaveAttribute("playsinline");
      const still = card.querySelector("img")!;
      expect(still).toHaveAttribute("src", run.still);
      expect(still).toHaveAttribute("loading", "lazy");
      expect(still).toHaveAttribute("fetchpriority", "low");
      // the @ read from the post's link, once, at the clip's foot
      expect(handleOf(run)).toBe("@meals.with.sierra");
      expect(card.textContent!.split(handleOf(run))).toHaveLength(2);
      // the score, "/100" after it on one baseline, no "Score" label
      const score = card.querySelector<HTMLElement>("[data-score]")!;
      expect(score.dataset.score).toBe(String(run.score));
      expect(score.nextElementSibling!.textContent).toBe(WORDS.flop.outOf);
      expect(card.textContent).not.toMatch(/score/i);
      expect(card.textContent).toContain(run.sentence);
      // the line's end label: the share still watching at the clip's end
      expect(card.textContent).toContain(WORDS.flop.stayed(run.points.at(-1)![1]));
      // the moving parts are unsaid
      expect(card.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(card.querySelector("[data-playhead]")!.closest("[aria-hidden='true']")).not.toBeNull();
    }
    expect(within(container).getAllByRole("region")).toHaveLength(2);
    // it ends with the two cards (owner 2026-12-09: no breakdown under them)
    const cards = container.querySelector("[data-reveal='cards']")!;
    expect(cards.parentElement!.lastElementChild).toBe(cards);
    expect(container.querySelector("[role='table']")).toBeNull();
    expect(container.textContent).not.toMatch(/Breakdown|Hook|Watch time|Comments/);
  });

  it("is written by the server finished: the scores, the lines drawn, true before any script", () => {
    const box = document.createElement("div");
    box.innerHTML = renderToString(<FlopToViral allowMock />);
    expect([...box.querySelectorAll("[data-score]")].map((s) => s.textContent)).toEqual(["32", "79"]);
    expect(box.querySelector("[data-phase]")).toBeNull();
    expect(box.textContent).toContain(`${E.flop.score}${WORDS.flop.outOf}`);
  });

  it("marks the flop's first scene in coral and nothing on the hit; the line has no coral, no band, no ticks", () => {
    const { container } = render(<FlopToViral allowMock />);
    const [flop, hit] = within(container).getAllByRole("region");
    expect([...flop!.querySelectorAll("[data-part='mark']")].map((m) => m.closest("[data-scene]")!.getAttribute("data-scene"))).toEqual(["0"]);
    expect(hit!.querySelector("[data-part='mark']")).toBeNull();
    for (const card of [flop!, hit!]) {
      const svg = card.querySelector("svg")!;
      expect(svg.querySelectorAll("path")).toHaveLength(3); // the area, the base, the line
      expect(svg.innerHTML).not.toMatch(/accent|coral|below|data-part="(band|tick|loss)"/);
    }
    // the flop's sentence in the coral text colour, the hit's in ink
    expect(flop!.querySelector("[data-flop]")!.textContent).toBe(E.flop.sentence);
    expect(hit!.querySelector("[data-flop]")).toBeNull();
  });
});

describe("the pair's line, point and scenes: the app's geometry", () => {
  it("draws each line exactly as the app's MiniCurve does (and as the sketch drew it) at 150 × 56", () => {
    expect(LINE_W_FALLBACK).toBe(150);
    expect(LINE_H).toBe(56);
    for (const key of ["flop", "hit"] as const) {
      const d = curvePath(E[key].points, E.clipS, 150, 56);
      expect(d).toBe(SKETCH[key]);
      const { container } = render(<MiniCurve points={E[key].points} clipS={E.clipS} band={null} width={150} height={56} />);
      expect(container.querySelector("[data-part='line']")).toHaveAttribute("d", d);
      cleanup();
    }
    // 3 inside the top and the bottom: y = 3 + (1 − pct/100)·(h − 6)
    const { y } = curveScale(E.clipS, 150, 56);
    expect([y(100), y(0), y(29), y(76)]).toEqual([3, 53, 38.5, 15]);
    // the end label 15 under the line's end, kept 3 inside the bottom: the sketch's 53 and 30
    expect([endLabelY(y(29), 56), endLabelY(y(76), 56)]).toEqual([53, 30]);
  });

  it("puts the point on the drawn curve: its y is the curve's y at its x, at the points and between them", () => {
    for (const key of ["flop", "hit"] as const) {
      for (const width of [115, 150, 161]) {
        const d = curvePath(E[key].points, E.clipS, width, 56);
        const segs = segmentsOf(d);
        const { x, y } = curveScale(E.clipS, width, 56);
        // through every point as written in the path (2 decimals)
        for (const [t, pct] of E[key].points) expect(yOnLine(segs, x(t))).toBeCloseTo(y(pct), 2);
        // and between them on the curve itself, not a straight line between its points
        for (let k = 0; k <= 40; k++) {
          const share = k / 40;
          const p = pointAt(share, width, segs);
          expect(p.x).toBeCloseTo(share * width, 9);
          expect(Math.abs(p.y - sampledY(d, p.x))).toBeLessThan(0.01);
        }
      }
    }
    // between the flop's 0:03 and 0:05 points the curve bows away from the chord
    const segs = segmentsOf(SKETCH.flop);
    const mid = yOnLine(segs, 60);
    expect(Math.abs(mid - (27.5 + 30.5) / 2)).toBeGreaterThan(0.3);
    // out of range clamps to the ends
    expect(pointAt(-1, 150, segs).x).toBe(0);
    expect(pointAt(-1, 150, segs).y).toBeCloseTo(3, 6);
    expect(pointAt(2, 150, segs).y).toBeCloseTo(38.5, 6);
  });

  it("cuts the scenes' strip by the app's SceneStrip rules: as wide as its time less 3 (none after the last), never under 5, the frame repeated", () => {
    expect(STRIP_H).toBe(30);
    const at150 = sceneTiles(E.scenes, E.clipS, 150, 30);
    expect(at150.map(({ left, width, copies }) => ({ left, width, copies }))).toEqual([
      { left: 0, width: 42, copies: 2 },
      { left: 45, width: 42, copies: 2 },
      { left: 90, width: 60, copies: 3 },
    ]);
    // never thinner than 5
    expect(sceneTiles(E.scenes, E.clipS, 20, 30).map((t) => t.width)).toEqual([5, 5, 8]);
    // the same tiles the app's own strip draws, at every width the pair takes
    for (const width of [115, 150, 161]) {
      const model = {
        clipS: E.clipS,
        audience: { clipS: E.clipS, scenes: E.scenes.map(([t0, t1], index) => ({ index, t0, t1, frame: E.flop.frames[index] })) },
        verdict: { scene: 0 },
      } as unknown as VideoModel;
      const { container } = render(<SceneStrip model={model} width={width} height={30} />);
      const app = [...container.querySelectorAll<HTMLElement>("[data-scene]")].map(tileOf);
      cleanup();
      const ours = render(<FlopToViral allowMock />);
      const [flop] = within(ours.container).getAllByRole("region");
      // (the pair's card is 150 wide here: happy-dom measures nothing, so compare the rule at this width directly)
      const mine = sceneTiles(E.scenes, E.clipS, width, 30).map((t) => ({ left: Number(t.left.toFixed(1)), width: Number(t.width.toFixed(1)), copies: t.copies }));
      expect(mine).toEqual(app);
      if (width === 150) expect([...flop!.querySelectorAll<HTMLElement>("[data-scene]")].map(tileOf)).toEqual(app);
      cleanup();
    }
  });
});

describe("the pair in motion", () => {
  it("moves the point and the strip's playhead with each clip's own time, on the drawn line, dimming the scenes not reached", async () => {
    const { allInView } = stubObservers();
    const { container } = render(<FlopToViral allowMock />);
    const [flopCard, hitCard] = within(container).getAllByRole("region");
    const flopVideo = flopCard!.querySelector("video")!;
    const hitVideo = hitCard!.querySelector("video")!;
    // at rest the point sits at 0:00 on the line's start, the strip's first scene lit, the others dim
    expect(translateOf(flopCard!.querySelector("[data-point]")!)).toEqual({ x: 0, y: 3 });
    expect([...flopCard!.querySelectorAll("[data-scene]")].map((t) => t.hasAttribute("data-ahead"))).toEqual([false, true, true]);

    setClip(flopVideo, 3.6);
    setClip(hitVideo, 8.25);
    allInView();
    for (const [card, share] of [
      [flopCard!, 0.36],
      [hitCard!, 0.825],
    ] as const) {
      await vi.waitFor(() => expect(translateOf(card.querySelector("[data-point]")!)!.x).toBeCloseTo(share * 150, 2));
      const p = translateOf(card.querySelector("[data-point]")!)!;
      const d = card.querySelector("[data-line]")!.getAttribute("d")!;
      // the dot's y is the drawn path's y at its x
      expect(Math.abs(p.y - sampledY(d, p.x))).toBeLessThan(0.01);
      // the strip's playhead stands at the same x
      expect((card.querySelector("[data-playhead]") as HTMLElement).style.transform).toBe(`translateX(${(share * 150).toFixed(2)}px)`);
    }
    // 0:03.6 has reached the second scene, not the third; 0:08.25 has reached all three
    expect([...flopCard!.querySelectorAll("[data-scene]")].map((t) => t.hasAttribute("data-ahead"))).toEqual([false, false, true]);
    expect([...hitCard!.querySelectorAll("[data-scene]")].map((t) => t.hasAttribute("data-ahead"))).toEqual([false, false, false]);

    // a second time: the loop wrapped to 0:01.2
    setClip(flopVideo, 1.2);
    await vi.waitFor(() => expect(translateOf(flopCard!.querySelector("[data-point]")!)!.x).toBeCloseTo(18, 2));
    const p = translateOf(flopCard!.querySelector("[data-point]")!)!;
    expect(Math.abs(p.y - sampledY(SKETCH.flop, 18))).toBeLessThan(0.01);
    expect([...flopCard!.querySelectorAll("[data-scene]")].map((t) => t.hasAttribute("data-ahead"))).toEqual([false, true, true]);
  });

  it("holds the point under the page's pause", async () => {
    const { allInView } = stubObservers();
    const { container } = render(<FlopToViral allowMock />);
    const [flopCard] = within(container).getAllByRole("region");
    const video = flopCard!.querySelector("video")!;
    setClip(video, 5);
    allInView();
    await vi.waitFor(() => expect(translateOf(flopCard!.querySelector("[data-point]")!)!.x).toBeCloseTo(75, 2));
    try {
      act(() => setPaused(true));
      setClip(video, 9);
      await new Promise((r) => setTimeout(r, 80));
      expect(translateOf(flopCard!.querySelector("[data-point]")!)!.x).toBeCloseTo(75, 2);
    } finally {
      act(() => setPaused(false));
    }
  });

  it("counts the scores up and draws the lines once, the first time the cards come on screen", async () => {
    const { allInView } = stubObservers();
    const { container } = render(<FlopToViral allowMock />);
    const cards = container.querySelector<HTMLElement>("[data-reveal='cards']")!;
    // off screen as the page opened (happy-dom lays nothing out): waiting, from zero
    expect(cards.dataset.phase).toBe("pre");
    expect([...cards.querySelectorAll("[data-score]")].map((s) => s.textContent)).toEqual(["0", "0"]);
    allInView();
    expect(cards.dataset.phase).toBe("run");
    await vi.waitFor(() => expect([...cards.querySelectorAll("[data-score]")].map((s) => s.textContent)).toEqual(["32", "79"]), { timeout: 4000 });
    // once: it does not go back
    allInView();
    expect(cards.dataset.phase).toBe("run");
  });

  it("with reduced motion shows the final state: no count, no draw", () => {
    stubObservers();
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("reduce"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { container } = render(<FlopToViral allowMock />);
    expect(container.querySelectorAll("[data-reveal]")).toHaveLength(1);
    for (const el of container.querySelectorAll<HTMLElement>("[data-reveal]")) expect(el.dataset.phase).toBeUndefined();
    expect([...container.querySelectorAll("[data-score]")].map((s) => s.textContent)).toEqual(["32", "79"]);
  });
});
