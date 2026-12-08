/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { TRIAL } from "@/lib/pricing";
import { AttilaLanding } from "../landing";
import { WORDS } from "../words";

/* The browser boundary: IntersectionObserver (the test says what is on screen). Everything else is the real page. */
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

beforeEach(() => {
  observers.length = 0;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const startIn = (section: Element | null) => section!.querySelector<HTMLAnchorElement>('a[href="/start"]')!;
/** The hero's action: a plain link to /start, marked as a main button (start-link.tsx). */
const mainStartIn = (section: Element | null) => section!.querySelector<HTMLAnchorElement>("a[data-start-main]")!;
/** The close's action: the button of the handle form (handle-start.tsx). */
const formStartIn = (section: Element | null) =>
  section!.querySelector<HTMLButtonElement>('form[action="/start"] button[type="submit"]')!;

function page() {
  const { container } = render(<AttilaLanding />);
  const float = container.querySelector<HTMLAnchorElement>("[data-float-start]")!;
  const hero = mainStartIn(screen.getByRole("heading", { level: 1 }).closest("section"));
  const close = formStartIn(screen.getByRole("heading", { name: WORDS.close.title }).closest("section"));
  const cards = [...container.querySelectorAll("#price article")];
  const film = container.querySelector("[data-film-window]")!;
  /** on phones the hero's window is the test story (hero/story.tsx), with the main button under it in the band */
  const story = container.querySelector("[data-story-window]")!;
  const underStory = container.querySelector("#why a[data-start-main]")!;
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
  return { float, hero, close, cards, film, story, underStory, header, obs, show };
}

describe("FloatStart (the floating button on phones)", () => {
  it("is the page's action, rendered hidden and out of reach until the observer reports", () => {
    const { float } = page();
    expect(float).toHaveAttribute("href", "/start");
    expect(float).toHaveTextContent(`Try Attila for ${TRIAL.price}`);
    expect(float).toHaveAttribute("inert");
    expect(float).not.toHaveAttribute("aria-hidden");
  });

  it("watches every main button, the hero window and the price cards, and nothing else", () => {
    const { obs, hero, close, cards, film, story, underStory, header, float } = page();
    expect(obs).toBeDefined();
    expect(cards.length).toBeGreaterThanOrEqual(1);
    for (const t of [hero, close, film, story, underStory, ...cards]) expect(obs!.targets).toContain(t);
    expect(obs!.targets).not.toContain(header);
    // (no panel holds a link or a button any more: the strategist panel's invented start link is gone)
    expect(obs!.targets).not.toContain(float);
  });

  it("shows from the first screen on, as VolumeReel's bar does, while none of them is on screen", () => {
    const { float, show, hero } = page();
    show(); // a phone's first screen: the headline fills it, the hero's button is below it
    expect(float).not.toHaveAttribute("inert");
    show(hero); // the hero's own button comes on screen: the bar steps aside
    expect(float).toHaveAttribute("inert");
  });

  it("hides while a main button, the hero window or a price card is on screen", () => {
    const { float, show, hero, close, film, story, underStory, cards } = page();
    show();
    expect(float).not.toHaveAttribute("inert");
    for (const t of [hero, film, story, underStory, cards[0]!, close]) {
      show(t);
      expect(float).toHaveAttribute("inert");
      show();
      expect(float).not.toHaveAttribute("inert");
    }
  });

  it("waits for the observer's first report before showing", () => {
    const { float, show } = page();
    expect(float).toHaveAttribute("inert");
    show();
    expect(float).not.toHaveAttribute("inert");
  });
});
