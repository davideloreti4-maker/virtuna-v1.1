/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Hero } from "../hero";
import { createFilm } from "../hero/film-engine";
import { LEAD, T } from "../hero/film-script";

/* The engine runs on the hero's own server markup. Only the clock is faked (requestAnimationFrame and performance),
   so the film can be moved to an exact moment; everything it writes and reads is the real DOM. */
let stage: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(Hero));
  stage = document.querySelector<HTMLElement>("[data-film-window]")!;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const $ = (s: string) => stage.querySelector<HTMLElement>(s);
/* s seconds of the film from its first play (one frame of 16 ms sets its baseline) */
const run = (s: number) => vi.advanceTimersByTime(Math.round(s * 1000) + 16);
/* to f on the film's clock, from its first play: it starts at -LEAD (the hold), 0 is the landing */
const runTo = (f: number) => run(f + LEAD);
/* a moment of the app's timeline (T, Home at 0) on the film's clock, in its first loop */
const fromLanding = (live: number) => (live >= T.L0 ? live - T.L0 : live + T.TOTAL - T.L0);
const count = () => $("[data-film-count]")!.textContent;

describe("createFilm", () => {
  it("opens on the result: held a moment on the landing's first frame, landed two seconds in (460 and the sentence)", () => {
    /* beyond the brief: the server's frame is already where the film starts (Home hidden, the sidebar as at the
       landing), so nothing the server painted changes when the engine takes over; the result enters */
    const server = $(".hf-win")!.className;
    expect($(".fx-a")!.dataset.st).toBe("pre");
    const film = createFilm(stage, { reduced: false });
    expect($(".hf-win")!.className.replace(/ hf-[dp]\b/, "")).toBe(server);
    expect(stage.dataset.fx).toBe("c");
    expect($(".fx-b")!.dataset.st).toBe("on");
    expect($(".fx-a")!.dataset.st).toBe("pre");
    expect(count()).toBe("1,000");
    expect(Number($(".fx-b .vf-ln")!.style.strokeDashoffset)).toBe(1);

    film.play();
    /* beyond the brief: the hold, nothing drawn yet */
    run(0.2);
    expect(Number($(".fx-b .vf-ln")!.style.strokeDashoffset)).toBe(1);
    expect(count()).toBe("1,000");

    vi.advanceTimersByTime(1800);
    expect(stage.dataset.fx).toBe("c");
    expect(count()).toBe("460");
    expect($(".fx-b .vf-mo b")!.textContent).toBe("A third leave by 0:03.");
    expect($(".fx-b .vf-mo")!.closest<HTMLElement>(".vf-r")!.style.opacity).toBe("1.000");
    film.destroy();
  });

  it("plays the result and the chat from one clock", () => {
    const film = createFilm(stage, { reduced: false });
    expect($(".fx-b")).toBeTruthy();
    expect($(".hf-c")).toBeTruthy();

    film.play();
    runTo(fromLanding(T.P0 + 2.6));
    expect(stage.dataset.fx).toBe("p");
    expect(Number(count())).toBeGreaterThanOrEqual(790);
    expect(Number(count())).toBeLessThanOrEqual(806);
    expect($(".vf-w")!.textContent).toBe("of 1,000 still watching");
    expect($(".hf-chip")!.textContent).toBe("67% · 0:03");

    vi.advanceTimersByTime(Math.round((T.C0 + 6.6 - (T.P0 + 2.6)) * 1000));
    expect(stage.dataset.fx).toBe("ch");
    expect([...stage.querySelectorAll(".hf-g.hf-done b")].map((b) => b.textContent)).toEqual(["64", "52", "41"]);
    film.destroy();
  });

  /* beyond the brief: the loop's point is the landing; Home and the wait come after the chat; the hold is once only */
  it("loops through Home and the wait back to the landing, without holding again", () => {
    const film = createFilm(stage, { reduced: false });
    film.play();
    runTo(fromLanding(1.0));
    expect(stage.dataset.fx).toBe("a");
    expect($(".fx-a")!.dataset.st).toBe("on");
    vi.advanceTimersByTime(Math.round((T.TA + 1 - 1.0) * 1000));
    expect(stage.dataset.fx).toBe("b");
    /* 0.75 s after the second landing the count is part way down its roll (a second hold would leave it near 620) */
    vi.advanceTimersByTime(Math.round((T.L0 + 0.75 - (T.TA + 1)) * 1000));
    expect(stage.dataset.fx).toBe("c");
    expect(Number(count())).toBeGreaterThan(500);
    expect(Number(count())).toBeLessThan(560);
    film.destroy();
  });

  it("holds the result at rest on its final frame: 460 watched to the end, Audience open", () => {
    const film = createFilm(stage, { reduced: true });
    film.finalFrame();
    expect(stage.dataset.fx).toBe("c");
    expect(count()).toBe("460");
    expect($(".vf-w")!.textContent).toBe("of 1,000 watched to the end");
    expect($(".vf-tabs .on")!.textContent).toBe("Audience");
    expect($(".fx-b video")).toBeNull();
    film.play();
    vi.advanceTimersByTime(5000);
    expect(stage.dataset.fx).toBe("c");
    film.destroy();
  });

  it("stops when paused and goes on from the same moment", () => {
    const film = createFilm(stage, { reduced: false });
    /* data-t is the film's time since it started, in quarter seconds; the moments are picked clear of a quarter's edge */
    film.play();
    run(4.1);
    expect(stage.dataset.t).toBe("4.00");
    film.pause();
    vi.advanceTimersByTime(3000);
    expect(stage.dataset.t).toBe("4.00");
    film.play();
    vi.advanceTimersByTime(1016);
    expect(stage.dataset.t).toBe("5.00");
    film.destroy();
  });

  /* beyond the brief: the prototype's clip (d10/top page.js 800–827) */
  it("lets the clip run through the landing, keeps its place on a pause or a refit, and starts it at 0:00 when the video plays", () => {
    const size = { w: 1440, stage: 1000 };
    const own = (o: object, k: string, get: () => number) => Object.defineProperty(o, k, { configurable: true, get });
    own(window, "innerWidth", () => size.w);
    own(stage, "clientWidth", () => size.stage);
    const film = createFilm(stage, { reduced: false });
    try {
      const v = stage.querySelector<HTMLVideoElement>(".fx-b video")!;
      film.play();
      runTo(1.0);
      expect(v.paused).toBe(false);
      expect($(".fx-b")!.classList.contains("hf-run")).toBe(true);

      /* where the clip has got to (happy-dom plays nothing): a pause and a refit leave it there */
      v.currentTime = 1.2;
      film.pause();
      expect(v.paused).toBe(true);
      film.play();
      vi.advanceTimersByTime(100);
      expect(v.paused).toBe(false);
      expect(v.currentTime).toBe(1.2);
      size.stage = 900;
      window.dispatchEvent(new Event("resize"));
      vi.advanceTimersByTime(32);
      expect(v.currentTime).toBe(1.2);

      vi.advanceTimersByTime(Math.round((T.P0 - T.L0 - 1.0) * 1000));
      expect(stage.dataset.fx).toBe("p");
      expect($(".fx-b")!.classList.contains("hf-run")).toBe(false);
      expect(v.paused).toBe(false);
      expect(v.currentTime).toBeLessThan(0.3);
    } finally {
      film.destroy();
      delete (window as unknown as Record<string, unknown>).innerWidth;
      delete (stage as unknown as Record<string, unknown>).clientWidth;
    }
  });

  it("reports the count as the result reveals it: 1,000, down to 460 as it lands, back to 1,000 when Home comes round", () => {
    const film = createFilm(stage, { reduced: false });
    const seen: number[] = [];
    film.onCount((n) => seen.push(n));
    film.play();
    runTo(T.TOTAL - T.L0 - 0.1);
    expect(seen[0]).toBe(1000);
    expect(seen.at(-1)).toBe(460);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeLessThanOrEqual(seen[i - 1]!);
    vi.advanceTimersByTime(300);
    expect(seen.at(-1)).toBe(1000);
    film.destroy();
  });

  it("refits on a resize only when the width changed (iOS showing or hiding its URL bar changes the height alone)", () => {
    /* happy-dom has no layout: the window's size and the stage's width are set by hand */
    const size = { w: 1440, h: 900, stage: 1000 };
    const own = (o: object, k: string, get: () => number) => Object.defineProperty(o, k, { configurable: true, get });
    own(window, "innerWidth", () => size.w);
    own(window, "innerHeight", () => size.h);
    own(stage, "clientWidth", () => size.stage);
    try {
      const film = createFilm(stage, { reduced: false });
      const win = $(".hf-win")!;
      expect(win.style.transform).toBe("scale(0.78125)");
      /* a fit measures the typed words letter by letter, one Range each */
      const ranges = vi.spyOn(document, "createRange");
      const resize = () => {
        window.dispatchEvent(new Event("resize"));
        vi.advanceTimersByTime(16);
      };

      size.h = 820;
      resize();
      expect(ranges).not.toHaveBeenCalled();

      size.w = 1280;
      size.stage = 800;
      resize();
      expect(ranges).toHaveBeenCalled();
      expect(win.style.transform).toBe("scale(0.62500)");
      film.destroy();
    } finally {
      for (const k of ["innerWidth", "innerHeight"]) delete (window as unknown as Record<string, unknown>)[k];
      delete (stage as unknown as Record<string, unknown>).clientWidth;
    }
  });

  /* With scripts the window opens on the result (Home hidden, above); when scripts never run, a <noscript> style
     shows Home at rest as the window's frame (the sidebar lit on Home), so no-JS visitors and link previews see a
     filled window. happy-dom cannot run a page without scripts: the rules themselves are the contract here, and the
     browser check (JavaScript off) is the proof. */
  it("shows Home at rest when scripts never run", () => {
    const html = renderToStaticMarkup(createElement(Hero));
    const css = /<noscript><style>([\s\S]*?)<\/style><\/noscript>/.exec(html)?.[1] ?? "";
    const rule = (sel: RegExp) => new RegExp(`${sel.source}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    expect(rule(/\.fx-stage \.fx-a/)).toMatch(/visibility:\s*visible/);
    expect(rule(/\.fx-stage \.fx-a \.fx-in/)).toMatch(/opacity:\s*1\b/);
    expect(rule(/\.fx-stage \.fx-a \.fx-in/)).toMatch(/transform:\s*none/);
    expect(rule(/\.fx-stage \.hf-nh/)).toMatch(/background:\s*var\(--fx-pick\)/);
    expect(rule(/\.fx-stage \.hf-rn/)).toMatch(/height:\s*0/);
    expect(rule(/\.fx-stage \.hf-rn/)).toMatch(/opacity:\s*0/);
  });

  it("leaves the server's first frame and nothing scheduled when destroyed", () => {
    const first = { win: $(".hf-win")!.className, home: $(".fx-a")!.dataset.st };
    const film = createFilm(stage, { reduced: false });
    film.play();
    runTo(fromLanding(T.C0 + 1));
    film.destroy();
    expect($(".fx-b")).toBeNull();
    expect($(".hf-c")).toBeNull();
    expect($(".fx-a")!.dataset.st).toBe(first.home);
    expect($(".hf-win")!.className).toBe(first.win);
    expect(stage.dataset.fx).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    film.play();
    expect(vi.getTimerCount()).toBe(0);
  });
});
