/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { TRIAL } from "@/lib/pricing";
import { AttilaLanding } from "../landing";
import { WORDS } from "../words";

/* The browser boundary: IntersectionObserver (the test says what is on screen) and scrollY. Everything else is the real page. */
type Obs = { cb: IntersectionObserverCallback; targets: Element[] };
const observers: Obs[] = [];
vi.stubGlobal(
  "IntersectionObserver",
  class {
    root = null;
    rootMargin = "";
    thresholds = [];
    o: Obs;
    constructor(cb: IntersectionObserverCallback) {
      this.o = { cb, targets: [] };
      observers.push(this.o);
    }
    observe(t: Element) {
      this.o.targets.push(t);
    }
    unobserve(t: Element) {
      this.o.targets = this.o.targets.filter((x) => x !== t);
    }
    disconnect() {
      this.o.targets = [];
    }
    takeRecords() {
      return [];
    }
  },
);

let y = 0;
beforeEach(() => {
  observers.length = 0;
  y = 0;
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => y);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const startIn = (section: Element | null) => section!.querySelector<HTMLAnchorElement>('a[href="/start"]')!;
/** The hero's and the close's action: the button of the handle form (handle-start.tsx). */
const formStartIn = (section: Element | null) =>
  section!.querySelector<HTMLButtonElement>('form[action="/start"] button[type="submit"]')!;

function page() {
  const { container } = render(<AttilaLanding />);
  const float = container.querySelector<HTMLAnchorElement>("[data-float-start]")!;
  const hero = formStartIn(screen.getByRole("heading", { level: 1 }).closest("section"));
  const close = formStartIn(screen.getByRole("heading", { name: WORDS.close.title }).closest("section"));
  const cards = [...container.querySelectorAll("#price article")];
  const film = container.querySelector("[data-film-window]")!;
  const header = startIn(container.querySelector("header"));
  const obs = observers.find((o) => o.targets.includes(hero));
  /** The observer reports every target it watches; those in `on` are on screen. */
  const show = (...on: Element[]) =>
    act(() =>
      obs!.cb(
        obs!.targets.map((t) => ({ target: t, isIntersecting: on.includes(t) }) as unknown as IntersectionObserverEntry),
        {} as IntersectionObserver,
      ),
    );
  const scrollTo = (to: number) =>
    act(() => {
      y = to;
      window.dispatchEvent(new Event("scroll"));
    });
  return { float, hero, close, cards, film, header, obs, show, scrollTo };
}

describe("FloatStart (the floating button on phones)", () => {
  it("is the page's action, rendered hidden and out of reach until the page has scrolled", () => {
    const { float } = page();
    expect(float).toHaveAttribute("href", "/start");
    expect(float).toHaveTextContent(`Start for ${TRIAL.price}`);
    expect(float).toHaveAttribute("inert");
    expect(float).not.toHaveAttribute("aria-hidden");
  });

  it("watches every main button, the hero window and the price cards, and nothing else", () => {
    const { obs, hero, close, cards, film, header, float } = page();
    expect(obs).toBeDefined();
    expect(cards.length).toBeGreaterThanOrEqual(1);
    for (const t of [hero, close, film, ...cards]) expect(obs!.targets).toContain(t);
    expect(obs!.targets).not.toContain(header);
    // (no panel holds a link or a button any more: the strategist panel's invented start link is gone)
    expect(obs!.targets).not.toContain(float);
  });

  it("shows only past 200 px with none of them on screen", () => {
    const { float, show, scrollTo } = page();
    show();
    expect(float).toHaveAttribute("inert"); // still at the top
    scrollTo(150);
    expect(float).toHaveAttribute("inert");
    scrollTo(600);
    expect(float).not.toHaveAttribute("inert");
    scrollTo(100);
    expect(float).toHaveAttribute("inert");
  });

  it("hides while a main button, the hero window or a price card is on screen", () => {
    const { float, show, scrollTo, hero, close, film, cards } = page();
    show();
    scrollTo(600);
    expect(float).not.toHaveAttribute("inert");
    for (const t of [hero, film, cards[0]!, close]) {
      show(t);
      expect(float).toHaveAttribute("inert");
      show();
      expect(float).not.toHaveAttribute("inert");
    }
  });

  it("waits for the first report before showing, even when the page opens scrolled", () => {
    const { float, show, scrollTo } = page();
    scrollTo(2000);
    expect(float).toHaveAttribute("inert");
    show();
    expect(float).not.toHaveAttribute("inert");
  });
});
