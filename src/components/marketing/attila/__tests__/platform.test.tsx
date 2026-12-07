/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
vi.mock("@/components/audience-lens/CortexCanvas", () => ({ default: () => null })); // WebGL is a browser boundary
import { setPaused } from "../pause";
import { Platform } from "../platform/platform";
import { WORDS } from "../words";

afterEach(cleanup);

describe("Platform", () => {
  it("opens with the test, then the next video: six chapters in order, each a button that selects it", () => {
    render(<Platform />);
    expect(WORDS.platform.chapters.map((c) => c.id)).toEqual(["scroll", "audience", "brain", "strategist", "discover", "remix"]);
    const titles = WORDS.platform.chapters.map((c) => c.title);
    const buttons = titles.map((t) => screen.getByRole("button", { name: t }));
    fireEvent.click(buttons[4]!);
    expect(buttons[4]).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(`${WORDS.platform.title} ${WORDS.platform.titleEnd}`);
  });

  it("gives every chapter its panel, in the words' order, each a screen of the app in its frame", () => {
    const { container } = render(<Platform />);
    const chapters = [...container.querySelectorAll<HTMLElement>(".pf-ch")];
    expect(chapters.map((c) => c.dataset.chapter)).toEqual(WORDS.platform.chapters.map((c) => c.id));
    for (const c of chapters) expect(c.querySelector(".pf-pn > .ax-screen"), c.dataset.chapter).not.toBeNull();
  });

  it("puts no control of the imitated app in the page: the story's own buttons are its six titles and its pause", () => {
    const { container } = render(<Platform />);
    expect(container.querySelectorAll(".pf-pn button, .pf-pn a, .pf-pn input, .pf-pn textarea")).toHaveLength(0);
    expect(screen.getAllByRole("button")).toHaveLength(WORDS.platform.chapters.length + 1);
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
