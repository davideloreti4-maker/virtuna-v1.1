import { expect, test, type Page, type Request } from "@playwright/test";

import { BEAT, CURVE, FILM, NAMED_END, shareWord, tcode } from "../src/components/marketing/attila/hero/film-script";
import { priceWords } from "../src/components/marketing/attila/price-words";
import { WORDS } from "../src/components/marketing/attila/words";
import { handleOf, LEDGER } from "../src/components/marketing/attila/ledger-data";
import { count, DATASET_TICK_MS, datasetAt, SCALE, short, spoken } from "../src/components/marketing/attila/scale";

/*
 * The Attila landing at / (new look), in a real browser. Run it against a production build:
 *   NEXT_PUBLIC_NEW_LOOK=true pnpm build && pnpm exec next start -H 127.0.0.1 -p 3047
 *   E2E_BASE_URL=http://localhost:3047 npx playwright test --config=e2e/playwright.config.ts --project=landing
 *
 * Areas: the first screen, the hero film, the page without JavaScript, the band, the pause, the price, the platform,
 * the panels, the floating button, reduced motion, the doors (/go, /trial), speed. The checks are the prototype's
 * (vf-check.cjs, lp-check.cjs) as the build tasks ported them to this page, plus the plans' own. Full Chromium, not the
 * headless shell.
 */
test.use({ channel: "chromium", colorScheme: "light" });

const SIZES = [
  { name: "phone", width: 393, height: 852, dpr: 2 },
  { name: "desktop", width: 1440, height: 900, dpr: 1 },
] as const;
type Size = (typeof SIZES)[number];
const atSize = (s: Size) => test.use({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr });
/** The pill over the headline (hero.tsx). */
const PILL = 'section[aria-labelledby="attila-hero"] a[href="#clone"]';
/** How many lines the pill's words stand on: the line boxes of everything after the New tag, by their distinct tops. */
const pillLines = (page: Page) =>
  page.locator(PILL).evaluate((el) => {
    const words = document.createRange();
    words.setStartAfter(el.querySelector(":scope > span")!);
    words.setEndBefore(el.querySelector(":scope > svg")!);
    return new Set([...words.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
  });

/*
 * The brain's real weight: three.js, react-three-fiber, three-stdlib's GLTF loader, and the mesh. Production chunks are
 * named by a hash, so a script is known by what it holds: strings each library keeps through minification. In the
 * production build one chunk carries all three, and the brain canvas with it. Dev chunk names are a second way in.
 * The platform's tour no longer has the brain; the speed check holds that none of this weight comes with the first load.
 */
const HEAVY_CODE = /THREE\.WebGLRenderer|R3F: Hooks can only be used within the Canvas|THREE\.GLTFLoader/;
const HEAVY_NAME = /three_build|react-three|three-stdlib/;
const MESH = /\/brain\/cortex\.glb$/;

async function open(page: Page, path = "/") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(path);
  return errors;
}

/** The hero's window that a size shows: on phones the test story (hero/story.tsx), from 960 px the film. */
const WIN = (s: { name: string }) => (s.name === "phone" ? "[data-story-window]" : "[data-film-window]");
const FIX = "Open on the finished meals, and say hello after.";

/** Opens / and waits until the page runs: the film engine writes its stage after hydration. */
async function ready(page: Page) {
  const errors = await open(page);
  await page.locator("[data-film-window][data-total]").waitFor({ state: "attached" });
  return errors;
}

/**
 * Requests that failed or answered 400+. Two cancellations by the browser are not failures, and are the only exceptions:
 * - Chromium cancels the example clip once it has its metadata (preload="metadata"): net::ERR_ABORTED on creator.mp4.
 * - Next's router cancels its own link prefetch (an `_rsc` request with `Next-Router-Prefetch: 1`) after the server
 *   has answered it 200: net::ERR_ABORTED on, for example, the header's /login link.
 * Call the returned function to read the list.
 */
function failures(page: Page) {
  const failed: Request[] = [];
  const bad: string[] = [];
  page.on("requestfailed", (r) => failed.push(r));
  page.on("response", (r) => {
    if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`);
  });
  return async () => {
    const out = [...bad];
    for (const r of failed) {
      const why = r.failure()?.errorText ?? "";
      if (why === "net::ERR_ABORTED") {
        if (new URL(r.url()).pathname === "/landing/creator.mp4") continue;
        if (r.headers()["next-router-prefetch"] === "1" && (await r.response())?.status() === 200) continue;
      }
      out.push(`${why} ${r.url()}`);
    }
    return out;
  };
}

/**
 * Every load of the brain's weight, as `mesh:cortex.glb`, `code:<chunk>` (a script whose body holds three.js) or
 * `name:<chunk>` (a dev chunk name). A script's body is read once it has arrived, so read the list through `settled()`.
 */
function heavyLoads(page: Page) {
  const seen: string[] = [];
  const pending = new Set<Promise<void>>();
  const file = (url: string) => new URL(url).pathname.replace(/^.*\//, "");
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (MESH.test(path)) seen.push(`mesh:${file(r.url())}`);
    else if (HEAVY_NAME.test(path)) seen.push(`name:${file(r.url())}`);
  });
  page.on("response", (r) => {
    if (r.request().resourceType() !== "script" && !/\.js$/.test(new URL(r.url()).pathname)) return;
    const read = r.text().then(
      (body) => void (HEAVY_CODE.test(body) && seen.push(`code:${file(r.url())}`)),
      () => {},
    );
    pending.add(read);
    void read.finally(() => pending.delete(read));
  });
  const settled = async () => {
    while (pending.size) await Promise.all([...pending]);
    return seen;
  };
  return { settled };
}

const scrollTop = (page: Page, y: number) => page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
const playing = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".pf-pn")].flatMap((n, i) => (n.dataset.playing ? [i] : [])));

/* The platform is one stage on every width that plays its chapters in turn (platform.tsx). STORY is its root: the
   element that carries the active chapter (`data-active`), `data-moving` (it moves on by itself now) and `data-held`
   (the visitor picked a chapter). */
const STORY = "#platform [data-active]";
/** Brings the story to the middle of the screen, where it plays (its observer wants 35% of it in view). */
const toStory = (page: Page) =>
  page.evaluate((sel) => {
    const r = document.querySelector(sel)!.getBoundingClientRect();
    scrollBy({ top: r.top + r.height / 2 - innerHeight / 2, behavior: "instant" });
  }, STORY);
/** The way in to chapter i: its title from 1200 px (the titles column), its segment over the stage below that. */
const wayIn = (page: Page, i: number) =>
  page.locator(STORY).locator((page.viewportSize()?.width ?? 0) >= 1200 ? ".pf-tx button" : ".pf-bar").nth(i);
/** Brings the story on screen and picks chapter i, as a visitor would: its panel shows and plays, and the story stays. */
async function toPanel(page: Page, i: number) {
  await toStory(page);
  await wayIn(page, i).click();
  await expect(page.locator(STORY)).toHaveAttribute("data-active", String(i));
  await expect(page.locator(STORY)).toHaveAttribute("data-held");
}
/** Below 1200 px the story is the segments, the active title and the 640 stage: at most this tall at 1024 (no runway;
    measured 788 on 2026-12-07: 640 stage, 16 above it, the tallest title block and the segments' row). */
const STORY_MAX_1024 = 800;

/* ── the film's clock ──
   The film is one screen, the app's result page for the example account, and its loop is what that page does when its
   video plays (film-script.ts): rest, the video plays, the end, then round again. The panel stays on Audience, the
   switch's first tab (the app's switch is Audience · Engagement; there is no Brain tab).
   BEATS are moments on that clock, in seconds, for each layout. */

const P0 = BEAT.rest;
const BEATS = {
  desktop: { rest: 0.6, playing: P0 + 2.6, groups: P0 + 3.6, end: FILM.desk.total - 0.5 },
  phone: { rest: 0.6, playing: P0 + 2.6, groups: P0 + 3.6, end: FILM.phone.total - 0.5 },
} as const;
/** The loop's length for a size, and the layout the stylesheet shows there (the window's page inside the stage). */
const LOOP = { desktop: FILM.desk.total, phone: FILM.phone.total } as const;
const LAY = { desktop: ".hf-main.hf-d", phone: ".hf-main.hf-p" } as const;
const sizeOf = (width: number) => (width >= 960 ? "desktop" : "phone");

/** The app's sentence for the named scene, from the curve: "A third leave by 0:03." */
const SENTENCE = `${shareWord(1 - (CURVE[NAMED_END] ?? 0))} leave by ${tcode(NAMED_END)}.`;

/**
 * Opens / with Playwright's clock paused and brings the window on screen (the film plays only there), so the film's
 * moments are exact: its clock stands at 0, the start of the rest, and `to(t)` moves it forward to t seconds.
 */
async function holdFilm(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 2000);
  await page.goto("/", { waitUntil: "load" });
  await page.locator("[data-film-window][data-total]").waitFor({ state: "attached" });
  await page.locator("[data-film-window]").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  let at = 0;
  const to = async (t: number) => {
    if (t < at) throw new Error(`the film's clock only runs forward: ${t.toFixed(2)} s is before ${at.toFixed(2)} s`);
    await page.clock.runFor(Math.round((t - at) * 1000));
    at = t;
  };
  return { to, errors };
}

/**
 * Whether the first element under `sel` whose text is `text` can be seen: laid out, visible, every ancestor's opacity
 * multiplied above 0.95, and (with `inside`) within that element's box. Playwright's own visibility ignores opacity.
 */
const seen = (page: Page, sel: string, text: string, inside?: string) =>
  page.evaluate(
    ([sel, text, inside]) => {
      const box = inside ? document.querySelector(inside)?.getBoundingClientRect() : null;
      return [...document.querySelectorAll<HTMLElement>(sel)]
        .filter((n) => n.textContent?.trim() === text)
        .some((n) => {
          const r = n.getBoundingClientRect();
          if (!(r.width > 0 && r.height > 0) || getComputedStyle(n).visibility !== "visible") return false;
          if (box && (r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5 || r.left < box.left - 0.5 || r.right > box.right + 0.5)) return false;
          let o = 1;
          for (let e: HTMLElement | null = n; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
          return o > 0.95;
        });
    },
    [sel, text, inside ?? ""] as const,
  );

/** The pause controls on the page: their labels and whether any can be seen on screen (more than 1 x 1, unclipped). */
const pauseControls = (page: Page) =>
  page.evaluate(() => {
    const all = [...document.querySelectorAll<HTMLButtonElement>('button[aria-label="Pause animation"], button[aria-label="Play animation"]')];
    return {
      n: all.length,
      onScreen: all.filter((b) => {
        const r = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        return r.width > 1 && r.height > 1 && cs.clipPath === "none" && r.bottom > 0 && r.top < innerHeight;
      }).length,
    };
  });

/** The band's comparison: its clock, whether it ended, the left card's verdict and hours, the right card's chip. */
const bandOf = (page: Page) =>
  page.evaluate(() => {
    const b = document.querySelector<HTMLElement>("[data-band]")!;
    const strength = (n: Element) => {
      let o = 1;
      for (let e: Element | null = n; e && e !== b; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
      return +o.toFixed(2);
    };
    const flop = [...b.querySelectorAll(".bd-old .bd-stt")].at(-1)!;
    const done = b.querySelector(".bd-done")!;
    return {
      t: b.dataset.t,
      ended: b.hasAttribute("data-ended"),
      hours: b.querySelector(".bd-hrs")!.textContent,
      flop: flop.textContent,
      flopAt: strength(flop),
      done: done.textContent?.trim(),
      doneAt: strength(done),
      controls: document.querySelectorAll('#why button[aria-label="Pause animation"], #why button[aria-label="Play animation"]').length,
    };
  });

/** The band at its end: the clock at 9.2 s, 48 h, both verdicts at full strength, no pause control. */
const BAND_END = { t: "9.20", ended: true, hours: "48 h", flop: "It flopped.", flopAt: 1, done: WORDS.why.done, doneAt: 1, controls: 0 };

/** Scrolls the band's top well past 65% of the screen (to 25%), where it starts. */
const bandIntoView = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector("[data-band]")!.getBoundingClientRect();
    scrollBy({ top: r.top - innerHeight * 0.25, behavior: "instant" });
  });

/**
 * Whether the window stands flat and still: the transform of the stage and of every box round it up to the hero's
 * section (all "none": no tilt, no slide, no scale), and the stage's place on the page (it must not move while the film
 * plays).
 */
const flatOf = (page: Page) =>
  page.evaluate(() => {
    const st = document.querySelector<HTMLElement>("[data-film-window]")!;
    const moved: string[] = [];
    for (let n: HTMLElement | null = st; n && n.tagName !== "SECTION"; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.transform !== "none" || cs.rotate !== "none" || cs.translate !== "none" || cs.scale !== "none") moved.push(n.className);
    }
    const r = st.getBoundingClientRect();
    return { moved, box: [r.left, r.top + scrollY, r.width, r.height].map((v) => +v.toFixed(1)) };
  });

/**
 * What the film shows at one moment, read off the layout that is on screen: the beat, the count and its words, the
 * playhead's readout, the switch and its open tab, the ring and its rows, and whether everything that shows lies
 * inside the window (nothing cut by its edge).
 */
const beatOf = (page: Page) =>
  page.evaluate(() => {
    const st = document.querySelector<HTMLElement>("[data-film-window]")!;
    const B = [...st.querySelectorAll<HTMLElement>(".hf-main")].find((n) => getComputedStyle(n).display !== "none")!;
    const $ = (s: string) => B.querySelector<HTMLElement>(s);
    const $$ = (s: string) => [...B.querySelectorAll<HTMLElement>(s)];
    const sr = st.getBoundingClientRect();
    const seen = (n: Element | null) => {
      if (!n) return false;
      const r = n.getBoundingClientRect();
      return r.height > 0 && getComputedStyle(n).visibility === "visible";
    };
    const inFrame = (s: string) => {
      const n = $(s);
      if (!n || !seen(n)) return false;
      const r = n.getBoundingClientRect();
      return r.top >= sr.top - 0.5 && r.bottom <= sr.bottom + 0.5 && r.left >= sr.left - 0.5 && r.right <= sr.right + 0.5;
    };
    const v = B.querySelector("video");
    return {
      fx: st.dataset.fx,
      layout: B.classList.contains("hf-d") ? "desktop" : "phone",
      playing: B.classList.contains("hf-play"),
      n: st.querySelector("[data-film-count]")?.textContent,
      words: $(".vf-w")?.textContent,
      chip: seen($(".hf-chip")) ? $(".hf-chip")!.textContent : "",
      playhead: seen($(".hf-ph")),
      /* the tile's picture: painted at every moment (1 = shown, first in the tile, under the clip), so the tile is never
         empty; the clip over it is in view only while it runs; the mark: Play, Pause, or none */
      picture: (() => {
        const pic = $(".vf-tile > .vf-pic") as HTMLImageElement;
        const cs = getComputedStyle(pic);
        const r = pic.getBoundingClientRect();
        const under = !v || !!(pic.compareDocumentPosition(v) & Node.DOCUMENT_POSITION_FOLLOWING);
        return Number(cs.opacity) === 1 && cs.visibility === "visible" && cs.display !== "none" && r.width > 0 && r.height > 0 && pic.naturalWidth > 0 && under ? 1 : 0;
      })(),
      clipIn: v ? Number(getComputedStyle(v).opacity) === 1 : false,
      mark: Number(getComputedStyle($(".vf-pm")!).opacity) === 0 ? "none" : getComputedStyle($(".vf-pm .vf-gs")!).display === "none" ? "play" : "pause",
      clip: v ? !v.paused : null,
      tabs: $$(".vf-tabs span").map((n) => n.textContent).join("/"),
      tab: $$(".vf-tabs span").findIndex((n) => n.classList.contains("on")),
      centre: `${$(".hf-rv")?.textContent ?? ""} ${$(".hf-rlb")?.textContent ?? ""}`.trim(),
      wedges: $$(".hf-ring [data-g]").map((g) => g.getAttribute("data-st")).join(""),
      rows: $$(".hf-rows li em").map((n) => n.textContent),
      coral: $$(".hf-rows li.c b").map((n) => n.textContent),
      heads: $$(".hf-rows h4").map((n) => n.textContent).join("/"),
      ringIn: inFrame(".hf-pn.on .hf-ring"),
      rowsIn: inFrame(".hf-pn.on .vf-rows"),
      /* every part of the page that shows ends inside the window */
      cut: $$("*").filter((n) => seen(n) && n.getBoundingClientRect().bottom > sr.bottom + 0.5).length,
    };
  });

/* ── the platform's panels ── */

/**
 * The story at this moment: the active chapter, and which title and segment mark it current; whether it moves on by
 * itself and whether the visitor holds it; which panels play, which show, which titles show; the active chapter's time
 * (`--dwell`, the page's own dwellOf); and its progress fill (the segment's below 1200 px, the line beside its title
 * from 1200): the fill's length, and whether it runs.
 */
const story = (page: Page) =>
  page.evaluate((sel) => {
    const pf = document.querySelector<HTMLElement>(sel)!;
    const panes = [...pf.querySelectorAll<HTMLElement>(".pf-pn")];
    const step = (s: string) => [...pf.querySelectorAll(s)].findIndex((b) => b.getAttribute("aria-current") === "step");
    const vis = (n: Element) => {
      const cs = getComputedStyle(n);
      return parseFloat(cs.opacity) > 0.5 && cs.visibility === "visible";
    };
    const wide = getComputedStyle(pf.querySelector(".pf-bars")!).display === "none";
    const prog = pf.querySelector(".pf-prog");
    const bar = pf.querySelector(".pf-bar.on i");
    const f = wide ? prog && getComputedStyle(prog, "::after") : bar && getComputedStyle(bar);
    return {
      active: Number(pf.dataset.active),
      title: step(".pf-tx button"),
      bar: step(".pf-bar"),
      moving: pf.hasAttribute("data-moving"),
      held: pf.hasAttribute("data-held"),
      playing: panes.flatMap((n, i) => (n.dataset.playing ? [i] : [])),
      shown: panes.flatMap((n, i) => (vis(n) ? [i] : [])),
      titles: [...pf.querySelectorAll(".pf-tx")].flatMap((n, i) => (vis(n) ? [i] : [])),
      dwell: parseFloat(pf.style.getPropertyValue("--dwell")),
      fill: f ? { ms: Math.round(parseFloat(f.animationDuration) * 1000), run: f.animationName !== "none" && f.animationPlayState === "running" } : null,
    };
  }, STORY);
/** The Audience page, ring first (panel "Your audience"): its ring, its ten groups under "Who they are", and whether a group's sheet is open over it. */
const audienceOf = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector<HTMLElement>(".pn-aud .ax-screen")!;
    const sheet = root.querySelector<HTMLElement>(".ax-sheet")!;
    const r = sheet.getBoundingClientRect();
    const f = root.getBoundingClientRect();
    return {
      open: root.dataset.sheet === "open",
      rows: [...root.querySelectorAll(".ax-groups li b")].map((b) => b.textContent),
      tinted: [...root.querySelectorAll(".ax-gr.on b")].map((b) => b.textContent),
      heading: root.querySelector(".ax-gh b")!.textContent,
      wedges: root.querySelectorAll("[data-wedge]").length,
      dimmed: root.querySelectorAll("[data-wedge].dim").length,
      sheet: [...sheet.querySelectorAll("p")].map((n) => n.textContent),
      /* the sheet is a layer inside the frame, over the page */
      inFrame: r.height > 100 && r.top >= f.top - 1 && r.bottom <= f.bottom + 1,
      /* how far the sheet's top stands under the ring's foot (negative: it covers the ring) */
      underRing: Math.round(r.top - root.querySelector(".ax-ring")!.getBoundingClientRect().bottom),
      centred: Math.abs((r.left + r.right) / 2 - (f.left + f.right) / 2) < 2,
    };
  });
/** The result (panel "The second they scroll"): the small player's count, the ring's centre, who has left and in what colour. */
const resultOf = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector<HTMLElement>(".pn-drop .ax-screen")!;
    const text = (sel: string) => root.querySelector(sel)!.textContent ?? "";
    return {
      moving: root.hasAttribute("data-moving"),
      end: text('[data-cp] [data-f="end"]'),
      centre: `${text('.ax-rc [data-f="pct"]')}% ${text('.ax-rc [data-f="lbl"]')}`,
      left: [...root.querySelectorAll("[data-group]")].map((li) => li.lastElementChild!.textContent ?? "").filter((w) => /^Left by/.test(w)),
      coral: [...root.querySelectorAll('[data-group][data-look="coral"]')].map((li) => li.getAttribute("data-group")),
      clip: !!root.querySelector("video"),
    };
  });
/** The chat (panel "Make it yours"): the parts in the thread, and the hook pack's state. */
const chatOf = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector<HTMLElement>(".pn-chat .ax-screen")!;
    const texts = (sel: string) => [...root.querySelectorAll(sel)].map((n) => n.textContent ?? "");
    return {
      shown: [...root.querySelectorAll(".ax-part.in")].map((n) => n.getAttribute("data-k")).join(),
      pack: root.querySelector(".ax-pack")!.getAttribute("data-hk"),
      rows: [...root.querySelectorAll(".ax-row")].map((n) => n.getAttribute("data-g")).join(),
      hooks: texts(".ax-row .ax-g-n").join(),
      field: root.querySelector(".ax-field p")!.textContent,
    };
  });
const strategistOf = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector<HTMLElement>(".pn-ask .ax-screen")!;
    const [p1 = "", p2 = ""] = [...root.querySelectorAll('[data-testid="answer-sentence"]')].map((n) => n.textContent ?? "");
    const view = root.querySelector(".ax-view")!.getBoundingClientRect();
    const col = root.querySelector(".ax-col")!.getBoundingClientRect();
    return {
      q: root.querySelector('.ax-part[data-k="ask"]')!.textContent,
      p1,
      p2,
      /* what the app puts under an ended answer: Copy, the next-step chips, the chat's mark */
      tail: !root.querySelector<HTMLElement>(".ax-tail")!.hidden,
      card: root.querySelector(".ax-say")!.textContent,
      fill: +(Math.min(col.height, view.height) / view.height).toFixed(2),
      h: Math.round(root.getBoundingClientRect().height),
      links: root.querySelectorAll("a, button").length,
    };
  });

/* ══ the first screen, and the page around the film ══ */

test.describe("first screen", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      test.use({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, colorScheme: "light" });

      test("no sideways scroll and no page errors", async ({ page }) => {
        const failed = failures(page);
        const errors = await open(page);
        await page.mouse.wheel(0, 20000); await page.waitForTimeout(500);
        expect(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([s.width, s.width]);
        expect(errors).toEqual([]);
        expect(await failed(), "no failed requests").toEqual([]);
      });

      test("the first screen: headline, button, and the top of the window", async ({ page }) => {
        await open(page);
        await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
        /* the hero's action on the first screen (a phone's in-app browser too; else the floating bar stands in) */
        await expect(page.locator('section[aria-labelledby="attila-hero"] a[data-start-main]')).toBeInViewport();
        /* desktop: the first screen is the hero's words, its covers row and its action (VolumeReel's first screen has
           no window either); the window starts just under it, within a quarter screen (owner 2026-12-07) */
        if (s.name === "desktop") {
          await expect(page.locator("[data-covers]")).toBeInViewport();
          const top = await page.locator("[data-film-window]").evaluate((el) => el.getBoundingClientRect().top / innerHeight);
          expect(top).toBeLessThan(1.25);
        }
        /* line counts: a layout that fails by wrapping is invisible to every other check here. Desktop: the headline in
           2 lines (owner spec, hero v2). Phone: the covers row's text in at most 2 lines beside the covers (owner spec;
           36 px covers wrapped it to 3, fix round 2026-12-07). Height against the element's own line height. */
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const lines = await page.evaluate((sel) => {
          const el = document.querySelector(sel)!;
          return { height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) };
        }, s.name === "desktop" ? "#attila-hero" : "[data-covers] p");
        expect(lines.height).toBeLessThanOrEqual(2 * lines.line + 1);
        /* the pill's words on one line on a phone (owner 2026-12-07) */
        if (s.name === "phone") expect(await pillLines(page)).toBe(1);
      });

      test("every main button opens /start: the hero's plainly, the close's with the handle typed beside it, each plan card's with its plan", async ({ page }) => {
        await open(page);
        /* in page order: the hero's link, the one under the hero's phone window (in the band; hidden from 960 px), the plan
           cards (on a phone the ones not picked stand hidden in place), the close's form */
        const main = await page.locator("[data-start-main]").evaluateAll((els) =>
          els.map((el) => (el instanceof HTMLAnchorElement ? el.getAttribute("href") : `form:${el.closest("form")?.getAttribute("action")}`)),
        );
        expect(main).toEqual(["/start", "/start", ...priceWords().plans.map((c) => c.href), "form:/start"]);
        /* the close's form is a plain GET form with one optional field, so it works before any script */
        const forms = await page.locator("form[data-handle-start]").evaluateAll((fs) =>
          (fs as HTMLFormElement[]).map((f) => ({ method: f.method, fields: [...f.querySelectorAll("input")].map((i) => [i.name, i.required]) })),
        );
        expect(forms).toEqual([{ method: "get", fields: [["handle", false]] }]);
        /* a typed handle arrives at /start one question further on (TikTok picked, the handle kept) */
        await page.locator("form[data-handle-start] input").first().fill("@nia.preps");
        await page.locator("form[data-handle-start] button").first().click();
        await page.waitForURL(/\/start\?step=niche$/);
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem("maven.start.v1") ?? "{}"))).toMatchObject({ platforms: ["tiktok"], tiktokHandle: "nia.preps" });
      });

      test("the header, the hero's words, the ink band and the close, in that order", async ({ page }) => {
        await ready(page);
        const header = page.getByRole("banner");
        await expect(header.getByRole("link", { name: WORDS.header.home }).locator("svg").first()).toBeVisible();
        for (const a of WORDS.header.nav) {
          const link = header.getByRole("link", { name: a.label, exact: true, includeHidden: true });
          await expect(link).toHaveAttribute("href", a.href);
          if (s.name === "desktop") await expect(link).toBeVisible();
          else await expect(link).toBeHidden();
        }
        await expect(header.getByRole("link", { name: WORDS.header.signIn, exact: true })).toBeVisible();
        await expect(header.getByRole("link", { name: /^Try Attila for \S+$/ })).toHaveAttribute("href", "/start");

        /* the headline as a reader hears it: the dataset's count, what it is, the goal */
        await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(`${count(SCALE.dataset)} ${WORDS.hero.title} ${WORDS.hero.titleEnd}`);
        const pill = page.getByRole("link", { name: `${WORDS.hero.pill.tag} ${WORDS.hero.pill.text(count(SCALE.viewersPerTest))}` });
        await expect(pill).toBeVisible();
        await expect(pill).toHaveAccessibleName("New Test your video on 1,000 audience clones");
        await expect(pill).toHaveAttribute("href", "#clone");
        /* the line: the first ledger row's creator by their @ (owner 2026-12-07), its numbers, then "Stop guessing." and
           its own sentence, ending on "make it yours." */
        const story = LEDGER[0]!;
        const line = WORDS.hero.sub.line(handleOf(story), count(story.followers), spoken(story.views));
        const sub = page.locator('section[aria-labelledby="attila-hero"] > p').first();
        await expect(sub).toHaveText(line);
        await expect(sub).toHaveText(/ views\. Stop guessing\. Steal what already works and make it yours\.$/);
        await expect(page.getByText(handleOf(story), { exact: true })).toBeVisible();
        await expect(page.locator("[data-covers] p")).toHaveText(WORDS.hero.covers.line(short(SCALE.views)));
        await expect(page.locator("[data-covers] p")).toHaveText("41.7B views generated by creators");
        /* the hero's action: one plain link to /start (no field in a phone's first screen), the tour beside it */
        const heroSection = page.locator('section[aria-labelledby="attila-hero"]');
        await expect(heroSection.locator("form")).toHaveCount(0);
        await expect(heroSection.getByRole("link", { name: priceWords().headerAction, exact: true })).toHaveAttribute("href", "/start");
        // (the tour stands beside the action from 960 px; a phone's hero has the action alone)
        await expect(heroSection.getByRole("link", { name: WORDS.hero.demo, exact: true, includeHidden: true })).toHaveAttribute("href", "#platform");
        /* no terms line under it (owner 2026-12-07): the checkout states the price before anyone pays */
        await expect(heroSection.getByText(priceWords().heroTerms, { exact: true })).toHaveCount(0);
        const centred = await page.evaluate(() => {
          const mid = (s: string, row = false) => {
            const el = document.querySelector(s)!;
            // a row: the span of the visible buttons beside this one (its parent's links that take up room)
            const rs = (row ? [...el.parentElement!.querySelectorAll(":scope > a")] : [el]).map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0);
            const left = Math.min(...rs.map((r) => r.left));
            const right = Math.max(...rs.map((r) => r.right));
            return Math.abs((left + right) / 2 - innerWidth / 2);
          };
          // the action's row: on a phone the button alone, from 960 px the button and the tour as one centred pair
          return Math.max(mid("h1"), mid('section[aria-labelledby="attila-hero"] a[data-start-main]', true));
        });
        expect(centred).toBeLessThan(2);

        const band = page.locator("#why");
        await expect(band.getByText(WORDS.hero.example, { exact: true })).toBeVisible();
        /* the logo wall: one ruled cell a name (logos.ts decides which are live); no open slot reaches a visitor */
        await expect(band.locator("ul li[data-kind]")).toHaveText([/Made for\s*TikTok/, /Made for\s*Instagram/, /Made for\s*YouTube/, /Built on\s*Qwen/, /Built on\s*Gemini/, /A product of\s*Attila Labs/]);
        await expect(band.getByText(/Coming soon/)).toHaveCount(0);
        await expect(band.getByText("Placeholder")).toHaveCount(0);
        await expect(band.getByRole("heading", { level: 2 })).toHaveText(WORDS.why.title);
        /* under its title straight to the two cards: no paragraph */
        expect(await band.getByRole("heading", { level: 2 }).evaluate((h) => [...h.parentElement!.children].filter((n) => n.tagName === "P").length)).toBe(0);
        /* the two cards, each named for screen readers, their three steps in order */
        for (const row of WORDS.why.rows) await expect(band.getByRole("group", { name: row.label, exact: true }).locator(".bd-stt")).toHaveText([...row.steps]);

        const close = page.locator('section[aria-labelledby="attila-close"]');
        await expect(close.getByRole("heading", { level: 2 })).toHaveText(WORDS.close.title);
        await expect(close.getByText(WORDS.close.line(priceWords().trialPrice), { exact: true })).toBeVisible();
        await expect(close.locator("form[data-handle-start]")).toHaveAttribute("action", "/start");
        await expect(close.locator("form[data-handle-start] button")).toHaveText(priceWords().headerAction);
        await expect(close.locator("p").last()).toHaveText(priceWords().actionTerms);
        const foot = page.getByRole("contentinfo");
        /* the footer: the header's anchors, Sign in, the © line */
        const footLinks = foot.getByRole("navigation", { name: WORDS.footer.navLabel }).getByRole("link");
        await expect(footLinks).toHaveText([...WORDS.footer.nav.map((a) => a.label), WORDS.header.signIn]);
        expect(await footLinks.evaluateAll((as) => as.slice(0, -1).map((a) => a.getAttribute("href")))).toEqual(WORDS.footer.nav.map((a) => a.href));
        await expect(foot.locator("small")).toHaveText(WORDS.footer.copyright);
        /* the questions: six, every one shut at rest */
        const opened = await page.locator("#questions details").evaluateAll((ds) => ds.map((d) => (d as HTMLDetailsElement).open));
        /* questions.tsx: the first ones, the price's, the small account's, then the rest */
        expect(opened.length).toBe(WORDS.questions.first.length + 2 + WORDS.questions.items.length);
        expect(opened).toEqual(Array(6).fill(false));

        const order = await page.evaluate(() =>
          ["h1", "#why", "#platform", "#library", "#price", "#questions", 'section[aria-labelledby="attila-close"]', "footer"].map(
            (sel) => document.querySelector(sel)!.getBoundingClientRect().top,
          ),
        );
        expect(order).toEqual([...order].sort((a, b) => a - b));
        /* gone: the method section, and the small label over each section's title */
        await expect(page.locator("#method")).toHaveCount(0);
        const labels = ["The platform", "The library", "How it works", "Pricing"];
        expect(await page.locator("main p").evaluateAll((ps, ls) => ps.filter((p) => ls.includes(p.textContent?.trim() ?? "")).length, labels)).toBe(0);
        expect(await page.evaluate(() => /Maven/.test(document.body.innerText))).toBe(false);
      });

      test("the dot texture: paper and every ink band on one 24 px grid", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        const grid = await page.evaluate(() => {
          const root = document.querySelector<HTMLElement>("[data-landing]")!;
          const o = root.getBoundingClientRect();
          const paper = getComputedStyle(root);
          const off = (v: number) => {
            const m = ((v % 24) + 24) % 24;
            return +Math.min(m, 24 - m).toFixed(2);
          };
          const ink = [...root.querySelectorAll<HTMLElement>("[data-ink], [data-ink-half]")].map((n) => {
            const half = n.hasAttribute("data-ink-half");
            const cs = getComputedStyle(n, half ? "::before" : null);
            const r = n.getBoundingClientRect();
            const top = r.top - o.top + (half ? parseFloat(cs.top) : 0);
            const left = r.left - o.left + (half ? parseFloat(cs.left) : 0);
            return {
              dots: /radial-gradient/.test(cs.backgroundImage) && cs.backgroundSize === "24px 24px",
              x: off(left + parseFloat(cs.backgroundPositionX)),
              y: off(top + parseFloat(cs.backgroundPositionY)),
            };
          });
          return { paper: /radial-gradient/.test(paper.backgroundImage) && paper.backgroundSize === "24px 24px", ink };
        });
        expect(grid.paper).toBe(true);
        expect(grid.ink.length).toBeGreaterThanOrEqual(4); // the window's ink half, the band, the close, the footer
        for (const b of grid.ink) expect(b).toEqual({ dots: true, x: expect.any(Number), y: expect.any(Number) });
        expect(Math.max(...grid.ink.flatMap((b) => [b.x, b.y]))).toBeLessThan(0.6);
      });
    });
  }
});

/* the pill over the headline: one line at a phone's common widths (owner 2026-12-07) */
test.describe("pill", () => {
  for (const width of [360, 375, 390]) {
    test.describe(`${width} wide`, () => {
      test.use({ viewport: { width, height: 740 }, deviceScaleFactor: 2 });
      test("stands on one line, inside the page", async ({ page }) => {
        await open(page);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        expect(await pillLines(page)).toBe(1);
        const box = (await page.locator(PILL).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        /* with room to spare inside the hero's gutters (review 2026-12-07): a fallback-font flash before Inter loads, or
           a phone's text scaling, must not wrap it */
        const room = await page.locator('section[aria-labelledby="attila-hero"]').evaluate((s) => {
          const cs = getComputedStyle(s);
          return s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        });
        expect(room - box.width).toBeGreaterThanOrEqual(12);
      });
    });
  }
});

/* a short first screen (owner 2026-12-07, Task 9: VolumeReel's air): the whole button on screen at 390 × 664 and at
   360 × 640, and at 390 × 664 the caption (#clone), with the window under it, starts below the fold. Read from the boxes:
   toBeInViewport() passes on 1 px. The line under the headline is built from LEDGER[0], so a data change can undo this
   without anyone touching the hero. */
test.describe("short first screen", () => {
  for (const s of [
    { width: 390, height: 664, caption: true },
    { width: 360, height: 640, caption: false },
  ]) {
    test.describe(`${s.width} × ${s.height}`, () => {
      test.use({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: 2 });
      test(s.caption ? "the whole button on screen, the caption under the fold" : "the whole button on screen", async ({ page }) => {
        await ready(page);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const m = await page.evaluate(() => {
          const btn = document.querySelector('section[aria-labelledby="attila-hero"] a[data-start-main]')!.getBoundingClientRect();
          return { fold: innerHeight, top: btn.top, bottom: btn.bottom, caption: document.getElementById("clone")!.getBoundingClientRect().top };
        });
        expect(m.top, "the button's top on screen").toBeGreaterThanOrEqual(0);
        expect(m.bottom, "the button's bottom on screen").toBeLessThanOrEqual(m.fold);
        if (s.caption) expect(m.caption, "the caption starts below the fold").toBeGreaterThanOrEqual(m.fold);
      });
    });
  }
});

/* the headline on a small phone: four lines at most, down to 344 wide (owner 2026-12-07: at 36 px the owner's 357-wide
   phone broke it to five; under 360 px it steps down to 34, and its grey half reads "1M views") */
test.describe("headline on a small phone", () => {
  for (const width of [344, 357]) {
    test.describe(`${width} wide`, () => {
      test.use({ viewport: { width, height: 780 }, deviceScaleFactor: 3 });
      test("stands in four lines at most", async ({ page }) => {
        await open(page);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const h = await page.locator("#attila-hero").evaluate((el) => ({
          height: el.getBoundingClientRect().height,
          line: parseFloat(getComputedStyle(el).lineHeight),
        }));
        expect(h.height).toBeLessThanOrEqual(4 * h.line + 1);
      });
    });
  }
});

/* ══ the headline's live figure ══ */

test.describe("headline figure", () => {
  atSize(SIZES[0]);
  test("counts up to the dataset now, grows one video at a time (holds after the 90-day cap), in the headline's own type, in the accent", async ({ page }) => {
    /* after hydration (the run starts there, not at `load`); then polls, never fixed waits */
    await ready(page);
    const fig = page.locator("#attila-hero b > span[aria-hidden]");
    const read = async () => Number((await fig.textContent())!.replace(/,/g, ""));
    await expect.poll(async () => Math.abs((await read()) - datasetAt(Date.now())), { timeout: 10_000 }).toBe(0);
    const a = await read();
    /* scale.ts: the figure grows for SCALE.datasetMaxDays after the count, then holds until someone recounts */
    const capped = Date.now() >= Date.parse(SCALE.datasetSince) + SCALE.datasetMaxDays * 86_400_000;
    if (capped) {
      expect(a).toBe(datasetAt(Date.now()));
      await page.waitForTimeout(3_000); // holding still is the claim: a fixed wait is the measure
      expect(await read()).toBe(a);
    } else {
      await expect.poll(read, { timeout: DATASET_TICK_MS + 3_000 }).toBeGreaterThan(a);
      /* one video at a time: the poll resolves at the first step, and the next is DATASET_TICK_MS away */
      expect(await read()).toBe(a + 1);
    }
    const type = await page.evaluate(() => {
      const h = document.querySelector("#attila-hero")!;
      const b = h.querySelector("b")!;
      return [getComputedStyle(h).fontWeight, getComputedStyle(b).fontWeight, getComputedStyle(h).letterSpacing, getComputedStyle(b).letterSpacing];
    });
    expect(type[1]).toBe(type[0]);
    expect(type[3]).toBe(type[2]);
    /* the accent (owner 2026-12-07): each character paints a gradient clipped to its glyph */
    const paint = await page.evaluate(() => {
      const d = document.querySelector<HTMLElement>("#attila-hero b > span[aria-hidden] > span")!;
      const cs = getComputedStyle(d);
      return { clip: [cs.backgroundClip, cs.getPropertyValue("-webkit-background-clip")], image: cs.backgroundImage };
    });
    expect(paint.clip).toContain("text");
    expect(paint.image).toMatch(/^linear-gradient\(/);
  });
});

/* ══ the hero film ══ */

test.describe("hero film", () => {
  for (const s of SIZES.filter((x) => x.name === "desktop")) { // on phones the window is the test story (its own describe)
    test.describe(s.name, () => {
      atSize(s);

      test("the hero film plays in view and stops out of view", async ({ page }) => {
        await ready(page);
        const count = page.locator("[data-film-count]");
        const clock = () => page.locator("[data-film-window]").getAttribute("data-t");
        /* on a ~664-tall first screen the window starts under the fold: the film waits for it */
        await page.locator("[data-film-window]").scrollIntoViewIfNeeded();
        const seen = new Set<string | null>();
        for (let i = 0; i < 16; i++) {
          await page.waitForTimeout(250);
          seen.add(await clock());
        }
        const a = await count.textContent();
        expect(seen.size, "its clock ran while the window was on screen").toBeGreaterThan(8);
        await page.mouse.wheel(0, 6000); await page.waitForTimeout(1500);
        const b = await count.textContent(); const tb = await clock(); await page.waitForTimeout(1500);
        expect(await count.textContent()).toBe(b);
        expect(await clock(), "its clock stands still out of view").toBe(tb);
        expect(await page.evaluate(() => document.querySelector<HTMLVideoElement>("[data-film-window] video")?.paused ?? true), "the clip paused").toBe(true);
        expect(a).not.toBeNull();
      });

      test("the window is never empty: from its first frame it shows the finished result, 460 and the sentence; no dots round it", async ({ page }) => {
        /* every frame from the start of the page: what the layout on screen shows, and whether the film's engine runs yet */
        await page.addInitScript(() => {
          const w = window as unknown as { __film: { n: string | null; said: boolean; pic: number; fx?: string; run: boolean }[] };
          w.__film = [];
          const tick = () => {
            const st = document.querySelector<HTMLElement>("[data-film-window]");
            const B = st && [...st.querySelectorAll<HTMLElement>(".hf-main")].find((n) => getComputedStyle(n).display !== "none");
            const pic = B?.querySelector(".vf-pic");
            if (st && B && pic) {
              const sr = st.getBoundingClientRect();
              const b = B.querySelector(".vf-mx b");
              const r = b?.getBoundingClientRect();
              w.__film.push({
                n: B.querySelector(".vf-n")?.textContent ?? null,
                said: !!b && !!r && r.height > 0 && r.top >= sr.top && r.bottom <= sr.bottom && /leave by/.test(b.textContent ?? ""),
                pic: Number(getComputedStyle(pic).opacity),
                fx: st.dataset.fx,
                run: st.hasAttribute("data-total"),
              });
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        const errors = await ready(page);
        expect(await page.locator('section[aria-labelledby="attila-hero"] canvas').count(), "no canvas round the window").toBe(0);
        expect(await page.locator("canvas").count(), "no canvas on the first screen at all").toBe(0);
        /* on a ~664-tall first screen the window starts under the fold: the film waits for it */
        await page.locator("[data-film-window]").scrollIntoViewIfNeeded();
        await expect(page.locator('[data-film-window][data-fx="play"]')).toBeAttached({ timeout: 6000 });
        const frames = await page.evaluate(() => (window as unknown as { __film: { n: string | null; said: boolean; pic: number; fx?: string; run: boolean }[] }).__film);
        const played = frames.findIndex((f) => f.fx === "play");
        const before = frames.slice(0, played);
        console.log(`${s.name}: ${before.length} frames before the video plays, ${before.filter((f) => !f.run).length} of them before the film's engine ran`);
        expect(before.length).toBeGreaterThan(10);
        /* the very first frame is the server's: the result, whole */
        expect(frames[0]).toMatchObject({ n: "460", said: true, pic: 1 });
        expect(before.filter((f) => f.n !== "460" || !f.said || f.pic !== 1), "a frame that was not the finished result").toEqual([]);
        /* and once the video plays, its tile still has its picture painted under the clip at every frame */
        expect(frames.length).toBeGreaterThan(played);
        expect(frames.filter((f) => f.pic !== 1).length, "a frame with the tile's picture hidden").toBe(0);
        expect(await page.locator("[data-film-window]").getByText(SENTENCE, { exact: true }).count()).toBeGreaterThan(0);
        expect(errors).toEqual([]);
      });

      test("the video tile is never empty: every frame the browser draws through a loop and a half holds a picture", async ({ page }) => {
        await ready(page);
        await page.locator("[data-film-window]").scrollIntoViewIfNeeded();
        const box = (await page.locator(`${LAY[s.name]} .vf-tile`).boundingBox())!;
        /* the browser's own screencast: each frame as it is composited (a frame arrives whenever the screen changes) */
        const cdp = await page.context().newCDPSession(page);
        const shots: string[] = [];
        cdp.on("Page.screencastFrame", (f) => {
          shots.push(f.data);
          void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
        });
        await cdp.send("Page.startScreencast", { format: "jpeg", quality: 60, everyNthFrame: 1 });
        await page.waitForTimeout(LOOP[s.name] * 1500);
        await cdp.send("Page.stopScreencast");
        /* the middle of the tile (clear of the control at its foot): an empty tile is one flat tone, its brightness spread near 0 */
        const crop = { x: box.x + box.width * 0.15, y: box.y + box.height * 0.15, w: box.width * 0.7, h: box.height * 0.6 };
        const spreads: number[] = [];
        for (let i = 0; i < shots.length; i += 40) {
          spreads.push(
            ...(await page.evaluate(
              async ([part, crop]) => {
                const out: number[] = [];
                for (const b64 of part) {
                  const img = new Image();
                  img.src = `data:image/jpeg;base64,${b64}`;
                  await img.decode();
                  const k = img.width / innerWidth;
                  const c = document.createElement("canvas");
                  c.width = 24;
                  c.height = 24;
                  const x = c.getContext("2d")!;
                  x.drawImage(img, crop.x * k, crop.y * k, crop.w * k, crop.h * k, 0, 0, 24, 24);
                  const d = x.getImageData(0, 0, 24, 24).data;
                  let sum = 0;
                  let sq = 0;
                  for (let p = 0; p < d.length; p += 4) {
                    const l = 0.299 * d[p]! + 0.587 * d[p + 1]! + 0.114 * d[p + 2]!;
                    sum += l;
                    sq += l * l;
                  }
                  const n = d.length / 4;
                  out.push(Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)));
                }
                return out;
              },
              [shots.slice(i, i + 40), crop] as const,
            )),
          );
        }
        console.log(`${s.name}: ${spreads.length} composited frames, the tile's least brightness spread ${Math.min(...spreads).toFixed(1)}`);
        expect(spreads.length, "the film moved while it was recorded").toBeGreaterThan(60);
        expect(spreads.filter((v) => v < 6).length, "frames with an empty (flat) video tile").toBe(0);
      });

      test("every beat holds what it should, on one screen: nothing is cut by the window and the window never moves", async ({ page }) => {
        const { to, errors } = await holdFilm(page);
        const wide = s.name === "desktop";
        const at = BEATS[s.name];
        const frame = await flatOf(page);
        const r = {} as Record<string, Awaited<ReturnType<typeof beatOf>>>;
        for (const [k, t] of Object.entries(at)) {
          await to(t);
          r[k] = await beatOf(page);
          /* one window that never moves: flat, and in the same place at every beat */
          expect(await flatOf(page), `the window at "${k}"`).toEqual(frame);
          expect(r[k]!.cut, `nothing under the window's edge at "${k}"`).toBe(0);
          expect(r[k]!.layout).toBe(s.name);
        }
        expect(frame.moved).toEqual([]);
        const { rest, playing: play, groups, end } = r as Record<"rest" | "playing" | "groups" | "end", Awaited<ReturnType<typeof beatOf>>>;

        /* at rest: the finished result, the clip's first frame under the Play mark */
        /* the tile's picture is painted at every beat, whatever the clip over it is doing: the tile is never empty */
        for (const [k, b] of Object.entries(r)) expect(b.picture, `the tile's picture at "${k}"`).toBe(1);
        expect(rest, "rest").toMatchObject({ fx: "rest", playing: false, n: "460", words: "of 1,000 watched to the end", chip: "", playhead: false, picture: 1, clipIn: false, mark: "play" });
        /* the video plays: the count falls 320 a second here (two frames either side of 798), the readout names 0:03 */
        expect(play, "playing").toMatchObject({ fx: "play", playing: true, words: "of 1,000 still watching", chip: "67% · 0:03", playhead: true, picture: 1, clip: true });
        expect(Math.abs(Number(play.n) - 798)).toBeLessThanOrEqual(12);
        /* the control: gone on a phone while it plays, there as Pause on a wide window */
        expect(play.mark).toBe(wide ? "pause" : "none");
        expect(groups.chip).toBe("55% · 0:07");
        /* the end: at rest again at once, exactly as it began */
        expect(end, "the end").toEqual({ ...rest, fx: "end", clip: false });

        if (wide) {
          /* the app's switch, Audience first, and it never changes tab */
          for (const [k, b] of Object.entries(r)) expect(b, `the switch at "${k}"`).toMatchObject({ tabs: "Audience/Engagement", tab: 0 });
          expect(rest, "Audience at rest").toMatchObject({ tab: 0, centre: "46 stayed", wedges: "wcwlccwlwc", heads: "Left/Stayed", ringIn: true, rowsIn: true });
          expect(rest.rows).toEqual([...Array(4).fill("Left by 0:03"), "Left by 0:07", "Left by 0:17", ...Array(4).fill("To the end")]);
          expect(rest.coral).toEqual(["Savers", "Fast scrollers", "Searchers", "From other niches"]);
          expect(play, "Audience while it plays").toMatchObject({ tab: 0, centre: "67 watching · 0:03", wedges: "wwwwwwwwww", heads: "Left/Watching" });
          expect(groups, "the four groups gone by 0:03").toMatchObject({ tab: 0, centre: "55 watching · 0:07", wedges: "wcwwccwwwc" });
          expect(groups.rows).toEqual([...Array(4).fill("Left by 0:03"), ...Array(6).fill("Watching")]);
        } else {
          /* the phone's screen ends above the switch: no tabs, no ring */
          expect(Object.keys(r)).toEqual(["rest", "playing", "groups", "end"]);
          for (const b of Object.values(r)) expect(b).toMatchObject({ tabs: "", tab: -1, wedges: "", centre: "" });
        }
        expect(errors).toEqual([]);
      });
    });
  }

  for (const s of SIZES.filter((x) => x.name === "desktop")) { // on phones the window is the test story (its own describe)
    test.describe(`${s.name}: flat and still, what the film never shows`, () => {
      atSize(s);

      test("the window stands flat wherever the page is scrolled: no tilt at the top, half way or in the middle of the screen", async ({ page }) => {
        await ready(page);
        await page.waitForTimeout(300);
        const top = await flatOf(page);
        const middleAt = await page.evaluate(() => {
          const r = document.querySelector("[data-film-window]")!.getBoundingClientRect();
          return Math.round(r.top + scrollY + r.height / 2 - innerHeight / 2);
        });
        await scrollTop(page, Math.round(middleAt / 2)); await page.waitForTimeout(250);
        const halfway = await flatOf(page);
        await scrollTop(page, middleAt + 10); await page.waitForTimeout(250);
        const middle = await flatOf(page);
        expect(top.moved).toEqual([]);
        expect(halfway).toEqual(top);
        expect(middle).toEqual(top);
        expect(await page.locator(".hs-tilt").count(), "the tilt's frame is gone").toBe(0);
      });

      test("never shows Home, the wait or a chat, Brain, credits, a cursor, a tap dot or step labels; the loop is about 7 s; labelled '460 of 1,000'", async ({ page }) => {
        const { to } = await holdFilm(page);
        const texts: string[] = [];
        /* through a whole loop and into the next, a step at a time */
        for (let t = 0.25; t < LOOP[s.name] + 1; t += 0.25) {
          await to(t);
          texts.push(await page.evaluate(() => document.querySelector<HTMLElement>("[data-film-window]")!.innerText));
        }
        const r = await page.evaluate(() => {
          const st = document.querySelector<HTMLElement>("[data-film-window]")!;
          return {
            parts: st.querySelectorAll('[class*="cursor"], [class*="tap"], [class*="caption"], [class*="step"], .fx-a, .fx-scene, .hf-c, .hf-cmp, .fx-skills').length,
            fields: st.querySelectorAll("input, textarea, [contenteditable]").length,
            total: Number(st.dataset.total),
            label: st.getAttribute("aria-label") ?? "",
            side: [...st.querySelectorAll(".hf-side .hf-row")].map((n) => n.textContent).join("|"),
          };
        });
        const all = texts.join("\n");
        for (const words of [/credit/i, /Skip to/, /Message Attila/, /More skills/, /Good evening/, /Building your/, /Writing hooks/, /Would stop to watch/, /Open simulation/, /Fix the first/, /Brain/, /attention, not a scan/]) expect(all).not.toMatch(words);
        expect(r.parts).toBe(0);
        expect(r.fields).toBe(0);
        expect(r.total).toBe(LOOP[s.name]);
        expect(r.total).toBeGreaterThanOrEqual(6);
        expect(r.total).toBeLessThanOrEqual(8);
        expect(r.label).toMatch(/460 of 1,000/);
        /* the sidebar's rows, as the app has them today ("Profile", not "You"); it only shows on a wide window */
        expect(r.side).toBe("New chat⌘N|Home|Discover|Audience|Library|Profile|Earn|My last video|meal prep for busy students|5 hooks to sell my meal plan|Why my last video flopped");
      });
    });
  }

  test.describe("desktop: the window at rest", () => {
    atSize(SIZES[1]);

    test("at rest: the window 1000 × 777, centred; the whole result inside it, every row and the full ring with room under them; no row lit in the sidebar; the app's running text at 10 px or more", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await ready(page);
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const st = document.querySelector("[data-film-window]")!;
        const sr = st.getBoundingClientRect();
        const win = document.querySelector<HTMLElement>(".hf-win")!;
        const k = win.getBoundingClientRect().width / win.offsetWidth;
        const B = document.querySelector(".hf-main.hf-d")!;
        /* how far a part's foot stands above the window's, in the app's own px (negative: cut off) */
        const under = (sel: string) => {
          const n = B.querySelector(sel);
          return n ? Math.round((sr.bottom - n.getBoundingClientRect().bottom) / k) : -1;
        };
        const shown = [...win.querySelectorAll<HTMLElement>("*")].filter((n) => {
          const r = n.getBoundingClientRect();
          return r.height > 0 && getComputedStyle(n).visibility === "visible";
        });
        const texts = shown.filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim()));
        const lockup = document.querySelector(".hf-brand svg");
        const lit = [...document.querySelectorAll<HTMLElement>(".hf-side .hf-row")].filter((n) => !/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(getComputedStyle(n).backgroundColor));
        return {
          frame: [Math.round(sr.width), Math.round(sr.height)],
          design: [win.offsetWidth, win.offsetHeight],
          centred: Math.abs(sr.left + sr.width / 2 - innerWidth / 2) < 1,
          scale: +k.toFixed(4),
          lockup: lockup ? Math.round(lockup.getBoundingClientRect().height) : 0,
          maven: /Maven/.test(`${st.textContent}${st.getAttribute("aria-label")}`),
          nav: [...document.querySelectorAll(".hf-side .hf-row:not(.hf-nc):not(.hf-th)")].map((n) => n.textContent).join("|"),
          newChat: document.querySelector(".hf-side .hf-nc")?.textContent,
          recent: [...document.querySelectorAll(".hf-side .hf-th")].map((n) => n.textContent).length,
          lit: lit.length,
          account: [...document.querySelectorAll(".hf-side .hf-who > *")].map((n) => n.textContent).join("|"),
          /* nothing that shows is cut by the window: not at its foot, not at its right */
          cut: shown.filter((n) => n.getBoundingClientRect().bottom > sr.bottom + 0.5 || n.getBoundingClientRect().right > sr.right + 0.5).length,
          underRing: under(".hf-pn.on .vf-rc"),
          underRows: under(".hf-pn.on .vf-rows"),
          underLastRow: under(".hf-pn.on .vf-rows ul:last-of-type li:last-child"),
          underCount: under(".vf-ct"),
          wedges: B.querySelectorAll(".hf-pn.on .hf-ring [data-g]").length,
          rows: B.querySelectorAll(".hf-pn.on .vf-rows li").length,
          columns: [".vf-left", ".vf-right"].map((s) => Math.round(B.querySelector(s)!.getBoundingClientRect().width / k)),
          smallestPx: +Math.min(...texts.map((n) => parseFloat(getComputedStyle(n).fontSize) * k)).toFixed(2),
          /* the app's running text: its 13 px and up (a few 11 and 12 px labels sit under it) */
          runningPx: +Math.min(...texts.filter((n) => parseFloat(getComputedStyle(n).fontSize) >= 13).map((n) => parseFloat(getComputedStyle(n).fontSize) * k)).toFixed(2),
        };
      });
      expect(m).toMatchObject({
        frame: [1000, 777], design: [1292, 1004], centred: true, maven: false,
        nav: "Home|Discover|Audience|Library|Profile|Earn", newChat: "New chat⌘N", recent: 4, lit: 0, account: expect.stringMatching(/^[^|@]+\|@[^|@]+$/),
        cut: 0, wedges: 10, rows: 10, columns: [372, 588],
      });
      /* the app's 32 under the panel; the ring's card, the rows' card and the last row all above it */
      expect(m.underRing).toBeGreaterThanOrEqual(24);
      expect(m.underRows).toBeGreaterThanOrEqual(24);
      expect(m.underLastRow).toBeGreaterThan(m.underRows);
      expect(m.underCount).toBeGreaterThan(0);
      /* drawn 1000 wide (owner 2026-12-07, was 1180): the app's 13 px running text stays at 10 px or more; its few
         11 and 12 px labels go to about 8.5 and 9.3 */
      expect(m.scale).toBeGreaterThanOrEqual(0.77);
      expect(m.runningPx).toBeGreaterThanOrEqual(10);
      expect(m.smallestPx).toBeGreaterThanOrEqual(8.5);
      expect(m.lockup, "the lockup, at the window's scale").toBeGreaterThanOrEqual(13);
    });
  });

  /* the film's phone screen is drawn nowhere since 2026-12-08 (on phones the window is the test story, its own describe
     at the end); these go with its layout in the next cleanup */
  test.describe.skip("phone: the stage", () => {
    atSize(SIZES[0]);

    test("is the app's phone screen down to the sentence, whole, at most 560 tall: the band, the tile, the count, the line with its strip, the sentence row", async ({ page }) => {
      await ready(page);
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const st = document.querySelector("[data-film-window]")!;
        const sr = st.getBoundingClientRect();
        const win = document.querySelector<HTMLElement>(".hf-win")!;
        const k = win.getBoundingClientRect().width / win.offsetWidth;
        const B = document.querySelector(".hf-main.hf-p")!;
        const box = (sel: string) => {
          const n = B.querySelector(sel);
          if (!n) return null;
          const r = n.getBoundingClientRect();
          return r.height > 0 && r.top >= sr.top - 0.5 && r.bottom <= sr.bottom + 0.5 && r.left >= sr.left - 0.5 && r.right <= sr.right + 0.5;
        };
        const shown = [...B.querySelectorAll<HTMLElement>("*")].filter((n) => n.getBoundingClientRect().height > 0 && getComputedStyle(n).visibility === "visible");
        return {
          stage: [Math.round(sr.width), Math.round(sr.height)],
          design: [win.offsetWidth, win.offsetHeight],
          centred: Math.abs(sr.left + sr.width / 2 - innerWidth / 2) < 1,
          wideHidden: getComputedStyle(document.querySelector(".hf-main.hf-d")!).display === "none" && getComputedStyle(document.querySelector(".hf-side")!).display === "none",
          band: [box(".hf-band"), B.querySelector(".hf-band b")?.textContent, B.querySelectorAll(".hf-band .hf-btn").length],
          parts: [".vf-tile", ".vf-ct", ".vf-curve", ".vf-sr", ".vf-tm", ".vf-mo", ".vf-mx b", ".vf-mx span + span"].map(box),
          cut: shown.filter((n) => n.getBoundingClientRect().bottom > sr.bottom + 0.5 || n.getBoundingClientRect().right > sr.right + 0.5).length,
          below: Math.round((sr.bottom - B.querySelector(".vf-mo")!.getBoundingClientRect().bottom) / k),
          more: B.querySelectorAll(".vf-tabs, .hf-pn, .hf-ring").length,
        };
      });
      expect(m).toMatchObject({
        design: [393, 840], centred: true, wideHidden: true, band: [true, "Video · 0:29", 2], parts: Array(8).fill(true), cut: 0, more: 0,
      });
      expect(m.stage[1]).toBeLessThanOrEqual(560);
      expect(m.stage[1]).toBeGreaterThanOrEqual(540);
      expect(m.below).toBeGreaterThanOrEqual(8);
    });

    test("nothing inside it pans or scrolls while the film plays: only the playhead and its readout move", async ({ page }) => {
      const { to } = await holdFilm(page);
      const moved = new Set<string>();
      for (let t = 0.2; t < LOOP.phone + 0.5; t += 0.2) {
        await to(t);
        for (const c of await page.evaluate(() => {
          const st = document.querySelector<HTMLElement>("[data-film-window]")!;
          return [...st.querySelectorAll<HTMLElement>("*")]
            .filter((n) => (n.style.transform || n.scrollTop !== 0 || n.scrollLeft !== 0) && !n.matches(".hf-ph, .hf-chip"))
            .map((n) => n.getAttribute("class") ?? n.tagName);
        })) moved.add(c);
      }
      expect([...moved]).toEqual([]);
    });
  });

  for (const w of [1440]) { // 320, 393, 430: the film is not shown under 960 px since 2026-12-08 (the test story is)
    test.describe(`${w} wide`, () => {
      test.use({ viewport: { width: w, height: w > 900 ? 900 : 800 } });
      test("the window stays inside its frame, with no sideways scroll, at rest and at every beat", async ({ page }) => {
        const { to } = await holdFilm(page);
        const measure = () =>
          page.evaluate(() => {
            const st = document.querySelector("[data-film-window]")!.getBoundingClientRect();
            const win = document.querySelector(".hf-win")!.getBoundingClientRect();
            return {
              sw: document.documentElement.scrollWidth,
              inside: win.left >= st.left - 0.5 && win.right <= st.right + 0.5 && Math.abs(win.left - st.left) < 1,
            };
          });
        const all = [await measure()];
        for (const t of Object.values(BEATS[sizeOf(w)])) {
          await to(t);
          all.push(await measure());
        }
        for (const r of all) expect(r).toEqual({ sw: expect.any(Number), inside: true });
        expect(Math.max(...all.map((r) => r.sw))).toBeLessThanOrEqual(w);
      });
    });
  }
});

/* ══ without JavaScript: the window shows the finished result, as the server wrote it ══ */

test.describe("without JavaScript", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      test.use({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, javaScriptEnabled: false });

      test("the hero's window shows the result at rest, whole: 460 watched to the end, the sentence, and on a wide window the Audience tab with its ring and rows", async ({ page }) => {
        await page.goto("/");
        if (s.name === "phone") {
          /* on phones the window is the test story: the server draws its result page at the hold (0:03, 670, the named
             scene and the moment lit), whole, and no clip */
          const win = page.locator("[data-story-window]");
          await expect(win).toBeVisible();
          await expect(page.locator("[data-film-window]")).toBeHidden();
          await expect(win.locator("[data-story-count]")).toHaveText("670");
          await expect(win.locator("[data-story-plot]")).toHaveAttribute("data-lit", "");
          await expect(win.locator("[data-story-moment]")).not.toHaveAttribute("data-dim", /.*/);
          await expect(win.locator("[data-story-s1]")).toContainText("of 1,000 still watching");
          await expect(win.locator("[data-story-s1]").getByText(SENTENCE, { exact: true })).toBeVisible();
          await expect(win.locator("[data-story-tile] img")).toBeVisible();
          await expect(win.locator("[data-story-clip]")).not.toHaveAttribute("src", /./);
          await expect(page.locator('button[aria-label="Pause animation"]')).toHaveCount(0);
          return;
        }
        const st = page.locator("[data-film-window]");
        const lay = st.locator(LAY[s.name]);
        await expect(lay).toBeVisible();
        await expect(st.locator(LAY[s.name === "desktop" ? "phone" : "desktop"])).toBeHidden();
        await expect(lay.locator(".vf-n")).toHaveText("460");
        await expect(lay.locator(".vf-w")).toHaveText("of 1,000 watched to the end");
        await expect(lay.locator(".vf-mx b")).toHaveText(SENTENCE);
        await expect(lay.locator(".vf-mx b")).toBeVisible();
        await expect(lay.locator(".vf-tile .vf-pic")).toBeVisible();
        await expect(lay.locator(".vf-curve")).toBeVisible();
        await expect(lay.locator(".vf-sr > div")).toHaveCount(7);
        if (s.name === "desktop") {
          await expect(lay.locator(".vf-tabs .on")).toHaveText("Audience");
          await expect(lay.locator(".hf-rv")).toHaveText("46");
          await expect(lay.locator(".hf-rlb")).toHaveText("stayed");
          await expect(lay.locator(".hf-ring [data-g]")).toHaveCount(10);
          await expect(lay.locator(".hf-pn.on .vf-rows li")).toHaveCount(10);
          await expect(lay.locator(".hf-pn.on .vf-rows li").last()).toBeVisible();
          await expect(st.locator(".hf-side")).toBeVisible();
        }
        /* nothing that shows is cut by the window's edge, and the parts are at full strength */
        const cut = await st.evaluate((stage) => {
          const sr = stage.getBoundingClientRect();
          return [...stage.querySelectorAll<HTMLElement>(".hf-main *")].filter((n) => {
            const r = n.getBoundingClientRect();
            return r.height > 0 && getComputedStyle(n).visibility === "visible" && r.bottom > sr.bottom + 0.5;
          }).length;
        });
        expect(cut).toBe(0);
        await expect(lay.locator(".vf-n")).toHaveCSS("opacity", "1");
        /* the film never ran: no clip, no engine's mark; no pause control without the page running */
        await expect(st.locator("video")).toHaveCount(0);
        await expect(st.locator("[data-film-count]")).toHaveCount(0);
        await expect(page.locator('button[aria-label="Pause animation"]')).toHaveCount(0);
      });
    });
  }
});

/* ══ the band: everyone else's two days against Attila, played once as it comes into view ══ */

test.describe("band", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      atSize(s);

      test("waits at its start out of view; in view it plays once to 'It flopped.' and 'Done'; its pause control goes", async ({ page }) => {
        const errors = await ready(page);
        await page.waitForTimeout(600);
        const start = await bandOf(page);
        expect(start, "out of view it waits at its start").toMatchObject({ t: "0.00", ended: false, hours: "0 h", flop: "It flopped.", done: WORDS.why.done, controls: 1 });
        expect(start.flopAt, "the verdict dim until its moment").toBeLessThan(0.5);
        await bandIntoView(page);
        await page.locator("[data-band][data-ended]").waitFor({ state: "attached", timeout: 15000 });
        await expect.poll(() => bandOf(page), { timeout: 2000 }).toEqual(BAND_END);
        expect(await seen(page, "[data-band] .bd-stt", "It flopped.")).toBe(true);
        expect(await seen(page, "[data-band] .bd-done", WORDS.why.done)).toBe(true);
        expect(errors).toEqual([]);
      });

      test("a pause control with keyboard focus at the end stays until focus leaves it; focus never falls to the page", async ({ page }) => {
        const errors = await ready(page);
        await bandIntoView(page);
        const control = page.locator('#why button[aria-label="Pause animation"]');
        await control.focus();
        await page.locator("[data-band][data-ended]").waitFor({ state: "attached", timeout: 15000 });
        await expect(control).toBeFocused();
        expect(await bandOf(page)).toEqual({ ...BAND_END, controls: 1 });

        await page.keyboard.press("Tab");
        await expect.poll(async () => (await bandOf(page)).controls, { timeout: 2000 }).toBe(0);
        expect(await page.evaluate(() => !!document.activeElement && document.activeElement !== document.body), "focus moved on, not to the page").toBe(true);
        expect(errors).toEqual([]);
      });
    });
  }
});

/* ══ the pause (WCAG 2.2.2): keyboard only, hidden from the mouse ══ */

test.describe("pause", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      atSize(s);

      test("Tab reaches the hero's pause and shows it; Enter pauses the page, Enter again plays it; the mouse never sees one", async ({ page }) => {
        const errors = await ready(page);
        const clock = () => page.locator(WIN(s)).getAttribute("data-t");
        const root = page.locator('[data-landing="attila"]');
        const hero = page.locator('section[aria-labelledby="attila-hero"]');

        /* with the mouse only: over the window, a click on the paper, a scroll; no control on screen anywhere */
        expect((await pauseControls(page)).n, "the hero's, the band's and the platform's").toBe(3);
        await page.mouse.move(s.width / 2, s.height * 0.7);
        await page.mouse.move(s.width - 20, 120);
        await page.locator("h1").click();
        expect((await pauseControls(page)).onScreen).toBe(0);
        for (let i = 0; i < 4; i++) {
          await page.mouse.wheel(0, s.height);
          await page.waitForTimeout(250);
          expect((await pauseControls(page)).onScreen, `scrolled ${i + 1} screens`).toBe(0);
        }

        /* the keyboard, on a fresh page: Tab from the top until the hero's control has focus */
        await page.reload();
        await page.locator("[data-film-window][data-total]").waitFor({ state: "attached" });
        await page.keyboard.press("Tab");
        let n = 1;
        const onHeroPause = () =>
          page.evaluate(() => {
            const a = document.activeElement;
            return !!a?.closest('section[aria-labelledby="attila-hero"]') && a?.getAttribute("aria-label") === "Pause animation";
          });
        while (!(await onHeroPause()) && n < 40) {
          await page.keyboard.press("Tab");
          n++;
        }
        expect(await onHeroPause(), `focused after ${n} tabs`).toBe(true);
        const btn = hero.getByRole("button", { name: WORDS.pause.pause });
        const box = (await btn.boundingBox())!;
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(32);
        await expect(btn).toBeInViewport();
        expect((await pauseControls(page)).onScreen, "only the focused one shows").toBe(1);

        await page.keyboard.press("Enter");
        const paused = hero.getByRole("button", { name: WORDS.pause.play });
        await expect(paused).toBeFocused();
        await expect(paused).not.toHaveAttribute("aria-pressed");
        await expect(root).toHaveAttribute("data-paused", "");
        const t1 = await clock();
        await page.waitForTimeout(1200);
        expect(await clock(), "the film holds while paused").toBe(t1);

        await page.keyboard.press("Enter");
        await expect(hero.getByRole("button", { name: WORDS.pause.pause })).toBeFocused();
        await expect(root).not.toHaveAttribute("data-paused");
        await page.waitForTimeout(1200);
        expect(await clock(), "and runs again").not.toBe(t1);

        /* focus leaves: the control is gone from the screen again */
        await page.locator("h1").click();
        expect((await pauseControls(page)).onScreen).toBe(0);
        expect(errors).toEqual([]);
      });
    });
  }
});

/* ══ the price: what the dollar buys, what the same help costs, the plan cards (Creator, Pro and Studio while pricing
   offers them, then the year once pricing has it), the phone's switchers, the compare table ══ */

test.describe("price", () => {
  const W = priceWords();
  const ids = W.plans.map((c) => c.id);
  /** The monthly cards: each starts its own plan. */
  const monthly = W.plans.filter((c) => !c.annual);
  /** The cards and the table's plan columns that show, the section's pick, and each switcher's checked choice. */
  const priceOf = (page: Page) =>
    page.evaluate(
      ({ ids, labels: [cardsLabel, tableLabel] }) => {
        const sec = document.querySelector<HTMLElement>("#price")!;
        const shown = (n: Element) => {
          const cs = getComputedStyle(n);
          return cs.display !== "none" && cs.visibility === "visible" && n.getBoundingClientRect().width > 0;
        };
        const checked = (label: string) =>
          sec.querySelector(`[role="radiogroup"][aria-label="${label}"] [aria-checked="true"]`)?.textContent ?? null;
        return {
          plan: sec.dataset.plan,
          cards: [...sec.querySelectorAll<HTMLElement>("[data-price-card]")].filter(shown).map((n) => n.dataset.card),
          columns: ids.filter((id) => [...sec.querySelectorAll(`table [data-col="${id}"]`)].some(shown)),
          pickers: [...sec.querySelectorAll('[role="radiogroup"]')].filter(shown).length,
          cardsPick: checked(cardsLabel),
          tablePick: checked(tableLabel),
          sideways: document.documentElement.scrollWidth - innerWidth,
        };
      },
      { ids, labels: [WORDS.offer.plans.pick, WORDS.offer.compare.pick] as const },
    );

  test.describe("desktop", () => {
    atSize(SIZES[1]);
    test("no trial paragraph; what the dollar buys, then what the same help costs, above the cards; every card side by side, its six rows level, with its own start link and terms; the whole table", async ({ page }) => {
      const errors = await ready(page);
      /* the compare table is folded away under the cards (closed at rest): open it, as a visitor would */
      await expect(page.locator("#price details").first()).not.toHaveAttribute("open", "");
      await page.locator("#price details > summary").first().click();
      await expect(page.locator("#price details").first()).toHaveAttribute("open", "");
      await page.locator("#price").scrollIntoViewIfNeeded();
      /* the trial's terms are each card's line and the questions' (the hero's line is gone, owner 2026-12-07): no paragraph of them here */
      await expect(page.getByText(W.trialLine, { exact: true })).toHaveCount(0);
      const cards = page.locator("[data-price-card]");
      await expect(cards.locator("h3")).toHaveText(W.plans.map((c) => c.name));
      const boxes = await cards.evaluateAll((ns) =>
        ns.map((n) => {
          const r = n.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, text: n.textContent ?? "" };
        }),
      );
      /* what the dollar buys, then what the same help costs: ruled rows, the last one Attila's own, the trial */
      const stack = page.locator("#price").getByRole("heading", { level: 3, name: W.stack.title });
      const anchorTitle = page.locator("#price").getByRole("heading", { level: 3, name: WORDS.offer.costTitle });
      await expect(stack).toBeVisible();
      await expect(anchorTitle).toBeVisible();
      const anchor = anchorTitle.locator("xpath=..");
      await expect(anchor.locator("li")).toHaveText(
        WORDS.offer.cost.map((c) => (c.price === null ? `${WORDS.offer.costLastName} ${W.costLast}` : `${c.what} ${c.price}`)),
      );
      await expect(anchor.locator("li[data-ours]")).toHaveCount(1);
      await expect(anchor.locator("li").last()).toHaveAttribute("data-ours");
      await expect(anchor.locator("li").last()).toContainText(`${W.trialDays} days`);
      const sb = (await stack.boundingBox())!;
      const ab = (await anchor.boundingBox())!;
      expect(sb.y, "what the dollar buys comes first").toBeLessThan(ab.y);
      for (const [i, b] of boxes.entries()) {
        expect(b.top, "side by side").toBeCloseTo(boxes[0]!.top, 0);
        expect(b.left).toBeGreaterThanOrEqual(i ? boxes[i - 1]!.right : 0);
        expect(b.right).toBeLessThanOrEqual(1440);
        expect(b.top, "under what the same help costs").toBeGreaterThan(ab.y + ab.height);
        expect(b.text, "no trial terms on a card").not.toContain(W.trialLine);
        expect(b.text).not.toMatch(/days for/);
      }
      for (const c of W.plans) await expect(page.locator(`[data-price-card][data-card="${c.id}"] a`)).toHaveAttribute("href", c.href);
      expect(monthly.map((c) => c.href)).toEqual(monthly.map((c) => `/start?plan=${c.id}`));
      /* each card says what its plan gives and, under its button, its own terms; the credits, the month's mix and what
         is included are the folded table's, not the card's */
      for (const c of W.plans) {
        const card = page.locator(`[data-price-card][data-card="${c.id}"]`);
        await expect(card.locator("[data-allowance]")).toHaveText(`${c.allowance.figure} ${c.allowance.unit}`);
        await expect(card.locator("[data-terms]")).toHaveText(c.terms);
        await expect(card.locator("[data-mix]")).toHaveCount(0);
        const text = (await card.textContent()) ?? "";
        expect(text, `${c.name}: no credits line`).not.toContain(c.allowance.credits);
        expect(text, `${c.name}: no included list`).not.toContain(c.includedTitle);
      }
      /* the cards' six rows (head, price, billing, what the plan gives, the button, the terms) start level across the
         cards (the subgrid); and every button is a full 44 px target or more */
      const rows = await cards.evaluateAll((ns) =>
        ns.map((n) => {
          const top = (sel: string) => Math.round(n.querySelector(sel)!.getBoundingClientRect().top);
          const link = n.querySelector("a")!.getBoundingClientRect();
          const terms = n.querySelector("[data-terms]")!.getBoundingClientRect();
          const kids = [...n.children];
          return {
            kids: kids.length,
            order: [kids[3]!.hasAttribute("data-allowance"), kids[4]!.tagName, kids[5]!.hasAttribute("data-terms")],
            tops: [top("h3"), top("[data-allowance]"), top("a"), top("[data-terms]")],
            button: link.height,
            termsUnderButton: terms.top >= link.bottom,
            bottom: Math.round(n.getBoundingClientRect().bottom),
          };
        }),
      );
      for (const r of rows) {
        expect(r.kids, "six rows").toBe(6);
        expect(r.order).toEqual([true, "A", true]);
        expect(r.tops, "rows level across the cards").toEqual(rows[0]!.tops);
        expect(r.bottom, "cards end level").toBe(rows[0]!.bottom);
        expect(r.button).toBeGreaterThanOrEqual(44);
        expect(r.termsUnderButton).toBe(true);
      }
      await page.locator("#price table").scrollIntoViewIfNeeded();
      expect(await priceOf(page)).toMatchObject({ plan: "pro", cards: ids, columns: ids, pickers: 0, sideways: 0 });
      expect(errors).toEqual([]);
    });
  });

  test.describe("phone", () => {
    atSize(SIZES[0]);
    test("the switcher shows Pro; Creator shows Creator's card and the table's Creator column; the switchers stay in step; a switch moves nothing under the cards", async ({ page }) => {
      const errors = await ready(page);
      /* the compare table is folded away under the cards (closed at rest): open it, as a visitor would */
      await expect(page.locator("#price details").first()).not.toHaveAttribute("open", "");
      await page.locator("#price details > summary").first().click();
      await expect(page.locator("#price details").first()).toHaveAttribute("open", "");
      const cardsPick = page.getByRole("radiogroup", { name: WORDS.offer.plans.pick });
      const tablePick = page.getByRole("radiogroup", { name: WORDS.offer.compare.pick });
      await cardsPick.scrollIntoViewIfNeeded();
      await expect(page.getByText(W.trialLine, { exact: true })).toHaveCount(0);
      expect(await priceOf(page)).toEqual({ plan: "pro", cards: ["pro"], columns: ["pro"], pickers: 2, cardsPick: "Pro", tablePick: "Pro", sideways: 0 });

      /* one choice per card; every label whole on one line inside its 44 px target */
      const choices = await cardsPick.getByRole("radio").evaluateAll((ns) =>
        ns.map((n) => {
          const r = n.getBoundingClientRect();
          return { name: n.textContent, height: r.height, width: r.width, cut: n.scrollWidth > n.clientWidth };
        }),
      );
      expect(choices.map((c) => c.name)).toEqual(W.plans.map((c) => c.name));
      for (const c of choices) {
        expect(c.height, `${c.name}: a 44 px target`).toBeGreaterThanOrEqual(44);
        expect(c.cut, `${c.name}: not cut`).toBe(false);
        expect(c.width).toBeGreaterThan(60);
      }

      /* the tallest card sets the height: picking any plan leaves the line under the cards where it was */
      const under = page.getByText(W.underCards, { exact: true });
      const underTop = async () => Math.round((await under.evaluate((n) => n.getBoundingClientRect().top + scrollY)));
      const before = await underTop();
      for (const c of W.plans) {
        await cardsPick.getByRole("radio", { name: c.name }).click();
        const card = page.locator(`[data-price-card][data-card="${c.id}"]`);
        await expect(card).toBeVisible();
        await expect(card.locator("a")).toHaveAttribute("href", c.href);
        await expect(card.locator("[data-allowance]")).toHaveText(`${c.allowance.figure} ${c.allowance.unit}`);
        await expect(card.locator("[data-terms]")).toHaveText(c.terms);
        expect(await underTop(), `picking ${c.name} moves nothing under the cards`).toBe(before);
        await page.waitForTimeout(600);
        expect(await priceOf(page)).toMatchObject({ plan: c.id, cards: [c.id], columns: [c.id], cardsPick: c.name, tablePick: c.name, sideways: 0 });
      }
      await cardsPick.getByRole("radio", { name: "Pro" }).click();
      await page.waitForTimeout(600);

      await cardsPick.getByRole("radio", { name: "Creator" }).click();
      await expect(page.locator('[data-price-card][data-card="starter"]')).toBeVisible();
      await expect(page.locator('[data-price-card][data-card="starter"] a')).toHaveAttribute("href", "/start?plan=starter");
      await expect(page.locator('[data-price-card][data-card="pro"]')).toBeHidden();
      await page.waitForTimeout(600);
      expect(await priceOf(page)).toEqual({ plan: "starter", cards: ["starter"], columns: ["starter"], pickers: 2, cardsPick: "Creator", tablePick: "Creator", sideways: 0 });
      await tablePick.scrollIntoViewIfNeeded();
      await expect(page.locator('#price thead th[data-col="starter"]')).toBeVisible();
      await expect(page.locator('#price thead th[data-col="pro"]')).toBeHidden();

      /* and back from the table's switcher: the cards follow */
      await tablePick.getByRole("radio", { name: "Pro" }).click();
      await page.waitForTimeout(600);
      expect(await priceOf(page)).toEqual({ plan: "pro", cards: ["pro"], columns: ["pro"], pickers: 2, cardsPick: "Pro", tablePick: "Pro", sideways: 0 });
      await page.mouse.wheel(0, 20000);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "no sideways scroll").toBe(0);
      expect(errors).toEqual([]);
    });
  });

  for (const [w, phone] of [[1023, true], [1024, false]] as const) {
    test.describe(`${w} wide`, () => {
      test.use({ viewport: { width: w, height: 800 } });
      test(`${phone ? "below 1024 one plan at a time, picked" : "from 1024 every plan, no switchers"}`, async ({ page }) => {
        await ready(page);
        await page.locator("#price").scrollIntoViewIfNeeded();
        expect(await priceOf(page)).toMatchObject(
          phone ? { cards: ["pro"], columns: ["pro"], pickers: 2, sideways: 0 } : { cards: ids, columns: ids, pickers: 0, sideways: 0 },
        );
      });
    });
  }
});

/* ══ the platform: one stage that plays its four chapters in turn, on every width ══ */

test.describe("platform", () => {
  const CH = WORDS.platform.chapters;
  for (const s of SIZES) {
    test.describe(s.name, () => {
      atSize(s);

      test("four chapters in order on one stage; out of view nothing plays; on screen only the active chapter shows and plays", async ({ page }) => {
        const errors = await ready(page);
        await page.waitForLoadState("networkidle");
        expect(CH.map((c) => c.id)).toEqual(["scroll", "audience", "strategist", "remix"]);
        expect(await page.locator(".pf-ch").evaluateAll((ns) => ns.map((n) => n.getAttribute("data-chapter")))).toEqual(CH.map((c) => c.id));
        await expect(page.locator(".pf-tx h3")).toHaveText(CH.map((c) => c.title));
        /* a segment a chapter, named for it */
        expect(await page.locator(".pf-bar").evaluateAll((ns) => ns.map((n) => n.getAttribute("aria-label")))).toEqual(CH.map((c) => c.title));
        /* one stage: every panel stands in the same box */
        const places = await page.locator(".pf-pn").evaluateAll((ns) =>
          ns.map((n) => {
            const r = n.getBoundingClientRect();
            return [r.left, r.top + scrollY, r.width, r.height].map(Math.round).join();
          }),
        );
        expect(new Set(places).size, "every panel in one place").toBe(1);

        /* out of view: the first chapter stands, its panel the only one shown; nothing plays, nothing moves on */
        await page.waitForTimeout(1500);
        expect(await story(page)).toMatchObject({ active: 0, moving: false, held: false, playing: [], shown: [0] });
        /* made, each panel waits at its start: the result with everyone watching, the Audience page with no sheet open */
        expect(await resultOf(page)).toMatchObject({ moving: true, end: "1,000", left: [] });
        expect((await audienceOf(page)).open).toBe(false);

        /* on screen: the first chapter plays, alone, and its title and segment say so */
        await toStory(page);
        await expect.poll(() => story(page)).toMatchObject({ active: 0, moving: true, held: false, playing: [0], shown: [0], title: 0, bar: 0 });
        if (s.name === "desktop") {
          /* the titles on the left of the stage, every one shown: the active one in ink with its progress line, the
             others muted with their lines folded away */
          const col = await page.evaluate((sel) => {
            const pf = document.querySelector<HTMLElement>(sel)!;
            const stage = pf.querySelector(".pf-ch.on .pf-pn")!.getBoundingClientRect();
            const tx = [...pf.querySelectorAll<HTMLElement>(".pf-tx")];
            return {
              left: tx.every((t) => t.getBoundingClientRect().right <= stage.left),
              colours: tx.map((t) => getComputedStyle(t.querySelector("h3")!).color),
              prog: tx.map((t) => !!t.querySelector(".pf-prog")),
              lines: tx.map((t) => {
                const p = t.querySelector("p")!;
                return getComputedStyle(p).visibility === "visible" && p.getBoundingClientRect().height > 0;
              }),
            };
          }, STORY);
          expect(col).toMatchObject({ left: true, prog: [true, false, false, false], lines: [true, false, false, false] });
          expect(new Set(col.colours).size, "the active title ink, the others muted").toBe(2);
          expect(col.colours.filter((c) => c === col.colours[0])).toHaveLength(1);
          expect((await story(page)).titles).toEqual([0, 1, 2, 3]);
        } else {
          /* a phone: the segments over the stage, and only the active chapter's title */
          expect((await story(page)).titles).toEqual([0]);
          await expect(page.locator(".pf-bars")).toBeVisible();
        }

        /* off screen again: nothing plays and the story stops moving on */
        await page.locator("#questions").scrollIntoViewIfNeeded();
        await expect.poll(() => story(page)).toMatchObject({ moving: false, playing: [] });
        expect(errors).toEqual([]);
      });

      test("on screen it moves on by itself once a chapter has stood its time, round to the first; the fill runs over that time; off screen it waits", async ({ page }) => {
        await page.clock.install();
        await page.clock.pauseAt(Date.now() + 2000);
        const errors = await ready(page);
        await page.waitForLoadState("networkidle");
        /* a minute with the story off screen: it does not move on */
        await page.clock.runFor(60_000);
        expect(await story(page), "off screen").toMatchObject({ active: 0, moving: false, playing: [] });

        await toStory(page);
        await expect.poll(() => story(page)).toMatchObject({ active: 0, moving: true, playing: [0] });
        const dwells: number[] = [];
        for (let i = 0; i < CH.length; i++) {
          /* the chapter before fades out (0.45 s): then only this one shows */
          await page.waitForTimeout(600);
          const st = await story(page);
          expect(st, `chapter ${i}`).toMatchObject({ active: i, moving: true, playing: [i], shown: [i], title: i, bar: i });
          expect(st.dwell, `chapter ${i}'s time`).toBeGreaterThan(0);
          expect(st.fill, `chapter ${i}'s fill runs over its time`).toEqual({ ms: st.dwell, run: true });
          dwells.push(st.dwell);
          /* the clock stands still between steps, so a chapter's time starts the moment the one before gave way: run
             to 50 ms short of it (still there), then to it exactly (the next one) */
          await page.clock.runFor(st.dwell - 50);
          expect((await story(page)).active, `chapter ${i} still stands 50 ms before its time`).toBe(i);
          await page.clock.runFor(50);
          await expect.poll(async () => (await story(page)).active, { message: `chapter ${i} gives way at its time` }).toBe((i + 1) % CH.length);
        }
        console.log(`${s.name}: the chapters stand ${dwells.join(", ")} ms`);

        /* round again to the first; scrolled away, it waits where it is */
        await page.locator("#questions").scrollIntoViewIfNeeded();
        await expect.poll(() => story(page)).toMatchObject({ active: 0, moving: false, playing: [] });
        await page.clock.runFor(60_000);
        expect(await story(page), "scrolled away").toMatchObject({ active: 0, moving: false, playing: [] });
        expect(errors).toEqual([]);
      });

      test(`a click on a chapter's ${s.name === "desktop" ? "title" : "segment"} shows it, and the story stays there`, async ({ page }) => {
        await page.clock.install();
        await page.clock.pauseAt(Date.now() + 2000);
        const errors = await ready(page);
        await page.waitForLoadState("networkidle");
        await toStory(page);
        await expect.poll(() => story(page)).toMatchObject({ active: 0, moving: true, held: false });
        for (const i of [2, 1, 3, 0]) {
          await wayIn(page, i).click();
          await page.waitForTimeout(600);
          const st = await story(page);
          expect(st, `picked ${i}`).toMatchObject({ active: i, held: true, moving: false, playing: [i], shown: [i], title: i, bar: i });
          expect(st.fill?.run, "a held chapter's fill stands still").toBe(false);
          /* a minute later it is still there, still playing */
          await page.clock.runFor(60_000);
          expect(await story(page), `chapter ${i} stays`).toMatchObject({ active: i, held: true, moving: false, playing: [i] });
        }
        expect(errors).toEqual([]);
      });

      test("the audience: the app's Audience page; a group's sheet opens over it, and stays on that group", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        await toPanel(page, 1);
        await page.waitForTimeout(300);
        const a1 = await audienceOf(page);
        expect(a1).toMatchObject({ open: false, wedges: 10, dimmed: 0, tinted: [], heading: "Who they are" });
        expect(a1.rows.slice(0, 5)).toEqual(["Loyal followers", "Silent viewers", "Commenters", "Sharers", "Fast scrollers"]);
        expect(a1.rows).toHaveLength(10);
        await page.waitForTimeout(2200);
        const a2 = await audienceOf(page);
        expect(a2).toMatchObject({ open: true, dimmed: 9, inFrame: true, tinted: ["Fast scrollers"] });
        expect(a2.sheet.slice(0, 2)).toEqual(["Fast scrollers", "120 of 1,000 viewers"]);
        expect(a2.sheet[2]).toMatch(/first second/);
        expect([a2.sheet[3], a2.sheet[5]]).toEqual(["How they judge a video", "Seen in your numbers"]);
        if (s.name === "desktop") {
          expect(a2.centred, "a centred dialog on a wide frame").toBe(true);
          expect(a2.underRing, "the dialog stands under the ring, not over it").toBeGreaterThanOrEqual(0);
        }
        /* nothing walks from group to group by itself */
        await page.waitForTimeout(5000);
        expect((await audienceOf(page)).sheet).toEqual(a2.sheet);
        expect(await page.locator(".pn-aud").textContent()).not.toMatch(/Stays for|Scrolls when|Simulate a video for them|All 10/);
      });

      test("the result plays: four groups gone by 0:03, in coral, then at rest 460 watched to the end", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        await toPanel(page, 0);
        await page.waitForTimeout(5200);
        const d1 = await resultOf(page);
        expect(d1.left.filter((x) => x === "Left by 0:03")).toHaveLength(4);
        expect([...d1.coral].sort()).toEqual(["Fast scrollers", "From other niches", "Savers", "Searchers"]);
        expect(parseInt(d1.end.replace(/,/g, ""), 10)).toBeLessThan(700);
        /* the app's small player shows the scene's frame: no clip plays in the panel */
        expect(d1).toMatchObject({ moving: true, clip: false });
        await page.waitForTimeout(6400);
        expect(await resultOf(page)).toMatchObject({ moving: false, end: "460", centre: "46% stayed" });
        expect(await page.locator(".pn-drop").textContent()).not.toMatch(/show the food|To keep/);
      });
    });
  }

  for (const [w, h] of [[1024, 768], [1200, 800]] as const) {
    test.describe(`${w} wide`, () => {
      test.use({ viewport: { width: w, height: h } });

      test(`one stage, no runway and no pin: ${w >= 1200 ? "the titles on the left of a 680 × 640 stage" : "the segments over a 640 stage, and the active title alone"}`, async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        const m = await page.evaluate((sel) => {
          const pf = document.querySelector<HTMLElement>(sel)!;
          const stage = pf.querySelector(".pf-ch.on .pf-pn")!.getBoundingClientRect();
          const shown = (n: Element) => getComputedStyle(n).visibility === "visible" && n.getBoundingClientRect().height > 0;
          return {
            pin: getComputedStyle(pf.querySelector(".pf-pin")!).position,
            places: new Set(
              [...pf.querySelectorAll(".pf-pn")].map((n) => {
                const r = n.getBoundingClientRect();
                return [r.left, r.top + scrollY, r.width, r.height].map(Math.round).join();
              }),
            ).size,
            stage: [Math.round(stage.width), Math.round(stage.height)],
            story: Math.round(pf.getBoundingClientRect().height),
            bars: getComputedStyle(pf.querySelector(".pf-bars")!).display !== "none",
            titles: [...pf.querySelectorAll(".pf-tx")].filter(shown).length,
            left: [...pf.querySelectorAll(".pf-tx")].every((t) => t.getBoundingClientRect().right <= stage.left),
            sw: document.documentElement.scrollWidth,
          };
        }, STORY);
        console.log(`${w} wide: the story ${m.story} px, the stage ${m.stage.join(" × ")}`);
        expect(m.pin, "no sticky pin").not.toBe("sticky");
        expect(m.places, "every panel in one place").toBe(1);
        expect(m.sw).toBeLessThanOrEqual(w);
        if (w >= 1200) {
          expect(m).toMatchObject({ stage: [680, 640], story: 640, bars: false, titles: 4, left: true });
        } else {
          expect(m).toMatchObject({ bars: true, titles: 1 });
          expect(m.stage[1]).toBe(640);
          expect(m.stage[0]).toBeLessThanOrEqual(680);
          /* the story is the segments, one title and the stage: no runway under it */
          expect(m.story).toBeLessThanOrEqual(STORY_MAX_1024);
        }
      });
    });
  }

  test.describe("phone: the height", () => {
    atSize(SIZES[0]);

    // 7,100 since #660 (cut to VolumeReel's length); 7,250 since the hero took its proof row, its three figures and the
    // window's name (owner 2026-12-07): ~130 px of proof on a phone's first screens; 7,000 since hero v2 dropped its
    // chips, terms and figures (2026-12-07, measured 6,870). The hero's VolumeReel air (Task 9, 2026-12-07: bigger gaps,
    // the caption under a 664-tall first screen) spent ~115 px of the slack: measured 6,988. The test story's button and
    // taller window (2026-12-08, ~90 px) are paid for by the band's end on phones (96 → 20). The budget stays the owner's
    test("the whole page stays within 7,000 px at 393; the platform is one stage, every panel's frame 560 tall", async ({ page }) => {
      await ready(page);
      await page.waitForLoadState("networkidle");
      /* down the whole page, so whatever comes in late has taken its room */
      for (let y = 0; y < 40; y++) {
        const end = await page.evaluate(() => {
          scrollBy({ top: innerHeight, behavior: "instant" });
          return Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight;
        });
        await page.waitForTimeout(100);
        if (end) break;
      }
      await page.waitForLoadState("networkidle");
      const m = await page.evaluate(() => ({
        page: document.documentElement.scrollHeight,
        platform: Math.round(document.querySelector("#platform")!.getBoundingClientRect().height),
        frames: [...document.querySelectorAll(".pf-pn > .ax-screen")].map((n) => Math.round(n.getBoundingClientRect().height)),
      }));
      console.log(`phone: the page ${m.page} px, the platform ${m.platform} px`);
      expect(m.page).toBeLessThanOrEqual(7000);
      expect(m.frames).toEqual([560, 560, 560, 560]);
    });

    test("the audience's ring shows above the open sheet: its lit group's count and name are not covered", async ({ page }) => {
      await ready(page);
      await page.waitForLoadState("networkidle");
      await toPanel(page, 1);
      await expect.poll(async () => (await audienceOf(page)).open, { timeout: 8000 }).toBe(true);
      await page.waitForTimeout(500);
      const r = await page.evaluate(() => {
        const root = document.querySelector<HTMLElement>(".pn-aud .ax-screen")!;
        const sheet = root.querySelector(".ax-sheet")!.getBoundingClientRect();
        const centre = root.querySelector(".ax-rc .b")!.getBoundingClientRect();
        const ring = root.querySelector(".ax-ring")!.getBoundingClientRect();
        return { clear: Math.round(sheet.top - centre.bottom), ringShown: +((sheet.top - ring.top) / ring.height).toFixed(2) };
      });
      expect(r.clear, "the count and the group's name end above the sheet").toBeGreaterThanOrEqual(0);
      expect(r.ringShown, "most of the ring shows").toBeGreaterThanOrEqual(0.6);
    });
  });
});

/* ══ the other panels: make it yours, the strategist, and what every panel holds ══ */

test.describe("panels", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      atSize(s);

      test("out of view the panels wait: the chat at her first turn, the hooks not simulated, nothing playing", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        const c = await chatOf(page);
        await page.waitForTimeout(1500);
        expect(c).toMatchObject({ shown: "u0", pack: "unscored", field: "Reply…" });
        expect(await chatOf(page)).toEqual(c);
        expect(await playing(page)).toEqual([]);
      });

      test("make it yours: the exchange plays, and the hooks get their numbers only after Simulate all 5", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        await toPanel(page, 3);
        await page.waitForTimeout(1500);
        expect((await chatOf(page)).shown).toBe("u0,m1");
        await expect.poll(async () => (await chatOf(page)).shown, { timeout: 12000 }).toBe("u0,m1,u1,m2,u2,m3");
        /* the pack lands not simulated: an empty gauge on every row */
        expect(await chatOf(page)).toMatchObject({ pack: "unscored", rows: "empty,empty,empty,empty,empty" });
        await expect.poll(async () => (await chatOf(page)).pack, { timeout: 8000 }).toBe("running");
        await expect.poll(async () => (await chatOf(page)).pack, { timeout: 12000 }).toBe("scored");
        await page.waitForTimeout(900);
        expect(await chatOf(page)).toMatchObject({ rows: "done,done,done,done,done", hooks: "64,52,41,38,33", field: "Reply…" });
        expect(await page.locator(".pn-chat").textContent()).not.toMatch(/Remix this for me|Message Attila|of every 100 viewers/);
      });

      test("the strategist: her video's card and her question, then the answer streams in and Copy and the chips follow", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        await toPanel(page, 2);
        await page.waitForTimeout(500);
        const early = await strategistOf(page);
        await page.waitForTimeout(3500);
        const late = await strategistOf(page);
        expect(early.q).toBe("Why did they scroll at 0:03?");
        expect(early.tail, "nothing stands under an answer that is still streaming").toBe(false);
        /* its frame: the 640 stage on a wide screen, a phone's 560 */
        expect(late).toMatchObject({ tail: true, card: "A third leave by 0:03.", links: 0, h: s.name === "desktop" ? 640 : 560 });
        expect(late.fill).toBeGreaterThanOrEqual(0.8);
        expect(late.p1).toMatch(/Fast scrollers don’t wait/);
        expect(late.p1).toMatch(/\.$/);
        expect(late.p2).toMatch(/\.$/);
        expect(await page.locator(".pn-ask").textContent()).not.toMatch(/Simulate the new opening|Message Attila/);
      });

      test("every picture in the panels loads, and no panel names a cost per action", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        const imgs = await page.evaluate(async () => {
          const all = [...document.querySelectorAll<HTMLImageElement>(".pf-pn img")];
          for (const i of all) {
            i.loading = "eager";
            if (!i.complete) await new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 4000); });
          }
          return { n: all.length, bad: all.filter((i) => !(i.naturalWidth > 0)).map((i) => i.getAttribute("src")) };
        });
        /* the four panels' pictures as built (the result's 7, the strategist's 2, the remix's 1): the check is not empty */
        expect(imgs.n).toBeGreaterThanOrEqual(10);
        expect(imgs.bad).toEqual([]);
        expect(await page.locator("#platform").textContent()).not.toMatch(/\b\d+ credits? each|· \d+ credits?\b/i);
      });
    });
  }
});

/* ══ the floating button (phones) ══ */

test.describe("floating button", () => {
  const shown = (page: Page) =>
    page.evaluate(() => {
      const n = document.querySelector("[data-float-start]")!;
      const cs = getComputedStyle(n);
      return !n.hasAttribute("inert") && cs.display !== "none" && cs.opacity === "1";
    });

  test.describe("phone", () => {
    atSize(SIZES[0]);
    test("hidden at the top, shown over the platform as a bar across the page (never over the window), hidden over the price card", async ({ page }) => {
      await ready(page);
      await page.waitForLoadState("networkidle");
      const float = page.locator("[data-float-start]");
      await expect(float).toHaveAttribute("inert");
      expect(await shown(page)).toBe(false);

      /* down to the platform, a step at a time: whenever it is out, it is not over the window */
      const end = await page.evaluate(() => document.querySelector("#platform")!.getBoundingClientRect().top + scrollY + 600);
      for (let y = 0; y <= end; y += 150) {
        await scrollTop(page, y);
        await page.waitForTimeout(120);
        const r = await page.evaluate(() => {
          const f = document.querySelector("[data-float-start]")!;
          const a = f.getBoundingClientRect();
          const b = document.querySelector("[data-story-window]")!.getBoundingClientRect();
          return { out: !f.hasAttribute("inert"), over: a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top };
        });
        if (r.out) expect(r.over, `at ${y}`).toBe(false);
      }
      await expect.poll(() => shown(page)).toBe(true);
      await expect(float).toBeInViewport();
      await expect(float).toHaveAttribute("href", "/start");
      await expect(float).toHaveText(priceWords().headerAction);
      /* a bar across the page: its edges on the page's gutters (the column's own padding), its foot above the screen's */
      await expect
        .poll(() =>
          page.evaluate(() => {
            const f = document.querySelector("[data-float-start]")!.getBoundingClientRect();
            const gutter = parseFloat(getComputedStyle(document.querySelector("#platform")!.parentElement!).paddingLeft);
            return { left: Math.round(f.left - gutter), right: Math.round(innerWidth - f.right - gutter), above: f.bottom < innerHeight };
          }),
        )
        .toEqual({ left: 0, right: 0, above: true });

      /* the card a phone shows (the others stand hidden in the same place) */
      await page.locator("[data-price-card]").filter({ visible: true }).first().scrollIntoViewIfNeeded();
      await expect(float).toHaveAttribute("inert");
      await expect.poll(() => shown(page)).toBe(false);
    });
  });

  test.describe("desktop", () => {
    atSize(SIZES[1]);
    test("never shown at 1440", async ({ page }) => {
      await ready(page);
      const float = page.locator("[data-float-start]");
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += 900) {
        await scrollTop(page, y);
        await page.waitForTimeout(100);
        await expect(float).toBeHidden();
      }
    });
  });
});

/* ══ reduced motion: everything at its final frame, nothing moves ══ */

test.describe("reduced motion", () => {
  test.use({ viewport: { width: 1440, height: 900 }, contextOptions: { reducedMotion: "reduce" } });
  test("every panel holds its final frame", async ({ page }) => {
    await open(page);
    await expect(page.locator("[data-film-count]")).toHaveText(/460/);
    await page.locator("#platform").scrollIntoViewIfNeeded();
    /* the hooks stand simulated, and the invented button is gone */
    await expect(page.locator(".pn-chat .ax-pack")).toHaveAttribute("data-hk", "scored");
    await expect(page.getByText("Simulate the new opening")).toHaveCount(0);
  });

  for (const s of SIZES) {
    test.describe(s.name, () => {
      test.use({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, contextOptions: { reducedMotion: "reduce" } });

      test("the hero shows the result at rest at once, without the clip, and nothing in it moves; the window stands flat", async ({ page }) => {
        const errors = await ready(page);
        if (s.name === "phone") {
          /* the test story holds its last frame: the chat with the fix, no clip, nothing moving */
          const win = page.locator("[data-story-window]");
          await win.scrollIntoViewIfNeeded();
          await expect(win.locator("[data-story-p2]")).toHaveText(FIX);
          const a = await win.innerHTML();
          await page.waitForTimeout(2600);
          expect(await win.innerHTML(), "nothing moves").toBe(a);
          await expect(win.locator("[data-story-clip]")).not.toHaveAttribute("src", /./);
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(s.width);
          expect(errors).toEqual([]);
          return;
        }
        await page.locator("[data-film-window]").scrollIntoViewIfNeeded();
        const frame = async () => ({ ...(await beatOf(page)), html: await page.evaluate(() => document.querySelector("[data-film-window]")!.innerHTML) });
        const a = await frame();
        /* longer than the rest beat: a film that ran would be playing by now */
        await page.waitForTimeout(2600);
        const b = await frame();
        expect(a).toMatchObject({ fx: "rest", layout: s.name, playing: false, n: "460", words: "of 1,000 watched to the end", chip: "", playhead: false, picture: 1, mark: "play", clip: null, cut: 0 });
        if (s.name === "desktop") expect(a).toMatchObject({ tab: 0, centre: "46 stayed", wedges: "wcwlccwlwc", ringIn: true, rowsIn: true });
        expect(b.html, "nothing moves").toBe(a.html);
        expect((await flatOf(page)).moved).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(s.width);
        expect(errors).toEqual([]);
      });

      test("the band at its end from the start, and no pause control anywhere on the page", async ({ page }) => {
        const errors = await ready(page);
        await page.waitForTimeout(300);
        expect(await bandOf(page), "out of view, before any scroll").toEqual(BAND_END);
        await expect(page.locator("[data-film-count]")).toHaveText("460");
        for (let y = 0; y < 30; y++) {
          expect((await pauseControls(page)).n, `no pause control, ${y} screens down`).toBe(0);
          const end = await page.evaluate(() => {
            scrollBy({ top: innerHeight, behavior: "instant" });
            return Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight;
          });
          await page.waitForTimeout(150);
          if (end) break;
        }
        expect((await pauseControls(page)).n).toBe(0);
        expect(await seen(page, "[data-band] .bd-stt", "It flopped.")).toBe(true);
        expect(errors).toEqual([]);
      });

      test("the platform: on screen it does not move on and nothing plays; every panel holds its last frame, no clip; a pick shows its chapter, still", async ({ page }) => {
        await page.clock.install();
        await page.clock.pauseAt(Date.now() + 2000);
        const errors = await ready(page);
        await page.waitForLoadState("networkidle");
        await toStory(page);
        await page.waitForTimeout(500);
        const frames = async () => ({ result: await resultOf(page), audience: await audienceOf(page), chat: await chatOf(page), strategist: await strategistOf(page) });
        const before = await frames();
        expect(await story(page)).toMatchObject({ active: 0, moving: false, held: false, playing: [], shown: [0] });
        expect(before.result).toMatchObject({ moving: false, end: "460", centre: "46% stayed", clip: false });
        expect(before.audience).toMatchObject({ open: true, dimmed: 9 });
        expect(before.chat).toMatchObject({ shown: "u0,m1,u1,m2,u2,m3", pack: "scored", hooks: "64,52,41,38,33" });
        expect(before.strategist).toMatchObject({ tail: true, links: 0 });
        expect(before.strategist.p1).toMatch(/Fast scrollers don’t wait/);
        expect(before.strategist.p2).toMatch(/\.$/);

        /* a minute on screen (every timer and frame in it run): no chapter gives way, nothing plays, nothing changes */
        await page.clock.runFor(60_000);
        expect(await story(page)).toMatchObject({ active: 0, moving: false, playing: [] });
        expect(await frames()).toEqual(before);

        /* a pick shows its chapter at its last frame, and still nothing plays */
        await wayIn(page, 2).click();
        await page.clock.runFor(10_000);
        expect(await story(page)).toMatchObject({ active: 2, held: true, moving: false, playing: [], shown: [2] });
        expect(await frames()).toEqual(before);
        expect(errors).toEqual([]);
      });
    });
  }
});

/* ══ the doors: /go and /trial (the links in bios and ads) ══ */

test.describe("doors", () => {
  test("/go and /trial keep the query on the way to /", async ({ page, request }) => {
    for (const p of ["/go?ref=AB12&src=tt", "/trial?ref=AB12"]) {
      await page.goto(p);
      expect(new URL(page.url()).search).toContain("ref=AB12");
      expect(new URL(page.url()).pathname).toBe("/");

      /* the server's own answer: a 307 to / carrying the same query (not a 308, not a redirect in the page) */
      const res = await request.get(p, { maxRedirects: 0 });
      expect(res.status(), p).toBe(307);
      const to = new URL(res.headers()["location"] ?? "", "http://door.test");
      expect(to.pathname, p).toBe("/");
      expect([...to.searchParams], p).toEqual([...new URL(p, "http://door.test").searchParams]);
    }
  });
});

/* ══ speed ══ */

type Vitals = Window & { __lcp: number; __cls: number };

test("speed on a slow phone: largest paint by 2.0 s, layout shift 0.01 at most", async ({ page, context }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const heavy = heavyLoads(page);
  await page.addInitScript(() => {
    const w = window as unknown as Vitals;
    w.__lcp = 0; w.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { hadRecentInput: boolean; value: number })[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/", { waitUntil: "load" }); await page.waitForTimeout(3000);
  const [lcp, cls] = await page.evaluate(() => [(window as unknown as Vitals).__lcp, (window as unknown as Vitals).__cls]);
  console.log(`slow phone: LCP ${Math.round(lcp!)} ms, CLS ${cls!.toFixed(4)}`);
  expect(lcp).toBeLessThanOrEqual(2000);
  expect(cls).toBeLessThanOrEqual(0.01);
  expect(await heavy.settled(), "no three.js and no cortex.glb before the first scroll").toEqual([]);
});

/* ══ the hero's window on phones: the test story (hero/story.tsx; spec 2026-12-08-hero-test-story-design.md) ══ */

test.describe("phone window (the test story)", () => {
  for (const vp of [{ width: 344, height: 780 }, { width: 360, height: 640 }, { width: 390, height: 664 }, { width: 393, height: 852 }, { width: 430, height: 932 }]) {
    test.describe(`${vp.width} × ${vp.height}`, () => {
      test.use({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

      test("is drawn at first paint, never empty, and nothing in it runs off the side", async ({ page }) => {
        const errors = await ready(page);
        const win = page.locator("[data-story-window]");
        await expect(win).toBeVisible();
        await expect(page.locator("[data-film-window]")).toBeHidden();
        const m = await win.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const s1 = el.querySelector("[data-story-s1]")!;
          const out = [...s1.querySelectorAll("*")].filter((n) => {
            const b = n.getBoundingClientRect();
            return b.width > 0 && (b.left < r.left - 0.5 || b.right > r.right + 0.5);
          }).length;
          return { h: r.height, text: s1.textContent ?? "", imgs: s1.querySelectorAll("img").length, out, scroll: document.documentElement.scrollWidth - innerWidth };
        });
        expect(m.h).toBe(584);
        expect(m.text).toContain("of 1,000 still watching");
        expect(m.imgs).toBeGreaterThanOrEqual(2);
        expect(m.out, "parts of the result page past the window's sides").toBe(0);
        expect(m.scroll, "sideways scroll").toBeLessThanOrEqual(0);
        expect(errors).toEqual([]);
      });

      test("fits under the sticky header on a short in-app screen", async ({ page }) => {
        test.skip(vp.height > 700, "the short screens only");
        await ready(page);
        const room = await page.evaluate(() => innerHeight - document.querySelector("header")!.getBoundingClientRect().height);
        const h = await page.locator("[data-story-window]").evaluate((el) => el.getBoundingClientRect().height);
        expect(h).toBeLessThanOrEqual(room);
      });
    });
  }

  test.describe("393 × 852, its clock", () => {
    test.use({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

    test("shows the hold before it plays, then plays from 0:01.5: the count falls to 670, the chat ends on the fix, the button just under the window", async ({ page }) => {
      await ready(page);
      const win = page.locator("[data-story-window]");
      /* before the window is in view: the server's frame, the hold */
      await expect(page.locator("[data-story-count]")).toHaveText("670");
      /* every number the count shows from here on */
      await page.evaluate(() => {
        const n = document.querySelector("[data-story-count]")!;
        const seen: string[] = ((window as unknown as { __counts: string[] }).__counts = []);
        new MutationObserver(() => seen.push(n.textContent ?? "")).observe(n, { childList: true, characterData: true, subtree: true });
      });
      await win.scrollIntoViewIfNeeded();
      await expect(win).toHaveAttribute("data-t", /\d/, { timeout: 4000 });
      await expect(page.locator("[data-story-p2]")).toHaveText(FIX, { timeout: 12000 });
      const counts = await page.evaluate(() => (window as unknown as { __counts: string[] }).__counts);
      /* it started at 0:01.5 (the line's 995, never 1,000) and fell to the hold's 670 */
      expect(counts.find((c) => c !== "670")).toBe("995");
      expect(counts).not.toContain("1,000");
      expect(counts).toContain("670");
      await expect(page.locator("#why a[data-start-main]")).toBeVisible();
      const gap = await page.evaluate(
        () => document.querySelector("#why a[data-start-main]")!.getBoundingClientRect().top - document.querySelector("[data-story-window]")!.getBoundingClientRect().bottom,
      );
      expect(gap).toBeLessThan(80);
    });

    test("the floating bar stays away while the window is on screen", async ({ page }) => {
      await ready(page);
      await page.locator("[data-story-window]").scrollIntoViewIfNeeded();
      await expect(page.locator("[data-float-start]")).toHaveAttribute("inert", "");
    });

    test("starts again from 0:01.5 when it comes back after leaving the screen", async ({ page }) => {
      await ready(page);
      const win = page.locator("[data-story-window]");
      await win.scrollIntoViewIfNeeded();
      /* it has played to the hold (the server's frame reads 670 too, so the clock says so) */
      await expect.poll(async () => Number(await win.getAttribute("data-t")), { timeout: 6000 }).toBeGreaterThan(3);
      await expect(page.locator("[data-story-count]")).toHaveText("670");
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(400);
      await win.scrollIntoViewIfNeeded();
      await expect.poll(async () => Number(await win.getAttribute("data-t")), { timeout: 3000 }).toBeLessThan(2.5);
      expect(Number(await win.getAttribute("data-t"))).toBeGreaterThanOrEqual(1.5);
    });
  });
});
