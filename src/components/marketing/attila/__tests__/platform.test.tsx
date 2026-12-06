/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { setPaused } from "../pause";
import { Platform } from "../platform/platform";
import { WORDS } from "../words";

afterEach(cleanup);

describe("Platform", () => {
  it("lists the six chapters in order, each a button that selects it", () => {
    render(<Platform />);
    const titles = WORDS.platform.chapters.map((c) => c.title);
    const buttons = screen.getAllByRole("button", { name: new RegExp(titles.map((t) => t.replace(/[.?*+^$()|[\]\\]/g, "\\$&")).join("|")) });
    expect(buttons.map((b) => b.textContent!.split(".")[0] + ".")).toEqual(titles.map((t) => t.split(".")[0] + "."));
    fireEvent.click(buttons[4]!);
    expect(buttons[4]).toHaveAttribute("aria-current", "step");
  });
  it("opens a group's sheet when a group is chosen", () => {
    render(<Platform />);
    fireEvent.click(screen.getAllByRole("button", { name: /Fast scrollers/ })[0]!);
    expect(screen.getAllByText("“Show me the food in the first second or I’m gone.”").length).toBeGreaterThan(0);
  });

  /* beyond the brief: a chapter can never lose its panel, a tap really changes the sheet, nothing plays unseen */
  it("gives every chapter its panel, in the words' order", () => {
    const { container } = render(<Platform />);
    const chapters = [...container.querySelectorAll<HTMLElement>(".pf-ch")];
    expect(chapters.map((c) => c.dataset.chapter)).toEqual(WORDS.platform.chapters.map((c) => c.id));
    for (const c of chapters) expect(c.querySelector(".pf-pn")?.firstElementChild).not.toBeNull();
  });
  it("opens another group with its own words when it is tapped", () => {
    render(<Platform />);
    fireEvent.click(screen.getByRole("button", { name: /^Loyal followers/ }));
    expect(screen.getByText("“I make whatever she posts on Sunday for the whole week.”")).toBeTruthy();
    expect(screen.getByText("Stayed to the end")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Loyal followers/ })).toHaveClass("on");
    expect(screen.getByRole("button", { name: /^Fast scrollers/ })).not.toHaveClass("on");
  });
  it("plays nothing before it is seen", () => {
    const { container } = render(<Platform />);
    expect(container.querySelectorAll("[data-playing]")).toHaveLength(0);
  });
});

/* The browser boundary: IntersectionObserver, so the test says every panel is on screen (the stacked layout). */
describe("Platform and pause", () => {
  afterEach(() => {
    act(() => setPaused(false));
    vi.unstubAllGlobals();
  });

  it("plays no panel while paused, and plays them on", () => {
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
    const { container } = render(<Platform />);
    act(() => {
      for (const o of observers)
        o.cb(o.targets.map((target) => ({ target, isIntersecting: true }) as unknown as IntersectionObserverEntry), {} as IntersectionObserver);
    });
    const playing = () => container.querySelectorAll(".pf-pn[data-playing]").length;
    expect(playing()).toBe(WORDS.platform.chapters.length);

    act(() => setPaused(true));
    expect(playing()).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "Play animation" }));
    expect(playing()).toBe(WORDS.platform.chapters.length);
  });

  it("has one pause control, inside the story", () => {
    const { container } = render(<Platform />);
    const controls = screen.getAllByRole("button", { name: "Pause animation" });
    expect(controls).toHaveLength(1);
    expect(container.querySelector(".pf-pin")).toContainElement(controls[0]!);
  });
});
