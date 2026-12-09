/** @vitest-environment happy-dom */
import { act, cleanup, render, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { curvePath, curveScale, MiniCurve } from "@/components/thread-next/mini-curve";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { FlopToViral } from "../flop-to-viral";
import { LINE_H, LINE_W_FALLBACK, pointAt, segmentsOf, yOnLine } from "../flop-to-viral-board";
import { FLOP_TO_VIRAL, inOrder, postedAt } from "../flop-to-viral-data";
import { handleOf } from "../ledger-data";
import { setPaused } from "../pause";
import { count, SCALE } from "../scale";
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

/** The cards' figures as shown. */
const figures = (el: Element) => [...el.querySelectorAll("[data-stayed]")].map((s) => s.textContent);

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

describe("the pair under the hero's button: real posts, shown untagged (owner 2026-12-09)", () => {
  it("is no mock: drawn in production whatever LANDING_MOCK_PROOF says, with no Example tag and no mock mark", () => {
    expect("mock" in FLOP_TO_VIRAL).toBe(false);
    vi.stubEnv("VERCEL_ENV", "production");
    for (const flag of ["off", ""]) {
      vi.stubEnv("LANDING_MOCK_PROOF", flag);
      const { container, unmount } = render(<FlopToViral />);
      const root = container.querySelector<HTMLElement>("[data-vs]")!;
      expect(root).not.toBeNull();
      expect(root).not.toHaveAttribute("data-mock");
      expect(root.querySelector("[data-mock]")).toBeNull();
      expect(within(root).queryByText(WORDS.trust.mock)).toBeNull();
      // it opens on the header row: nothing over it
      expect(root.firstElementChild!.firstElementChild).toHaveAttribute("data-head");
      unmount();
    }
  });

  it("no longer goes through the mock gate or draws a mock tag", () => {
    const src = readFileSync(join(process.cwd(), "src/components/marketing/attila/flop-to-viral.tsx"), "utf8");
    expect(src).not.toMatch(/proof-gate|MockTag|allowMock|data-mock/);
  });
});

describe("the pair: what it draws and says", () => {
  it("heads each post with its views and one word, one arrow between them, no colour", () => {
    const { container } = render(<FlopToViral />);
    const head = container.querySelector("[data-vs] [data-head]")!;
    expect(head.textContent).toBe(`${WORDS.flop.views("604")}${WORDS.flop.flopped}${WORDS.flop.views("2M")}${WORDS.flop.viral}`);
    const arrow = head.querySelector("svg")!;
    expect(arrow).toHaveAttribute("aria-hidden", "true");
    expect(arrow.querySelector("path")).toHaveAttribute("d", "M3 10H42M35 3.5 42 10 35 16.5");
  });

  it("says Before / After only for a pair whose low-view post really went up first, read from the posts' TikTok ids", () => {
    // the ids' top 32 bits are the posting time: her 2M post on Nov 12, the 604 one on Dec 1 (both UTC)
    const day = (url: string) => new Date(postedAt(url)! * 1000).toISOString().slice(0, 16);
    expect(day(FLOP_TO_VIRAL.hit.url)).toBe("2026-11-12T19:41");
    expect(day(FLOP_TO_VIRAL.flop.url)).toBe("2026-12-01T03:43");
    expect(postedAt("https://www.tiktok.com/@a")).toBeNull();
    // so her pair is out of order and keeps Flopped / Went viral
    expect(inOrder(FLOP_TO_VIRAL)).toBe(false);
    // the same pair with the posts' times the other way round reads Before / After, nothing else changed
    const swapped = {
      ...FLOP_TO_VIRAL,
      flop: { ...FLOP_TO_VIRAL.flop, url: FLOP_TO_VIRAL.hit.url },
      hit: { ...FLOP_TO_VIRAL.hit, url: FLOP_TO_VIRAL.flop.url },
    };
    expect(inOrder(swapped)).toBe(true);
    const { container } = render(<FlopToViral entry={swapped} />);
    expect(container.querySelector("[data-head]")!.textContent).toBe(`${WORDS.flop.views("604")}${WORDS.flop.before}${WORDS.flop.views("2M")}${WORDS.flop.after}`);
    // a post with no readable time never reads Before / After
    expect(inOrder({ ...swapped, flop: { ...swapped.flop, url: "https://www.tiktok.com/@a" } })).toBe(false);
  });

  it("gives each post a labelled region: its clip (labelled, muted, its source given once the page runs), its @, one figure, no sentence", () => {
    const { container } = render(<FlopToViral />);
    for (const run of RUNS) {
      // the region's name carries what the live count shows over time, as one figure: how many of the 1,000 stayed
      const stayed = count(Math.round(run.points.at(-1)![1] * 10));
      const card = within(container).getByRole("region", { name: WORDS.flop.card(run.views, stayed, count(SCALE.viewersPerTest)) });
      const video = card.querySelector("video")!;
      expect(video).toHaveAttribute("aria-label", WORDS.flop.video(handleOf(run), run.views));
      expect(video.getAttribute("src")).toBeNull();
      expect(video.dataset.src).toBe(run.clip);
      expect([video.muted, video.loop, video.getAttribute("preload")]).toEqual([true, true, "none"]);
      expect(video).toHaveAttribute("playsinline");
      const still = card.querySelector("img")!;
      expect(still).toHaveAttribute("src", run.still);
      // in the first screen on a phone: fetched at once, first (hinted in the head too: flop-to-viral.tsx)
      expect(still).not.toHaveAttribute("loading", "lazy");
      expect(still).toHaveAttribute("fetchpriority", "high");
      // the @ read from the post's link, once, at the clip's foot
      expect(handleOf(run)).toBe("@meals.with.sierra");
      expect(card.textContent!.split(handleOf(run))).toHaveLength(2);
      // one figure (owner 2026-12-09: "we show 3 times the same number almost"): the viewers who stayed to the end, of
      // the 1,000 (the line's last point × 10), "of 1,000 stayed to the end" under it; no score, no "/100", no "%", no
      // live count, then the line; the card ends on the line (no scenes strip)
      expect(card.querySelector("[data-score], [data-watching], [data-scene]")).toBeNull();
      expect(card.textContent).not.toMatch(/score|\/100|%|watching/i);
      expect(card.textContent).not.toMatch(/leave by|watch to the end/i);
      const figure = card.querySelector<HTMLElement>("[data-stayed]")!.parentElement!;
      expect(figure.parentElement!.firstElementChild).toBe(figure);
      expect(figure.nextElementSibling!.querySelector("[data-line]")).not.toBeNull();
      expect(figure.parentElement!.lastElementChild).toBe(figure.nextElementSibling);
      // (its number reads 1,000 here until the reveal counts it down: the cards start off screen in happy-dom)
      expect(count(Number(figure.querySelector<HTMLElement>("[data-stayed]")!.dataset.stayed))).toBe(stayed);
      expect(figure.lastElementChild!.textContent).toBe(WORDS.flop.stayed(count(SCALE.viewersPerTest)));
      expect(WORDS.flop.stayed("1,000")).toBe("of 1,000 stayed to the end");
      // the card's name says the figure, so the figure and the line are unsaid; nothing announces itself
      expect(card.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(figure).toHaveAttribute("aria-hidden", "true");
      expect(card.querySelector("[aria-live]")).toBeNull();
    }
    expect(within(container).getAllByRole("region")).toHaveLength(2);
    // it ends with the two cards (owner 2026-12-09: no breakdown under them)
    const cards = container.querySelector("[data-reveal='cards']")!;
    expect(cards.parentElement!.lastElementChild).toBe(cards);
    expect(container.querySelector("[role='table']")).toBeNull();
    expect(container.textContent).not.toMatch(/Breakdown|Hook|Watch time|Comments/);
  });

  it("is written by the server finished: the lines drawn, the figures at their ends, true before any script", () => {
    const box = document.createElement("div");
    box.innerHTML = renderToString(<FlopToViral />);
    expect(figures(box)).toEqual(["290", "760"]);
    expect(box.querySelector("[data-phase]")).toBeNull();
  });

  it("draws the line with no coral, no band, no ticks", () => {
    const { container } = render(<FlopToViral />);
    for (const card of within(container).getAllByRole("region")) {
      const svg = card.querySelector("svg")!;
      expect(svg.querySelectorAll("path")).toHaveLength(3); // the area, the base, the line
      expect(svg.innerHTML).not.toMatch(/accent|coral|below|data-part="(band|tick|loss)"/);
    }
  });
});

describe("the pair's line and point: the app's geometry", () => {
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
});

describe("the pair in motion", () => {
  it("moves the point with each clip's own time, on the drawn line; the figures hold", async () => {
    const { allInView } = stubObservers();
    const { container } = render(<FlopToViral />);
    const [flopCard, hitCard] = within(container).getAllByRole("region");
    const flopVideo = flopCard!.querySelector("video")!;
    const hitVideo = hitCard!.querySelector("video")!;
    // at rest the point sits at 0:00 on the line's start
    expect(translateOf(flopCard!.querySelector("[data-point]")!)).toEqual({ x: 0, y: 3 });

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
    }

    // a second time: the loop wrapped to 0:01.2
    setClip(flopVideo, 1.2);
    await vi.waitFor(() => expect(translateOf(flopCard!.querySelector("[data-point]")!)!.x).toBeCloseTo(18, 2));
    const p = translateOf(flopCard!.querySelector("[data-point]")!)!;
    expect(Math.abs(p.y - sampledY(SKETCH.flop, 18))).toBeLessThan(0.01);
    // the figures are the clips' ends, whatever the clips' time
    await vi.waitFor(() => expect(figures(container)).toEqual(["290", "760"]), { timeout: 4000 });
  });

  it("holds the point under the page's pause", async () => {
    const { allInView } = stubObservers();
    const { container } = render(<FlopToViral />);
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

  it("draws the lines and counts the figures down from 1,000 once, the first time the cards come on screen", async () => {
    const { allInView } = stubObservers();
    const { container } = render(<FlopToViral />);
    const cards = container.querySelector<HTMLElement>("[data-reveal='cards']")!;
    // off screen as the page opened (happy-dom lays nothing out): waiting, undrawn, each figure at the whole 1,000
    expect(cards.dataset.phase).toBe("pre");
    expect(figures(cards)).toEqual(["1,000", "1,000"]);
    allInView();
    expect(cards.dataset.phase).toBe("run");
    await vi.waitFor(() => expect(figures(cards)).toEqual(["290", "760"]), { timeout: 4000 });
    // once: it does not go back
    allInView();
    expect(cards.dataset.phase).toBe("run");
  });

  it("with reduced motion shows the final state: no draw", () => {
    stubObservers();
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("reduce"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { container } = render(<FlopToViral />);
    expect(container.querySelectorAll("[data-reveal]")).toHaveLength(1);
    for (const el of container.querySelectorAll<HTMLElement>("[data-reveal]")) expect(el.dataset.phase).toBeUndefined();
    // the figures as the server wrote them, no count
    expect(figures(container)).toEqual(["290", "760"]);
  });
});
