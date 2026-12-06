import { expect, test, type Page, type Request } from "@playwright/test";

import { CURVE, LEAD, NAMED_END, shareWord, T, tcode } from "../src/components/marketing/attila/hero/film-script";
import { priceWords } from "../src/components/marketing/attila/price-words";
import { WORDS } from "../src/components/marketing/attila/words";

/*
 * The Attila landing at / (new look), in a real browser. Run it against a production build:
 *   NEXT_PUBLIC_NEW_LOOK=true pnpm build && pnpm exec next start -H 127.0.0.1 -p 3047
 *   E2E_BASE_URL=http://localhost:3047 npx playwright test --config=e2e/playwright.config.ts --project=landing
 *
 * Areas: the first screen, the hero film, the page without JavaScript, the band, the pause, the price, the platform,
 * the panels, the floating button, reduced motion, the doors (/go, /trial), speed. The checks are the prototype's
 * (vf-check.cjs, lp-check.cjs) as the build tasks ported them to this page, plus the plans' own. Full Chromium, not the
 * headless shell: the brain's panel draws with WebGL 2, which the shell does not have.
 */
test.use({ channel: "chromium", colorScheme: "light" });

const SIZES = [
  { name: "phone", width: 393, height: 852, dpr: 2 },
  { name: "desktop", width: 1440, height: 900, dpr: 1 },
] as const;
type Size = (typeof SIZES)[number];
const atSize = (s: Size) => test.use({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr });

/*
 * The brain's real weight: three.js, react-three-fiber, three-stdlib's GLTF loader, and the mesh. Production chunks are
 * named by a hash, so a script is known by what it holds: strings each library keeps through minification. In the
 * production build one chunk carries all three, and the brain canvas with it. Dev chunk names are a second way in.
 * The brain's next/dynamic loader is on the first load by design: it names that chunk but holds none of this code.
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
  /** three.js itself (by its code) and the mesh have both loaded: the matcher sees the real thing in this build */
  const both = async () => {
    const all = await settled();
    return all.some((x) => x.startsWith("code:")) && all.some((x) => x.startsWith("mesh:"));
  };
  return { settled, both };
}

const scrollTop = (page: Page, y: number) => page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
const playing = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".pf-pn")].flatMap((n, i) => (n.dataset.playing ? [i] : [])));

/** Desktop: scroll the story's runway to the middle of chapter i (what clicking its title does, at once). */
const go = (page: Page, i: number) =>
  page.evaluate((i) => {
    const pf = document.querySelector<HTMLElement>("#platform [data-active]")!;
    const pin = pf.querySelector<HTMLElement>(".pf-pin")!;
    const r = pf.getBoundingClientRect();
    const top = parseFloat(getComputedStyle(pin).top) || 88;
    const total = Math.max(1, r.height - pin.offsetHeight);
    scrollTo({ top: scrollY + r.top - top + ((i + 0.5) / 6) * total, behavior: "instant" });
  }, i);
/** Stacked: bring a panel to the middle of the screen. */
const into = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)!.getBoundingClientRect();
    scrollBy({ top: r.top - Math.max(70, (innerHeight - Math.min(r.height, innerHeight)) / 2), behavior: "instant" });
  }, sel);
/** The way to a panel at this size: its chapter on the desktop story, its place on the stacked page. */
const toPanel = (page: Page, s: Size, chapter: number, sel: string) => (s.name === "desktop" ? go(page, chapter) : into(page, sel));

/* ── the film's clock ──
   BEATS are moments on T, the app's loop with Home at 0 (film-script.ts). The film plays that loop turned round: its
   own clock starts at the landing, after a hold of LEAD on the landing's first frame (liveAt), so a moment t on T is
   `onClock(t)` on the film's clock, and the film reaches the beats in that order: landed first, Home and the wait after
   the chat, when the loop comes round. */

const BEATS = {
  home: 2.2,
  wait: 4.1,
  landed: T.P0 - 0.2,
  playing: T.P0 + 2.6,
  brain: T.BR + 3.6,
  audience: T.ST + 1.6,
  chat: T.C0 + 6.6,
};
type Beat = keyof typeof BEATS;
const onClock = (t: number) => (t >= T.L0 ? t - T.L0 : t - T.L0 + T.TOTAL);
/** The beats in the order the film reaches them. */
const IN_ORDER = (Object.entries(BEATS) as [Beat, number][]).sort((a, b) => onClock(a[1]) - onClock(b[1]));

/** The app's sentence for the named scene, from the curve: "A third leave by 0:03." */
const SENTENCE = `${shareWord(1 - (CURVE[NAMED_END] ?? 0))} leave by ${tcode(NAMED_END)}.`;

/**
 * Opens / with Playwright's clock paused, so the film's moments are exact: its clock stands at -LEAD (the hold on the
 * landing's first frame) once its window is on screen, and `to(t)` moves it forward to the moment t on T.
 */
async function holdFilm(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 2000);
  await page.goto("/", { waitUntil: "load" });
  await page.locator("[data-film-window][data-total]").waitFor({ state: "attached" });
  let at = -LEAD;
  const to = async (t: number) => {
    const f = onClock(t);
    if (f < at) throw new Error(`the film's clock only runs forward: ${f.toFixed(2)} s is before ${at.toFixed(2)} s`);
    await page.clock.runFor(Math.round((f - at) * 1000));
    at = f;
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

const tiltOf = (page: Page) =>
  page.evaluate(() => {
    const t = getComputedStyle(document.querySelector(".hs-tilt")!).transform;
    if (t === "none") return 0;
    const m = new DOMMatrixReadOnly(t);
    return +((Math.atan2(m.m23, m.m22) * 180) / Math.PI).toFixed(2);
  });

/** What each scene of the film shows: the beat, the scenes' states, the count and the words around it. */
const beatOf = (page: Page) =>
  page.evaluate(() => {
    const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
    const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
    const st = $("[data-film-window]");
    const sr = st.getBoundingClientRect();
    const inFrame = (s: string) => {
      const n = document.querySelector(s);
      if (!n) return false;
      const r = n.getBoundingClientRect();
      return r.top >= sr.top - 0.5 && r.bottom <= sr.bottom + 0.5 && r.height > 0;
    };
    return {
      fx: st.dataset.fx,
      home: $(".fx-a").dataset.st,
      res: $(".fx-b").dataset.st,
      chat: $(".hf-c").dataset.st,
      typed: $(".fx-a .fx-typed").textContent,
      building: $(".fx-b .vf-bt").textContent,
      n: $("[data-film-count]").textContent,
      words: $(".fx-b .vf-w").textContent,
      chip: $(".fx-b .hf-chip").textContent,
      chipOp: getComputedStyle($(".fx-b .hf-chip")).opacity,
      tab: $$(".fx-b .vf-tabs span").findIndex((n) => n.classList.contains("on")),
      tabsIn: inFrame(".fx-b .vf-tabs"),
      brainIn: inFrame(".fx-b .hf-pn.on .hf-bs") && inFrame(".fx-b .hf-pn.on .hf-sg"),
      lit: Number(getComputedStyle($(".fx-b .hf-bl")).opacity),
      mline: $(".fx-b .hf-sg > p").textContent,
      words4: $$(".fx-b .hf-sw").map((n) => n.textContent).join("|"),
      ringIn: inFrame(".fx-b .hf-pn.on .hf-ring"),
      centre: `${$(".fx-b .hf-rv").textContent} ${$(".fx-b .hf-rlb").textContent}`,
      coral: $$(".fx-b .hf-rows li.c").map((n) => n.textContent),
      ask: $$(".hf-c .hf-it.hf-on .hf-u").map((n) => n.textContent).join("|"),
      scores: $$(".hf-c .hf-g.hf-done b").map((n) => n.textContent).join(","),
      hooksIn: inFrame(".hf-c .hf-hk"),
      composer: inFrame(".hf-c .hf-cmp"),
    };
  });

/* ── the platform's panels ── */

const story = (page: Page) =>
  page.evaluate(() => {
    const pin = document.querySelector<HTMLElement>(".pf-pin")!;
    const panes = [...document.querySelectorAll<HTMLElement>(".pf-pn")];
    return {
      active: Number(document.querySelector<HTMLElement>("#platform [data-active]")!.dataset.active),
      current: [...document.querySelectorAll(".pf-tx button")].findIndex((b) => b.getAttribute("aria-current") === "step"),
      playing: panes.flatMap((n, i) => (n.dataset.playing ? [i] : [])),
      shown: panes.flatMap((n, i) => {
        const cs = getComputedStyle(n);
        return parseFloat(cs.opacity) > 0.5 && cs.visibility === "visible" ? [i] : [];
      }),
      pinTop: Math.round(pin.getBoundingClientRect().top),
      p: Number(getComputedStyle(pin).getPropertyValue("--p") || 0),
    };
  });
const audienceOf = (page: Page) =>
  page.evaluate(() => {
    const rows = [...document.querySelectorAll(".vw-r")];
    const f = (k: string) => document.querySelector(`.vw [data-f="${k}"]`)!.textContent;
    return {
      rows: rows.length,
      share: rows.reduce((a, r) => a + parseInt(r.querySelector("em")!.textContent!, 10), 0),
      on: rows.findIndex((r) => r.classList.contains("on")),
      name: f("name"),
      last: f("last"),
      q: f("q"),
    };
  });
const dropOf = (page: Page) =>
  page.evaluate(() => {
    const f = (k: string) => document.querySelector(`.dp [data-f="${k}"]`)!.textContent ?? "";
    return {
      n: f("n"),
      ns: f("ns"),
      left: [...document.querySelectorAll(".dp-r .s.out")].map((s) => s.textContent),
      say: `${f("at")} ${f("say")}`.trim(),
      clip: !!document.querySelector(".dp-vid video"),
    };
  });
const brainOf = (page: Page) =>
  page.evaluate(() => ({
    t: document.querySelector('.br [data-f="t"]')!.textContent,
    read: document.querySelector('.br [data-f="read"]')!.textContent,
    rows: [...document.querySelectorAll(".br-row em")].map((e) => e.textContent).join(","),
    gl: document.querySelector(".br-gl")!.classList.contains("gl"),
    canvas: !!document.querySelector(".br-gl canvas"),
    clip: !!document.querySelector(".br-vid video"),
  }));
const chatOf = (page: Page) =>
  page.evaluate(() => {
    const on = (k: string) => document.querySelector(`.ch-in[data-k="${k}"]`)!.classList.contains("on");
    const tx = document.querySelector(".ch-tx")!;
    const texts = (s: string) => [...document.querySelectorAll(s)].map((n) => n.textContent ?? "");
    return {
      typed: tx.classList.contains("ch-empty") ? "" : (tx.textContent ?? ""),
      u1: on("u1"),
      m1: on("m1"),
      m2: on("m2"),
      u3: on("u3"),
      m3: on("m3"),
      beats: texts(".ch-rx .ch-st.on .ch-bt").map((b) => b.replace(/^\d/, "")).join(),
      lines: document.querySelectorAll(".ch-sc .ch-st.on .ch-sl").length,
      sims: texts(".ch .ch-st.on .ch-sim").join(),
      hooks: texts(".ch-hk .ch-st.on .ch-g b").join(),
    };
  });
const strategistOf = (page: Page) =>
  page.evaluate(() => {
    const sg = document.querySelector<HTMLElement>(".sg")!;
    const th = sg.querySelector(".sg-th")!;
    const r = th.getBoundingClientRect();
    const bottoms = [...th.querySelectorAll<HTMLElement>(".sg-ctx, .sg-q, .ch-m, .sg-p, .sg-st.on")]
      .filter((n) => n.offsetParent && n.getBoundingClientRect().height > 2 && Number(getComputedStyle(n.closest(".sg-in") ?? n).opacity) > 0.5)
      .map((n) => n.getBoundingClientRect().bottom);
    const [p1 = "", p2 = ""] = [...sg.querySelectorAll('[data-testid="answer-sentence"]')].map((n) => n.textContent ?? "");
    const link = sg.querySelector("a.ch-sim");
    const on = (s: string) => sg.querySelector(s)!.closest(".sg-st")!.classList.contains("on");
    return {
      q: sg.querySelector(".sg-q")!.textContent,
      top: Math.round(sg.querySelector(".sg-q")!.getBoundingClientRect().top - r.top),
      p1,
      p2,
      curve: on(".sg-curve"),
      fix: on(".sg-fix"),
      fill: +((Math.max(...bottoms) - r.top) / r.height).toFixed(2),
      h: Math.round(sg.getBoundingClientRect().height),
      link: link && [link.textContent?.trim(), link.getAttribute("href")],
    };
  });
/** The proven videos' row i: how far it has drifted. */
const driftOf = (page: Page, i = 0) =>
  page.evaluate((i) => {
    const t = getComputedStyle(document.querySelectorAll(".dv-tr")[i]!).transform;
    return t === "none" ? 0 : new DOMMatrix(t).m41;
  }, i);
/** The brain's pixels: a screenshot of its stage read back in the page (solid = not the paper; warm = red well over blue). */
async function brainPixels(page: Page) {
  const png = (await page.locator(".br-gl").screenshot()).toString("base64");
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let solid = 0;
    let warm = 0;
    for (let i = 0; i < d.length; i += 4) {
      if ((d[i]! + d[i + 1]! + d[i + 2]!) / 3 < 235) {
        solid++;
        if (d[i]! - d[i + 2]! > 40) warm++;
      }
    }
    return { solid: +(solid / (d.length / 4)).toFixed(3), warm: solid ? +(warm / solid).toFixed(3) : 0 };
  }, png);
}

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
        await expect(page.getByRole("link", { name: "Simulate my audience" }).first()).toBeInViewport();
        if (s.name === "desktop") await expect(page.locator("[data-film-window]")).toBeInViewport({ ratio: 0.2 });
      });

      test("every main button opens /start: the hero's and the close's as it is, each plan card's with its plan", async ({ page }) => {
        await open(page);
        const links = await page.getByRole("link", { name: WORDS.action.start }).all();
        /* the hero's and the close's at least (and the floating one on a phone): an empty list would pass the loop */
        expect(links.length).toBeGreaterThanOrEqual(2);
        for (const a of links) expect(await a.getAttribute("href")).toBe("/start");
        /* in page order: the hero, the plan cards (on a phone the ones not picked stand hidden in place), the close */
        const main = await page.locator("a[data-start-main]").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
        expect(main).toEqual(["/start", ...priceWords().plans.map((c) => c.href), "/start"]);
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
        await expect(header.getByRole("link", { name: /^Start for \S+$/ })).toHaveAttribute("href", "/start");

        await expect(page.getByRole("heading", { level: 1 })).toHaveText(WORDS.hero.title);
        await expect(page.getByText(WORDS.hero.sub, { exact: true })).toBeVisible();
        const hero = page.locator("a[data-start-main]").first();
        await expect(hero).toHaveText(WORDS.action.start);
        await expect(hero.locator("svg")).toHaveCount(0);
        const centred = await page.evaluate(() => {
          const mid = (s: string) => {
            const r = document.querySelector(s)!.getBoundingClientRect();
            return Math.abs(r.left + r.width / 2 - innerWidth / 2);
          };
          return Math.max(mid("h1"), mid("a[data-start-main]"));
        });
        expect(centred).toBeLessThan(2);

        const band = page.locator("#why");
        await expect(band.getByText(WORDS.hero.example, { exact: true })).toBeVisible();
        await expect(band.locator("p").filter({ hasText: WORDS.trust.reads }).locator("svg")).toHaveCount(WORDS.trust.platforms.length);
        await expect(band.locator("p").filter({ hasText: WORDS.trust.builtOn }).locator("svg")).toHaveCount(WORDS.trust.models.length);
        await expect(band.getByRole("heading", { level: 2 })).toHaveText(WORDS.why.title);
        await expect(band.getByText(WORDS.why.body, { exact: true })).toBeVisible();
        /* the two cards, each named for screen readers, their three steps in order */
        for (const row of WORDS.why.rows) await expect(band.getByRole("group", { name: row.label, exact: true }).locator(".bd-stt")).toHaveText([...row.steps]);

        const close = page.locator('section[aria-labelledby="attila-close"]');
        await expect(close.getByRole("heading", { level: 2 })).toHaveText(WORDS.close.title);
        await expect(close.getByText(WORDS.close.line, { exact: true })).toBeVisible();
        await expect(close.getByRole("link", { name: WORDS.action.start })).toHaveAttribute("href", "/start");
        await expect(close.locator("p").last()).toHaveText(/\$\d/);
        const foot = page.getByRole("contentinfo");
        /* the footer: the header's anchors, Sign in, the © line */
        const footLinks = foot.getByRole("navigation", { name: WORDS.footer.navLabel }).getByRole("link");
        await expect(footLinks).toHaveText([...WORDS.footer.nav.map((a) => a.label), WORDS.header.signIn]);
        expect(await footLinks.evaluateAll((as) => as.slice(0, -1).map((a) => a.getAttribute("href")))).toEqual(WORDS.footer.nav.map((a) => a.href));
        await expect(foot.locator("small")).toHaveText(WORDS.footer.copyright);
        /* the questions: the first one open at rest, the others shut */
        const opened = await page.locator("#questions details").evaluateAll((ds) => ds.map((d) => (d as HTMLDetailsElement).open));
        expect(opened.length).toBe(WORDS.questions.items.length + 1);
        expect(opened).toEqual(opened.map((_, i) => i === 0));

        const order = await page.evaluate(() =>
          ["h1", "#why", "#platform", "#price", "#questions", 'section[aria-labelledby="attila-close"]', "footer"].map(
            (sel) => document.querySelector(sel)!.getBoundingClientRect().top,
          ),
        );
        expect(order).toEqual([...order].sort((a, b) => a - b));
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

/* ══ the hero film ══ */

test.describe("hero film", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      atSize(s);

      test("the hero film plays in view and stops out of view", async ({ page }) => {
        await open(page);
        const count = page.locator("[data-film-count]");
        const clock = () => page.locator("[data-film-window]").getAttribute("data-t");
        const t0 = Number(await clock());
        await page.waitForTimeout(12000);
        const a = await count.textContent();
        expect(Number(await clock()), "its clock ran while the window was on screen").toBeGreaterThan(t0);
        await page.mouse.wheel(0, 6000); await page.waitForTimeout(1500);
        const b = await count.textContent(); const tb = await clock(); await page.waitForTimeout(1500);
        expect(await count.textContent()).toBe(b);
        expect(await clock(), "its clock stands still out of view").toBe(tb);
        expect(await page.evaluate(() => document.querySelector<HTMLVideoElement>(".fx-b video")?.paused ?? true), "the clip paused").toBe(true);
        expect(a).not.toBeNull();
      });

      test("the film opens on the result: within 2 s of load the window shows 460 and the sentence; no dots round it", async ({ page }) => {
        const errors = await open(page);
        /* from the load event: the count rolled to 460 and "A third leave by 0:03." in full, inside the window */
        const handle = await page.waitForFunction(
          (sentence) => {
            const st = document.querySelector("[data-film-window]");
            if (st?.querySelector("[data-film-count]")?.textContent !== "460") return false;
            const sr = st.getBoundingClientRect();
            const ok = [...st.querySelectorAll<HTMLElement>("b, p, span")].some((n) => {
              if (n.textContent?.trim() !== sentence) return false;
              const r = n.getBoundingClientRect();
              if (!(r.height > 0) || r.top < sr.top - 0.5 || r.bottom > sr.bottom + 0.5 || getComputedStyle(n).visibility !== "visible") return false;
              let o = 1;
              for (let e: HTMLElement | null = n; e && e !== st; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
              return o > 0.95;
            });
            const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
            return ok && { fromStart: Math.round(performance.now()), fromLoad: Math.round(performance.now() - (nav?.loadEventEnd ?? 0)) };
          },
          SENTENCE,
          { timeout: 2000, polling: "raf" },
        );
        const at = (await handle.jsonValue()) as { fromStart: number; fromLoad: number };
        console.log(`${s.name}: 460 and "${SENTENCE}" ${at.fromLoad} ms after load (${at.fromStart} ms after the start)`);
        expect(await page.locator('section[aria-labelledby="attila-hero"] canvas').count(), "no canvas round the window").toBe(0);
        expect(await page.locator("canvas").count(), "no canvas on the first screen at all").toBe(0);
        expect(errors).toEqual([]);
      });

      test("every beat holds what it should", async ({ page }) => {
        const { to, errors } = await holdFilm(page);
        const r = {} as Record<Beat, Awaited<ReturnType<typeof beatOf>>>;
        for (const [k, t] of IN_ORDER) {
          await to(t);
          r[k] = await beatOf(page);
        }
        const { home, wait, landed, playing: play, brain, audience, chat } = r;
        expect(home, "Home: on, 'my last video' typed").toMatchObject({ fx: "a", home: "on", typed: "my last video" });
        expect(wait, "the wait").toMatchObject({ fx: "b", res: "on" });
        expect(wait.building).toMatch(/Building your 1,000 viewers/);
        expect(landed, "landed: 460 of 1,000").toMatchObject({ fx: "c", n: "460" });
        expect(landed.words).toMatch(/watched to the end/);
        /* the count falls 320 a second here: allow two frames either side of 798 */
        expect(play, "playing").toMatchObject({ fx: "p", chip: "67% · 0:03", chipOp: "1" });
        expect(Math.abs(Number(play.n) - 798)).toBeLessThanOrEqual(12);
        expect(play.words).toMatch(/still watching/);
        expect(brain, "Brain: chosen, in view, lit at 0:07, the four words").toMatchObject({
          fx: "br", tab: 0, tabsIn: true, brainIn: true, mline: "At 0:07 · the dashed line is at rest", words4: "above rest|above rest|above rest|below rest",
        });
        expect(brain.lit).toBeGreaterThan(0.95);
        expect(audience, "Audience: 46 stayed, 460").toMatchObject({ fx: "au", tab: 2, ringIn: true, centre: "46 stayed", n: "460" });
        expect(audience.coral).toHaveLength(4);
        expect(audience.coral.join("|")).toMatch(/Left by 0:03/);
        expect(chat, "chat: scored 64, 52, 41, the answer and the composer in view").toMatchObject({ fx: "ch", chat: "on", scores: "64,52,41", hooksIn: true, composer: true });
        expect(chat.ask).toMatch(/Fix the first 3 seconds/);
        expect(errors).toEqual([]);
      });

      if (s.name === "phone")
        test("no tilt on a phone", async ({ page }) => {
          await ready(page);
          await page.waitForTimeout(300);
          expect(await tiltOf(page)).toBe(0);
        });
    });
  }

  test.describe("desktop: the tilt, what the film never shows, the window at rest", () => {
    atSize(SIZES[1]);

    test("the window leans back ~10° at the top, less half way, flat in the middle of the screen", async ({ page }) => {
      await ready(page);
      await page.waitForTimeout(300);
      const top = await tiltOf(page);
      const flatAt = await page.evaluate(() => {
        const r = document.querySelector(".hs-tilt")!.parentElement!.getBoundingClientRect();
        return Math.round(r.top + scrollY + r.height / 2 - innerHeight / 2);
      });
      await scrollTop(page, Math.round(flatAt / 2)); await page.waitForTimeout(250);
      const halfway = await tiltOf(page);
      await scrollTop(page, flatAt + 10); await page.waitForTimeout(250);
      const middle = await tiltOf(page);
      expect(top).toBeGreaterThanOrEqual(9);
      expect(top).toBeLessThanOrEqual(12);
      expect(halfway).toBeGreaterThan(0.5);
      expect(halfway).toBeLessThan(top);
      expect(middle).toBe(0);
    });

    test("never shows credits, a cursor, a tap dot or step labels; the loop is 24–30 s; labelled '460 of 1,000'", async ({ page }) => {
      const { to } = await holdFilm(page);
      await to(BEATS.chat);
      const r = await page.evaluate(() => {
        const st = document.querySelector<HTMLElement>("[data-film-window]")!;
        return {
          text: st.textContent ?? "",
          cursor: !!st.querySelector('[class*="cursor"], [class*="tap"], [class*="caption"], [class*="step"]'),
          total: Number(st.dataset.total),
          label: st.getAttribute("aria-label") ?? "",
        };
      });
      expect(r.text).not.toMatch(/credit/i);
      expect(r.text).not.toMatch(/Skip to/);
      expect(r.cursor).toBe(false);
      expect(r.total).toBeGreaterThanOrEqual(24);
      expect(r.total).toBeLessThanOrEqual(30);
      expect(r.label).toMatch(/460 of 1,000/);
    });

    test("at rest: the window 1180 × 903, centred; the sidebar, the result's parts inside, no type under 10 px", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await ready(page);
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const st = document.querySelector("[data-film-window]")!;
        const sr = st.getBoundingClientRect();
        const win = document.querySelector<HTMLElement>(".hf-win")!;
        const k = win.getBoundingClientRect().width / win.offsetWidth;
        const B = document.querySelector(".fx-b")!;
        const inside = (n: Element | null) => {
          if (!n) return false;
          const r = n.getBoundingClientRect();
          return r.bottom <= sr.bottom + 0.5 && r.right <= sr.right + 0.5;
        };
        const texts = [...win.querySelectorAll<HTMLElement>("*")]
          .filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim()))
          .filter((n) => {
            const r = n.getBoundingClientRect();
            const cs = getComputedStyle(n);
            return r.height > 0 && r.top < sr.bottom && r.bottom > sr.top && cs.visibility !== "hidden" && cs.display !== "none" && !n.closest('[data-st="pre"]') && !n.closest(".hf-pn:not(.on)");
          });
        const lockup = document.querySelector(".hf-brand svg");
        return {
          frame: [Math.round(sr.width), Math.round(sr.height)],
          centred: Math.abs(sr.left + sr.width / 2 - innerWidth / 2) < 1,
          scale: +k.toFixed(4),
          lockup: lockup ? Math.round(lockup.getBoundingClientRect().height) : 0,
          maven: /Maven/.test(`${st.textContent}${st.getAttribute("aria-label")}`),
          nav: [...document.querySelectorAll(".hf-nav li")].map((n) => n.textContent).join("|"),
          recent: document.querySelector(".hf-rec li")?.textContent,
          tile: inside(B.querySelector(".vf-tile")),
          count: inside(B.querySelector(".vf-ct")),
          panel: inside(B.querySelector(".hf-pn.on .vf-au")),
          wedges: B.querySelectorAll(".vf-au .hf-ring path").length,
          rows: B.querySelectorAll(".vf-au .vf-rows li").length,
          smallestPx: +Math.min(...texts.map((n) => parseFloat(getComputedStyle(n).fontSize) * k)).toFixed(2),
        };
      });
      expect(m).toMatchObject({
        frame: [1180, 903], centred: true, maven: false, nav: "Home|Discover|Audience|Library|You|Earn", recent: "My last video",
        tile: true, count: true, panel: true, wedges: 10, rows: 10,
      });
      expect(m.scale).toBeGreaterThanOrEqual(0.92);
      expect(m.lockup).toBeGreaterThanOrEqual(16);
      expect(m.smallestPx).toBeGreaterThanOrEqual(10);
    });
  });

  for (const w of [320, 393, 430, 1440]) {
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
        for (const [, t] of IN_ORDER) {
          await to(t);
          all.push(await measure());
        }
        for (const r of all) expect(r).toEqual({ sw: expect.any(Number), inside: true });
        expect(Math.max(...all.map((r) => r.sw))).toBeLessThanOrEqual(w);
      });
    });
  }
});

/* ══ without JavaScript: the window shows Home at rest (hero.tsx's <noscript> style) ══ */

test.describe("without JavaScript", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      test.use({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, javaScriptEnabled: false });

      test("the hero's window shows Home, its parts at full strength, the sidebar lit on Home", async ({ page }) => {
        await page.goto("/");
        const st = page.locator("[data-film-window]");
        await expect(st.locator(".fx-a")).toHaveCSS("visibility", "visible");
        await expect(st.locator(".fx-a .fx-hi")).toBeVisible();
        await expect(st.locator(".fx-a .fx-hi")).toHaveCSS("opacity", "1");
        await expect(st.locator(".fx-a .fx-skills li").first()).toHaveCSS("opacity", "1");
        if (s.name === "desktop") await expect(st.locator(".hf-nh")).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        /* the film never ran: no result, no count; no pause control without the page running */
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
        const clock = () => page.locator("[data-film-window]").getAttribute("data-t");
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

/* ══ the price: the trial terms once, the plan cards, the phone's switchers, the compare table ══ */

test.describe("price", () => {
  const W = priceWords();
  const ids = W.plans.map((c) => c.id);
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
    test("the trial terms once, above the cards; every card side by side with its own start link; the whole table", async ({ page }) => {
      const errors = await ready(page);
      await page.locator("#price").scrollIntoViewIfNeeded();
      const terms = page.getByText(W.trialLine, { exact: true });
      await expect(terms).toHaveCount(1);
      await expect(terms).toBeVisible();
      const cards = page.locator("[data-price-card]");
      await expect(cards.locator("h3")).toHaveText(W.plans.map((c) => c.name));
      await expect(page.locator("#price")).toContainText(`${W.trialDays} days`);
      const boxes = await cards.evaluateAll((ns) =>
        ns.map((n) => {
          const r = n.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, text: n.textContent ?? "" };
        }),
      );
      const tb = (await terms.boundingBox())!;
      for (const [i, b] of boxes.entries()) {
        expect(b.top, "side by side").toBeCloseTo(boxes[0]!.top, 0);
        expect(b.left).toBeGreaterThanOrEqual(i ? boxes[i - 1]!.right : 0);
        expect(b.right).toBeLessThanOrEqual(1440);
        expect(b.top, "under the trial terms").toBeGreaterThan(tb.y + tb.height);
        expect(b.text, "no trial terms on a card").not.toContain(W.trialLine);
        expect(b.text).not.toMatch(/days for/);
      }
      for (const c of W.plans) await expect(page.locator(`[data-price-card][data-card="${c.id}"] a`)).toHaveAttribute("href", c.href);
      expect(W.plans.filter((c) => !c.annual).map((c) => c.href)).toEqual(["/start?plan=starter", "/start?plan=pro"]);
      await page.locator("#price table").scrollIntoViewIfNeeded();
      expect(await priceOf(page)).toMatchObject({ plan: "pro", cards: ids, columns: ids, pickers: 0, sideways: 0 });
      expect(errors).toEqual([]);
    });
  });

  test.describe("phone", () => {
    atSize(SIZES[0]);
    test("the switcher shows Pro; Creator shows Creator's card and the table's Creator column; the switchers stay in step", async ({ page }) => {
      const errors = await ready(page);
      const cardsPick = page.getByRole("radiogroup", { name: WORDS.offer.plans.pick });
      const tablePick = page.getByRole("radiogroup", { name: WORDS.offer.compare.pick });
      await cardsPick.scrollIntoViewIfNeeded();
      await expect(page.getByText(W.trialLine, { exact: true })).toHaveCount(1);
      expect(await priceOf(page)).toEqual({ plan: "pro", cards: ["pro"], columns: ["pro"], pickers: 2, cardsPick: "Pro", tablePick: "Pro", sideways: 0 });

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

/* ══ the platform: the scroll story (from 1200 px) and the stacked chapters ══ */

test.describe("platform", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      atSize(s);

      test("the six chapters in order; out of view every panel waits", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        await expect(page.locator(".pf-tx h3")).toHaveText(WORDS.platform.chapters.map((c) => c.title));
        const a = await audienceOf(page);
        expect(await playing(page)).toEqual([]);
        await page.waitForTimeout(4600);
        expect([a.name, (await audienceOf(page)).name]).toEqual(["Fast scrollers", "Fast scrollers"]);
        expect(await playing(page)).toEqual([]);
      });

      test("the audience: ten groups adding to 100%, opens on Fast scrollers, walks on by itself, a tap opens a group", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        await toPanel(page, s, 0, ".vw");
        await page.waitForTimeout(300);
        const a1 = await audienceOf(page);
        expect(a1).toMatchObject({ rows: 10, share: 100, name: "Fast scrollers", last: "Gone by 0:03" });
        expect(a1.q).toMatch(/first second/);
        await page.waitForTimeout(4700);
        expect(await audienceOf(page)).toMatchObject({ on: 5, name: "Savers" });
        const gap = await page.evaluate(() => Math.round(document.querySelector(".vw-top")!.getBoundingClientRect().top - document.querySelector(".vw-sh")!.getBoundingClientRect().top));
        expect(gap, "the group's name sits at the top of its sheet").toBeLessThanOrEqual(40);
        const sheet = () => page.evaluate(() => document.querySelector<HTMLElement>(".vw-sh")!.offsetHeight);
        const h = await sheet();
        await page.locator(".vw-r").nth(0).click();
        await page.waitForTimeout(400);
        expect(await audienceOf(page)).toMatchObject({ on: 0, name: "Loyal followers", last: "Stayed to the end" });
        expect(await sheet()).toBe(h);
      });

      test("the drop plays its pass: four groups gone by 0:03, then 460 to the end and the last line", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        await toPanel(page, s, 1, ".dp");
        await page.waitForTimeout(5200);
        const d1 = await dropOf(page);
        expect(d1.left.filter((x) => x === "Left by 0:03")).toHaveLength(4);
        expect(parseInt(d1.n.replace(/,/g, ""), 10)).toBeLessThan(700);
        expect(d1.say).toMatch(/gone|left/);
        expect(d1.clip).toBe(true);
        await page.waitForTimeout(6400);
        expect(await dropOf(page)).toMatchObject({
          n: "460",
          ns: "of 1,000 watched to the end",
          say: "0:29 460 watched to the end. To keep the first four groups, show the food before you say hello.",
        });
      });
    });
  }

  for (const [w, h] of [[1200, 800], [1440, 900]] as const) {
    test.describe(`${w} wide`, () => {
      test.use({ viewport: { width: w, height: h } });

      test("the story: the active chapter follows the scroll and only its panel shows and plays; a title scrolls to it", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        const steps: Awaited<ReturnType<typeof story>>[] = [];
        for (const i of [0, 1, 2, 3, 4, 5]) {
          await go(page, i);
          await page.waitForTimeout(700);
          steps.push(await story(page));
        }
        steps.forEach((st, i) => expect(st, `chapter ${i}`).toMatchObject({ active: i, current: i, playing: [i], shown: [i] }));
        expect(new Set(steps.map((st) => st.pinTop)).size, "the pin holds").toBe(1);
        steps.slice(1).forEach((st, i) => expect(st.p, "the progress line grows").toBeGreaterThan(steps[i]!.p));
        const colours = await page.evaluate(() => [...document.querySelectorAll(".pf-tx h3")].map((n) => getComputedStyle(n).color));
        expect(new Set(colours).size, "the active title ink, the others muted").toBe(2);
        expect(colours.filter((c) => c === colours[5])).toHaveLength(1);

        await page.getByRole("button", { name: WORDS.platform.chapters[1].title }).click();
        await expect.poll(async () => (await story(page)).active).toBe(1);
        await expect.poll(async () => (await story(page)).playing).toEqual([1]);

        await page.evaluate(() => scrollTo({ top: document.querySelector("#price")!.getBoundingClientRect().top + scrollY + 100, behavior: "instant" }));
        await expect.poll(() => playing(page), { message: "past the story nothing in it plays" }).toEqual([]);
      });
    });
  }

  test.describe("1024 wide", () => {
    test.use({ viewport: { width: 1024, height: 768 } });
    test("below 1200 the chapters stack, every panel shows, and a panel plays only while on screen", async ({ page }) => {
      await ready(page);
      await page.waitForLoadState("networkidle");
      const lay = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".pf-ch")].map((c) => {
          const r = c.getBoundingClientRect();
          const cs = getComputedStyle(c.querySelector(".pf-pn")!);
          return { top: r.top + scrollY, bottom: r.bottom + scrollY, shown: parseFloat(cs.opacity) > 0.5 && cs.visibility === "visible" };
        }),
      );
      expect(lay.map((c) => c.shown)).toEqual([true, true, true, true, true, true]);
      lay.slice(1).forEach((c, i) => expect(c.top).toBeGreaterThanOrEqual(lay[i]!.bottom - 1));
      expect(await playing(page)).toEqual([]);
      await into(page, ".vw");
      await expect.poll(() => playing(page)).toContain(0);
      expect(await playing(page)).not.toContain(5);
    });
  });

  test.describe("phone: the height", () => {
    atSize(SIZES[0]);
    test("the platform stays within 3,600 px at 393 (each chapter 600 or less)", async ({ page }) => {
      await ready(page);
      await page.waitForLoadState("networkidle");
      const hs = await page.evaluate(() => ({
        platform: Math.round(document.querySelector("#platform")!.getBoundingClientRect().height),
        chapters: [...document.querySelectorAll(".pf-ch")].map((c) => Math.round(c.getBoundingClientRect().height)),
      }));
      expect(hs.platform).toBeLessThanOrEqual(3600);
      for (const c of hs.chapters) expect(c).toBeLessThanOrEqual(600);
    });
  });
});

/* ══ panels 3–6: the brain, what's blowing up, make it yours, the strategist ══ */

test.describe("panels", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      atSize(s);

      test("the 3D brain loads only near its chapter, never with the first screen", async ({ page, context }) => {
        const heavy = heavyLoads(page);
        await ready(page);
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(800);
        expect(await heavy.settled(), "the first screen").toEqual([]);
        /* each "nothing" below is checked against the same matcher that then sees three.js (by its code) and the mesh */
        if (s.name === "desktop") {
          /* down from the top: nothing while "Your audience" is active; three.js and the mesh with "The second they scroll" */
          await go(page, 0);
          await page.waitForTimeout(1500);
          expect(await heavy.settled(), "chapter 0 active").toEqual([]);
          await go(page, 1);
          await expect.poll(() => heavy.both(), { message: "three.js and the mesh load with chapter 1" }).toBe(true);
          /* in from the end: nothing while 5 or 4 is active, everything with 3 */
          const back = await context.newPage();
          const heavy2 = heavyLoads(back);
          await ready(back);
          await back.waitForLoadState("networkidle");
          for (const i of [5, 4]) {
            await go(back, i);
            await back.waitForTimeout(1500);
            expect(await heavy2.settled(), `chapter ${i} active`).toEqual([]);
          }
          await go(back, 3);
          await expect.poll(() => heavy2.both(), { message: "three.js and the mesh load with chapter 3" }).toBe(true);
          console.log(`desktop, the brain's weight: ${(await heavy.settled()).join(", ")} | from the end: ${(await heavy2.settled()).join(", ")}`);
        } else {
          /* stacked: scroll down half a screen at a time until the brain's weight is asked for; it is then within a screen */
          let at: number | null = null;
          for (let y = 0; y < 30 && at === null; y++) {
            await page.evaluate(() => scrollBy({ top: innerHeight / 2, behavior: "instant" }));
            await page.waitForTimeout(250);
            if ((await heavy.settled()).length) at = await page.evaluate(() => document.querySelector(".br")!.getBoundingClientRect().top / innerHeight);
          }
          expect(at).not.toBeNull();
          expect(at!).toBeLessThanOrEqual(2.05);
          await expect.poll(() => heavy.both(), { message: "three.js and the mesh both load" }).toBe(true);
          console.log(`phone, the brain's weight (${at!.toFixed(2)} screens away): ${(await heavy.settled()).join(", ")}`);
        }
      });

      test("out of view the panels wait: the chat at its seed, the row still, nothing playing", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        const c = await chatOf(page);
        const x0 = await driftOf(page);
        await page.waitForTimeout(1500);
        expect(c.u1).toBe(false);
        expect(c.typed).toBe("");
        expect(await driftOf(page)).toBe(x0);
        expect(await playing(page)).toEqual([]);
      });

      test("the brain plays while shown, draws in 3D under a sheet that lets the page scroll, and keeps its caption", async ({ page }) => {
        const errors = await ready(page);
        await page.waitForLoadState("networkidle");
        await toPanel(page, s, 2, ".br");
        await expect(page.locator(".br-gl.gl")).toBeAttached({ timeout: 25000 });
        const b1 = await brainOf(page);
        await page.waitForTimeout(1600);
        const b2 = await brainOf(page);
        expect(b2.t, "its clock moves").not.toBe(b1.t);
        expect(b2).toMatchObject({ clip: true, gl: true, canvas: true });
        const caption = (await page.locator(".br-note").textContent()) ?? "";
        expect(caption.startsWith(WORDS.platform.chapters[2].caption)).toBe(true);
        expect(caption).toMatch(/dgallichan, CC BY 4\.0/);
        const top = await page.evaluate(() => {
          const r = document.querySelector(".br-gl")!.getBoundingClientRect();
          return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.className;
        });
        expect(top, "the sheet over the 3D brain takes the pointer").toBe("br-shield");
        expect(errors).toEqual([]);
      });

      test("what's blowing up: the proven videos drift, each with ▲ N×", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        await toPanel(page, s, 3, ".dv");
        await page.waitForTimeout(400);
        const d0 = [await driftOf(page, 0), await driftOf(page, 1)];
        await page.waitForTimeout(1500);
        const d1 = [await driftOf(page, 0), await driftOf(page, 1)];
        expect(d1[0]!, "the first row drifts left").toBeLessThan(d0[0]!);
        if (s.name === "desktop") expect(d1[1]!, "the second row drifts right").toBeGreaterThan(d0[1]!);
        const cards = await page.evaluate(() => [...document.querySelectorAll(".dv-tr:not(.dv-back) .dv-c")].map((c) => c.querySelector("b")!.textContent!.trim()));
        expect(cards).toHaveLength(16);
        for (const c of cards) expect(c).toMatch(/^▲ \d+×$/);
      });

      test("make it yours: the chat types the remix ask and plays the exchange", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        if (s.name === "desktop") {
          await go(page, 4);
          await page.waitForTimeout(1300);
          expect((await chatOf(page)).typed).toMatch(/^Remix.{3,}/);
          return;
        }
        await into(page, ".ch");
        await page.waitForTimeout(1300);
        expect((await chatOf(page)).typed).toMatch(/^Remix this for me/);
        await page.waitForTimeout(9700);
        const c2 = await chatOf(page);
        expect(c2).toMatchObject({ m1: true, m2: true, beats: "The receipt,The $40 rule,One shop,Five dinners", lines: 5 });
        expect(c2.sims).toMatch(/Simulate the opening/);
        await page.waitForTimeout(5400);
        expect(await chatOf(page)).toMatchObject({ u3: true, m3: true, hooks: "64,52,41,38,33" });
      });

      test("the strategist: the question at the top, the answer fills the frame, then the curve and the fix to /start", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        await toPanel(page, s, 5, ".sg");
        await page.waitForTimeout(700);
        const early = await strategistOf(page);
        await page.waitForTimeout(3300);
        const late = await strategistOf(page);
        expect(early.q).toBe("Why did they scroll at 0:03?");
        expect(early.top).toBeLessThan(120);
        expect(early.fill, "the thread fill at 0.7 s").toBeGreaterThanOrEqual(0.6);
        expect(late.fill).toBeGreaterThanOrEqual(0.8);
        expect(late).toMatchObject({ curve: true, fix: true, h: s.name === "desktop" ? 640 : 500, link: ["Simulate the new opening", "/start"] });
        expect(late.p1).toMatch(/four groups/);
        expect(late.p1).toMatch(/\.$/);
        expect(late.p2).toMatch(/\.$/);
      });

      test("every picture in panels 3–6 loads, and no panel names a cost per action", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        const imgs = await page.evaluate(async () => {
          const all = [...document.querySelectorAll<HTMLImageElement>(".pn-brain img, .pn-disc img, .pn-chat img, .pn-ask img")];
          for (const i of all) {
            i.loading = "eager";
            if (!i.complete) await new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 4000); });
          }
          return { n: all.length, bad: all.filter((i) => !(i.naturalWidth > 0)).map((i) => i.getAttribute("src")) };
        });
        expect(imgs.n).toBeGreaterThan(20);
        expect(imgs.bad).toEqual([]);
        expect(await page.locator("#platform").textContent()).not.toMatch(/\b\d+ credits? each|· \d+ credits?\b/i);
      });
    });
  }

  test.describe("WebGL off", () => {
    atSize(SIZES[1]);
    test("the still brain stays (rest + lit), no canvas, and nothing 3D is fetched", async ({ page }) => {
      await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
      const heavy = heavyLoads(page);
      const errors = await ready(page);
      await page.waitForLoadState("networkidle");
      await go(page, 2);
      await page.waitForTimeout(2500);
      const st = await page.evaluate(() => ({
        gl: document.querySelector(".br-gl")!.classList.contains("gl"),
        canvas: !!document.querySelector(".br-gl canvas"),
        still: getComputedStyle(document.querySelector(".br-fb")!).opacity,
        pictures: [...document.querySelectorAll<HTMLImageElement>(".br-fb img")].map((i) => i.naturalWidth > 0),
      }));
      expect(st).toEqual({ gl: false, canvas: false, still: "1", pictures: [true, true] });
      expect(await heavy.settled()).toEqual([]);
      expect(errors).toEqual([]);
    });
  });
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
    test("hidden at the top, shown over the platform (never over the window), hidden over the price card", async ({ page }) => {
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
          const b = document.querySelector("[data-film-window]")!.getBoundingClientRect();
          return { out: !f.hasAttribute("inert"), over: a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top };
        });
        if (r.out) expect(r.over, `at ${y}`).toBe(false);
      }
      await expect.poll(() => shown(page)).toBe(true);
      await expect(float).toBeInViewport();
      await expect(float).toHaveAttribute("href", "/start");
      await expect(float).toHaveText(WORDS.action.start);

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
    await expect(page.getByText("Simulate the new opening")).toHaveCount(1);
  });

  for (const s of SIZES) {
    test.describe(s.name, () => {
      test.use({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, contextOptions: { reducedMotion: "reduce" } });

      test("the hero shows the result at rest at once, without the clip, and nothing in it moves; the window stands flat", async ({ page }) => {
        const errors = await ready(page);
        const frame = () =>
          page.evaluate(() => {
            const st = document.querySelector<HTMLElement>("[data-film-window]")!;
            const B = st.querySelector<HTMLElement>(".fx-b")!;
            return {
              fx: st.dataset.fx,
              n: st.querySelector("[data-film-count]")!.textContent,
              words: B.querySelector(".vf-w")!.textContent,
              land: B.classList.contains("vf-land"),
              st: B.dataset.st,
              rest: [...B.querySelectorAll<HTMLElement>(".vf-r")].every((n) => Number(n.style.opacity) === 1),
              clip: !!B.querySelector("video"),
              tab: [...B.querySelectorAll(".vf-tabs span")].findIndex((n) => n.classList.contains("on")),
              html: st.innerHTML,
            };
          });
        const a = await frame();
        await page.waitForTimeout(1300);
        const b = await frame();
        expect(a).toMatchObject({ fx: "c", n: "460", land: true, st: "on", rest: true, clip: false, tab: 2 });
        expect(a.words).toMatch(/watched to the end/);
        expect(b.html, "nothing moves").toBe(a.html);
        expect(await tiltOf(page)).toBe(0);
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

      test("the platform: every panel holds its last frame, the 3D brain drawn and warm, nothing plays, no clip", async ({ page }) => {
        await ready(page);
        await page.waitForLoadState("networkidle");
        await toPanel(page, s, 0, ".vw");
        await page.waitForTimeout(300);
        const a1 = await audienceOf(page);
        await page.waitForTimeout(4700);
        expect([a1.name, (await audienceOf(page)).name]).toEqual(["Fast scrollers", "Fast scrollers"]);
        expect(await playing(page)).toEqual([]);

        await toPanel(page, s, 1, ".dp");
        await page.waitForTimeout(1500);
        const d = await dropOf(page);
        expect(d).toMatchObject({ n: "460", clip: false });
        expect(d.ns).toMatch(/watched to the end/);

        await toPanel(page, s, 2, ".br");
        await expect(page.locator(".br-gl.gl")).toBeAttached({ timeout: 25000 });
        const b1 = await brainOf(page);
        await page.waitForTimeout(1500);
        const b2 = await brainOf(page);
        expect(b1).toMatchObject({ t: "0:07", rows: "above rest,above rest,above rest,below rest", gl: true });
        expect(b1.read).toMatch(/highest/);
        expect(b2).toMatchObject({ t: "0:07", clip: false });
        const px = await brainPixels(page);
        expect(px.solid, "the 3D brain drawn").toBeGreaterThan(0.1);
        expect(px.warm, "and warm").toBeGreaterThan(0.05);
        expect(await playing(page)).toEqual([]);

        const c1 = await chatOf(page);
        const sg = await strategistOf(page);
        const x1 = await driftOf(page);
        await page.waitForTimeout(1500);
        expect(c1).toMatchObject({ m3: true, hooks: "64,52,41,38,33" });
        expect(await chatOf(page)).toEqual(c1);
        expect(sg).toMatchObject({ fix: true, curve: true });
        expect(sg.p1).toMatch(/four groups/);
        expect(sg.p2).toMatch(/\.$/);
        expect([x1, await driftOf(page)]).toEqual([0, 0]);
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
