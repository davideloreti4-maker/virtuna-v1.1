/** @vitest-environment happy-dom */

import { act, cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  root().style.removeProperty("--vv-top");
});

describe("useKeyboardViewport: the frame takes the part above the phone's keyboard (owner 2026-12-09)", () => {
  it("while typing with the keyboard up, marks the page and gives the visible part's offset", async () => {
    const { getByRole } = render(<Harness />);
    act(() => getByRole("textbox").focus());
    await keyboard(500, 300);
    expect(root()).toHaveClass("kb-open");
    expect(root().style.getPropertyValue("--vv-top")).toBe("300px");
    // Panned by 300 to show a 500 tall part of the 844 page: the keyboard covers 44 of its foot.
    expect(root().style.getPropertyValue("--kb-inset")).toBe("44px");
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
      expect(root().style.getPropertyValue("--vv-top")).toBe("");
      expect(root().style.getPropertyValue("--kb-inset")).toBe("");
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

// ─── Round 3 (owner 2026-12-10, "mobile in safari is still bugged out") ──────────────────────────────
// Measured in the iOS 26.2 simulator: Safari's own focus pans the page for the keyboard and reports the
// pan only when its slide ends, so the page slid out of the screen and back. A tap on a docked field is
// therefore turned into a focus that does not scroll (Safari then does not pan at all).

/** The dock's place: the phone's docks are sticky (the composer's, Home's) or absolute (Home's on a phone); from md
 *  Home's is in the page's flow (`static`, item 10). Set inline: happy-dom computes no default `position`. */
function DockHarness({ position = "sticky" }: { position?: "sticky" | "absolute" | "static" }) {
  useKeyboardViewport();
  return (
    <>
      <input aria-label="Search" />
      <div data-keyboard-dock="" style={{ position }}>
        <textarea aria-label="Message" defaultValue="draft" />
      </div>
    </>
  );
}

/** A touch event as the browser sends it: one finger at (x, y), at `at` ms. */
function touchAt(el: Element, type: "touchstart" | "touchend", x: number, y: number, at: number): Event {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const points = [{ clientX: x, clientY: y }];
  Object.defineProperty(e, type === "touchstart" ? "touches" : "changedTouches", { value: points });
  Object.defineProperty(e, "timeStamp", { value: at });
  el.dispatchEvent(e);
  return e;
}

/** A tap: down and up at about the same place, `held` ms apart, `moved` px apart. */
function tap(el: Element, { moved = 0, held = 80 }: { moved?: number; held?: number } = {}): Event {
  touchAt(el, "touchstart", 100, 600, 1000);
  return touchAt(el, "touchend", 100, 600 - moved, 1000 + held);
}

const userAgent = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent");
function asIPhone() {
  Object.defineProperty(navigator, "userAgent", {
    value: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1",
    configurable: true,
  });
}

describe("useKeyboardViewport: a docked field takes the focus where it is (owner 2026-12-10)", () => {
  afterEach(() => {
    // Back to the environment's own user agent.
    delete (navigator as unknown as Record<string, unknown>).userAgent;
    if (userAgent) Object.defineProperty(Navigator.prototype, "userAgent", userAgent);
    vi.restoreAllMocks();
  });

  it("on iOS, a tap on the docked field focuses it without scrolling, cancels the browser's focus, the caret at the end", () => {
    asIPhone();
    const focus = vi.spyOn(HTMLTextAreaElement.prototype, "focus");
    const { getByRole } = render(<DockHarness />);
    const field = getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement;
    const end = tap(field);
    expect(end.defaultPrevented).toBe(true);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([5, 5]);
  });

  it("a finger that scrolled or held is left to the browser", () => {
    asIPhone();
    const { getByRole } = render(<DockHarness />);
    const field = getByRole("textbox", { name: "Message" });
    expect(tap(field, { moved: 30 }).defaultPrevented).toBe(false);
    expect(tap(field, { held: 700 }).defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(field);
  });

  it("a field outside the dock, a field already in focus, and any field off iOS keep the browser's own focus", () => {
    asIPhone();
    const { getByRole, unmount } = render(<DockHarness />);
    expect(tap(getByRole("textbox", { name: "Search" })).defaultPrevented).toBe(false);
    const field = getByRole("textbox", { name: "Message" });
    act(() => field.focus());
    // In focus already: the tap moves the caret, the browser's way.
    expect(tap(field).defaultPrevented).toBe(false);
    unmount();
    // Not iOS (the environment's own agent): nothing is taken over.
    delete (navigator as unknown as Record<string, unknown>).userAgent;
    const again = render(<DockHarness />);
    expect(tap(again.getByRole("textbox", { name: "Message" })).defaultPrevented).toBe(false);
  });

  it("follows the keyboard at once: up on its resize, down as the field loses the focus, without waiting a frame", () => {
    const { getByRole } = render(<DockHarness />);
    const field = getByRole("textbox", { name: "Message" });
    act(() => field.focus());
    vv.height = 500;
    act(() => {
      vv.dispatchEvent(new Event("resize"));
    });
    expect(root()).toHaveClass("kb-open");
    // ✓ on the keyboard: the focus leaves for nothing; the keyboard is still up as it starts down.
    act(() => field.blur());
    expect(root()).not.toHaveClass("kb-open");
  });

  it("keeps the frame while the focus only moves from one field to the next", async () => {
    const { getByRole } = render(<DockHarness />);
    act(() => getByRole("textbox", { name: "Message" }).focus());
    await keyboard(500, 0);
    act(() => getByRole("textbox", { name: "Search" }).focus());
    expect(root()).toHaveClass("kb-open");
    await keyboard(500, 0);
    expect(root()).toHaveClass("kb-open");
  });
});

/** Two animation frames: Safari shows a still picture of the page from a focus until the second. */
async function twoFrames() {
  await act(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
  });
}

describe("useKeyboardViewport: the field rises with the keyboard, not after Safari's number (owner 2026-12-10, round 5)", () => {
  // The cover is remembered per screen: each case starts with none.
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    delete (navigator as unknown as Record<string, unknown>).userAgent;
    if (userAgent) Object.defineProperty(Navigator.prototype, "userAgent", userAgent);
    window.localStorage.clear();
  });

  it("on iOS a focus on the docked field raises it in the second frame, by a guess the first time, Safari's number then", async () => {
    asIPhone();
    const { getByRole } = render(<DockHarness />);
    const field = getByRole("textbox", { name: "Message" });
    act(() => field.focus());
    // Not in the focus's own frame: Safari is still showing the page as it was.
    expect(root()).not.toHaveClass("kb-open");
    await twoFrames();
    expect(root()).toHaveClass("kb-open");
    // No keyboard up on this screen before: 47% of the page's 844.
    expect(root().style.getPropertyValue("--kb-inset")).toBe("397px");
    // Safari tells the keyboard's size: the field goes by that.
    await keyboard(500, 0);
    expect(root().style.getPropertyValue("--kb-inset")).toBe("344px");
  });

  it("remembers the keyboard's cover on this screen for the next time", async () => {
    asIPhone();
    const { getByRole } = render(<DockHarness />);
    const field = getByRole("textbox", { name: "Message" });
    act(() => field.focus());
    await keyboard(520, 0);
    act(() => field.blur());
    await keyboard(844, 0);
    expect(root()).not.toHaveClass("kb-open");
    act(() => field.focus());
    await twoFrames();
    expect(root().style.getPropertyValue("--kb-inset")).toBe("324px");
  });

  it("is not taken back by a look at the viewport before Safari has told the keyboard's size", async () => {
    asIPhone();
    const { getByRole } = render(<DockHarness />);
    act(() => getByRole("textbox", { name: "Message" }).focus());
    await twoFrames();
    // A scroll event comes first (the keyboard not counted yet): the raise stays.
    await act(async () => {
      vv.dispatchEvent(new Event("scroll"));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    });
    expect(root()).toHaveClass("kb-open");
  });

  it("takes the guess back when no keyboard comes (a hardware one), and never raises when the focus left first", async () => {
    asIPhone();
    const { getByRole } = render(<DockHarness />);
    const field = getByRole("textbox", { name: "Message" });
    act(() => field.focus());
    await twoFrames();
    expect(root()).toHaveClass("kb-open");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 950));
    });
    expect(root()).not.toHaveClass("kb-open");
    act(() => field.blur());
    // The focus comes and goes within the still picture: nothing rises.
    act(() => field.focus());
    act(() => field.blur());
    await twoFrames();
    expect(root()).not.toHaveClass("kb-open");
  });

  it("off iOS, and for a field outside the dock, waits for the keyboard's own size", async () => {
    const first = render(<DockHarness />);
    act(() => first.getByRole("textbox", { name: "Message" }).focus());
    await twoFrames();
    expect(root()).not.toHaveClass("kb-open");
    first.unmount();
    asIPhone();
    const { getByRole } = render(<DockHarness />);
    act(() => getByRole("textbox", { name: "Search" }).focus());
    await twoFrames();
    expect(root()).not.toHaveClass("kb-open");
  });
});

// ─── Item 10 (Home from md, Claude desktop's new chat): Home's dock is in the page's flow, mid-page ─────────────────
// On an iPad (iOS's touch and keyboard at a desk's width) the dock's field is a field like any other: Safari pans for
// it, and the dock must not rise by the keyboard's height over the greeting.

/** iPadOS's Safari: it says it is a Mac, with a touch screen. */
function asIPad() {
  Object.defineProperty(navigator, "userAgent", {
    value: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15",
    configurable: true,
  });
  Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
  Object.defineProperty(navigator, "maxTouchPoints", { value: 5, configurable: true });
}

describe("useKeyboardViewport: a dock in the page's flow is no dock (Home from md on an iPad, item 10)", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    for (const key of ["userAgent", "platform", "maxTouchPoints"]) delete (navigator as unknown as Record<string, unknown>)[key];
    if (userAgent) Object.defineProperty(Navigator.prototype, "userAgent", userAgent);
    window.localStorage.clear();
    root().style.removeProperty("--kb-inset");
    vi.restoreAllMocks();
  });

  it("a static dock: its tap is the browser's own, its focus raises nothing, and with Safari's keyboard up it rises by 0", async () => {
    asIPad();
    const focus = vi.spyOn(HTMLTextAreaElement.prototype, "focus");
    const { getByRole } = render(<DockHarness position="static" />);
    const field = getByRole("textbox", { name: "Message" });
    // Not intercepted: Safari focuses it and pans for it.
    expect(tap(field).defaultPrevented).toBe(false);
    expect(focus).not.toHaveBeenCalled();
    act(() => field.focus());
    await twoFrames();
    expect(root()).not.toHaveClass("kb-open");
    // Safari's keyboard is up: the page is marked as for any field (the band follows a pan), the dock not raised.
    await keyboard(500, 0);
    expect(root()).toHaveClass("kb-open");
    expect(root().style.getPropertyValue("--kb-inset")).toBe("0px");
  });

  it.each(["sticky", "absolute"] as const)("a %s dock still is one: its tap focuses where it is, its focus raises it", async (position) => {
    asIPad();
    const focus = vi.spyOn(HTMLTextAreaElement.prototype, "focus");
    const { getByRole } = render(<DockHarness position={position} />);
    const field = getByRole("textbox", { name: "Message" });
    expect(tap(field).defaultPrevented).toBe(true);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(field);
    await twoFrames();
    expect(root()).toHaveClass("kb-open");
    expect(root().style.getPropertyValue("--kb-inset")).toBe("397px");
    await keyboard(500, 0);
    expect(root().style.getPropertyValue("--kb-inset")).toBe("344px");
  });
});

describe("globals.css: the page is exactly the frame (owner 2026-12-10)", () => {
  // The root layout's `min-h-screen` made <body> 100vh, 40px taller than the frame's 100dvh on iOS 26
  // Safari; Safari used the 40 for its keyboard and left the page scrolled by it (measured in the iOS
  // 26.2 simulator). jsdom has no layout: this pins the rule that takes the 40 away.
  const css = readFileSync(join(__dirname, "../../../app/globals.css"), "utf8");
  it("lets <body> be no taller than the app frame", () => {
    expect(css).toMatch(/body:has\(> \[data-app-frame\]\) \{\s*min-height: 0;\s*\}/);
  });
  it("keeps the frame's height and raises the docked field by what the keyboard covers, eased on a phone", () => {
    // The page goes on under the keyboard (owner 2026-12-10): no rule takes the frame's height away.
    expect(css).not.toMatch(/html\.kb-open \[data-app-frame\] \{/);
    expect(css).toMatch(/html\.kb-open \[data-keyboard-dock\] \{\s*transform: translateY\(calc\(var\(--kb-inset, 0px\) \* -1\)\);/);
    expect(css).toMatch(
      /@media \(max-width: 767\.98px\) and \(prefers-reduced-motion: no-preference\) \{\s*\[data-keyboard-dock\] \{\s*transition: transform/,
    );
    // The keyboard's own motion both ways (round 5): up on its fitted curve, down on an even one.
    expect(css).toMatch(/html\.kb-open \[data-keyboard-dock\] \{\s*transition: transform 290ms cubic-bezier\(0\.36, 0\.53, 0\.18, 0\.9\) 20ms;/);
    expect(css).toMatch(/\[data-keyboard-dock\] \{\s*transition: transform 200ms cubic-bezier\(0\.35, 0, 0\.45, 1\);/);
  });
});

// ─── Round 6 (owner 2026-12-11, "the composer or the page bugs out / moves around") ─────────────────
// Measured in the iOS 26.2 simulator: with the keyboard up the layout viewport is taller than what shows, so
// Safari lets a swipe scroll the document itself by the keyboard's height (334 on Home); the frame slid up under
// the top bar while the band and the raised field were held in place. The Claude app's screen does not move. So
// while the keyboard is up on iOS, a swipe no scroller under the finger can take is not the page's to move.

function SwipeHarness() {
  useKeyboardViewport();
  return (
    <>
      <p data-testid="plain">Good morning</p>
      <div data-testid="thread" style={{ overflowY: "auto" }}>
        <p data-testid="line">a line</p>
      </div>
      <div data-testid="carousel" style={{ overflowX: "auto" }}>
        <span data-testid="card">a card</span>
      </div>
      <div data-keyboard-dock="">
        <textarea aria-label="Message" />
      </div>
    </>
  );
}

function sized(el: HTMLElement, box: { sh?: number; ch?: number; st?: number; sw?: number; cw?: number; sl?: number }) {
  const def = (k: string, v: number | undefined) => v !== undefined && Object.defineProperty(el, k, { value: v, configurable: true });
  def("scrollHeight", box.sh);
  def("clientHeight", box.ch);
  def("scrollTop", box.st);
  def("scrollWidth", box.sw);
  def("clientWidth", box.cw);
  def("scrollLeft", box.sl);
}

/** One finger down at (100, 400) on `el`, then moved by (dx, dy): the move event, to read `defaultPrevented`. */
function swipe(el: Element, dx: number, dy: number): Event {
  const start = new Event("touchstart", { bubbles: true, cancelable: true });
  Object.defineProperty(start, "touches", { value: [{ clientX: 100, clientY: 400 }] });
  el.dispatchEvent(start);
  const move = new Event("touchmove", { bubbles: true, cancelable: true });
  Object.defineProperty(move, "touches", { value: [{ clientX: 100 + dx, clientY: 400 + dy }] });
  el.dispatchEvent(move);
  const end = new Event("touchend", { bubbles: true, cancelable: true });
  Object.defineProperty(end, "changedTouches", { value: [{ clientX: 100 + dx, clientY: 400 + dy }] });
  el.dispatchEvent(end);
  return move;
}

describe("useKeyboardViewport: the page stays put under a swipe while the keyboard is up (owner 2026-12-11)", () => {
  afterEach(() => {
    delete (navigator as unknown as Record<string, unknown>).userAgent;
    if (userAgent) Object.defineProperty(Navigator.prototype, "userAgent", userAgent);
  });

  async function keyboardUp(getByRole: (role: string, o?: object) => HTMLElement) {
    act(() => getByRole("textbox", { name: "Message" }).focus());
    await keyboard(507, 0);
    expect(root()).toHaveClass("kb-open");
  }

  it("on iOS, a swipe on a part that does not scroll is not the page's to move", async () => {
    asIPhone();
    const { getByRole, getByTestId } = render(<SwipeHarness />);
    await keyboardUp(getByRole);
    expect(swipe(getByTestId("plain"), 0, -60).defaultPrevented).toBe(true);
    expect(swipe(getByTestId("plain"), 0, 60).defaultPrevented).toBe(true);
  });

  it("a scroller with room that way takes the swipe; at its end the swipe stops there", async () => {
    asIPhone();
    const { getByRole, getByTestId } = render(<SwipeHarness />);
    await keyboardUp(getByRole);
    const thread = getByTestId("thread");
    // Room below (finger up scrolls down): the thread's swipe.
    sized(thread, { sh: 1000, ch: 400, st: 0 });
    expect(swipe(getByTestId("line"), 0, -60).defaultPrevented).toBe(false);
    // At the top, the finger moving down has no room: nothing moves.
    expect(swipe(getByTestId("line"), 0, 60).defaultPrevented).toBe(true);
    // At the end, the finger moving up has no room; down has.
    sized(thread, { st: 600 });
    expect(swipe(getByTestId("line"), 0, -60).defaultPrevented).toBe(true);
    expect(swipe(getByTestId("line"), 0, 60).defaultPrevented).toBe(false);
  });

  it("a sideways swipe on a carousel with room is the carousel's", async () => {
    asIPhone();
    const { getByRole, getByTestId } = render(<SwipeHarness />);
    await keyboardUp(getByRole);
    sized(getByTestId("carousel"), { sw: 900, cw: 390, sl: 0 });
    expect(swipe(getByTestId("card"), -80, 5).defaultPrevented).toBe(false);
    expect(swipe(getByTestId("card"), 80, 5).defaultPrevented).toBe(true);
  });

  it("leaves every swipe alone with the keyboard down, and off iOS", async () => {
    asIPhone();
    const { getByTestId, unmount } = render(<SwipeHarness />);
    expect(swipe(getByTestId("plain"), 0, -60).defaultPrevented).toBe(false);
    unmount();
    delete (navigator as unknown as Record<string, unknown>).userAgent;
    if (userAgent) Object.defineProperty(Navigator.prototype, "userAgent", userAgent);
    const second = render(<SwipeHarness />);
    act(() => second.getByRole("textbox", { name: "Message" }).focus());
    await keyboard(507, 0);
    expect(swipe(second.getByTestId("plain"), 0, -60).defaultPrevented).toBe(false);
  });
});
