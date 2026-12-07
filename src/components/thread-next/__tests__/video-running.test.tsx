/** @vitest-environment happy-dom */

/**
 * VideoRunning — the live video turn while it simulates (spec §4.5, P8): the staged file's
 * thumbnail, a clock from the moment the card appeared, "uploading" until the run has an id and
 * what to expect after ("of about a minute", then "taking longer"), and "Watch it run" once there is a run to open. Timers are faked for the clock.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { DOTS, VideoRunning } from "../video-running";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("VideoRunning", () => {
  it("a link run (no file) shows the post's cover once fetched (loading audit L8); without one, the plain tile", () => {
    const { container, rerender } = render(<VideoRunning file={null} analysisId="run-1" />);
    expect(container.querySelector('[data-part="thumb"] img')).toBeNull();
    rerender(<VideoRunning file={null} analysisId="run-1" cover="https://p.test/cover.jpg" />);
    expect(container.querySelector('[data-part="thumb"] img')?.getAttribute("src")).toBe("https://p.test/cover.jpg");
  });

  it("without an id: 'uploading', a clock from 0:00, no link", () => {
    render(<VideoRunning file={null} analysisId={null} />);
    expect(screen.getByText("uploading")).toBeInTheDocument();
    expect(screen.getByText("0:00")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Watch it run/ })).toBeNull();
    act(() => {
      vi.advanceTimersByTime(41_000);
    });
    expect(screen.getByText("0:41")).toBeInTheDocument();
  });

  it("with an id: what to expect, and 'Watch it run' to the result", () => {
    render(<VideoRunning file={null} analysisId="run-1" />);
    expect(screen.getByText("of about a minute")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Watch it run" });
    expect(link).toHaveAttribute("href", "/simulation/run-1");
    expect(link).not.toHaveTextContent(/credit/);
  });

  it("keeps its clock when the id arrives", () => {
    const { rerender } = render(<VideoRunning file={null} analysisId={null} />);
    act(() => {
      vi.advanceTimersByTime(12_000);
    });
    rerender(<VideoRunning file={null} analysisId="run-1" />);
    expect(screen.getByText("0:12")).toBeInTheDocument();
    expect(screen.getByText("of about a minute")).toBeInTheDocument();
  });

  it("past 90 seconds it says so, and keeps counting", () => {
    render(<VideoRunning file={null} analysisId="run-1" />);
    act(() => {
      vi.advanceTimersByTime(90_000);
    });
    expect(screen.getByText("of about a minute")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(screen.getByText("taking longer")).toBeInTheDocument();
    expect(screen.getByText("1:32")).toBeInTheDocument();
    expect(screen.queryByText("of about a minute")).toBeNull();
  });

  it("a slow upload does not count against the run: 'taking longer' is 90 seconds after the run's id arrived", () => {
    const { rerender } = render(<VideoRunning file={null} analysisId={null} />);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    rerender(<VideoRunning file={null} analysisId="run-1" />);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    // Two minutes on the clock, one of them the run's.
    expect(screen.getByText("2:00")).toBeInTheDocument();
    expect(screen.getByText("of about a minute")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(32_000);
    });
    expect(screen.getByText("taking longer")).toBeInTheDocument();
  });

  describe("the dial: a clock face for the run's first minute (owner 2026-12-07)", () => {
    const realMatchMedia = window.matchMedia;
    const motion = (allowed: boolean) => {
      window.matchMedia = ((query: string) => ({
        matches: query.includes("no-preference") ? allowed : !allowed,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
    };
    afterEach(() => {
      window.matchMedia = realMatchMedia;
    });
    const dial = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-part="run-dial"]')!;
    const lit = (c: HTMLElement) => dial(c).querySelectorAll("circle[data-on]").length;
    const moving = (c: HTMLElement) => [...dial(c).querySelectorAll("circle")].filter((dot) => dot.getAttribute("class")!.includes("animate-"));

    it("uploading: no dot lit, a band of light runs round all of them", () => {
      motion(true);
      const { container } = render(<VideoRunning file={null} analysisId={null} />);
      expect(dial(container).dataset.phase).toBe("uploading");
      expect(lit(container)).toBe(0);
      expect(moving(container)).toHaveLength(DOTS);
    });

    it("running: the dots light one by one over the minute, the next one breathing", () => {
      motion(true);
      const { container } = render(<VideoRunning file={null} analysisId="run-1" />);
      expect(dial(container).dataset.phase).toBe("running");
      expect(lit(container)).toBe(0);
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(lit(container)).toBe(DOTS / 2);
      const next = moving(container);
      expect(next).toHaveLength(1);
      expect(next[0]).toBe(dial(container).querySelectorAll("circle")[DOTS / 2]);
    });

    it("past the minute every dot is lit and the band runs round again; the words still say what to expect", () => {
      motion(true);
      const { container } = render(<VideoRunning file={null} analysisId="run-1" />);
      act(() => {
        vi.advanceTimersByTime(61_000);
      });
      expect(dial(container).dataset.phase).toBe("over");
      expect(lit(container)).toBe(DOTS);
      expect(moving(container)).toHaveLength(DOTS);
      expect(screen.getByText("of about a minute")).toBeInTheDocument();
    });

    it("every motion is motion-safe; with reduced motion nothing moves, and the thumbnail has no band", () => {
      motion(true);
      const live = render(<VideoRunning file={null} analysisId="run-1" />);
      const animated = [...live.container.querySelectorAll("[class*='animate-']")];
      expect(animated.length).toBeGreaterThan(0);
      for (const el of animated) {
        for (const name of el.getAttribute("class")!.split(/\s+/).filter((c) => c.includes("animate-"))) {
          expect(name).toMatch(/^motion-safe:animate-\[result-/);
        }
      }
      expect(live.container.querySelector('[data-part="sweep"]')).not.toBeNull();
      live.unmount();

      motion(false);
      const still = render(<VideoRunning file={null} analysisId={null} />);
      expect(still.container.querySelector("[class*='animate-']")).toBeNull();
      expect(still.container.querySelector('[data-part="sweep"]')).toBeNull();
    });

    it("stands where the done card's compact gauge lands: 104 wide, its label one line under the arc", () => {
      render(<VideoRunning file={null} analysisId="run-1" />);
      const d = document.querySelector<HTMLElement>('[data-part="run-dial"]')!;
      expect(d.style.width).toBe("104px");
      expect(d.querySelectorAll("circle")).toHaveLength(DOTS);
      expect(d.querySelector("svg")!.nextElementSibling!.textContent).toBe("of about a minute");
    });

    it("says what it is building, beside the dial", () => {
      render(<VideoRunning file={null} analysisId="run-1" />);
      expect(screen.getByText("Building your 1,000 viewers")).toBeInTheDocument();
      expect(screen.getByText("Each one watches until they would swipe away.")).toBeInTheDocument();
    });
  });

  it("starts from a given moment", () => {
    render(<VideoRunning file={null} analysisId="run-1" startedAt={Date.now() - 41_000} />);
    expect(screen.getByText("0:41")).toBeInTheDocument();
  });

  it("the label is politely live; the clock is not", () => {
    render(<VideoRunning file={null} analysisId="run-1" />);
    expect(screen.getByText("of about a minute").closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByText("0:00").closest("[aria-live]")).toBeNull();
  });

  it("stops its clock when it goes", () => {
    const { unmount } = render(<VideoRunning file={null} analysisId={null} />);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("has no axe violations", async () => {
    vi.useRealTimers();
    const { container } = render(<VideoRunning file={null} analysisId="run-1" />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});
