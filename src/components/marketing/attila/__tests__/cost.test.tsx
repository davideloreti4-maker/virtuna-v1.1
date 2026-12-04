/** @vitest-environment happy-dom */
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setPaused } from "../pause";
import { StrategistPanel } from "../platform/panels/strategist";
import { Price } from "../price";
import { Cost } from "../price/cost";
import { createCost } from "../price/cost-engine";
import { START_MARGIN } from "../price/scroll-player";
import { priceWords } from "../price-words";
import { EXAMPLE_CLIP_MOMENT, SAMPLE } from "../sample";
import { WORDS } from "../words";

/*
 * What creators pay today, with the Attila piece that does each job beside it: the strategist's chat, the script, one
 * group's sheet, the moment a third leave. The real markup and the real engine; doubled only where happy-dom has no
 * browser: the clock (requestAnimationFrame), what is on screen (IntersectionObserver, told by the test), the screen's
 * width and motion setting (matchMedia) and, in one test, a box's laid-out size.
 */

const O = WORDS.offer;
const LAST = priceWords().costLast;

/* the example account, read here on its own (not through the code under test) */
const NAME = SAMPLE.creator.name.split(" ")[0]!;
/** the group the moment is about: the largest of those gone by the first drop (0:03) */
const firstGone = Math.min(...SAMPLE.groups.flatMap((g) => (g.goneBy === null ? [] : [g.goneBy])));
const GROUP = [...SAMPLE.groups].sort((a, b) => b.share - a.share).find((g) => g.goneBy === firstGone)!;
const SCRIPT = [
  ["0:00", SAMPLE.hooks[0]!.text],
  [SAMPLE.remix.script[0]!.at, SAMPLE.remix.script[0]!.line],
  [SAMPLE.remix.script[1]!.at, SAMPLE.remix.script[1]!.line],
];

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
/** an element's opacity ("" = the CSS's 1) */
const op = (el: Element | null) => {
  const v = (el as HTMLElement | null)?.style.opacity ?? "";
  return v === "" ? 1 : Number(v);
};
const rows = (root: ParentNode) => [...root.querySelectorAll('[role="row"]')];
/** the strategist's answer: how many of its words are fully in */
const wordsIn = (root: ParentNode) => [...root.querySelectorAll(".cs-sg-p > span")].filter((w) => op(w) === 1).length;
const wordCount = (root: ParentNode) => root.querySelectorAll(".cs-sg-p > span").length;
const scriptIn = (root: ParentNode) => [...root.querySelectorAll(".cs-sl")].map(op);
const handfulsIn = (root: ParentNode) => [...root.querySelectorAll(".cs-dots .ink")].map(op);
/** how much of the moment's line is drawn, 0..1 (its dash offset: "" = none = drawn) */
const drawn = (root: ParentNode) => {
  const v = root.querySelector<SVGElement>(".cs-mln")!.style.strokeDashoffset;
  return v === "" ? 1 : 1 - Number(v);
};
const src = (img: Element | null) => decodeURIComponent(img?.getAttribute("src") ?? "");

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

describe("the cost table's server markup: the final frame", () => {
  const html = () => {
    document.body.innerHTML = renderToStaticMarkup(createElement(Cost, { last: LAST }));
    return document.body;
  };

  it("lists the four facts with their prices, as a table named by its title", () => {
    const body = html();
    const table = within(body).getByRole("table", { name: O.costTitle });
    expect(O.costTitle).toBe("What creators pay for this today");
    const r = rows(table);
    expect(r).toHaveLength(5);
    O.cost.forEach((c, k) => {
      const pay = r[k]!.querySelector(".cs-pay")!;
      expect(pay).toHaveTextContent(c.what);
      expect(pay).toHaveTextContent(c.price);
    });
    expect(O.cost.map((c) => c.price)).toEqual(["$150–300 an hour", "$50–200 a script", "$50–250", "Never possible. Until now."]);
  });

  it("puts the strategist's chat beside the strategist: the live panel's question and answer", () => {
    const body = html();
    const piece = rows(body)[0]!.querySelector(".cs-att")!;
    /* the live strategist panel, rendered as the platform story shows it */
    const live = document.createElement("div");
    live.innerHTML = renderToStaticMarkup(createElement(StrategistPanel, { active: false, reduced: false }));
    const ask = live.querySelector(".sg-q")!.textContent;
    const answer = [...live.querySelectorAll('[data-testid="answer-sentence"]')].map((p) => p.textContent);
    expect(ask).toBe("Why did they scroll at 0:03?");
    expect(within(piece as HTMLElement).getByText(ask!)).toBeInTheDocument();
    expect(piece.querySelector(".ch-m")).toHaveTextContent("Attila");
    expect([...piece.querySelectorAll(".cs-sg-p")].map((p) => p.textContent)).toEqual(answer);
    expect(answer[0]).toMatch(/^A third left before anything was on screen\./);
    expect(answer[1]).toBe("Open on the receipt instead, and say hello later.");
  });

  it("puts the script beside the scriptwriter: its length and the 0:00 / 0:03 / 0:15 lines", () => {
    const body = html();
    const piece = rows(body)[1]!.querySelector(".cs-att")!;
    expect(piece.querySelector(".cs-sch")).toHaveTextContent(`${O.costPieces.script}${SAMPLE.remix.length}`);
    const lines = [...piece.querySelectorAll(".cs-sl")].map((l) => [l.querySelector("span")!.textContent, l.querySelector("p")!.textContent]);
    expect(lines).toEqual(SCRIPT);
    expect(lines.map(([at]) => at)).toEqual(["0:00", "0:03", "0:15"]);
  });

  it("puts one group's sheet beside the audit: the first group gone by 0:03, 90 of 1,000, its quote and when it left", () => {
    const body = html();
    const piece = rows(body)[2]!.querySelector(".cs-att")!;
    expect(GROUP.share * 10).toBe(90);
    expect(piece.querySelector(".cs-aut b")).toHaveTextContent(GROUP.name);
    expect(piece.querySelector(".cs-aut span")).toHaveTextContent("90 of 1,000 viewers");
    expect(piece.querySelector("blockquote")).toHaveTextContent(`“${GROUP.quote}”`);
    const dl = [...piece.querySelectorAll("dl > div")].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent]);
    expect(dl).toEqual([
      [O.costPieces.scrollsWhen, GROUP.scrollsWhen],
      [O.costPieces.inLast(NAME), "Gone by 0:03"],
    ]);
    expect(dl[1]![0]).toBe("In Nia’s last video");
    expect(piece.querySelector("dd.gone")).toHaveTextContent("Gone by 0:03");
    /* the 1,000 as dots: the group's 90 in nine handfuls, the other 910 pale */
    const dots = (d: string | null) => (d ?? "").match(/M/g)?.length ?? 0;
    const ink = [...piece.querySelectorAll(".cs-dots .ink")];
    expect(ink).toHaveLength(9);
    expect(ink.reduce((n, p) => n + dots(p.getAttribute("d")), 0)).toBe(90);
    expect(dots(piece.querySelector(".cs-dots .pale")!.getAttribute("d"))).toBe(910);
  });

  it("puts the moment beside what was never possible: the frame, “A third leave by 0:03.”, the line over 0:00–0:29", () => {
    const body = html();
    const r = rows(body)[3]!;
    expect(r.querySelector(".cs-pay")).toHaveClass("cs-never");
    const piece = r.querySelector(".cs-att")!;
    expect(piece.querySelector(".cs-mos")).toHaveTextContent("A third leave by 0:03.");
    expect(piece.querySelector(".cs-mol")).toHaveTextContent("She says hello and explains the week before any food shows on screen.");
    expect([...piece.querySelectorAll(".cs-mot span")].map((s) => s.textContent)).toEqual(["0:00", `0:${SAMPLE.clipSeconds}`]);
    expect(src(piece.querySelector(".cs-mof img"))).toContain(EXAMPLE_CLIP_MOMENT);
    /* the line drawn in full, its drop in coral, the end dot */
    expect(piece.querySelector(".cs-mln")?.getAttribute("d")).toMatch(/^M/);
    expect(piece.querySelectorAll(".cs-mco")).toHaveLength(2);
    expect(piece.querySelector(".cs-mdt")).not.toBeNull();
  });

  it("ends the column with Attila and the trial's price, and adds nothing up", () => {
    const body = html();
    const tot = rows(body)[4]!;
    expect(tot).toHaveClass("cs-tot");
    expect(tot.querySelector(".cs-att")).toHaveTextContent(`${O.costLastName}${LAST}`);
    expect(LAST).toMatch(/^\$\d+ for \d+ days$/);
    expect(within(body).queryByText(/\$\d+–\d+ total/)).toBeNull();
    expect(body).not.toHaveTextContent(/total/i);
    /* only the four facts carry a price range; nothing sums them */
    expect(body.textContent!.match(/\$\d+–\d+/g)).toEqual(["$150–300", "$50–200", "$50–250"]);
  });

  it("is the final frame: nothing written on any moving part", () => {
    const body = html();
    expect(wordsIn(body)).toBe(wordCount(body));
    expect(scriptIn(body)).toEqual([1, 1, 1]);
    expect(handfulsIn(body)).toEqual(Array(9).fill(1));
    expect(drawn(body)).toBe(1);
    /* (next/image writes its own colour on the picture) */
    expect(body.querySelector("[data-cost] [style]:not(img)")).toBeNull();
  });
});

describe("the cost table's engine", () => {
  let root: HTMLElement;
  let server: string;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    document.body.innerHTML = renderToStaticMarkup(createElement(Cost, { last: LAST }));
    root = document.querySelector<HTMLElement>("[data-cost]")!;
    server = root.innerHTML;
  });

  it("shows the start when made: no answer yet, no script lines, no viewers lit, the line not drawn", () => {
    const e = createCost(root);
    expect(wordsIn(root)).toBe(0);
    expect(scriptIn(root)).toEqual([0, 0, 0]);
    expect(handfulsIn(root)).toEqual(Array(9).fill(0));
    expect(op(root.querySelector(".cs-au blockquote"))).toBe(0);
    expect(drawn(root)).toBe(0);
    expect(op(root.querySelector(".cs-mos"))).toBe(0);
    /* the facts and the question are there from the start */
    expect(root.querySelector(".ch-u")).toHaveTextContent("Why did they scroll at 0:03?");
    expect(root.querySelector(".cs-pay")).not.toHaveAttribute("style");
    e.destroy();
  });

  it("waits until it scrolls in (its top past 76% of the screen), then plays once, row by row", () => {
    const e = createCost(root);
    e.play();
    tick(3000);
    expect(wordsIn(root)).toBe(0);

    see(root, true, START_MARGIN);
    tick(0);
    expect(wordsIn(root)).toBe(0);
    tick(700);
    /* the answer streams a word at a time; the script has begun; the line has not started drawing yet */
    const streaming = wordsIn(root);
    expect(streaming).toBeGreaterThan(0);
    expect(streaming).toBeLessThan(wordCount(root));
    expect(scriptIn(root)[0]).toBeGreaterThan(0);
    expect(scriptIn(root)[2]).toBeLessThan(1);

    tick(800);
    /* the moment's line is drawing, the viewers lighting up handful by handful */
    expect(drawn(root)).toBeGreaterThan(0);
    expect(drawn(root)).toBeLessThan(1);
    const lit = handfulsIn(root);
    expect(lit[0]).toBe(1);
    expect(lit[8]).toBeLessThan(1);

    tick(3000);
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
    const e = createCost(root);
    e.play();
    see(root, true, START_MARGIN);
    tick(1300);
    e.pause();
    const held = root.innerHTML;
    const words = wordsIn(root);
    expect(drawn(root)).toBeGreaterThan(0);
    expect(drawn(root)).toBeLessThan(1);
    tick(5000);
    expect(root.innerHTML).toBe(held);
    expect(vi.getTimerCount()).toBe(0);
    e.play();
    tick(50);
    expect(wordsIn(root)).toBeGreaterThanOrEqual(words);
    expect(drawn(root)).toBeLessThan(1);
    tick(4000);
    expect(root.innerHTML).toBe(server);
    e.destroy();
  });

  it("on a phone plays each piece as it comes into view", () => {
    stubMedia({ wide: false, reduced: false });
    const e = createCost(root);
    e.play();
    const [sg, sc, au, mo] = [...root.querySelectorAll(".cs-row:not(.cs-tot) .cs-att")] as [Element, Element, Element, Element];

    see(sg, true, START_MARGIN);
    tick(3000);
    expect(wordsIn(root)).toBe(wordCount(root));
    expect(scriptIn(root)).toEqual([0, 0, 0]);

    see(sc, true, START_MARGIN);
    tick(3000);
    expect(scriptIn(root)).toEqual([1, 1, 1]);
    expect(handfulsIn(root)).toEqual(Array(9).fill(0));

    see(au, true, START_MARGIN);
    tick(3000);
    expect(handfulsIn(root)).toEqual(Array(9).fill(1));
    expect(drawn(root)).toBe(0);

    see(mo, true, START_MARGIN);
    tick(3000);
    expect(root.innerHTML).toBe(server);
    e.destroy();
  });

  it("jumps to the final frame (reduced motion): the server's markup, nothing scheduled", () => {
    const e = createCost(root);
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
    const e = createCost(root);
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

  it("draws the moment's line at its box's own width, and puts the server's drawing back when destroyed", () => {
    const box = root.querySelector<HTMLElement>(".cs-moc")!;
    const svg = () => box.querySelector("svg")!;
    const serverBox = box.innerHTML;
    Object.defineProperty(box, "clientWidth", { configurable: true, value: 233 });
    Object.defineProperty(box, "clientHeight", { configurable: true, value: 40 });
    const e = createCost(root);
    expect(svg().getAttribute("viewBox")).toBe("0 0 233 40");
    expect(box.querySelector(".cs-mdt")?.getAttribute("cx")).toBe("233.0");
    /* the line still runs from 0:00 to the end */
    expect(box.querySelector(".cs-mln")?.getAttribute("d")).toMatch(/L233\.0 [\d.]+$/);
    e.destroy();
    expect(box.innerHTML).toBe(serverBox);
  });
});

describe("the cost table on the page", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  });

  it("plays once on screen and scrolled in, and holds while the page is paused", () => {
    const { container } = render(<Cost last={LAST} />);
    const root = container.querySelector<HTMLElement>("[data-cost]")!;
    expect(wordsIn(root)).toBe(0);

    /* on screen, not yet 76% of the way up: still at the start */
    see(root, true, "0px");
    tick(1000);
    expect(wordsIn(root)).toBe(0);

    see(root, true, START_MARGIN);
    tick(1300);
    act(() => setPaused(true));
    const held = root.innerHTML;
    expect(drawn(root)).toBeLessThan(1);
    tick(4000);
    expect(root.innerHTML).toBe(held);

    act(() => setPaused(false));
    tick(4000);
    expect(drawn(root)).toBe(1);
    expect(wordsIn(root)).toBe(wordCount(root));
  });

  it("shows the final frame with reduced motion, and never plays", () => {
    stubMedia({ wide: true, reduced: true });
    const { container } = render(<Cost last={LAST} />);
    const root = container.querySelector<HTMLElement>("[data-cost]")!;
    expect(wordsIn(root)).toBe(wordCount(root));
    expect(drawn(root)).toBe(1);
    see(root, true, "0px");
    see(root, true, START_MARGIN);
    tick(1000);
    expect(drawn(root)).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the cost table in the price section", () => {
  it("comes after the compare table, once, in place of the old plain table", () => {
    render(<Price />);
    const compare = screen.getByRole("table", { name: O.compare.title });
    const cost = screen.getByRole("table", { name: O.costTitle });
    expect(compare.compareDocumentPosition(cost) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(O.costTitle)).toHaveLength(1);
    expect(cost.querySelector(".cs-tot")).toHaveTextContent(`${O.costLastName}${priceWords().costLast}`);
    expect(screen.queryByText(/\$\d+–\d+ total/)).toBeNull();
  });
});
