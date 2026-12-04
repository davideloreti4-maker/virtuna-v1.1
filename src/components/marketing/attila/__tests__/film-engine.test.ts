/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Hero } from "../hero";
import { createFilm } from "../hero/film-engine";
import { T } from "../hero/film-script";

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
/* the film starts at T.GAP; one frame of 16 ms sets its baseline */
const runTo = (s: number) => vi.advanceTimersByTime(Math.round((s - T.GAP) * 1000) + 16);

describe("createFilm", () => {
  it("writes the result and the chat into the window and plays them from one clock", () => {
    const film = createFilm(stage, { reduced: false });
    expect($(".fx-b")).toBeTruthy();
    expect($(".hf-c")).toBeTruthy();
    expect($("[data-film-count]")!.textContent).toBe("1,000");
    expect(stage.dataset.fx).toBe("a");
    expect($(".fx-a")!.dataset.st).toBe("on");

    film.play();
    runTo(T.P0 + 2.6);
    expect(stage.dataset.fx).toBe("p");
    expect(Number($("[data-film-count]")!.textContent)).toBeGreaterThanOrEqual(790);
    expect(Number($("[data-film-count]")!.textContent)).toBeLessThanOrEqual(806);
    expect($(".vf-w")!.textContent).toBe("of 1,000 still watching");
    expect($(".hf-chip")!.textContent).toBe("67% · 0:03");

    vi.advanceTimersByTime(Math.round((T.C0 + 6.6 - (T.P0 + 2.6)) * 1000));
    expect(stage.dataset.fx).toBe("ch");
    expect([...stage.querySelectorAll(".hf-g.hf-done b")].map((b) => b.textContent)).toEqual(["64", "52", "41"]);
    film.destroy();
  });

  it("holds the result at rest on its final frame: 460 watched to the end, Audience open", () => {
    const film = createFilm(stage, { reduced: true });
    film.finalFrame();
    expect(stage.dataset.fx).toBe("c");
    expect($("[data-film-count]")!.textContent).toBe("460");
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
    /* data-t is the clock in quarter seconds; the moments are picked clear of a quarter's edge */
    film.play();
    runTo(4.1);
    expect(stage.dataset.t).toBe("4.00");
    film.pause();
    vi.advanceTimersByTime(3000);
    expect(stage.dataset.t).toBe("4.00");
    film.play();
    vi.advanceTimersByTime(1016);
    expect(stage.dataset.t).toBe("5.00");
    film.destroy();
  });

  it("reports the count as the result reveals it: 1,000, down to 460 as it lands, back to 1,000 when the loop starts", () => {
    const film = createFilm(stage, { reduced: false });
    const seen: number[] = [];
    film.onCount((n) => seen.push(n));
    film.play();
    runTo(T.TOTAL - 0.1);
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

  it("leaves the server's first frame and nothing scheduled when destroyed", () => {
    const film = createFilm(stage, { reduced: false });
    film.play();
    runTo(T.C0 + 1);
    film.destroy();
    expect($(".fx-b")).toBeNull();
    expect($(".hf-c")).toBeNull();
    expect($(".fx-a")!.dataset.st).toBe("on");
    expect($(".hf-win")!.className).toBe("hf-win hf-home");
    expect(stage.dataset.fx).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    film.play();
    expect(vi.getTimerCount()).toBe(0);
  });
});
