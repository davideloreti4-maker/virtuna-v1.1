/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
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
/** A section's action: a plain link to /start, marked as a main button (start-link.tsx). */
const mainStartIn = (section: Element | null) => section!.querySelector<HTMLAnchorElement>("a[data-start-main]")!;

function page() {
  const { container } = render(<AttilaLanding />);
  const float = container.querySelector<HTMLAnchorElement>("[data-float-start]")!;
  const hero = mainStartIn(screen.getByRole("heading", { level: 1 }).closest("section"));
  const close = mainStartIn(screen.getByRole("heading", { name: new RegExp(`^${WORDS.close.title}`) }).closest("section"));
  const offer = container.querySelector("#price [data-price-card]")!;
  const film = container.querySelector("[data-film-window]")!;
  /** on phones the hero's window is the test story (hero/story.tsx) */
  const story = container.querySelector("[data-story-window]")!;
  /** sections 1 and 2: the app's windows (no button of their own since 2026-12-08) */
  const steal = container.querySelector('[data-app-window="steal"]')!;
  const viewers = container.querySelector('[data-app-window="viewers"]')!;
  const footer = container.querySelector("footer")!;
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
  return { float, hero, close, offer, film, story, steal, viewers, footer, header, obs, show };
}

describe("FloatStart (the floating button on phones)", () => {
  it("is the page's action, rendered hidden and out of reach until the observer reports", () => {
    const { float } = page();
    expect(float).toHaveAttribute("href", "/start");
    expect(float).toHaveTextContent(`Try Attila for ${TRIAL.price}`);
    expect(float).toHaveAttribute("inert");
    expect(float).not.toHaveAttribute("aria-hidden");
  });

  it("watches every main button, every app window (the hero's, sections 1 and 2), the offer card and the footer, and nothing else", () => {
    const { obs, hero, close, offer, film, story, steal, viewers, footer, header, float } = page();
    expect(obs).toBeDefined();
    for (const t of [hero, close, film, story, steal, viewers, offer, footer]) expect(obs!.targets).toContain(t);
    // the header has no action button (owner 2026-12-08): nothing there to watch
    expect(header).toBeNull();
    expect(obs!.targets).not.toContain(float);
  });

  it("shows from the first screen on, as VolumeReel's bar does, while none of them is on screen", () => {
    const { float, show, hero } = page();
    show(); // a phone's first screen: the headline fills it, the hero's button is below it
    expect(float).not.toHaveAttribute("inert");
    show(hero); // the hero's own button comes on screen: the bar steps aside
    expect(float).toHaveAttribute("inert");
  });

  it("hides while a main button, an app window, the offer card or the footer is on screen (owner 2026-12-08: never over the windows)", () => {
    const { float, show, hero, close, film, story, steal, viewers, offer, footer } = page();
    show();
    expect(float).not.toHaveAttribute("inert");
    for (const t of [hero, film, story, steal, viewers, offer, close, footer]) {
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

describe("FloatStart with the funnel on (the @ fields)", () => {
  const EXPIRED = "expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  afterEach(() => {
    document.cookie = `funnel_v2=; ${EXPIRED}`;
    document.body.innerHTML = "";
  });

  it("watches the @ fields that take the main buttons' place once the page runs, and hides while one is on screen", async () => {
    // As on the site: the server cannot read the switch and renders the page's buttons; the page, hydrated in a browser
    // with the funnel on, puts the hero's and the close's @ fields in their place.
    const html = renderToString(<AttilaLanding />);
    document.cookie = "funnel_v2=1; path=/";
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = html;
    const root = await act(async () => hydrateRoot(host, <AttilaLanding />));
    const float = host.querySelector("[data-float-start]")!;
    const heroField = host.querySelector('form[data-handle-field="hero"]')!;
    const closeField = host.querySelector('form[data-handle-field="close"]')!;
    expect(heroField).not.toBeNull();
    expect(closeField).not.toBeNull();
    // the floating button's observer: the one watching the offer card
    const obs = observers.find((o) => o.targets.some((t) => t.matches("[data-price-card]")))!;
    expect(obs.targets).toContain(heroField);
    expect(obs.targets).toContain(closeField);
    // and nothing the page took away (the server's buttons the fields replaced)
    expect(obs.targets.filter((t) => !t.isConnected)).toEqual([]);
    const show = (...on: Element[]) =>
      act(() =>
        obs.cb(
          obs.targets.map((t) => ({ target: t, isIntersecting: on.includes(t) }) as unknown as IntersectionObserverEntry),
          {} as IntersectionObserver,
        ),
      );
    show();
    expect(float).not.toHaveAttribute("inert");
    for (const field of [heroField, closeField]) {
      show(field);
      expect(float).toHaveAttribute("inert");
      show();
      expect(float).not.toHaveAttribute("inert");
    }
    act(() => root.unmount());
  });
});
