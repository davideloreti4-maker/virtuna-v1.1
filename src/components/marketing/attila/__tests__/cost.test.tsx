/** @vitest-environment happy-dom */
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setPaused } from "../pause";
import { ASK, P1, P2 } from "../platform/panels/strategist";
import { Price } from "../price";
import { Cost } from "../price/cost";
import { createCost } from "../price/cost-engine";
import { START_MARGIN } from "../price/scroll-player";
import { priceWords } from "../price-words";
import { EXAMPLE_CLIP_MOMENT, SAMPLE } from "../sample";
import { WORDS } from "../words";

/*
 * What the same help costs, with the Attila piece that does each job beside it: the strategist's chat, the script
 * card, one group's sheet, the moment a third leave. Each piece is the app's own part. The real markup and the real
 * engine; doubled only where happy-dom has no browser: the clock (requestAnimationFrame), what is on screen
 * (IntersectionObserver, told by the test) and the screen's width and motion setting (matchMedia).
 */

const O = WORDS.offer;
const LAST = priceWords().costLast;
/** the group the sheet is about: the largest of those gone by the first drop (0:03), read here on its own */
const firstGone = Math.min(...SAMPLE.groups.flatMap((g) => (g.goneBy === null ? [] : [g.goneBy])));
const GROUP = [...SAMPLE.groups].sort((x, y) => y.share - x.share).find((g) => g.goneBy === firstGone)!;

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
/** the script's parts (its beats, then its button), the sheet, the moment: how far in each is */
const scriptIn = (root: ParentNode) => [...root.querySelectorAll(".cs-sc .ax-land")].map(op);
const sheetIn = (root: ParentNode) => op(root.querySelector(".cs-au .ax-sheet"));
const momentIn = (root: ParentNode) => op(root.querySelector(".cs-mo .ax-moc"));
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
  const piece = (body: ParentNode, k: number) => rows(body)[k]!.querySelector<HTMLElement>(".cs-att")!;

  it("lists the four facts as a table named by its title; three have a price elsewhere, the fourth none", () => {
    const body = html();
    const table = within(body).getByRole("table", { name: O.costTitle });
    expect(O.costTitle).toBe("What the same help costs");
    const r = rows(table);
    expect(r).toHaveLength(5);
    O.cost.forEach((c, k) => {
      const pay = r[k]!.querySelector(".cs-pay")!;
      expect(pay).toHaveTextContent(c.what);
      if (c.price === null) expect(pay.querySelector("b")).toBeNull();
      else expect(pay.querySelector("b")).toHaveTextContent(c.price);
    });
    expect(O.cost.map((c) => c.price)).toEqual(["$150–300 an hour", "$50–200 a script", "$50–250", null]);
    expect(body).not.toHaveTextContent(/Never possible|Until now/);
  });

  it("puts the strategist's chat beside the strategist: her question and the answer, with no name above it", () => {
    const one = piece(html(), 0);
    expect(one.querySelector(".ax-you p")).toHaveTextContent(ASK);
    expect([...one.querySelectorAll(".cs-sg-p")].map((p) => p.textContent)).toEqual([P1, P2]);
    expect(one.querySelector(".ch-m, .amk")).toBeNull();
    expect(one.textContent).not.toMatch(/^Attila|Attila$/);
  });

  it("puts the app's script card beside the scriptwriter, with its real parts", () => {
    const two = piece(html(), 1);
    expect(two.querySelector(".ax-ch")).toHaveTextContent(`Script${SAMPLE.remix.length}`);
    expect(two.querySelectorAll(".ax-ch .ax-ib")).toHaveLength(2); // Copy, Save
    expect([...two.querySelectorAll(".ax-bn")].map((n) => n.textContent)).toEqual(["Hook", "Setup", "Turn", "Payoff", "Call to action"]);
    expect([...two.querySelectorAll(".ax-beat > span")].map((n) => n.textContent)).toEqual(["0:00", "0:03", "0:15", "0:40", "0:50"]);
    expect(two.querySelector(".ax-slot")).toHaveTextContent("Simulate the opening");
    expect(two.querySelector(".ax-pri")).toHaveTextContent("Add your take");
    expect(two.querySelector(".ax-quiet")).toHaveTextContent("How to film it");
    /* every line whole, as the card writes them */
    expect([...two.querySelectorAll(".ax-bx")].map((n) => n.textContent)).toEqual([SAMPLE.remix.hook, ...SAMPLE.remix.script.map((b) => b.line)]);
  });

  it("puts one group's sheet beside the audit: the app's two sections, no strip of dots, no invented row", () => {
    const three = piece(html(), 2);
    expect(GROUP.name).toBe("Fast scrollers");
    expect([...three.querySelectorAll(".ax-sheet p")].map((n) => n.textContent)).toEqual([
      GROUP.name,
      `${GROUP.share * 10} of 1,000 viewers`,
      `“${GROUP.quote}”`,
      "How they judge a video",
      GROUP.judge,
      "Seen in your numbers",
      GROUP.seen,
    ]);
    expect(three.querySelector("svg, dl, .cs-dots")).toBeNull();
    expect(three.textContent).not.toMatch(/Scrolls when|last video|Gone by/);
  });

  it("puts the moment beside the last fact: the frame, the sentence, the scene, and the words said in it; the line is not in it", () => {
    const four = piece(html(), 3);
    expect(src(four.querySelector(".ax-mof img"))).toContain(EXAMPLE_CLIP_MOMENT);
    expect(four.querySelector(".ax-mo b")).toHaveTextContent("A third leave by 0:03.");
    expect([...four.querySelectorAll(".ax-mo div span")].map((n) => n.textContent)).toEqual([SAMPLE.moment.description, `“${SAMPLE.moment.spoken}”`]);
    expect(four.querySelector('[data-part="spoken"]')).not.toBeNull();
    /* in the app the line is a card of its own: the only drawing here is the frame's play mark */
    expect(four.querySelectorAll("svg")).toHaveLength(1);
    expect(four.querySelector(".cs-moc, .cs-mln, .cs-mot")).toBeNull();
  });

  it("ends the column with Attila and the trial's price, and adds nothing up", () => {
    const body = html();
    const tot = rows(body)[4]!;
    expect(tot).toHaveClass("cs-tot");
    expect(tot.querySelector(".cs-att")).toHaveTextContent(`${O.costLastName}${LAST}`);
    expect(within(body).queryByText(/\$\d+–\d+ total/)).toBeNull();
    expect(body).not.toHaveTextContent(/total/i);
    /* only three facts carry a price range; nothing sums them */
    expect(rows(body).slice(0, 4).map((r) => r.querySelector(".cs-pay b")?.textContent ?? null)).toEqual(O.cost.map((c) => c.price));
  });

  it("is the final frame: nothing written on any moving part", () => {
    const body = html();
    expect(wordsIn(body)).toBe(wordCount(body));
    expect(scriptIn(body).every((o) => o === 1)).toBe(true);
    expect(sheetIn(body)).toBe(1);
    expect(momentIn(body)).toBe(1);
    expect(body.querySelector(".cs-cmp [style*='opacity'], .cs-cmp [style*='transform']")).toBeNull();
  });
});

describe("the cost table's engine", () => {
  const mount = () => {
    document.body.innerHTML = renderToStaticMarkup(createElement(Cost, { last: LAST }));
    return document.querySelector<HTMLElement>("[data-cost]")!;
  };
  beforeEach(() => vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] }));

  it("shows the start when made: no answer yet, no beats, no sheet, no moment", () => {
    const root = mount();
    const e = createCost(root);
    expect(wordsIn(root)).toBe(0);
    expect(scriptIn(root).every((o) => o === 0)).toBe(true);
    expect(sheetIn(root)).toBe(0);
    expect(momentIn(root)).toBe(0);
    e.destroy();
  });

  it("waits until it scrolls in (its top past 76% of the screen), then plays once, row by row, to the server's markup", () => {
    const root = mount();
    const server = root.outerHTML;
    const e = createCost(root);
    e.play();
    vi.advanceTimersByTime(3000);
    expect(wordsIn(root)).toBe(0);
    act(() => see(root, true, START_MARGIN));
    vi.advanceTimersByTime(800);
    /* the answer is streaming; the script's first beats have started, the last has not */
    expect(wordsIn(root)).toBeGreaterThan(0);
    expect(wordsIn(root)).toBeLessThan(wordCount(root));
    const sc = scriptIn(root);
    expect(sc[0]).toBeGreaterThan(sc.at(-1)!);
    vi.advanceTimersByTime(4000);
    expect(root.outerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    e.destroy();
  });

  it("moves its parts by opacity and transform only", () => {
    const root = mount();
    const e = createCost(root);
    e.play();
    act(() => see(root, true, START_MARGIN));
    vi.advanceTimersByTime(700);
    const styled = [...root.querySelectorAll<HTMLElement>(".cs-sg-p > span[style], .cs-sc .ax-land[style], .ax-sheet[style], .ax-moc[style]")];
    expect(styled.length).toBeGreaterThan(0);
    for (const el of styled) for (const prop of Array.from(el.style)) expect(["opacity", "transform"], `${el.className}: ${prop}`).toContain(prop);
    e.destroy();
  });

  it("holds where it is when paused, and goes on from there when played again", () => {
    const root = mount();
    const e = createCost(root);
    e.play();
    act(() => see(root, true, START_MARGIN));
    vi.advanceTimersByTime(600);
    e.pause();
    const held = wordsIn(root);
    vi.advanceTimersByTime(4000);
    expect(wordsIn(root)).toBe(held);
    e.play();
    vi.advanceTimersByTime(4000);
    expect(wordsIn(root)).toBe(wordCount(root));
    e.destroy();
  });

  it("on a phone plays each piece as it comes into view", () => {
    stubMedia({ wide: false, reduced: false });
    const root = mount();
    const e = createCost(root);
    const pieces = [...root.querySelectorAll<HTMLElement>(".cs-row:not(.cs-tot) .cs-att")];
    e.play();
    act(() => see(pieces[2]!, true, START_MARGIN));
    vi.advanceTimersByTime(1500);
    expect(sheetIn(root)).toBe(1);
    expect(wordsIn(root)).toBe(0);
    expect(momentIn(root)).toBe(0);
    act(() => see(pieces[0]!, true, START_MARGIN));
    vi.advanceTimersByTime(4000);
    expect(wordsIn(root)).toBe(wordCount(root));
    expect(momentIn(root)).toBe(0);
    e.destroy();
  });

  it("jumps to the final frame (reduced motion): the server's markup, nothing scheduled", () => {
    const root = mount();
    const server = root.outerHTML;
    const e = createCost(root);
    e.finalFrame();
    expect(root.outerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
    e.destroy();
  });

  it("puts the server's markup back and leaves nothing scheduled when destroyed", () => {
    const root = mount();
    const server = root.outerHTML;
    const e = createCost(root);
    e.play();
    act(() => see(root, true, START_MARGIN));
    vi.advanceTimersByTime(700);
    e.destroy();
    expect(root.outerHTML).toBe(server);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the cost table on the page", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] }));

  it("plays once on screen and scrolled in, and holds while the page is paused", () => {
    const { container } = render(<Cost last={LAST} />);
    const root = container.querySelector<HTMLElement>("[data-cost]")!;
    expect(wordsIn(root)).toBe(0);
    see(root, true, "0px");
    see(root, true, START_MARGIN);
    tick(600);
    act(() => setPaused(true));
    const held = wordsIn(root);
    expect(held).toBeGreaterThan(0);
    tick(4000);
    expect(wordsIn(root)).toBe(held);
    act(() => setPaused(false));
    tick(4000);
    expect(wordsIn(root)).toBe(wordCount(root));
    expect(sheetIn(root)).toBe(1);
  });

  it("shows the final frame with reduced motion, and never plays", () => {
    stubMedia({ wide: true, reduced: true });
    const { container } = render(<Cost last={LAST} />);
    const root = container.querySelector<HTMLElement>("[data-cost]")!;
    expect(wordsIn(root)).toBe(wordCount(root));
    see(root, true, "0px");
    see(root, true, START_MARGIN);
    tick(1000);
    expect(wordsIn(root)).toBe(wordCount(root));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("the cost table in the price section", () => {
  it("comes after the compare table, once", () => {
    render(<Price />);
    const compare = screen.getByRole("table", { name: O.compare.title });
    const cost = screen.getByRole("table", { name: O.costTitle });
    expect(compare.compareDocumentPosition(cost) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(O.costTitle)).toHaveLength(1);
    expect(cost.querySelector(".cs-tot")).toHaveTextContent(`${O.costLastName}${priceWords().costLast}`);
    expect(screen.queryByText(/\$\d+–\d+ total/)).toBeNull();
  });
});
