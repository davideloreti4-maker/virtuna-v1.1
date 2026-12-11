/** @vitest-environment happy-dom */
import { act, cleanup, render, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RING_ORDER } from "../hero/film-data";
import { HeroLoop } from "../hero-loop/hero-loop";
import { LOOP_PAIRS, type LoopPair } from "../hero-loop/loop-data";
import { LOOP_MS, type LoopBeat, nextBeat, pctAt, ROUND_MS, stayedOf } from "../hero-loop/loop-script";
import { inOrder, pairView, ringOf, sentenceOf } from "../hero-loop/loop-view";
import { setPaused } from "../pause";
import { WORDS } from "../words";

afterEach(() => {
  cleanup();
  setPaused(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Every observer the page makes; `allInView` puts everything observed on screen. */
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
  return {
    allInView: () =>
      act(() => {
        for (const o of [...made]) if (o.els.length) o.cb(o.els.map((target) => ({ target, isIntersecting: true }) as unknown as IntersectionObserverEntry), {} as IntersectionObserver);
      }),
  };
}

/** happy-dom plays nothing: a clip's play() resolves, and the test can see which clips were asked to play. */
function stubClips() {
  const playing = new Set<HTMLVideoElement>();
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    playing.add(this as HTMLVideoElement);
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    playing.delete(this as HTMLVideoElement);
  });
  return playing;
}

/** The example pairs with clips of their own (made-up paths; happy-dom loads nothing): the loop as it plays a real pair. */
const CLIPPED: readonly LoopPair[] = LOOP_PAIRS.map((p, i) => ({
  ...p,
  before: { ...p.before, clip: `/t/b${i}.mp4`, still: `/t/b${i}.webp` },
  after: { ...p.after, clip: `/t/a${i}.mp4`, still: `/t/a${i}.webp` },
}));

const beatOf = (el: Element) => (el.querySelector("[data-loop]") as HTMLElement).dataset.beat as LoopBeat;

/** Steps the fake clock `ms` and lets React apply what the timers set. */
const step = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("the loop's script (loop-script.ts)", () => {
  it("opens on the result, replays that pair's test once, then moves pair to pair", () => {
    const walk = (from: LoopBeat, opening: boolean, n: number) => {
      const out: string[] = [];
      let b = from;
      let o = opening;
      for (let i = 0; i < n; i++) {
        const { next, ms } = nextBeat(b, o);
        out.push(`${b}:${ms}`);
        if (b === "closing") o = false;
        b = next;
      }
      return out;
    };
    // the first round: the page's result held 2.6 s, then the same pair's test (no swap)
    expect(walk("result", true, 7)).toEqual(["result:2600", "closing:550", "solo:450", "test:2000", "tested:1000", "tuck:300", "result:4500"]);
    // every later round swaps to the next pair after the close
    expect(walk("result", false, 3)).toEqual(["result:4500", "closing:550", "swap:240"]);
    expect(nextBeat("swap", false).next).toBe("solo");
    // one pair a round of about 9 s: three pairs in under half a minute
    expect(ROUND_MS).toBe(9040);
    expect(3 * ROUND_MS).toBeLessThan(30_000);
  });

  it("reads the share still watching between the test's points, and the viewers left at the end", () => {
    const pts = [[0, 100], [2, 58], [6, 31]] as const;
    expect(pctAt(pts, 0)).toBe(100);
    expect(pctAt(pts, 1)).toBe(79);
    expect(pctAt(pts, 4)).toBe(44.5);
    expect(pctAt(pts, 99)).toBe(31);
    expect(stayedOf(pts)).toBe(310);
  });
});

describe("the pairs' tests hold together (loop-data.ts: the stand-ins now, the owner's pairs later)", () => {
  it.each(LOOP_PAIRS.map((p, i) => [i, p] as const))("pair %i: the groups are the 1,000, and they leave as the line drops", (_i, pair) => {
    const t = pair.before.test;
    expect(t.groups.reduce((a, g) => a + g.share, 0)).toBe(100);
    // at each second a group leaves, the groups gone by then are the share the line has lost by then (the app's
    // audience panel and its line tell one story); at the end, those still watching are the ones who stay
    const times = [...new Set(t.groups.flatMap((g) => (g.goneBy == null ? [] : [g.goneBy])))];
    for (const s of times) {
      const gone = t.groups.filter((g) => g.goneBy != null && g.goneBy <= s).reduce((a, g) => a + g.share, 0);
      expect(gone, `gone by 0:0${s}`).toBeCloseTo(100 - pctAt(t.points, s), 0);
    }
    const kept = t.groups.filter((g) => g.goneBy == null).reduce((a, g) => a + g.share, 0);
    expect(kept).toBeCloseTo(pctAt(t.points, t.seconds), 0);
    for (const g of t.groups) if (g.goneBy != null) expect(g.goneBy).toBeLessThanOrEqual(t.seconds);
    // the moment names a time some group left at
    expect(t.groups.some((g) => g.goneBy === t.momentAt)).toBe(true);
    // both lines start at everyone watching
    expect(t.points[0]).toEqual([0, 100]);
    expect(pair.after.test.points[0]).toEqual([0, 100]);
  });
});

describe("the panels' pieces (loop-view.ts): the app's own, worked out on the server", () => {
  const test = LOOP_PAIRS[0]!.before.test;

  it("draws the ring as the app does: 1,000 dots, a wedge per group in the app's order, who left in their look", () => {
    const ring = ringOf(test);
    const dots = ring.wedges.flatMap((w) => w.arcs).reduce((a, arc) => a + arc.n, 0);
    expect(dots).toBe(1000);
    expect(ring.wedges).toHaveLength(test.groups.length);
    const names = [...test.groups].sort((a, b) => RING_ORDER.indexOf(a.name) - RING_ORDER.indexOf(b.name)).map((g) => g.name);
    ring.wedges.forEach((w, i) => {
      const g = test.groups.find((x) => x.name === names[i])!;
      // gone in the named moment: coral; gone later: dark; staying: watching, with no leave time
      expect(w.look).toBe(g.goneBy == null ? "w" : g.goneBy === test.momentAt ? "c" : "l");
      expect(w.at).toBe(g.goneBy == null ? null : g.goneBy / test.seconds);
    });
  });

  it("says the moment in the app's words", () => {
    expect(sentenceOf(test)).toBe("42% leave by 0:02.");
    expect(sentenceOf(LOOP_PAIRS[1]!.before.test)).toBe("A quarter leave by 0:01.");
    expect(sentenceOf(LOOP_PAIRS[2]!.before.test)).toBe("Half leave by 0:03.");
  });

  it("lists who left first (earliest, then largest) and who stayed (largest), two each", () => {
    const v = pairView(LOOP_PAIRS[1]!, 1);
    expect(v.before.test.left.map((g) => g.name)).toEqual(["Fast scrollers", "From other niches"]);
    expect(v.before.test.left.every((g) => g.look === "c")).toBe(true);
    expect(v.before.test.kept.map((g) => g.name)).toEqual(["Savers", "Commenters"]);
    expect([v.before.test.stayedText, v.after.test.stayedText]).toEqual(["440", "840"]);
  });

  it("says Before / After only for a pair posted in that order, read from the TikTok ids", () => {
    const nov12 = "https://www.tiktok.com/@a/video/7707372427768040717";
    const dec1 = "https://www.tiktok.com/@a/video/7714176216823090446";
    expect(inOrder(nov12, dec1)).toBe(true);
    expect(inOrder(dec1, nov12)).toBe(false);
    expect(inOrder("", dec1)).toBe(false);
    const real: LoopPair = { ...LOOP_PAIRS[0]!, mock: undefined, before: { ...LOOP_PAIRS[0]!.before, url: dec1 }, after: { ...LOOP_PAIRS[0]!.after, url: nov12 } };
    expect(pairView(real, 0).ordered).toBe(false);
  });
});

describe("the hero's loop (hero-loop.tsx)", () => {
  it("draws its example pairs only where mocks are allowed, and then under the page's Example tag", () => {
    // mocks off (production with LANDING_MOCK_PROOF=off): with only example pairs in the list, nothing in its place
    expect(render(<HeroLoop allowMock={false} />).container.innerHTML).toBe("");
    cleanup();
    stubObservers();
    const { container } = render(<HeroLoop allowMock />);
    const loop = container.querySelector<HTMLElement>("[data-loop]")!;
    expect(loop).toHaveAttribute("data-mock");
    const tag = within(loop).getByText(WORDS.trust.mock);
    expect(tag.closest("[aria-hidden='true'], [hidden]")).toBeNull();
    // a real pair passes whatever the switch says, untagged
    cleanup();
    const real: LoopPair = { ...CLIPPED[0]!, mock: undefined };
    const { container: c2 } = render(<HeroLoop pairs={[real, ...LOOP_PAIRS]} allowMock={false} />);
    expect(c2.querySelector("[data-loop]")).not.toHaveAttribute("data-mock");
    expect(c2.textContent).not.toContain(WORDS.trust.mock);
    expect(c2.querySelectorAll("[data-loop] video")).toHaveLength(2);
  });

  it("shows an example pair's phones empty: no picture, no clip, a quiet play mark (owner 2026-12-11)", () => {
    stubObservers();
    const { container } = render(<HeroLoop allowMock />);
    expect(container.querySelectorAll("[data-loop] img, [data-loop] video")).toHaveLength(0);
    const phones = container.querySelectorAll("[data-loop] [data-empty]");
    expect(phones).toHaveLength(2 * LOOP_PAIRS.length);
    for (const ph of phones) expect(ph.querySelector("svg")).not.toBeNull();
  });

  it("opens on the result: both posts with their views and figures, the panels out of a reader's way, each pair said once", () => {
    stubObservers();
    const { container } = render(<HeroLoop allowMock />);
    expect(beatOf(container)).toBe("result");
    const loop = within(container).getByRole("group", { name: WORDS.loop.label });
    const [first] = LOOP_PAIRS;
    expect(loop.textContent).toContain(WORDS.loop.views(first!.before.views));
    expect(loop.textContent).toContain(WORDS.loop.views(first!.after.views));
    // example pairs say so on the page
    expect(within(loop).getByText(WORDS.trust.mock)).toBeInTheDocument();
    // the reader's list: each pair once, with the test's sentence
    const items = within(loop).getAllByRole("listitem").filter((li) => li.textContent!.startsWith("Before:"));
    expect(items).toHaveLength(LOOP_PAIRS.length);
    expect(items[0]!.textContent).toBe(
      WORDS.loop.pair(first!.before.views, "310", first!.after.views, "790", "1,000", "42% leave by 0:02."),
    );
    expect(container.querySelector("[data-loop] > [aria-hidden='true']")).not.toBeNull();
  });

  it("plays its beats on screen: the same pair's test first, then the next pair", () => {
    vi.useFakeTimers();
    const { allInView } = stubObservers();
    const playing = stubClips();
    const { container } = render(<HeroLoop pairs={CLIPPED} allowMock />);
    allInView();
    // the first pair's clips start at once (the first screen on a phone)
    const clips = [...container.querySelectorAll<HTMLVideoElement>("video[data-pair='0']")];
    expect(clips.every((v) => v.getAttribute("src"))).toBe(true);
    expect([...playing].length).toBe(2);
    step(LOOP_MS.firstHold);
    expect(beatOf(container)).toBe("closing");
    step(LOOP_MS.closing);
    expect(beatOf(container)).toBe("solo");
    // alone in the middle, only the before plays
    expect([...playing].map((v) => v.dataset.side)).toEqual(["before"]);
    step(LOOP_MS.solo);
    expect(beatOf(container)).toBe("test");
    // the next pair's clips load while this one is tested
    expect(container.querySelector("video[data-pair='1']")!.getAttribute("src")).toBeTruthy();
    for (const [ms, then] of [[LOOP_MS.test, "tested"], [LOOP_MS.tested, "tuck"], [LOOP_MS.tuck, "result"], [LOOP_MS.hold, "closing"], [LOOP_MS.closing, "swap"]] as const) {
      step(ms);
      expect(beatOf(container)).toBe(then);
    }
    step(LOOP_MS.swap);
    expect(beatOf(container)).toBe("solo");
    expect(container.querySelector("[data-active] video")!.getAttribute("data-src")).toBe(CLIPPED[1]!.after.clip);
  });

  it("holds the result under the page's pause, and goes back to it when paused mid-test", () => {
    vi.useFakeTimers();
    const { allInView } = stubObservers();
    const playing = stubClips();
    const { container } = render(<HeroLoop pairs={CLIPPED} allowMock />);
    allInView();
    step(LOOP_MS.firstHold);
    step(LOOP_MS.closing);
    step(LOOP_MS.solo);
    expect(beatOf(container)).toBe("test");
    act(() => setPaused(true));
    expect(beatOf(container)).toBe("result");
    expect((container.querySelector("[data-loop]") as HTMLElement).dataset.still).toBe("");
    expect(playing.size).toBe(0);
    for (let i = 0; i < 10; i++) step(5_000);
    expect(beatOf(container)).toBe("result");
  });

  it("with reduced motion shows the result and loads no clip", () => {
    vi.useFakeTimers();
    const { allInView } = stubObservers();
    const playing = stubClips();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
    const { container } = render(<HeroLoop pairs={CLIPPED} allowMock />);
    allInView();
    for (let i = 0; i < 10; i++) step(5_000);
    expect(beatOf(container)).toBe("result");
    expect(playing.size).toBe(0);
    expect(container.querySelectorAll("video[src]")).toHaveLength(0);
  });
});
