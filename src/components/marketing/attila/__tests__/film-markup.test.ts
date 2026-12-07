/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";

import { Hero } from "../hero";
import { GROUPS, LEFT, SENTENCE, STAYED, WIN } from "../hero/film-data";
import { resultHtml } from "../hero/film-markup";
import { SAMPLE } from "../sample";

/* What the server sends for the hero: the real component, rendered to a string. No script has run on it. */
let html: string;
let wide: HTMLElement;
let phone: HTMLElement;
let side: HTMLElement;
beforeAll(() => {
  html = renderToStaticMarkup(createElement(Hero));
  document.body.innerHTML = html;
  wide = document.querySelector<HTMLElement>(".hf-main.hf-d")!;
  phone = document.querySelector<HTMLElement>(".hf-main.hf-p")!;
  side = document.querySelector<HTMLElement>(".hf-side")!;
});
const texts = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)].map((n) => n.textContent);

describe("the server's frame", () => {
  it("is the finished result at rest in both layouts: 460 watched to the end, the sentence, what happens and what is said", () => {
    for (const lay of [wide, phone]) {
      expect(lay.querySelector(".vf-n")!.textContent).toBe("460");
      expect(lay.querySelector(".vf-w")!.textContent).toBe("of 1,000 watched to the end");
      expect(texts(lay, ".vf-mx > *")).toEqual([SENTENCE, SAMPLE.moment.description, `“${SAMPLE.moment.spoken}”`]);
      expect(SENTENCE).toBe("A third leave by 0:03.");
      /* the clip's first frame and the play mark; the clip itself comes with the engine */
      expect(lay.querySelector(".vf-tile > img.vf-pic")!.getAttribute("src")).toBe("/landing/creator-f0.webp");
      expect(lay.querySelector("video")).toBeNull();
      /* the line with the drop, the frame strip and the two times */
      expect(lay.querySelector(".vf-curve")).not.toBeNull();
      expect(lay.querySelectorAll(".vf-sr > div")).toHaveLength(7);
      expect(lay.querySelectorAll(".vf-sr .vf-mk")).toHaveLength(1);
      expect(texts(lay, ".vf-tm span")).toEqual(["0:00", "0:29"]);
      /* nothing of the playing state */
      expect(lay.classList.contains("hf-play")).toBe(false);
      expect(lay.querySelector(".hf-chip")!.textContent).toBe("");
    }
  });

  it("opens the wide window on the Audience tab: the ring at 46% stayed, ten groups, a thousand dots, Left and Stayed", () => {
    expect(texts(wide, ".vf-tabs span")).toEqual(["Brain", "Engagement", "Audience"]);
    expect(texts(wide, ".vf-tabs .on")).toEqual(["Audience"]);
    expect([...wide.querySelectorAll(".hf-pn.on")].map((n) => n.getAttribute("data-k"))).toEqual(["2"]);
    expect(`${wide.querySelector(".hf-rv")!.textContent}% ${wide.querySelector(".hf-rlb")!.textContent}`).toBe("46% stayed");

    const wedges = [...wide.querySelectorAll(".hf-ring [data-g]")];
    expect(wedges).toHaveLength(10);
    /* in the app's order: who stays is full, who left is pale, the four gone by 0:03 are coral */
    expect(wedges.map((g) => g.getAttribute("data-st")).join("")).toBe("wcwlccwlwc");
    /* a row of n dots is one arc n - 0.5 steps long: the dots add up to 1,000, split by the groups' shares */
    const dots = wedges.map((g) => [...g.querySelectorAll("path")].reduce((n, p) => n + Number(p.getAttribute("pathLength")) + 0.5, 0));
    expect(dots.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(dots).toEqual(GROUPS.map((g) => g.share * 10));

    expect(texts(wide, ".hf-rows h4")).toEqual(["Left", "Stayed"]);
    const lists = [...wide.querySelectorAll(".hf-rows ul")].map((ul) => texts(ul, "li b"));
    expect(lists).toEqual([LEFT.map((g) => g.name), STAYED.map((g) => g.name)]);
    expect(lists.flat()).toHaveLength(10);
    expect(texts(wide, ".hf-rows li.c b")).toEqual(["Savers", "Fast scrollers", "Searchers", "From other niches"]);
    expect(texts(wide, ".hf-rows li.c em")).toEqual(Array(4).fill("Left by 0:03"));
    expect(texts(wide, ".hf-rows li.l em")).toEqual(["Left by 0:07", "Left by 0:17"]);
    expect(texts(wide, ".hf-rows li.w em")).toEqual(Array(4).fill("To the end"));
  });

  it("keeps the Brain panel behind its tab: the app's four signals and its caption", () => {
    const brain = wide.querySelector('.hf-pn[data-k="0"]')!;
    expect(brain.classList.contains("on")).toBe(false);
    expect(texts(brain, ".hf-sn b")).toEqual(["Eyes", "Focus", "Feeling", "Wandering"]);
    expect(brain.querySelector(".hf-cap")!.textContent).toBe("A model of attention, not a scan.");
    expect(brain.querySelector(".hf-sg > p")!.textContent).toBe("At 0:29 · the dashed line is at rest");
  });

  it("draws the phone's first screen only: the band, the first card, the sentence; no switch, no panels", () => {
    expect(phone.querySelector(".hf-band b")!.textContent).toBe("Video · 0:29");
    expect(phone.querySelectorAll(".hf-band .hf-btn")).toHaveLength(2);
    expect(phone.querySelector(".vf-fc .vf-tile")).not.toBeNull();
    expect(phone.querySelector(".vf-fc .vf-lf")).not.toBeNull();
    for (const sel of [".vf-tabs", ".hf-pn", ".hf-ring", ".hf-rows", ".hf-br"]) expect(phone.querySelector(sel), sel).toBeNull();
    expect(wide.querySelector(".hf-tb b")!.textContent).toBe("Video · 0:29");
  });

  it("draws the sidebar as the app does on a result page: Profile, a plain New chat row, no row lit, the handle under the name", () => {
    expect(texts(side, ".hf-row:not(.hf-nc):not(.hf-th) span")).toEqual(["Home", "Discover", "Audience", "Library", "Profile", "Earn"]);
    const nc = side.querySelector(".hf-row.hf-nc")!;
    expect(nc.textContent).toBe("New chat⌘N");
    expect(nc.querySelector("i svg")).not.toBeNull();
    expect(side.querySelector(".hf-rl")!.textContent).toBe("Recent");
    expect(side.querySelectorAll(".hf-th")).toHaveLength(4);
    /* nothing marks a row as the open one */
    expect(side.querySelectorAll("[aria-current], .on, .hf-nh, .hf-rn")).toHaveLength(0);
    expect(texts(side, ".hf-who > *")).toEqual([SAMPLE.creator.name, SAMPLE.creator.handle]);
    expect(side.querySelector(".hf-av i")!.textContent).toBe("NC");
  });

  it("holds nothing of Home, the wait or the chat, and nothing the app does not show", () => {
    const stage = document.querySelector("[data-film-window]")!;
    const said = `${stage.textContent} ${stage.getAttribute("aria-label")}`;
    for (const words of ["Message Attila", "More skills", "Good evening", "Ask anything", "Building your", "Writing hooks", "Would stop to watch", "Open simulation", "Fix the first", "Simulate", "credit"]) {
      expect(said, words).not.toContain(words);
    }
    expect(texts(side, ".hf-row span")).not.toContain("You");
    for (const sel of [".fx-a", ".fx-scene", ".hf-c", ".hf-cmp", ".fx-skills", ".vf-sw", ".vf-bl", ".hf-hk", ".hf-gau", ".hs-tilt"]) expect(document.querySelector(sel), sel).toBeNull();
    /* no 300° arcs (the removed gauge and score rings turned their circles by 120°) */
    expect(html).not.toContain("rotate(120");
    expect(html).not.toContain("<noscript");
    expect(stage.getAttribute("aria-label")).toContain("460 of 1,000");
  });

  it("is the same string the film's builder gives, written once per layout", () => {
    expect(wide.innerHTML).toBe(new DOMParser().parseFromString(`<div>${resultHtml(true)}</div>`, "text/html").body.firstElementChild!.innerHTML);
    expect(html).toContain(resultHtml(false));
    /* the engine marks the count it drives; the server marks none */
    expect(html).not.toContain("data-film-count");
  });
});

describe("the window's size and weight", () => {
  const css = readFileSync(join(process.cwd(), "src/components/marketing/attila/hero/hero.module.css"), "utf8");
  it("has one design size per layout, the same in the stylesheet and in the film's data", () => {
    const sizes = [...css.matchAll(/--fx-w:\s*(\d+);\s*--fx-h:\s*(\d+);/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(sizes).toEqual([
      [WIN.phone.w, WIN.phone.h],
      [WIN.desk.w, WIN.desk.h],
    ]);
    /* wide: the sidebar, the 980 grid and 32 at its sides; phone: at most 560 tall on the page */
    expect(WIN.desk.w).toBe(248 + 32 + 980 + 32);
    expect(css).toMatch(/max-width:\s*calc\(560px \* var\(--fx-w\) \/ var\(--fx-h\)\)/);
  });
  it("stands flat and still: no tilt, no pan, no scene layers left in the stylesheet", () => {
    for (const gone of ["rotateX", "perspective", ".tilt", "fx-scene", "fx-a", "hf-c)", "hf-cmp", "fx-blink", "vf-scan", "vf-shimmer", "translateY"]) expect(css, gone).not.toContain(gone);
  });
  it("always paints the video tile's picture: first in the tile, and no rule of the stylesheet can hide it; the clip starts out of view", () => {
    for (const lay of [wide, phone]) {
      const tile = lay.querySelector(".vf-tile")!;
      expect(tile.firstElementChild).toBe(tile.querySelector("img.vf-pic"));
      expect(tile.querySelector("img.vf-pic")!.getAttribute("style")).toBeNull();
    }
    /* the picture is styled as the tile's image only; nothing names it to fade or hide it (the old film hid it while playing) */
    expect(css).not.toContain("vf-pic");
    expect(css).toMatch(/\.vf-tile > video\) \{ opacity: 0; \}/);
    expect(css).toMatch(/\.vf-tile > img\) \{[^}]*position: absolute; inset: 0;/);
  });
  it("scales the window by a measured number, never by CSS trigonometry (WebKit drew tan(atan2()) as -1.18 and 0.04)", () => {
    expect(css).not.toMatch(/\b(tan|atan2|sin|cos)\(/);
    expect(css).toMatch(/\.hf-win\) \{[^}]*transform: scale\(var\(--fx-s, 0\.774\)\);/);
    const film = readFileSync(join(process.cwd(), "src/components/marketing/attila/hero/hero-film.tsx"), "utf8");
    expect(film).toContain('"--fx-s"');
    expect(film).toContain("ResizeObserver");
  });

  it("stays light: the whole hero is under 56 kB of markup, the ring's thousand dots under 12 kB", () => {
    // 56 kB since 2026-12-08: the hero holds two windows, the film (from 960 px) and the test story on phones
    // (hero/story.tsx, ~13 kB). The film's phone layout (~6.7 kB) is drawn nowhere since then; removing it is the next
    // cleanup, and this goes back to 48 kB with it.
    expect(html.length).toBeLessThan(56_000);
    const ring = /<div class="vf-ring[\s\S]*?<\/svg>/.exec(resultHtml(true))![0];
    expect(ring.length).toBeLessThan(12_000);
  });
});
