/** @vitest-environment happy-dom */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Hero } from "../hero";
import { createFilm } from "../hero/film-engine";
import { BEAT, FILM } from "../hero/film-script";

/* The engine runs on the hero's own server markup. Only the clock is faked (requestAnimationFrame and performance),
   so the film can be moved to an exact moment, and the window's width (happy-dom has no layout); everything the engine
   writes and reads is the real DOM. */
let stage: HTMLElement;
let width = 1440;
/* where the film's clock stands, in seconds: its first frame, 16 ms after play(), sets its baseline */
let clock = -0.016;
beforeEach(() => {
  clock = -0.016;
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"] });
  document.body.innerHTML = renderToStaticMarkup(createElement(Hero));
  stage = document.querySelector<HTMLElement>("[data-film-window]")!;
  width = 1440;
  Object.defineProperty(window, "innerWidth", { configurable: true, get: () => width });
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
  delete (window as unknown as Record<string, unknown>).innerWidth;
});

const P0 = BEAT.rest;
const BR = BEAT.rest + BEAT.play;
const lay = (l: "d" | "p") => stage.querySelector<HTMLElement>(`.hf-main.hf-${l}`)!;
const $ = (s: string, root: ParentNode = lay("d")) => root.querySelector<HTMLElement>(s)!;
const $$ = (s: string, root: ParentNode = lay("d")) => [...root.querySelectorAll<HTMLElement>(s)];
/* s seconds on */
const more = (s: number) => {
  vi.advanceTimersByTime(Math.round(s * 1000));
  clock += s;
};
/* to f seconds on the film's clock, counted from its first play() */
const to = (f: number) => more(f - clock);
const count = () => stage.querySelector("[data-film-count]")!.textContent;
/* what a layout shows: every word in it and every class and wedge state (what the engine may change). The clip the
   engine puts under the tile's picture is its own, and is checked by itself. */
const shown = (root: HTMLElement) =>
  `${root.className} | ${root.textContent} | ${$$("*:not(video)", root).map((n) => `${n.getAttribute("class") ?? ""}${n.getAttribute("data-st") ?? ""}`).join(",")}`;
const setWidth = (w: number) => {
  width = w;
  window.dispatchEvent(new Event("resize"));
};

describe("createFilm", () => {
  it("starts on the server's frame and changes nothing in it: the result is there before the film moves", () => {
    const before = { d: shown(lay("d")), p: shown(lay("p")), side: stage.querySelector(".hf-side")!.outerHTML };
    const film = createFilm(stage, { reduced: false });
    expect(shown(lay("d"))).toBe(before.d);
    expect(shown(lay("p"))).toBe(before.p);
    expect(stage.querySelector(".hf-side")!.outerHTML).toBe(before.side);
    expect(stage.dataset.fx).toBe("rest");
    expect(stage.dataset.total).toBe("10.00");
    expect(count()).toBe("460");
    expect($(".vf-w").textContent).toBe("of 1,000 watched to the end");
    expect($(".vf-tabs .on").textContent).toBe("Audience");
    expect(`${$(".hf-rv").textContent} ${$(".hf-rlb").textContent}`).toBe("46 stayed");
    /* still at rest through the whole first beat */
    film.play();
    to(P0 - 0.1);
    expect(shown(lay("d"))).toBe(before.d);
    expect(stage.dataset.fx).toBe("rest");
    film.destroy();
  });

  it("plays the video: the count and the playhead follow the line, the readout names the scene's end", () => {
    const film = createFilm(stage, { reduced: false });
    film.play();
    to(P0 + 2.6);
    expect(stage.dataset.fx).toBe("play");
    expect(lay("d").classList.contains("hf-play")).toBe(true);
    /* 2.6 s in the line falls 320 a second: one frame either side of 798 */
    expect(Number(count())).toBeGreaterThanOrEqual(790);
    expect(Number(count())).toBeLessThanOrEqual(806);
    expect($(".vf-w").textContent).toBe("of 1,000 still watching");
    expect($(".hf-chip").textContent).toBe("67% · 0:03");
    /* the playhead: 2.6 s of 29 along the 540 plot, moved with a transform */
    const x = Number(/translateX\(([\d.]+)px\)/.exec($(".hf-ph").style.transform)![1]);
    expect(x).toBeGreaterThan((2.55 / 29) * 540);
    expect(x).toBeLessThan((2.65 / 29) * 540);
    /* the dot sits on the line at 0:03 */
    expect($(".vf-dt").getAttribute("cx")).toBe(((3 / 29) * 540).toFixed(1));
    film.destroy();
  });

  it("empties the ring's groups and flips their rows as the playhead passes 0:03", () => {
    const film = createFilm(stage, { reduced: false });
    film.play();
    to(P0 + 1);
    const states = () => $$(".hf-ring [data-g]").map((g) => g.getAttribute("data-st")).join("");
    expect(states()).toBe("wwwwwwwwww");
    expect($$(".hf-rows li em").map((n) => n.textContent)).toEqual(Array(10).fill("Watching"));
    expect($$(".hf-rows h4").map((n) => n.textContent)).toEqual(["Left", "Watching"]);
    expect(`${$(".hf-rv").textContent} ${$(".hf-rlb").textContent}`).toBe("99 watching · 0:02");

    to(P0 + 3.4);
    expect(states()).toBe("wcwwccwwwc");
    expect($$(".hf-rows li.c b").map((n) => n.textContent)).toEqual(["Savers", "Fast scrollers", "Searchers", "From other niches"]);
    expect($$(".hf-rows li.c em").map((n) => n.textContent)).toEqual(Array(4).fill("Left by 0:03"));
    expect($$(".hf-rows li.w em").map((n) => n.textContent)).toEqual(Array(6).fill("Watching"));
    expect(`${$(".hf-rv").textContent} ${$(".hf-rlb").textContent}`).toBe("55 watching · 0:07");
    film.destroy();
  });

  it("opens the Brain tab on a wide window, lit as 0:07 arrives, the video still running", () => {
    const film = createFilm(stage, { reduced: false });
    film.play();
    to(BR - 0.1);
    expect($(".vf-tabs .on").textContent).toBe("Audience");
    to(BR + 0.1);
    expect(stage.dataset.fx).toBe("brain");
    expect($(".vf-tabs .on").textContent).toBe("Brain");
    expect($$(".hf-pn.on").map((n) => n.dataset.k)).toEqual(["0"]);
    expect($(".hf-bc").textContent).toBe("At 0:05");
    expect(Number($(".hf-bl").style.opacity)).toBeLessThan(0.05);
    expect(lay("d").classList.contains("hf-play")).toBe(true);

    to(P0 + 7.05);
    expect($(".hf-sg > p").textContent).toBe("At 0:07 · the dashed line is at rest");
    expect(Number($(".hf-bl").style.opacity)).toBeGreaterThan(0.95);
    expect($$(".hf-sw").map((n) => n.textContent)).toEqual(["above rest", "above rest", "above rest", "below rest"]);
    /* the count goes on under the tab */
    expect(Number(count())).toBeGreaterThan(540);
    expect(Number(count())).toBeLessThan(560);
    film.destroy();
  });

  it("ends as it began: at the stop the page is at rest at once, and the loop comes round to the same frame", () => {
    const rest = shown(lay("d"));
    const film = createFilm(stage, { reduced: false });
    film.play();
    const stop = FILM.desk.beats.at(-1)!.start;
    to(stop - 0.05);
    expect(stage.dataset.fx).toBe("brain");
    /* every frame from the stop on: 460 watched to the end, never a number on its way down */
    const seen = new Set<string | null>();
    for (let i = 0; i < 60; i++) {
      more(0.016);
      if (stage.dataset.fx === "end") seen.add(count());
    }
    expect([...seen]).toEqual(["460"]);
    expect(shown(lay("d"))).toBe(rest);
    expect($(".vf-tabs .on").textContent).toBe("Audience");

    to(FILM.desk.total + 0.5);
    expect(stage.dataset.fx).toBe("rest");
    expect(shown(lay("d"))).toBe(rest);
    to(FILM.desk.total + P0 + 1);
    expect(stage.dataset.fx).toBe("play");
    film.destroy();
  });

  it("holds the rest frame with reduced motion: no clip, nothing moves", () => {
    const rest = shown(lay("d"));
    const film = createFilm(stage, { reduced: true });
    film.finalFrame();
    film.play();
    more(8);
    expect(stage.dataset.fx).toBe("rest");
    expect(shown(lay("d"))).toBe(rest);
    expect(count()).toBe("460");
    expect(stage.querySelector("video")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    film.destroy();
  });

  it("stops when paused, showing that moment, and goes on from it", () => {
    const film = createFilm(stage, { reduced: false });
    film.play();
    to(P0 + 2.7);
    /* data-t is the film's clock in quarter seconds; the moments are picked clear of a quarter's edge */
    expect(stage.dataset.t).toBe("4.00");
    const held = { n: count(), ph: $(".hf-ph").style.transform, all: shown(lay("d")) };
    film.pause();
    more(3);
    expect(stage.dataset.t).toBe("4.00");
    expect({ n: count(), ph: $(".hf-ph").style.transform, all: shown(lay("d")) }).toEqual(held);
    film.play();
    more(1.016);
    expect(stage.dataset.t).toBe("5.00");
    expect(Number(count())).toBeLessThan(Number(held.n));
    film.destroy();
  });

  it("puts the clip in the showing tile, plays it with the video, and sets it back on its first frame at rest", () => {
    const film = createFilm(stage, { reduced: false });
    const videos = stage.querySelectorAll("video");
    expect(videos).toHaveLength(1);
    const v = videos[0]!;
    expect(v.parentElement).toBe($(".vf-tile"));
    /* over the tile's picture, which comes first and stays */
    expect(v.previousElementSibling).toBe($(".vf-tile > .vf-pic"));
    expect($(".vf-tile").firstElementChild).toBe($(".vf-tile > .vf-pic"));
    expect(v.getAttribute("src")).toBe("/landing/creator.mp4");
    expect(v.muted).toBe(true);
    expect(v.hasAttribute("playsinline")).toBe(true);
    expect(v.paused).toBe(true);

    film.play();
    to(P0 + 1);
    expect(v.paused).toBe(false);
    /* where the clip has got to (happy-dom plays nothing): a pause of the film leaves it there */
    v.currentTime = 1.1;
    film.pause();
    expect(v.paused).toBe(true);
    film.play();
    more(0.1);
    expect(v.paused).toBe(false);
    expect(v.currentTime).toBe(1.1);

    to(FILM.desk.total - 0.5);
    expect(stage.dataset.fx).toBe("end");
    expect(v.paused).toBe(true);
    expect(v.currentTime).toBe(0);
    film.destroy();
  });

  /* The tile always has a picture. Its picture is the server's <img>, never hidden; the clip lies over it and is in
     view (its opacity) only while it is known to run from the right place. happy-dom plays no video, so the clip's own
     state (its readiness, a seek under way, its time) is set by hand here: that is the browser's side of the boundary. */
  for (const [name, w, l] of [["a wide window", 1440, "d"], ["a phone", 390, "p"]] as const) {
    it(`never leaves the video tile empty on ${name}: its picture stays painted, the clip is in view only while it runs`, () => {
      setWidth(w);
      const tile = $(".vf-tile", lay(l));
      const pic = $(".vf-tile > .vf-pic", lay(l));
      const picture = pic.outerHTML;
      const film = createFilm(stage, { reduced: false });
      const v = stage.querySelector("video")!;
      const total = FILM[l === "d" ? "desk" : "phone"].total;
      const stop = FILM[l === "d" ? "desk" : "phone"].beats.at(-1)!.start;
      /* the clip's state, as a browser would report it */
      const clip = { readyState: 0, seeking: false, time: 0, sets: [] as number[] };
      Object.defineProperty(v, "readyState", { configurable: true, get: () => clip.readyState });
      Object.defineProperty(v, "seeking", { configurable: true, get: () => clip.seeking });
      Object.defineProperty(v, "currentTime", {
        configurable: true,
        get: () => clip.time,
        set: (s: number) => {
          clip.sets.push(s);
          clip.time = s;
          clip.seeking = true;
        },
      });
      const lands = () => {
        clip.seeking = false;
        v.dispatchEvent(new Event("seeked"));
      };
      const load = vi.spyOn(v, "load");
      const inView = () => v.style.opacity === "1";
      /* the picture: the same node, first in the tile, under the clip, untouched (no class, style or attribute of it changes) */
      const pictureStands = () => tile.firstElementChild === pic && pic.nextElementSibling === v && pic.outerHTML === picture;

      /* at rest, before the clip has any data: out of view, the tile is its picture */
      expect(v.style.opacity).toBe("0");
      expect(pictureStands()).toBe(true);
      film.play();
      to(P0 - 0.2);
      expect(inView()).toBe(false);

      /* the play starts while the clip still has nothing: it stays out, the picture shows */
      to(P0 + 0.2);
      expect(stage.dataset.fx).toBe("play");
      expect(v.paused).toBe(false);
      expect(inView()).toBe(false);
      expect(pictureStands()).toBe(true);
      /* and the play itself sought nothing: the clip was sent to 0:00 at rest */
      expect(clip.sets).toEqual([]);

      /* its data arrives, but it has not moved yet: still out. Once it runs, it is in view */
      clip.readyState = 4;
      clip.seeking = false;
      v.dispatchEvent(new Event("loadeddata"));
      clip.time = 0;
      more(0.05);
      expect(inView()).toBe(false);
      clip.time = 0.35;
      more(0.05);
      expect(inView()).toBe(true);
      expect(pictureStands()).toBe(true);

      /* the stop: out in the same frame, sent back to 0:00 with a seek and nothing else */
      to(stop - 0.03);
      expect(inView()).toBe(true);
      to(stop + 0.02);
      expect(stage.dataset.fx).toBe("end");
      expect(inView()).toBe(false);
      expect(clip.sets.at(-1)).toBe(0);
      expect(v.paused).toBe(true);

      /* the next play starts while that seek is still under way: the clip stays out until it has landed and runs */
      to(total + P0 + 0.2);
      expect(stage.dataset.fx).toBe("play");
      clip.time = 0.2;
      more(0.05);
      expect(inView()).toBe(false);
      lands();
      more(0.05);
      expect(inView()).toBe(true);

      /* a third play, the usual way: the seek to 0:00 landed during the rest, so the play itself seeks nothing */
      to(total + stop + 0.1);
      expect(inView()).toBe(false);
      lands();
      clip.time = 0;
      clip.sets.length = 0;
      to(2 * total + P0 + 0.1);
      expect(stage.dataset.fx).toBe("play");
      expect(clip.sets).toEqual([]);
      expect(inView()).toBe(false);
      clip.time = 0.1;
      more(0.05);
      expect(inView()).toBe(true);
      expect(clip.sets).toEqual([]);

      /* through all of it: one source, never loaded again, and the picture never touched */
      expect(load).not.toHaveBeenCalled();
      expect(v.getAttribute("src")).toBe("/landing/creator.mp4");
      expect(stage.querySelectorAll("video")).toHaveLength(1);
      expect(pictureStands()).toBe(true);
      film.destroy();
      expect(tile.firstElementChild).toBe(pic);
      expect(pic.outerHTML).toBe(picture);
    });
  }

  it("keeps the picture painted at every frame of the loop, on both layouts", () => {
    for (const [w, l] of [[1440, "d"], [390, "p"]] as const) {
      setWidth(w);
      const pic = $(".vf-tile > .vf-pic", lay(l));
      const picture = pic.outerHTML;
      const film = createFilm(stage, { reduced: false });
      film.play();
      const total = FILM[l === "d" ? "desk" : "phone"].total;
      let touched = 0;
      for (let i = 0; i < (1.5 * total * 1000) / 16; i++) {
        vi.advanceTimersByTime(16);
        if (pic.outerHTML !== picture || pic.parentElement?.firstElementChild !== pic || !pic.isConnected) touched++;
      }
      expect(touched).toBe(0);
      film.destroy();
    }
  });

  it("drives the phone's screen on a phone: a 7 s loop, no Brain, and nothing in it is panned or scrolled", () => {
    setWidth(390);
    const rest = shown(lay("p"));
    const wideRest = shown(lay("d"));
    const film = createFilm(stage, { reduced: false });
    expect(stage.dataset.total).toBe("7.00");
    expect(stage.querySelector("[data-film-count]")).toBe($(".vf-n", lay("p")));
    expect(stage.querySelector("video")!.parentElement).toBe($(".vf-tile", lay("p")));

    film.play();
    const beats = new Set<string | undefined>();
    const moved = new Set<string>();
    /* a whole loop and more, frame by frame: only the playhead and its readout carry a transform */
    for (let i = 0; i < (1.2 * FILM.phone.total * 1000) / 16; i++) {
      more(0.016);
      beats.add(stage.dataset.fx);
      if (stage.style.transform) moved.add("the stage");
      for (const n of $$("[style*=transform]", stage)) moved.add(n.getAttribute("class") ?? n.tagName);
      expect(lay("p").scrollTop).toBe(0);
    }
    expect([...beats].sort()).toEqual(["end", "play", "rest"]);
    /* the two that do move are found (so the search works), and they are the only ones */
    expect([...moved].sort()).toEqual(["hf-chip", "hf-ph"]);
    /* the wide layout was never touched */
    expect(shown(lay("d"))).toBe(wideRest);

    film.pause();
    film.destroy();
    expect(shown(lay("p"))).toBe(rest);
  });

  it("plays 4.5 s of the video on a phone, then shows the end", () => {
    setWidth(390);
    const film = createFilm(stage, { reduced: false });
    film.play();
    to(P0 + 2.6);
    const p = lay("p");
    expect(stage.dataset.fx).toBe("play");
    expect($(".hf-chip", p).textContent).toBe("67% · 0:03");
    expect($(".vf-w", p).textContent).toBe("of 1,000 still watching");
    /* the phone's plot is 333 wide */
    expect($(".vf-dt", p).getAttribute("cx")).toBe(((3 / 29) * 333).toFixed(1));
    more(BEAT.play - 2.6 + 0.2);
    expect(stage.dataset.fx).toBe("end");
    expect(count()).toBe("460");
    expect(p.classList.contains("hf-play")).toBe(false);
    film.destroy();
  });

  it("follows the window across 960 px: the other layout takes the film and the clip, the one left goes back to rest", () => {
    const rest = { d: shown(lay("d")), p: shown(lay("p")) };
    const film = createFilm(stage, { reduced: false });
    film.play();
    to(P0 + 2);
    expect(lay("d").classList.contains("hf-play")).toBe(true);

    setWidth(600);
    expect(stage.dataset.total).toBe("7.00");
    expect(shown(lay("d"))).toBe(rest.d);
    expect(lay("p").classList.contains("hf-play")).toBe(true);
    expect(stage.querySelectorAll("video")).toHaveLength(1);
    expect(stage.querySelector("video")!.parentElement).toBe($(".vf-tile", lay("p")));
    expect(stage.querySelectorAll("[data-film-count]")).toHaveLength(1);
    expect(stage.querySelector("[data-film-count]")).toBe($(".vf-n", lay("p")));

    /* a resize that keeps the layout is none of the film's business */
    const all = stage.innerHTML;
    setWidth(700);
    expect(stage.innerHTML).toBe(all);

    setWidth(1280);
    expect(stage.dataset.total).toBe("10.00");
    expect(shown(lay("p"))).toBe(rest.p);
    film.destroy();
  });

  it("never moves the window itself and never rewrites a tree: a frame changes a few words and attributes in place", () => {
    const film = createFilm(stage, { reduced: false });
    const win = stage.querySelector<HTMLElement>(".hf-win")!;
    film.play();
    /* the first loop puts the readout's and the brain corner's first words in; from the second on, nothing is added */
    to(FILM.desk.total);
    const records: MutationRecord[] = [];
    const mo = new MutationObserver((r) => void records.push(...r));
    mo.observe(stage, { subtree: true, childList: true, attributes: true, characterData: true });
    let frames = 0;
    let most = 0;
    for (let t = 0; t < FILM.desk.total * 1000; t += 16) {
      more(0.016);
      const r = mo.takeRecords();
      records.push(...r);
      most = Math.max(most, r.length);
      frames++;
    }
    mo.disconnect();
    const added = records.filter((r) => r.type === "childList").flatMap((r) => [...r.addedNodes]);
    /* an emptied readout or corner gets its words back as one text node; no element is ever built or removed */
    expect(added.every((n) => n.nodeType === 3)).toBe(true);
    expect(records.filter((r) => r.type === "childList").flatMap((r) => [...r.removedNodes]).every((n) => n.nodeType === 3)).toBe(true);
    /* a playing frame: the playhead, the count, the clock's attribute; a scene border changes the ring and its rows once */
    expect(records.length, "the observer saw the film move").toBeGreaterThan(frames / 2);
    expect(records.some((r) => r.type === "characterData"), "words change in their own text node").toBe(true);
    expect(records.length / frames).toBeLessThan(4);
    expect(most).toBeLessThan(80);
    for (const n of [stage, win, lay("d"), stage.querySelector<HTMLElement>(".hf-view")!]) expect(n.style.transform).toBe("");
    film.destroy();
  });

  it("leaves the server's frame and nothing scheduled when destroyed", () => {
    const rest = { d: shown(lay("d")), p: shown(lay("p")) };
    const film = createFilm(stage, { reduced: false });
    film.play();
    to(BR + 1);
    film.destroy();
    expect(shown(lay("d"))).toBe(rest.d);
    expect(shown(lay("p"))).toBe(rest.p);
    expect(stage.querySelector("video")).toBeNull();
    expect(stage.querySelector("[data-film-count]")).toBeNull();
    expect(stage.dataset.fx).toBeUndefined();
    expect(stage.dataset.t).toBeUndefined();
    expect(stage.dataset.total).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    film.play();
    expect(vi.getTimerCount()).toBe(0);
    /* and a film can be made again on the same markup (React runs an effect twice in development) */
    const again = createFilm(stage, { reduced: false });
    expect(stage.querySelectorAll("video")).toHaveLength(1);
    expect(count()).toBe("460");
    again.destroy();
  });

  it("does nothing on a page without the window's markup", () => {
    document.body.innerHTML = '<div data-film-window=""></div>';
    const film = createFilm(document.querySelector<HTMLElement>("[data-film-window]")!, { reduced: false });
    film.play();
    film.finalFrame();
    film.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
