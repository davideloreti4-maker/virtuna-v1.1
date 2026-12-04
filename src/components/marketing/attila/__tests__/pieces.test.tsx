/** @vitest-environment happy-dom */
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setPaused } from "../pause";
import { Price } from "../price";
import { Pieces } from "../price/pieces";
import { createPieces } from "../price/pieces-engine";
import { START_MARGIN } from "../price/scroll-player";
import { priceWords } from "../price-words";
import { EXAMPLE_CLIP_POSTER, provenPic, SAMPLE } from "../sample";
import { WORDS } from "../words";

/*
 * The three app pieces under the plan cards: the result ring, three hooks scored, three proven videos. The real markup
 * and the real engine; doubled only where happy-dom has no browser: the clock (requestAnimationFrame), what is on screen
 * (IntersectionObserver, told by the test) and the screen's width and motion setting (matchMedia).
 */

const W = WORDS.offer.pieces;
const HOOKS = SAMPLE.hooks.slice(0, 3);
const PROVEN = SAMPLE.proven.slice(0, 3);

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
const ringText = (root: ParentNode) => root.querySelector(".ap-gn")!.textContent;
const gaugeArc = (root: ParentNode) => root.querySelector(".ap-gar")!.getAttribute("stroke-dasharray");
/** each hook's score: shown (its number's opacity, "" = the CSS's 1) */
const scoreShown = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLElement>(".ap-ring b")].map((b) => (b.style.opacity === "" ? 1 : Number(b.style.opacity)));
/** each proven video: how far in it is (its opacity, "" = the CSS's 1) */
const videoIn = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLElement>(".ap-pvc")].map((v) => (v.style.opacity === "" ? 1 : Number(v.style.opacity)));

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

  it("shows the result ring at the share who watch to the end (46), and Open simulation", () => {
    const body = html();
    expect(Math.round((SAMPLE.curve.at(-1) ?? 0) * 100)).toBe(46);
    expect(ringText(body)).toBe("46");
    expect(body.querySelector(".ap-gau")).toHaveTextContent(`46%${W.watchToEnd}`);
    expect(within(body).getByText(W.open)).toBeInTheDocument();
    expect(src(body.querySelector(".ap-v img"))).toContain(EXAMPLE_CLIP_POSTER);
  });

  it("scores the first three hooks from the sample: 64, 52, 41", () => {
    const body = html();
    expect(HOOKS.map((h) => h.score)).toEqual([64, 52, 41]);
    const rows = [...body.querySelectorAll(".ap-hr")];
    expect(rows).toHaveLength(3);
    rows.forEach((row, k) => {
      expect(row.querySelector(".ap-ring b")).toHaveTextContent(String(HOOKS[k]!.score));
      expect(row).toHaveTextContent(HOOKS[k]!.text);
    });
    expect(within(body).getByText(W.wouldStop)).toBeInTheDocument();
    expect(within(body).getByText(W.per100)).toBeInTheDocument();
    expect(scoreShown(body)).toEqual([1, 1, 1]);
  });

  it("finds three proven videos, each with its handle and how far over usual it went", () => {
    const body = html();
    expect(within(body).getByText(W.ask)).toBeInTheDocument();
    const cards = [...body.querySelectorAll(".ap-pvc")];
    expect(cards).toHaveLength(3);
    cards.forEach((card, k) => {
      const v = PROVEN[k]!;
      expect(card).toHaveTextContent(v.title);
      expect(card).toHaveTextContent(v.by!);
      expect(card.querySelector("em")).toHaveTextContent(`${v.times}× ${W.usual}`);
      expect(src(card.querySelector("img"))).toContain(provenPic(v.img));
    });
    expect(cards.map((c) => c.querySelector("em")!.textContent!.replace("▲", "").trim())).toEqual([
      "10× usual",
      "27× usual",
      "16× usual",
    ]);
    expect(videoIn(body)).toEqual([1, 1, 1]);
  });

  it("captions each piece", () => {
    const body = html();
    const caps = [...body.querySelectorAll("figcaption")].map((c) => c.textContent);
    expect(caps).toEqual(["Your audience, before you post", "Hooks that stop the scroll", "What’s blowing up in your niche"]);
    expect(caps).toEqual([...W.captions]);
  });
});

describe("the pieces' engine", () => {
  let root: HTMLElement;
  let server: string;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    document.body.innerHTML = renderToStaticMarkup(createElement(Pieces));
    root = document.querySelector<HTMLElement>("[data-pieces]")!;
    server = root.innerHTML;
  });

  it("shows the start when made: the ring at 0, the hooks not scored yet, the videos not in", () => {
    const e = createPieces(root);
    expect(ringText(root)).toBe("0");
    expect(gaugeArc(root)?.startsWith("0.00 ")).toBe(true);
    expect(scoreShown(root)).toEqual([0, 0, 0]);
    expect(videoIn(root)).toEqual([0, 0, 0]);
    e.destroy();
  });

  it("waits until it scrolls in (its top past 76% of the screen), then plays once from 0 to 46", () => {
    const e = createPieces(root);
    e.play();
    tick(3000);
    expect(ringText(root)).toBe("0");

    see(root, true, START_MARGIN);
    tick(0);
    expect(ringText(root)).toBe("0");
    tick(1000);
    const mid = Number(ringText(root));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(46);
    /* the videos come in one by one: the first is in, the last still coming */
    expect(videoIn(root)[0]).toBe(1);
    expect(videoIn(root)[2]).toBeLessThan(1);
    /* the hooks are scored in turn, the first before the last */
    tick(150);
    const [first, , last] = scoreShown(root);
    expect(first).toBe(1);
    expect(last).toBe(0);

    tick(3000);
    expect(ringText(root)).toBe("46");
    expect(scoreShown(root)).toEqual([1, 1, 1]);
    /* the end is the server's markup, exactly: nothing left written on it */
    expect(root.innerHTML).toBe(server);
    /* once: nothing more scheduled, and scrolling in again changes nothing */
    expect(vi.getTimerCount()).toBe(0);
    see(root, false, START_MARGIN);
    see(root, true, START_MARGIN);
    tick(1000);
    expect(root.innerHTML).toBe(server);
    e.destroy();
  });

  it("holds where it is when paused, and goes on from there when played again", () => {
    const e = createPieces(root);
    e.play();
    see(root, true, START_MARGIN);
    tick(900);
    e.pause();
    const held = ringText(root);
    const heldHtml = root.innerHTML;
    expect(Number(held)).toBeGreaterThan(0);
    expect(Number(held)).toBeLessThan(46);
    tick(5000);
    expect(root.innerHTML).toBe(heldHtml);
    expect(vi.getTimerCount()).toBe(0);
    e.play();
    tick(50);
    expect(Number(ringText(root))).toBeGreaterThanOrEqual(Number(held));
    expect(Number(ringText(root))).toBeLessThan(46);
    tick(3000);
    expect(ringText(root)).toBe("46");
    e.destroy();
  });

  it("on a phone plays each piece as it comes into view", () => {
    stubMedia({ wide: false, reduced: false });
    const e = createPieces(root);
    e.play();
    const [result, hooks, videos] = [...root.querySelectorAll(".ap-pc")] as [Element, Element, Element];

    see(result, true, START_MARGIN);
    tick(3000);
    expect(ringText(root)).toBe("46");
    expect(scoreShown(root)).toEqual([0, 0, 0]);
    expect(videoIn(root)).toEqual([0, 0, 0]);

    see(hooks, true, START_MARGIN);
    tick(3000);
    expect(scoreShown(root)).toEqual([1, 1, 1]);
    expect(videoIn(root)).toEqual([0, 0, 0]);

    see(videos, true, START_MARGIN);
    tick(3000);
    expect(root.innerHTML).toBe(server);
    e.destroy();
  });

  it("jumps to the final frame (reduced motion): the server's markup, nothing scheduled", () => {
    const e = createPieces(root);
    e.play();
    see(root, true, START_MARGIN);
    tick(700);
    e.finalFrame();
    expect(root.innerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    e.play();
    tick(1000);
    expect(root.innerHTML).toBe(server);
    e.destroy();
  });

  it("puts the server's markup back and leaves nothing scheduled when destroyed", () => {
    const e = createPieces(root);
    e.play();
    see(root, true, START_MARGIN);
    tick(800);
    e.destroy();
    expect(root.innerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    e.play();
    see(root, true, START_MARGIN);
    tick(1000);
    expect(root.innerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the pieces on the page", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  });

  it("plays once on screen and scrolled in, and holds while the page is paused", () => {
    const { container } = render(<Pieces />);
    const root = container.querySelector<HTMLElement>("[data-pieces]")!;
    expect(ringText(root)).toBe("0");

    /* on screen, not yet 76% of the way up: still at the start */
    see(root, true, "0px");
    tick(1000);
    expect(ringText(root)).toBe("0");

    see(root, true, START_MARGIN);
    tick(800);
    act(() => setPaused(true));
    const held = ringText(root);
    expect(Number(held)).toBeGreaterThan(0);
    tick(4000);
    expect(ringText(root)).toBe(held);

    act(() => setPaused(false));
    tick(4000);
    expect(ringText(root)).toBe("46");
  });

  it("holds while it is off screen", () => {
    const { container } = render(<Pieces />);
    const root = container.querySelector<HTMLElement>("[data-pieces]")!;
    see(root, true, "0px");
    see(root, true, START_MARGIN);
    tick(800);
    see(root, false, "0px");
    const held = ringText(root);
    tick(4000);
    expect(ringText(root)).toBe(held);
    see(root, true, "0px");
    tick(4000);
    expect(ringText(root)).toBe("46");
  });

  it("shows the final frame with reduced motion, and never plays", () => {
    stubMedia({ wide: true, reduced: true });
    const { container } = render(<Pieces />);
    const root = container.querySelector<HTMLElement>("[data-pieces]")!;
    expect(ringText(root)).toBe("46");
    expect(scoreShown(root)).toEqual([1, 1, 1]);
    expect(videoIn(root)).toEqual([1, 1, 1]);
    see(root, true, "0px");
    see(root, true, START_MARGIN);
    tick(1000);
    expect(ringText(root)).toBe("46");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the pieces in the price section", () => {
  it("sit between the line under the cards and the compare table", () => {
    render(<Price />);
    const under = screen.getByText(priceWords().underCards);
    const first = screen.getByText(W.captions[0]);
    const table = screen.getByRole("table", { name: WORDS.offer.compare.title });
    expect(under.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(first.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
