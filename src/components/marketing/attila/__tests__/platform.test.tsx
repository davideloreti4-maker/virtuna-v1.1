/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { setPaused } from "../pause";
import { dwellOf, Platform } from "../platform/platform";
import { WORDS } from "../words";

const CHAPTERS = WORDS.platform.chapters;
const N = CHAPTERS.length;

afterEach(cleanup);

describe("Platform", () => {
  it("opens with the test, then the next video: four chapters in order, each title a button that selects it", () => {
    const { container } = render(<Platform />);
    expect(CHAPTERS.map((c) => c.id)).toEqual(["scroll", "audience", "strategist", "remix"]);
    const titles = [...container.querySelectorAll<HTMLButtonElement>(".pf-tx button")];
    expect(titles.map((b) => b.textContent)).toEqual(CHAPTERS.map((c) => c.title));
    fireEvent.click(titles[2]!);
    expect(titles[2]).toHaveAttribute("aria-current", "step");
    expect(container.querySelector(".pf-ch.on")).toHaveAttribute("data-chapter", "strategist");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(`${WORDS.platform.title} ${WORDS.platform.titleEnd}`);
  });

  it("has a segment per chapter over the stage, named for its chapter, that selects it too", () => {
    const { container } = render(<Platform />);
    const bars = [...container.querySelectorAll<HTMLButtonElement>(".pf-bar")];
    expect(bars.map((b) => b.getAttribute("aria-label"))).toEqual(CHAPTERS.map((c) => c.title));
    expect(bars[0]).toHaveAttribute("aria-current", "step");
    fireEvent.click(bars[3]!);
    expect(bars[3]).toHaveAttribute("aria-current", "step");
    expect(container.querySelector(".pf-ch.on")).toHaveAttribute("data-chapter", "remix");
    /* the ones before the active one are drawn full */
    expect(bars.slice(0, 3).every((b) => b.classList.contains("done"))).toBe(true);
  });

  it("gives every chapter its panel, in the words' order, each a screen of the app in its frame", () => {
    const { container } = render(<Platform />);
    const chapters = [...container.querySelectorAll<HTMLElement>(".pf-ch")];
    expect(chapters.map((c) => c.dataset.chapter)).toEqual(CHAPTERS.map((c) => c.id));
    for (const c of chapters) expect(c.querySelector(".pf-pn > .ax-screen"), c.dataset.chapter).not.toBeNull();
  });

  it("puts no control of the imitated app in the page: the story's own buttons are its titles, its segments and its pause", () => {
    const { container } = render(<Platform />);
    expect(container.querySelectorAll(".pf-pn button, .pf-pn a, .pf-pn input, .pf-pn textarea")).toHaveLength(0);
    expect(screen.getAllByRole("button")).toHaveLength(2 * N + 1);
  });

  it("plays nothing before it is seen", () => {
    const { container } = render(<Platform />);
    expect(container.querySelectorAll("[data-playing]")).toHaveLength(0);
  });
});

/* The browser boundaries: IntersectionObserver (the test says the story is on screen) and the clock. */
describe("the story on screen", () => {
  afterEach(() => {
    act(() => setPaused(false));
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function onScreen() {
    const observers: { cb: IntersectionObserverCallback; targets: Element[] }[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        targets: Element[] = [];
        constructor(cb: IntersectionObserverCallback) {
          observers.push({ cb, targets: this.targets });
        }
        observe(t: Element) {
          this.targets.push(t);
        }
        unobserve() {}
        disconnect() {}
        takeRecords() {
          return [];
        }
      },
    );
    return () =>
      act(() => {
        for (const o of observers)
          o.cb(o.targets.map((target) => ({ target, isIntersecting: true }) as unknown as IntersectionObserverEntry), {} as IntersectionObserver);
      });
  }
  const active = (c: HTMLElement) => c.querySelector(".pf-ch.on")?.getAttribute("data-chapter");
  const playing = (c: HTMLElement) => [...c.querySelectorAll(".pf-pn[data-playing]")].map((p) => p.closest(".pf-ch")!.getAttribute("data-chapter"));

  it("plays only the active chapter's panel, and moves on to the next once it has stood its time", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const show = onScreen();
    const { container } = render(<Platform />);
    show();
    expect(playing(container)).toEqual(["scroll"]);
    expect(container.querySelector("[data-moving]")).not.toBeNull();

    act(() => vi.advanceTimersByTime(dwellOf(0) - 1));
    expect(active(container)).toBe("scroll");
    act(() => vi.advanceTimersByTime(1));
    expect(active(container)).toBe("audience");
    expect(playing(container)).toEqual(["audience"]);

    /* round the end, back to the first */
    act(() => vi.advanceTimersByTime(dwellOf(1)));
    act(() => vi.advanceTimersByTime(dwellOf(2)));
    act(() => vi.advanceTimersByTime(dwellOf(3)));
    expect(active(container)).toBe("scroll");
  });

  it("stays on a chapter the visitor picks", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const show = onScreen();
    const { container } = render(<Platform />);
    show();
    fireEvent.click(container.querySelectorAll<HTMLButtonElement>(".pf-bar")[2]!);
    expect(active(container)).toBe("strategist");
    expect(container.querySelector("[data-held]")).not.toBeNull();
    act(() => vi.advanceTimersByTime(60_000));
    expect(active(container)).toBe("strategist");
    expect(playing(container)).toEqual(["strategist"]);
  });

  it("plays nothing and keeps its place while paused, then goes on with the time that was left", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const show = onScreen();
    const { container } = render(<Platform />);
    show();
    act(() => vi.advanceTimersByTime(dwellOf(0) - 500));
    act(() => setPaused(true));
    expect(playing(container)).toEqual([]);
    act(() => vi.advanceTimersByTime(60_000));
    expect(active(container)).toBe("scroll");

    fireEvent.click(screen.getByRole("button", { name: "Play animation" }));
    expect(playing(container)).toEqual(["scroll"]);
    act(() => vi.advanceTimersByTime(500));
    expect(active(container)).toBe("audience");
  });

  it("has one pause control, inside the story", () => {
    const { container } = render(<Platform />);
    const controls = screen.getAllByRole("button", { name: "Pause animation" });
    expect(controls).toHaveLength(1);
    expect(container.querySelector(".pf-pin")).toContainElement(controls[0]!);
  });
});
