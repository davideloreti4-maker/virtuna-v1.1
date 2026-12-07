/** @vitest-environment happy-dom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setPaused } from "../pause";
import { ROW_MS } from "../platform/panels/pack-engine";
import { Price } from "../price";
import { Pieces } from "../price/pieces";
import { createPieces, PRESS_AT } from "../price/pieces-engine";
import { START_MARGIN } from "../price/scroll-player";
import { priceWords } from "../price-words";
import { EXAMPLE_CLIP_POSTER, provenPic, SAMPLE } from "../sample";
import { WORDS } from "../words";

/*
 * The three app pieces under the plan cards: a simulated video's card, a hook pack, the top of Discover's grid. The real
 * markup and the real engine; doubled only where happy-dom has no browser: the clock (requestAnimationFrame), what is on
 * screen (IntersectionObserver, told by the test) and the screen's width and motion setting (matchMedia).
 */

const CAPTIONS = WORDS.offer.pieces.captions;
const HOOKS = SAMPLE.hooks.slice(0, 3);
const SCORES = HOOKS.map((h) => h.score);

/* ── browser doubles ── */
type Watcher = { cb: IntersectionObserverCallback; margin: string; els: Set<Element> };
let watchers: Watcher[] = [];
function stubObserver() {
  watchers = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      w: Watcher;
      constructor(cb: IntersectionObserverCallback, o?: IntersectionObserverInit) {
        this.w = { cb, margin: o?.rootMargin ?? "0px", els: new Set() };
        watchers.push(this.w);
      }
      observe(el: Element) {
        this.w.els.add(el);
      }
      unobserve(el: Element) {
        this.w.els.delete(el);
      }
      disconnect() {
        this.w.els.clear();
      }
      takeRecords() {
        return [];
      }
    },
  );
}
/** Tells every observer watching `el` (with that margin, when given) whether it is in view. */
function see(el: Element, yes = true, margin?: string) {
  act(() => {
    for (const w of [...watchers]) {
      if (!w.els.has(el) || (margin !== undefined && w.margin !== margin)) continue;
      w.cb([{ isIntersecting: yes, target: el } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    }
  });
}
function stubMedia({ wide, reduced }: { wide: boolean; reduced: boolean }) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: q.includes("min-width: 1024px") ? wide : q.includes("prefers-reduced-motion") ? reduced : false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
}
const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

/* ── reading the pieces ── */
/** a picture's file, through next/image's optimiser URL or not */
const src = (img: Element | null) => decodeURIComponent(img?.getAttribute("src") ?? "");
const pack = (root: ParentNode) => ({
  state: root.querySelector(".ax-pack")!.getAttribute("data-hk"),
  rows: [...root.querySelectorAll(".ax-row")].map((r) => r.getAttribute("data-g")),
  nums: [...root.querySelectorAll(".ax-row .ax-g-n")].map((n) => Number(n.textContent)),
  pressed: root.querySelector(".ax-all5")!.classList.contains("press"),
});
const UNSCORED = { state: "unscored", rows: ["empty", "empty", "empty"], nums: [0, 0, 0], pressed: false };
const SCORED = { state: "scored", rows: ["done", "done", "done"], nums: SCORES, pressed: false };

beforeEach(() => {
  stubObserver();
  stubMedia({ wide: true, reduced: false });
});
afterEach(() => {
  cleanup();
  act(() => setPaused(false));
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("the pieces' server markup: the final frame", () => {
  const html = () => {
    document.body.innerHTML = renderToStaticMarkup(createElement(Pieces));
    return document.body;
  };
  const piece = (body: ParentNode, k: number) => body.querySelectorAll<HTMLElement>(".ap-pc")[k]!;

  it("shows the result as the app's own card: the picture, the gauge at 46, the small line, the sentence, Open simulation", () => {
    const one = piece(html(), 0);
    expect(src(one.querySelector(".ax-th img"))).toContain(EXAMPLE_CLIP_POSTER);
    expect(one.querySelector(".ax-dial")!.getAttribute("aria-label")).toBe("46% watch to the end");
    expect([...one.querySelectorAll(".ax-dial text")].map((t) => t.textContent)).toEqual(["46%", "watch to", "the end"]);
    /* a 270° arc from 135°, filled to 46 of 100: not a 300° ring */
    const [track, value] = [...one.querySelectorAll(".ax-dial path")];
    expect(track!.getAttribute("d")).toMatch(/^M[\d.]+ [\d.]+A53\.5 53\.5 0 1 1 /);
    expect(value!.getAttribute("stroke-dasharray")).toBe("46 100");
    expect(one.querySelector("circle, [transform*='rotate(120']")).toBeNull();
    expect(one.querySelector(".ax-cv svg path")).not.toBeNull();
    expect(one.querySelector(".ax-cv p")!.textContent).toBe("0:000:29");
    expect(one.querySelector(".ax-say")!.textContent).toBe("A third leave by 0:03.");
    expect(one.querySelector(".ax-pri")!.textContent).toBe("Open simulation");
  });

  it("shows the hooks as the app's pack once simulated: the first three, their numbers out of 100, Best, Script the best", () => {
    const two = piece(html(), 1);
    expect(pack(two)).toEqual(SCORED);
    expect([...two.querySelectorAll(".ax-rt")].map((p) => p.textContent)).toEqual(HOOKS.map((h) => h.text));
    expect([...two.querySelectorAll(".ax-ch [data-on]")].map((n) => n.textContent)).toEqual(["3 hooks", "Would stop to watch", "out of 100"]);
    expect(two.querySelector(".ax-row .ax-best")!.textContent).toBe("Best");
    expect([...two.querySelectorAll(".ax-pri")].map((b) => b.textContent)).toEqual(["Simulate all 3", "Script the best"]);
    expect(two.querySelector('.ax-line [data-on="scored"]')!.textContent).toBe("Hook 1 leads by 12 points.");
    expect(two.textContent).not.toContain("of every 100 viewers");
  });

  it("shows the niche as the top of Discover's grid: the count, two cards with their multiple, line, creator and views", () => {
    const three = piece(html(), 2);
    expect(three.querySelector(".ax-count")!.textContent).toBe("Food · 8 videosMost viewed");
    const cards = [...three.querySelectorAll(".ax-vc")];
    expect(cards).toHaveLength(2);
    cards.forEach((card, k) => {
      const v = SAMPLE.proven[k]!;
      expect(src(card.querySelector("img"))).toContain(provenPic(v.img));
      expect(card.querySelector(".ax-badge")!.textContent).toBe(`${v.times}×`);
      expect(card.querySelector(".ax-vf b")!.textContent).toBe(v.title);
      expect(card.querySelector(".ax-vf span")!.textContent).toContain(v.by);
    });
    /* gone: the typed ask, the name above the answer, "usual" */
    expect(three.querySelector(".ch-u, .ch-m, .amk")).toBeNull();
    expect(three.textContent).not.toMatch(/usual|Find proven/);
  });

  it("captions each piece", () => {
    const body = html();
    expect([...body.querySelectorAll(".ap-pc figcaption")].map((c) => c.textContent)).toEqual([...CAPTIONS]);
    expect(CAPTIONS[1]).toBe("Hooks tested on your viewers");
  });
});

describe("the pieces' engine", () => {
  const mount = () => {
    document.body.innerHTML = renderToStaticMarkup(createElement(Pieces));
    const root = document.querySelector<HTMLElement>("[data-pieces]")!;
    return { root, hooks: root.querySelectorAll<HTMLElement>(".ap-pc")[1]! };
  };
  beforeEach(() => vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] }));

  it("shows the start when made: the hooks not simulated, an empty gauge on every row", () => {
    const { root } = mount();
    const e = createPieces(root);
    expect(pack(root)).toEqual(UNSCORED);
    e.destroy();
  });

  it("waits until the pack scrolls in; then Simulate all 3 is pressed, and only then are the hooks scored, one after another", () => {
    const { root, hooks } = mount();
    const e = createPieces(root);
    e.play();
    vi.advanceTimersByTime(3000);
    expect(pack(root)).toEqual(UNSCORED); // on screen, but its top has not passed 76% of the screen
    act(() => see(hooks, true, START_MARGIN));
    vi.advanceTimersByTime(PRESS_AT * 1000 - 400);
    expect(pack(root)).toEqual(UNSCORED); // it stands not simulated first: no gauge fills by itself
    vi.advanceTimersByTime(300);
    expect(pack(root)).toMatchObject({ state: "unscored", pressed: true });
    vi.advanceTimersByTime(200);
    expect(pack(root)).toMatchObject({ state: "running", rows: ["running", "waiting", "waiting"], pressed: false });
    vi.advanceTimersByTime(ROW_MS + 100);
    expect(pack(root)).toMatchObject({ state: "running", rows: ["done", "running", "waiting"] });
    vi.advanceTimersByTime(ROW_MS * 2 + 900);
    expect(pack(root)).toEqual(SCORED);
    expect(vi.getTimerCount()).toBe(0); // played once
    e.destroy();
  });

  it("holds where it is when paused, and goes on from there when played again", () => {
    const { root, hooks } = mount();
    const e = createPieces(root);
    e.play();
    act(() => see(hooks, true, START_MARGIN));
    vi.advanceTimersByTime(PRESS_AT * 1000 + ROW_MS + 100);
    e.pause();
    const held = pack(root);
    expect(held.rows).toEqual(["done", "running", "waiting"]);
    vi.advanceTimersByTime(5000);
    expect(pack(root)).toEqual(held);
    e.play();
    vi.advanceTimersByTime(ROW_MS * 2 + 900);
    expect(pack(root)).toEqual(SCORED);
    e.destroy();
  });

  it("jumps to the final frame (reduced motion): every hook simulated, nothing scheduled", () => {
    const { root } = mount();
    const e = createPieces(root);
    e.finalFrame();
    expect(pack(root)).toEqual(SCORED);
    expect(vi.getTimerCount()).toBe(0);
    e.destroy();
  });

  it("puts the server's markup back and leaves nothing scheduled when destroyed", () => {
    const { root, hooks } = mount();
    const server = root.outerHTML;
    const e = createPieces(root);
    e.play();
    act(() => see(hooks, true, START_MARGIN));
    vi.advanceTimersByTime(PRESS_AT * 1000 + 300);
    e.destroy();
    expect(root.outerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the pieces on the page", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] }));

  it("plays once on screen and scrolled in, and holds while the page is paused", () => {
    const { container } = render(<Pieces />);
    const root = container.querySelector<HTMLElement>("[data-pieces]")!;
    const hooks = root.querySelectorAll<HTMLElement>(".ap-pc")[1]!;
    expect(pack(root)).toEqual(UNSCORED);
    see(root, true, "0px");
    see(hooks, true, START_MARGIN);
    tick(PRESS_AT * 1000 + ROW_MS + 100);
    act(() => setPaused(true));
    const held = pack(root);
    expect(held.state).toBe("running");
    tick(4000);
    expect(pack(root)).toEqual(held);
    act(() => setPaused(false));
    tick(4000);
    expect(pack(root)).toEqual(SCORED);
  });

  it("holds while it is off screen", () => {
    const { container } = render(<Pieces />);
    const root = container.querySelector<HTMLElement>("[data-pieces]")!;
    const hooks = root.querySelectorAll<HTMLElement>(".ap-pc")[1]!;
    see(root, true, "0px");
    see(hooks, true, START_MARGIN);
    tick(PRESS_AT * 1000 + 200);
    see(root, false, "0px");
    const held = pack(root);
    tick(4000);
    expect(pack(root)).toEqual(held);
    see(root, true, "0px");
    tick(5000);
    expect(pack(root)).toEqual(SCORED);
  });

  it("shows the final frame with reduced motion, and never plays", () => {
    stubMedia({ wide: true, reduced: true });
    const { container } = render(<Pieces />);
    const root = container.querySelector<HTMLElement>("[data-pieces]")!;
    expect(pack(root)).toEqual(SCORED);
    see(root, true, "0px");
    tick(1000);
    expect(pack(root)).toEqual(SCORED);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the pieces in the price section", () => {
  it("sit between the line under the cards and the compare table", () => {
    render(<Price />);
    const under = screen.getByText(priceWords().underCards);
    const first = screen.getByText(CAPTIONS[0]);
    const table = screen.getByRole("table", { name: WORDS.offer.compare.title });
    expect(under.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(first.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
