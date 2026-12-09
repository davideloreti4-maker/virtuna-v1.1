/** @vitest-environment happy-dom */

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useKeyboardViewport } from "../use-keyboard-viewport";

/** jsdom has no visual viewport: a stand-in with the three numbers the hook reads, and its events. */
class FakeViewport extends EventTarget {
  height = 844;
  offsetTop = 0;
  scale = 1;
}

let vv: FakeViewport;
const root = () => document.documentElement;

function Harness() {
  useKeyboardViewport();
  return (
    <>
      <textarea aria-label="Message" />
      <button type="button">Send</button>
      <input type="checkbox" aria-label="Pick" />
    </>
  );
}

/** The keyboard slides up (or down): the viewport's numbers change and it says so; one frame passes. */
async function keyboard(height: number, offsetTop: number) {
  vv.height = height;
  vv.offsetTop = offsetTop;
  await act(async () => {
    vv.dispatchEvent(new Event("resize"));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
}

beforeEach(() => {
  vv = new FakeViewport();
  Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
  // The layout viewport keeps its height; on iOS `innerHeight` follows the keyboard, so make it
  // follow here too: the hook must not read it.
  Object.defineProperty(document.documentElement, "clientHeight", { value: 844, configurable: true });
  Object.defineProperty(window, "innerHeight", { get: () => vv.height, configurable: true });
});

afterEach(() => {
  cleanup();
  root().classList.remove("kb-open");
  root().style.removeProperty("--vv-h");
  root().style.removeProperty("--vv-top");
});

describe("useKeyboardViewport: the frame takes the part above the phone's keyboard (owner 2026-12-09)", () => {
  it("while typing with the keyboard up, marks the page and gives the visible part's height and offset", async () => {
    const { getByRole } = render(<Harness />);
    act(() => getByRole("textbox").focus());
    await keyboard(500, 300);
    expect(root()).toHaveClass("kb-open");
    expect(root().style.getPropertyValue("--vv-h")).toBe("500px");
    expect(root().style.getPropertyValue("--vv-top")).toBe("300px");
    // Safari keeps panning while the keyboard settles: the offset follows.
    vv.offsetTop = 280;
    await act(async () => {
      vv.dispatchEvent(new Event("scroll"));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    });
    expect(root().style.getPropertyValue("--vv-top")).toBe("280px");
  });

  it("lets go when the keyboard goes down, and puts back the page Safari scrolled for it", async () => {
    const scrolls: Array<[number, number]> = [];
    const scrollTo = window.scrollTo;
    window.scrollTo = ((x: number, y: number) => {
      scrolls.push([x, y]);
      Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    }) as typeof window.scrollTo;
    try {
      const { getByRole } = render(<Harness />);
      act(() => getByRole("textbox").focus());
      await keyboard(500, 300);
      expect(scrolls).toEqual([]);
      // Down again; Safari leaves the page scrolled 377.
      Object.defineProperty(window, "scrollY", { value: 377, configurable: true });
      await keyboard(844, 0);
      expect(root()).not.toHaveClass("kb-open");
      expect(root().style.getPropertyValue("--vv-h")).toBe("");
      expect(scrolls).toEqual([[0, 0]]);
      // Settled: no more scrolling on later viewport events.
      await keyboard(844, 0);
      await keyboard(844, 0);
      expect(scrolls).toEqual([[0, 0]]);
    } finally {
      window.scrollTo = scrollTo;
      Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    }
  });

  it("does nothing without a text field in focus, for a small gap (the toolbar), or while pinch-zoomed", async () => {
    const { getByRole } = render(<Harness />);
    // The viewport shrinks with a button in focus: no keyboard of ours.
    act(() => getByRole("button", { name: "Send" }).focus());
    await keyboard(500, 0);
    expect(root()).not.toHaveClass("kb-open");
    act(() => getByRole("checkbox").focus());
    await keyboard(500, 0);
    expect(root()).not.toHaveClass("kb-open");
    // A text field, but only the browser's toolbar took the room.
    act(() => getByRole("textbox").focus());
    await keyboard(780, 0);
    expect(root()).not.toHaveClass("kb-open");
    // Zoomed in: the viewport is small because of the zoom, not a keyboard.
    vv.scale = 2;
    await keyboard(420, 0);
    expect(root()).not.toHaveClass("kb-open");
  });

  it("cleans up when it unmounts", async () => {
    const { getByRole, unmount } = render(<Harness />);
    act(() => getByRole("textbox").focus());
    await keyboard(500, 300);
    unmount();
    expect(root()).not.toHaveClass("kb-open");
    expect(root().style.getPropertyValue("--vv-top")).toBe("");
  });
});
