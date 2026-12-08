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
let side: HTMLElement;
beforeAll(() => {
  html = renderToStaticMarkup(createElement(Hero));
  document.body.innerHTML = html;
  wide = document.querySelector<HTMLElement>(".hf-main.hf-d")!;
  side = document.querySelector<HTMLElement>(".hf-side")!;
});
const texts = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)].map((n) => n.textContent);

describe("the server's frame", () => {
  it("is the finished result at rest, with no top bar (owner 2026-12-08): 460 watched to the end, the sentence, what happens and what is said", () => {
    expect(wide.querySelector(".hf-tb, .hf-btn")).toBeNull();
    expect(wide.querySelector(".vf-n")!.textContent).toBe("460");
    expect(wide.querySelector(".vf-w")!.textContent).toBe("of 1,000 watched to the end");
    expect(texts(wide, ".vf-mx > *")).toEqual([SENTENCE, SAMPLE.moment.description, `“${SAMPLE.moment.spoken}”`]);
    expect(SENTENCE).toBe("A third leave by 0:03.");
    /* the clip's first frame and the play mark; the clip itself comes with the engine */
    expect(wide.querySelector(".vf-tile > img.vf-pic")!.getAttribute("src")).toBe("/landing/creator-f0.webp");
    expect(wide.querySelector("video")).toBeNull();
    /* the line with the drop, the frame strip and the two times */
    expect(wide.querySelector(".vf-curve")).not.toBeNull();
    expect(wide.querySelectorAll(".vf-sr > div")).toHaveLength(7);
    expect(wide.querySelectorAll(".vf-sr .vf-mk")).toHaveLength(1);
    expect(texts(wide, ".vf-tm span")).toEqual(["0:00", "0:29"]);
    /* nothing of the playing state */
    expect(wide.classList.contains("hf-play")).toBe(false);
    expect(wide.querySelector(".hf-chip")!.textContent).toBe("");
  });

  it("opens the wide window on the Audience tab: the ring at 46% stayed, ten groups, a thousand dots, Left and Stayed", () => {
    /* the app's switch (result/panel-switch.tsx): Audience first, then Engagement */
    expect(texts(wide, ".vf-tabs span")).toEqual(["Audience", "Engagement"]);
    expect(texts(wide, ".vf-tabs .on")).toEqual(["Audience"]);
    expect([...wide.querySelectorAll(".hf-pn.on")].map((n) => n.getAttribute("data-k"))).toEqual(["0"]);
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

  it("has no Brain: the app folded that page into Engagement (owner 2026-12-07), so no tab, panel, render or signal", () => {
    expect(wide.querySelectorAll(".hf-pn")).toHaveLength(1);
    expect(wide.querySelector(".hf-br, .hf-bs, .hf-sg, .hf-sr, .hf-cap")).toBeNull();
    expect(wide.outerHTML).not.toMatch(/Brain|hf-brain|attention, not a scan/);
  });

  it("holds one layout, the wide window: the film's phone screen is gone (under 960 px the window is the test story)", () => {
    const stage = document.querySelector("[data-film-window]")!;
    expect(stage.querySelectorAll(".hf-main")).toHaveLength(1);
    expect(stage.querySelector(".hf-p, .hf-band, .vf-p, .vf-fc, .vf-mt")).toBeNull();
    /* one tile, one line, one count: nothing drawn twice */
    for (const sel of [".vf-tile", ".vf-curve", ".vf-n", ".vf-mo"]) expect(stage.querySelectorAll(sel), sel).toHaveLength(1);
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

  it("is the same string the film's builder gives, written once", () => {
    expect(wide.innerHTML).toBe(new DOMParser().parseFromString(`<div>${resultHtml()}</div>`, "text/html").body.firstElementChild!.innerHTML);
    /* the engine marks the count it drives; the server marks none */
    expect(html).not.toContain("data-film-count");
  });
});

describe("the window's size and weight", () => {
  const css = readFileSync(join(process.cwd(), "src/components/marketing/attila/hero/hero.module.css"), "utf8");
  it("has one design size, the same in the stylesheet and in the film's data", () => {
    const sizes = [...css.matchAll(/--fx-w:\s*(\d+);\s*--fx-h:\s*(\d+);/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(sizes).toEqual([[WIN.w, WIN.h]]);
    /* the sidebar, the 980 grid and 32 at its sides */
    expect(WIN.w).toBe(248 + 32 + 980 + 32);
    /* nothing of the film's phone screen is left in the stylesheet */
    for (const gone of [/\.hf-p\b/, /hf-band/, /\.vf-(p|fc|mt|lb|tb)\b/, /560px/]) expect(css).not.toMatch(gone);
  });
  it("stands flat and still: no tilt, no pan, no scene layers left in the stylesheet", () => {
    for (const gone of ["rotateX", "perspective", ".tilt", "fx-scene", "fx-a", "hf-c)", "hf-cmp", "fx-blink", "vf-scan", "vf-shimmer", "translateY"]) expect(css, gone).not.toContain(gone);
  });
  it("always paints the video tile's picture: first in the tile, and no rule of the stylesheet can hide it; the clip starts out of view", () => {
    const tile = wide.querySelector(".vf-tile")!;
    expect(tile.firstElementChild).toBe(tile.querySelector("img.vf-pic"));
    expect(tile.querySelector("img.vf-pic")!.getAttribute("style")).toBeNull();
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

  it("stays light: the whole hero is under 48 kB of markup, the ring's thousand dots under 12 kB", () => {
    // since 2026-12-08 the hero also holds the test story on phones (hero/story.tsx): its result page is server markup
    // (~4 kB), its chat is drawn in the browser (story-chat.tsx), so the budget holds
    expect(html.length).toBeLessThan(48_000);
    const ring = /<div class="vf-ring[\s\S]*?<\/svg>/.exec(resultHtml())![0];
    expect(ring.length).toBeLessThan(12_000);
  });
});
