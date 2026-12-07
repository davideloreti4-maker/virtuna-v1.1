/** @vitest-environment happy-dom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* WebGL is a browser boundary: the canvas is a marker. */
vi.mock("@/components/audience-lens/CortexCanvas", () => ({ default: () => <i data-testid="cortex" /> }));
/* counts when the brain's chunk is fetched (once per file: the steps below run in order in one test) */
const loaded = vi.hoisted(() => ({ n: 0 }));
vi.mock("../platform/panels/brain-canvas", async (orig) => {
  loaded.n++;
  return orig();
});

import { Platform } from "../platform/platform";
import { WORDS } from "../words";

/*
 * On desktop every panel stands in the same sticky stage (the hidden ones only invisible), so "within a screen" is
 * true of the brain as soon as the story is: the 3D brain must wait for its chapter, or the one next to it, to be the
 * active one. The story is driven the way the browser drives it: the runway's box, a scroll event, a frame.
 */
const observers: { cb: IntersectionObserverCallback; margin: string }[] = [];
let storyTop = 0;
beforeEach(() => {
  observers.length = 0;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: IntersectionObserverCallback, o?: IntersectionObserverInit) {
        observers.push({ cb, margin: o?.rootMargin ?? "" });
      }
      observe() {}
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
      root = null;
      rootMargin = "";
      thresholds = [];
    },
  );
  /* a 1440 screen: the story from 1200 px, motion allowed */
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: q === "(min-width: 1200px)",
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) =>
    kind === "webgl2" ? { getExtension: () => ({ loseContext() {} }) } : null) as never);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/* the runway is 2,000 tall; its top at `top` (the pin's sticky top is 88): chapter floor((88 - top) / 2000 * 6) */
const CHAPTERS = WORDS.platform.chapters;
/** the brain's place in the story (words.ts orders the chapters), and the runway's top with chapter `i` half way through */
const BRAIN = CHAPTERS.findIndex((c) => c.id === "brain");
const topAt = (i: number) => 88 - ((i + 0.5) / CHAPTERS.length) * 2000;
const scrollStoryTo = async (top: number) => {
  storyTop = top;
  await act(async () => {
    window.dispatchEvent(new Event("scroll"));
    await new Promise((r) => setTimeout(r, 40));
  });
};
/* long enough for a chunk that was asked for to arrive (the module's factory runs a few ticks after the import) */
const settle = () =>
  act(async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 20));
  });
const near = () =>
  act(() => {
    for (const o of observers) if (o.margin === "100% 0px") o.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
  });

describe("desktop: the 3D brain loads with its chapter, not with the stage", () => {
  it("stays out while the first chapter is active, though the stage is on screen; comes with the chapter before it", async () => {
    const { container } = render(<Platform />);
    const story = container.querySelector<HTMLElement>("[data-active]")!;
    vi.spyOn(story, "getBoundingClientRect").mockImplementation(
      () => ({ top: storyTop, bottom: storyTop + 2000, height: 2000, left: 0, right: 1440, width: 1440, x: 0, y: storyTop, toJSON() {} }) as DOMRect,
    );

    /* the story is on screen at its first chapter; the brain's panel is within a screen (it is the stage) */
    await scrollStoryTo(0);
    expect(story.dataset.active).toBe("0");
    near();
    await settle();
    expect(screen.queryByTestId("cortex")).toBeNull();
    expect(loaded.n).toBe(0);

    /* two chapters before the brain's it is still out (when the brain is the third chapter, that is the first one) */
    expect(BRAIN).toBeGreaterThanOrEqual(2);
    await scrollStoryTo(topAt(BRAIN - 2));
    expect(story.dataset.active).toBe(String(BRAIN - 2));
    near();
    await settle();
    expect(screen.queryByTestId("cortex")).toBeNull();

    /* the chapter before the brain's: the chunk comes, so the brain is drawn by the time its chapter is */
    await scrollStoryTo(topAt(BRAIN - 1));
    expect(story.dataset.active).toBe(String(BRAIN - 1));
    expect(await screen.findByTestId("cortex")).toBeTruthy();
    expect(loaded.n).toBe(1);

    /* once made, it stays, wherever the story goes */
    await scrollStoryTo(topAt(CHAPTERS.length - 1));
    expect(story.dataset.active).toBe(String(CHAPTERS.length - 1));
    expect(screen.getByTestId("cortex")).toBeTruthy();
    await scrollStoryTo(topAt(0));
    expect(story.dataset.active).toBe("0");
    expect(screen.getByTestId("cortex")).toBeTruthy();
  });
});
