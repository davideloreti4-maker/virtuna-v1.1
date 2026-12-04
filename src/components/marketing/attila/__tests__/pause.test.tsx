/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Hero } from "../hero";
import styles from "../landing.module.css";
import { isPaused, setPaused, subscribePaused } from "../pause";
import { PauseControl, PausedAttr } from "../pause-control";

afterEach(() => {
  act(() => setPaused(false));
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("pause", () => {
  /* the label says what a press does; no pressed state on top of it (owner ruling 2026-12-04) */
  it("toggles the shared store and its label", () => {
    render(<PauseControl />);
    const b = screen.getByRole("button", { name: "Pause animation" });
    expect(b).not.toHaveAttribute("aria-pressed");
    fireEvent.click(b);
    expect(isPaused()).toBe(true);
    expect(b).toHaveAccessibleName("Play animation");
    expect(b).not.toHaveAttribute("aria-pressed");
    /* beyond the brief: a second press plays again */
    fireEvent.click(b);
    expect(isPaused()).toBe(false);
    expect(b).toHaveAccessibleName("Pause animation");
    expect(b).not.toHaveAttribute("aria-pressed");
  });

  it("is visually hidden until focused (class contract)", () => {
    render(<PauseControl className="spot" />);
    const b = screen.getByRole("button");
    expect(b.className).toMatch(/pz/);
    expect(styles.pz).toBeTruthy();
    expect(b).toHaveClass(styles.pz!, "spot");
    expect(b).toHaveAttribute("type", "button");
    /* nothing inline that would show it */
    expect(b.getAttribute("style")).toBeNull();
    /* the class hides it (the standard 1 x 1 clipped rule) until it has focus: happy-dom computes no layout, so the
       rule itself is the contract */
    const css = readFileSync(join(process.cwd(), "src/components/marketing/attila/landing.module.css"), "utf8");
    const hidden = /\.pz:not\(:focus\)\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(hidden).toMatch(/width:\s*1px/);
    expect(hidden).toMatch(/height:\s*1px/);
    expect(hidden).toMatch(/overflow:\s*hidden/);
    expect(hidden).toMatch(/clip-path:\s*inset\(50%\)/);
  });

  it("marks the landing root while paused", () => {
    const { container } = render(
      <div data-landing="attila">
        <PausedAttr />
      </div>,
    );
    const root = container.querySelector("[data-landing]")!;
    expect(root).not.toHaveAttribute("data-paused");
    act(() => setPaused(true));
    expect(root).toHaveAttribute("data-paused", "");
    act(() => setPaused(false));
    expect(root).not.toHaveAttribute("data-paused");
  });

  /* beyond the brief */
  it("renders nothing under reduced motion", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("prefers-reduced-motion"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { container } = render(<PauseControl />);
    expect(container).toBeEmptyDOMElement();
  });

  it("tells each listener once per change, and stops when it unsubscribes", () => {
    const cb = vi.fn();
    const off = subscribePaused(cb);
    setPaused(true);
    setPaused(true);
    expect(cb).toHaveBeenCalledTimes(1);
    off();
    setPaused(false);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(isPaused()).toBe(false);
  });
});

/* The real hero, its film on a faked clock (requestAnimationFrame and performance) and the window reported on screen
   (IntersectionObserver): the browser boundary. The control in the hero pauses the film where it is and plays it on. */
describe("the hero obeys pause", () => {
  it("holds the film while paused and plays it on", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] });
    const seen: IntersectionObserverCallback[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: IntersectionObserverCallback) {
          seen.push(cb);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
        takeRecords() {
          return [];
        }
      },
    );
    const { container } = render(<Hero />);
    const stage = container.querySelector<HTMLElement>("[data-film-window]")!;
    act(() => {
      for (const cb of seen) cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    const clock = () => Number(stage.dataset.t ?? 0);

    act(() => vi.advanceTimersByTime(2000));
    const t1 = clock();
    expect(t1).toBeGreaterThanOrEqual(1.5);

    const control = container.querySelector<HTMLElement>(".hs-tilt")!.parentElement!.querySelector("button")!;
    expect(control).toHaveAccessibleName("Pause animation");
    fireEvent.click(control);
    act(() => vi.advanceTimersByTime(3000));
    expect(clock()).toBe(t1);

    fireEvent.click(screen.getByRole("button", { name: "Play animation" }));
    act(() => vi.advanceTimersByTime(2000));
    expect(clock()).toBeGreaterThanOrEqual(t1 + 1.5);
  });
});
