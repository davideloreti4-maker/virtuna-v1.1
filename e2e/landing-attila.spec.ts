import { expect, test, type Page, type Request } from "@playwright/test";

import { BEAT, CURVE, FILM, NAMED_END, shareWord, tcode } from "../src/components/marketing/attila/hero/film-script";
import { priceWords } from "../src/components/marketing/attila/price-words";
import { WORDS } from "../src/components/marketing/attila/words";
import { handleOf } from "../src/components/marketing/attila/ledger-data";
import { COVERS } from "../src/components/marketing/attila/cover-row-data";
import { REMIXERS } from "../src/components/marketing/attila/remixers-data";
import { count, DATASET_TICK_MS, datasetAt, SCALE, short } from "../src/components/marketing/attila/scale";
import { FUNNEL_COOKIE } from "../src/lib/funnel-next/switch";
import { FUNNEL_WORDS } from "../src/lib/funnel-next/words";

/*
 * The Attila landing at / (new look), in a real browser. Run it against a production build, its server on the funnel's
 * preview switch (below):
 *   NEXT_PUBLIC_NEW_LOOK=true pnpm build && FUNNEL_V2=preview pnpm exec next start -H 127.0.0.1 -p 3047
 *   E2E_BASE_URL=http://localhost:3047 npx playwright test --config=e2e/playwright.config.ts --project=landing
 *
 * Areas: the first screen, the hero film, the page without JavaScript, the band, the pause, the price, the platform,
 * the panels, the floating button, reduced motion, the doors (/go, /trial), speed. The checks are the prototype's
 * (vf-check.cjs, lp-check.cjs) as the build tasks ported them to this page, plus the plans' own. Full Chromium, not the
 * headless shell.
 *
 * THE FUNNEL. Production runs it on (FUNNEL_V2=on since #699): the hero's and the close's action is the funnel's @ field
 * (handle-field.tsx: the field, its button, Sign in under them), and every other start button leads to it. Off is the
 * kill switch, and the page is the plain buttons to /start. The browser decides by the `funnel_v2` cookie, which the
 * proxy sets (`on`), clears (`off`) or keeps (`preview`) per FUNNEL_V2, read when the server runs, not at build. With
 * the server on `preview` this suite draws both pages from one server: a context with the cookie gets the page production
 * ships, as everyone does under `on`; one without gets the kill switch's. The checks the field changes (the first
 * screen, the height, the floating button, speed) run both ways (`FUNNELS`); a funnel-on check fails, saying so, on a
 * server whose switch is off, and a funnel-off one on a server whose switch is on.
 */
test.use({ channel: "chromium", colorScheme: "light" });

const FUNNELS = [
  { on: true, name: "funnel on" },
  { on: false, name: "funnel off" },
] as const;
type Funnel = (typeof FUNNELS)[number];
/** Every test in the describe that calls this opens the page with the funnel on (`f.on`) or off. */
const withFunnel = (f: Funnel) =>
  test.beforeEach(async ({ context, baseURL }) => {
    if (f.on) await context.addCookies([{ name: FUNNEL_COOKIE, value: "1", url: baseURL! }]);
  });
/** The page drew the funnel's way: the hero's @ field once the page runs (on), today's button (off). */
async function expectFunnel(page: Page, f: Funnel) {
  await expect(
    page.locator('form[data-handle-field="hero"]'),
    f.on ? "the hero's @ field: run the server with FUNNEL_V2=preview (or on)" : "the hero's plain button: run the server with FUNNEL_V2=preview (or off)",
  ).toHaveCount(f.on ? 1 : 0);
}
/** The hero's action: the field's button (on) or the link (off); both carry `data-start-main`. */
const HERO_GO = 'section[aria-labelledby="attila-hero"] [data-start-main]';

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
 * Requests that failed or answered 400+. Three cancellations by the browser are not failures, and are the only exceptions:
 * - Chromium cancels the example clip once it has its metadata (preload="metadata"): net::ERR_ABORTED on creator.mp4.
 * - A strip, remixers or mock clip (/landing/fv<n>.mp4, /landing/remix/*.mp4, /landing/mock/*.mp4) is fetched in ranges; the browser cancels a range when the clip
 *   pauses off screen or has what it needs: net::ERR_ABORTED on it. A missing clip still fails (a 404 is in `bad`).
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
        if (/^\/landing\/(fv\d|remix\/[a-z]+-[or]|mock\/(r\d-[gt]|f\d))\.mp4$/.test(new URL(r.url()).pathname)) continue;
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

/* ── the film's clock ──
   The film is one screen, the app's result page for the example account, and its loop is what that page does when its
   video plays (film-script.ts): rest, the video plays, the end, then round again. The panel stays on Audience, the
   switch's first tab (the app's switch is Audience · Engagement; there is no Brain tab). The film shows from 960 px
   (under it the hero's window is the test story).
   BEATS are moments on that clock, in seconds. */

const P0 = BEAT.rest;
const BEATS = { rest: 0.6, playing: P0 + 2.6, groups: P0 + 3.6, end: FILM.total - 0.5 } as const;
/** The loop's length, and the window's page inside the stage (its one layout, the app's wide window). */
const LOOP = FILM.total;
const LAY = ".hf-main.hf-d";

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
 * What the film shows at one moment, read off the window's page: the beat, the count and its words, the
 * playhead's readout, the switch and its open tab, the ring and its rows, and whether everything that shows lies
 * inside the window (nothing cut by its edge).
 */
const beatOf = (page: Page) =>
  page.evaluate(() => {
    const st = document.querySelector<HTMLElement>("[data-film-window]")!;
    const B = st.querySelector<HTMLElement>(".hf-main")!;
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


/* ══ the first screen, and the page around the film ══ */

test.describe("first screen", () => {
  for (const f of FUNNELS)
  for (const s of SIZES) {
    test.describe(`${f.name}, ${s.name}`, () => {
      test.use({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, colorScheme: "light" });
      withFunnel(f);

      test("no sideways scroll and no page errors", async ({ page }) => {
        const failed = failures(page);
        const errors = await open(page);
        await expectFunnel(page, f);
        await page.mouse.wheel(0, 20000); await page.waitForTimeout(500);
        expect(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([s.width, s.width]);
        expect(errors).toEqual([]);
        expect(await failed(), "no failed requests").toEqual([]);
      });

      test("the first screen: headline, button, and the top of the window", async ({ page }) => {
        await open(page);
        await expectFunnel(page, f);
        await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
        /* the hero's action on the first screen (a phone's in-app browser too; else the floating bar stands in); with the
           funnel on the whole field: the @ field, its button and Sign in under them */
        await expect(page.locator(HERO_GO)).toBeInViewport();
        if (f.on) await expect(page.locator('form[data-handle-field="hero"]')).toBeInViewport({ ratio: 1 });
        /* desktop: the first screen is the hero's words, its action and the strip of real posts under it (VolumeReel's
           first screen has no window either); the window is the next section's (owner 2026-12-08: the simulation in a
           section of its own), within 1.6 screens (1.5 until 2026-12-11, when the owner asked for text under each
           section's headline: its line moves the window down ~50 px, to ~1.5) */
        if (s.name === "desktop") {
          await expect(page.locator("[data-formats]")).toBeInViewport();
          const top = await page.locator("[data-film-window]").evaluate((el) => el.getBoundingClientRect().top / innerHeight);
          expect(top).toBeLessThan(1.6);
        }
        /* line counts: a layout that fails by wrapping is invisible to every other check here. Desktop: the headline in
           3 lines at most (two columns since 2026-12-11, the loop at its right; it stood in 2 across the page before).
           Phone: the strip's heading in at most 2 lines. Height against the element's own line height. */
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const lines = await page.evaluate((sel) => {
          const el = document.querySelector(sel)!;
          return { height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) };
        }, s.name === "desktop" ? "#attila-hero" : "[data-formats] p");
        expect(lines.height).toBeLessThanOrEqual((s.name === "desktop" ? 3 : 2) * lines.line + 1);
      });

      test(
        f.on
          ? "every main button leads to the hero's @ field: the hero's and the close's are fields, the offer's brings the hero's into view"
          : "every main button opens /start: the hero's, the offer's with its plan, the close's",
        async ({ page }) => {
          await open(page);
          await expectFunnel(page, f);
          /* in page order: the hero's (the one action in the hero), each plan card's (its own plan), the close's (the
             action alone). Sections 1 and 2 carry none (owner 2026-12-08). Off: links to /start. On: the hero's and the
             close's are the funnel's fields (their submit buttons), and the plan cards' are links to the hero's. */
          const main = await page
            .locator("[data-start-main]")
            .evaluateAll((els) => els.map((el) => (el instanceof HTMLButtonElement ? `${el.closest("form")!.getAttribute("data-handle-field")} field` : el.getAttribute("href"))));
          expect(main).toEqual(
            f.on
              ? ["hero field", "#start", "#start", "#start", "close field"]
              : ["/start", "/start?plan=starter", "/start?plan=pro", "/start?plan=studio", "/start"],
          );
          await expect(page.locator("form[data-handle-start]")).toHaveCount(0);
          if (!f.on) return;
          /* a plan card's button: the hero's field comes into view with the cursor in it */
          await page.locator('[data-plan-card="pro"] [data-start-main]').click();
          await expect(page.locator("#start input")).toBeFocused();
          await expect(page.locator("#start")).toBeInViewport({ ratio: 1 });
        },
      );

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
        /* no action in the header (owner 2026-12-08: "remove the try attila button from top nav") */
        await expect(header.locator('a[href^="/start"]')).toHaveCount(0);

        /* the headline as a reader hears it: the dataset's count, what it is, the goal */
        await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(`${count(SCALE.dataset)} ${WORDS.hero.title} ${WORDS.hero.titleEnd}`);
        /* the pill over the headline, back (owner 2026-12-08): the twist, one tap to the window's caption */
        const pill = page.locator('section[aria-labelledby="attila-hero"] a[href="#clone"]');
        await expect(pill).toBeVisible();
        /* "to your video" shows from 480 px: a phone's pill says the first half */
        await expect(pill).toHaveAccessibleName(s.name === "phone" ? WORDS.hero.pill.lead : `${WORDS.hero.pill.lead} ${WORDS.hero.pill.tail}`);
        /* the line (2026-12-09 review): what the test gives back, the words the pair under the button shows */
        const sub = page.locator('section[aria-labelledby="attila-hero"] > p').first();
        await expect(sub).toHaveText(WORDS.hero.sub);
        /* the strip of real posts under the button: the library's counted views over it, the six posts (each its views and
           its creator's @, read from the post's link), and nothing under it (owner 2026-12-08) */
        const strip = page.locator("[data-formats]");
        await expect(strip.locator("p").first()).toHaveText(`${short(SCALE.views)} ${WORDS.formats.title}`);
        await expect(strip.getByRole("link")).toHaveCount(COVERS.length);
        for (const [i, c] of COVERS.entries()) {
          await expect(strip.getByRole("link").nth(i)).toHaveAttribute("href", c.url);
          await expect(strip.getByRole("link").nth(i)).toContainText(handleOf(c));
        }
        await expect(strip.locator("p")).toHaveCount(1);
        /* the hero's action. Off: one plain link to /start, the tour beside it from 960 px. On: the funnel's field (the
           @ field and its button "Try for $1", no Sign in under them: owner 2026-12-08), the tour under it from 960 px */
        await expectFunnel(page, f);
        const heroSection = page.locator('section[aria-labelledby="attila-hero"]');
        if (f.on) {
          const field = heroSection.locator('form[data-handle-field="hero"]');
          await expect(field.getByRole("textbox", { name: FUNNEL_WORDS.field.label })).toBeVisible();
          await expect(field.getByRole("button", { name: FUNNEL_WORDS.field.go(priceWords().trialPrice), exact: true })).toBeVisible();
          await expect(field.getByRole("link")).toHaveCount(0);
        } else {
          await expect(heroSection.locator("form")).toHaveCount(0);
          await expect(heroSection.getByRole("link", { name: priceWords().headerAction, exact: true })).toHaveAttribute("href", "/start");
        }
        // (the tour stands beside or under the action from 960 px; a phone's hero has the action alone)
        await expect(heroSection.getByRole("link", { name: WORDS.hero.demo, exact: true, includeHidden: true })).toHaveAttribute("href", "#steal");
        /* no terms line under it (owner 2026-12-07): the checkout states the price before anyone pays */
        await expect(heroSection.getByText(/free setup|before you pay|no card/i)).toHaveCount(0);
        const centred = await page.evaluate((on) => {
          /* how far the span of these boxes sits from the page's middle */
          const mid = (els: Element[]) => {
            const rs = els.map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0);
            const left = Math.min(...rs.map((r) => r.left));
            const right = Math.max(...rs.map((r) => r.right));
            return Math.abs((left + right) / 2 - innerWidth / 2);
          };
          const go = document.querySelector('section[aria-labelledby="attila-hero"] [data-start-main]')!;
          /* the action's row. Off: on a phone the button alone, from 960 px the button and the tour as one centred pair.
             On: the @ field and its button (stacked on a phone, one row from 960 px) */
          const row = on ? [go.closest("form")!.querySelector("input")!.parentElement!, go] : [...go.parentElement!.querySelectorAll(":scope > a")];
          return Math.max(mid([document.querySelector("h1")!]), mid(row));
        }, f.on);
        expect(centred).toBeLessThan(2);

        /* the simulation's own section: its headline in two tones (the caption its grey half, as every section's), the
           window, no "Example account" under it (owner 2026-12-08: removed), no button */
        const sim = page.locator("#clone");
        await expect(sim.getByRole("heading", { level: 2 })).toHaveText(`${WORDS.hero.clone.title} ${WORDS.hero.clone.titleEnd}`);
        await expect(page.locator("main").getByText(/example account/i)).toHaveCount(0);
        /* no button and no list of its own: what the window holds is the app's (its chat has lists) */
        expect(await sim.evaluate((el) => [...el.querySelectorAll("a, ul, [data-band]")].filter((n) => !n.closest("[data-story-window], [data-film-window]")).length)).toBe(0);
        await expect(page.locator("#why")).toHaveCount(0);

        const close = page.locator('section[aria-labelledby="attila-close"]');
        await expect(close.getByRole("heading", { level: 2 })).toHaveText(`${WORDS.close.title} ${WORDS.close.titleEnd(priceWords().trialPrice).join(" ")}`);
        /* off: the button alone, no field; on: the funnel's field. No terms line under either (owner 2026-12-08) */
        if (f.on) {
          const field = close.locator('form[data-handle-field="close"]');
          await expect(field.getByRole("button", { name: FUNNEL_WORDS.field.go(priceWords().trialPrice), exact: true })).toBeVisible();
          await expect(close.getByRole("link")).toHaveCount(0);
          /* the field's status line is there, empty, until a submit needs it */
          await expect(close.locator("p:not(:empty)")).toHaveCount(0);
        } else {
          await expect(close.locator("form")).toHaveCount(0);
          await expect(close.getByRole("link")).toHaveText([priceWords().headerAction]);
          await expect(close.locator("p")).toHaveCount(0);
        }
        const foot = page.getByRole("contentinfo");
        /* the footer: the header's anchors, Sign in, the © line */
        const footLinks = foot.getByRole("navigation", { name: WORDS.footer.navLabel }).getByRole("link");
        await expect(footLinks).toHaveText([...WORDS.footer.nav.map((a) => a.label), WORDS.header.signIn]);
        expect(await footLinks.evaluateAll((as) => as.slice(0, -1).map((a) => a.getAttribute("href")))).toEqual(WORDS.footer.nav.map((a) => a.href));
        await expect(foot.locator("small")).toHaveText(WORDS.footer.copyright);
        /* the questions: five, every one shut at rest */
        const opened = await page.locator("#questions details").evaluateAll((ds) => ds.map((d) => (d as HTMLDetailsElement).open));
        expect(opened).toEqual(Array(5).fill(false));

        const order = await page.evaluate(() =>
          /* each feature beside its proof, the questions after the offer (owner 2026-12-08); no results pair, no founder (owner 2026-12-09) */
          ["h1", "#clone", "#viewers", "#steal", "#remixers", "#price", "#questions", 'section[aria-labelledby="attila-close"]', "footer"].map(
            (sel) => document.querySelector(sel)!.getBoundingClientRect().top,
          ),
        );
        expect(order).toEqual([...order].sort((a, b) => a - b));
        /* gone: the method section, the results pair and the founder, and the small label over each section's title */
        await expect(page.locator("#method")).toHaveCount(0);
        await expect(page.locator("#results")).toHaveCount(0);
        await expect(page.locator("#founder")).toHaveCount(0);
        const labels = ["The platform", "The library", "How it works", "Pricing"];
        expect(await page.locator("main p").evaluateAll((ps, ls) => ps.filter((p) => ls.includes(p.textContent?.trim() ?? "")).length, labels)).toBe(0);
        expect(await page.evaluate(() => /Maven/.test(document.body.innerText))).toBe(false);
      });

      test("the dot texture: paper and every ink band on one 24 px grid", async ({ page }) => {
        await ready(page);
        await expectFunnel(page, f);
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
        expect(grid.ink.length).toBeGreaterThanOrEqual(3); // the window's ink half, the close, the footer (the results band is off the page, owner 2026-12-09)
        for (const b of grid.ink) expect(b).toEqual({ dots: true, x: expect.any(Number), y: expect.any(Number) });
        expect(Math.max(...grid.ink.flatMap((b) => [b.x, b.y]))).toBeLessThan(0.6);
      });
    });
  }
});

/* a short first screen (owner 2026-12-07, Task 9: VolumeReel's air): the whole button on screen at 390 × 664 and at
   360 × 640, and at 390 × 664 the simulation's section (#clone), with the window, starts below the fold. Read from the boxes:
   toBeInViewport() passes on 1 px. With the funnel on the button is the field's, under the @ field. */
test.describe("short first screen", () => {
  for (const f of FUNNELS)
  for (const s of [
    { width: 390, height: 664, caption: true },
    { width: 360, height: 640, caption: false },
  ]) {
    test.describe(`${f.name}, ${s.width} × ${s.height}`, () => {
      test.use({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: 2 });
      withFunnel(f);
      test(s.caption ? "the whole button on screen, the caption under the fold" : "the whole button on screen", async ({ page }) => {
        await ready(page);
        await expectFunnel(page, f);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const m = await page.evaluate((sel) => {
          const btn = document.querySelector(sel)!.getBoundingClientRect();
          return { fold: innerHeight, top: btn.top, bottom: btn.bottom, caption: document.getElementById("clone")!.getBoundingClientRect().top };
        }, HERO_GO);
        expect(m.top, "the button's top on screen").toBeGreaterThanOrEqual(0);
        if (f.on) {
          /* the funnel's taller field (v2, which v3 overrides in production): with the hero's loop over it (owner
             2026-12-11) its own button may sit under the fold on a short screen; the @ field itself is on screen */
          const field = await page.locator('form[data-handle-field="hero"] input').boundingBox();
          expect(field!.y + field!.height, "the @ field on screen").toBeLessThanOrEqual(m.fold);
        } else {
          expect(m.bottom, "the button's bottom on screen").toBeLessThanOrEqual(m.fold);
        }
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

/* ══ the dataset's live figure: the bar over the header (the headline's until 2026-12-09) ══ */

test.describe("bar figure", () => {
  atSize(SIZES[0]);
  test("counts up to the dataset now, grows one video at a time (holds after the 90-day cap), in the headline's coral on the dark bar, on one line", async ({ page }) => {
    /* after hydration (the run starts there, not at `load`); then polls, never fixed waits */
    await ready(page);
    const fig = page.locator("[data-top-bar] b > span[aria-hidden]");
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
    /* owner 2026-12-09: the bar dark (the bands' ground); the red is the figure's alone, a coral gradient clipped to each digit */
    const paint = await page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>("[data-top-bar]")!;
      const d = bar.querySelector<HTMLElement>("b > span[aria-hidden] > span")!;
      const line = bar.querySelector("p")!;
      return {
        ground: getComputedStyle(bar).backgroundColor,
        digit: getComputedStyle(d).webkitTextFillColor,
        image: getComputedStyle(d).backgroundImage,
        /* a centred line overflows both ways, which scrollWidth does not see: its first and last items stay inside */
        fits: (() => {
          const l = line.getBoundingClientRect();
          return line.firstElementChild!.getBoundingClientRect().left >= l.left && line.lastElementChild!.getBoundingClientRect().right <= l.right;
        })(),
        height: bar.getBoundingClientRect().height,
      };
    });
    expect(paint.ground).toBe("rgb(10, 10, 10)");
    expect(paint.digit).toBe("rgba(0, 0, 0, 0)");
    expect(paint.image).toMatch(/^linear-gradient\(/);
    expect(paint.fits).toBe(true);
    expect(paint.height).toBe(36);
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
        /* every frame from the start of the page: what the window's page shows, and whether the film's engine runs yet */
        await page.addInitScript(() => {
          const w = window as unknown as { __film: { n: string | null; said: boolean; pic: number; fx?: string; run: boolean }[] };
          w.__film = [];
          const tick = () => {
            const st = document.querySelector<HTMLElement>("[data-film-window]");
            const B = st?.querySelector<HTMLElement>(".hf-main");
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
        const box = (await page.locator(`${LAY} .vf-tile`).boundingBox())!;
        /* the browser's own screencast: each frame as it is composited (a frame arrives whenever the screen changes) */
        const cdp = await page.context().newCDPSession(page);
        const shots: string[] = [];
        cdp.on("Page.screencastFrame", (f) => {
          shots.push(f.data);
          void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
        });
        await cdp.send("Page.startScreencast", { format: "jpeg", quality: 60, everyNthFrame: 1 });
        await page.waitForTimeout(LOOP * 1500);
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
        const at = BEATS;
        const frame = await flatOf(page);
        const r = {} as Record<string, Awaited<ReturnType<typeof beatOf>>>;
        for (const [k, t] of Object.entries(at)) {
          await to(t);
          r[k] = await beatOf(page);
          /* one window that never moves: flat, and in the same place at every beat */
          expect(await flatOf(page), `the window at "${k}"`).toEqual(frame);
          expect(r[k]!.cut, `nothing under the window's edge at "${k}"`).toBe(0);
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
        /* the control: there as Pause while it plays */
        expect(play.mark).toBe("pause");
        expect(groups.chip).toBe("55% · 0:07");
        /* the end: at rest again at once, exactly as it began */
        expect(end, "the end").toEqual({ ...rest, fx: "end", clip: false });

        /* the app's switch, Audience first, and it never changes tab */
        for (const [k, b] of Object.entries(r)) expect(b, `the switch at "${k}"`).toMatchObject({ tabs: "Audience/Engagement", tab: 0 });
        expect(rest, "Audience at rest").toMatchObject({ tab: 0, centre: "46 stayed", wedges: "wcwlccwlwc", heads: "Left/Stayed", ringIn: true, rowsIn: true });
        expect(rest.rows).toEqual([...Array(4).fill("Left by 0:03"), "Left by 0:07", "Left by 0:17", ...Array(4).fill("To the end")]);
        expect(rest.coral).toEqual(["Savers", "Fast scrollers", "Searchers", "From other niches"]);
        expect(play, "Audience while it plays").toMatchObject({ tab: 0, centre: "67 watching · 0:03", wedges: "wwwwwwwwww", heads: "Left/Watching" });
        expect(groups, "the four groups gone by 0:03").toMatchObject({ tab: 0, centre: "55 watching · 0:07", wedges: "wcwwccwwwc" });
        expect(groups.rows).toEqual([...Array(4).fill("Left by 0:03"), ...Array(6).fill("Watching")]);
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
        for (let t = 0.25; t < LOOP + 1; t += 0.25) {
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
        expect(r.total).toBe(LOOP);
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
        for (const t of Object.values(BEATS)) {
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
        const lay = st.locator(LAY);
        await expect(lay).toBeVisible();
        /* one layout: the film's phone screen is gone */
        await expect(st.locator(".hf-main")).toHaveCount(1);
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

/* ══ the pause (WCAG 2.2.2): keyboard only, hidden from the mouse ══ */

test.describe("pause", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      atSize(s);

      test("Tab reaches the hero's pause and shows it; Enter pauses the page, Enter again plays it; the mouse never sees one", async ({ page }) => {
        const errors = await ready(page);
        const clock = () => page.locator(WIN(s)).getAttribute("data-t");
        const root = page.locator('[data-landing="attila"]');
        /* the control stands with the window, in the simulation's own section (owner 2026-12-08) */
        const hero = page.locator("#clone");

        /* with the mouse only: over the window, a click on the paper, a scroll; no control on screen anywhere */
        expect((await pauseControls(page)).n, "the hero's: the one control pauses the whole page").toBe(1);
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
            return !!a?.closest("#clone") && a?.getAttribute("aria-label") === "Pause animation";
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

/* the pill over the headline (back, owner 2026-12-08): one line at a phone's common widths, room to spare in the gutters */
test.describe("pill", () => {
  for (const width of [360, 375, 390]) {
    test.describe(`${width} wide`, () => {
      test.use({ viewport: { width, height: 740 }, deviceScaleFactor: 2 });
      test("stands on one line, inside the page", async ({ page }) => {
        await open(page);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        const pill = page.locator('section[aria-labelledby="attila-hero"] a[href="#clone"]');
        const box = (await pill.boundingBox())!;
        /* one line: its height is its 24 px chips and 4 px padding */
        expect(box.height).toBeLessThanOrEqual(33);
        expect(box.x).toBeGreaterThanOrEqual(0);
        const room = await page.locator('section[aria-labelledby="attila-hero"]').evaluate((sec) => {
          const cs = getComputedStyle(sec);
          return sec.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        });
        /* room to spare for a fallback font or a phone's text scaling */
        expect(room - box.width).toBeGreaterThanOrEqual(8);
      });
    });
  }
});

/* ══ the offer (owner 2026-12-08): HeyGen's pill bar over Opus Clip's cards, each its own short $1 button ══ */

test.describe("offer", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      atSize(s);

      test("a card per plan, cheapest first: who it is for, its price, its own short $1 button, the terms under it, its list led by its usage", async ({ page }) => {
        const errors = await ready(page);
        const offer = page.locator("[data-offer-card]");
        await offer.scrollIntoViewIfNeeded();
        await expect(page.locator("#attila-price")).toHaveText(`${priceWords().offerTitle} ${priceWords().offerTitleEnd}`);
        const plans = priceWords().card.plans;
        const cards = offer.locator("[data-plan-card]");
        await expect(cards).toHaveCount(plans.length);
        for (const [i, p] of plans.entries()) {
          const c = cards.nth(i);
          await expect(c).toHaveAttribute("data-plan-card", p.id);
          await expect(c.getByRole("heading", { level: 3 })).toHaveText(p.name);
          await expect(c.locator("em")).toHaveCount(p.badge ? 1 : 0);
          await expect(c).toContainText(p.who);
          await expect(c).toContainText(`${p.price}${p.per}`);
          const go = c.getByRole("link", { name: `${p.action} ${p.sub}`, exact: true, includeHidden: true });
          await expect(go).toHaveAttribute("href", `/start?plan=${p.id}`);
          await expect(c.locator(":scope > p").last()).toHaveText(p.terms);
          await expect(c.locator("li")).toHaveText([`${p.usage.figure} ${p.usage.what}`, ...p.gets]);
        }
        await expect(offer.getByRole("radio")).toHaveCount(0);
        /* no test or credit amount anywhere on the page (owner 2026-12-08: the usage meter replaces them), no table */
        const text = await page.evaluate(() => document.body.innerText);
        expect(text).not.toMatch(/credits?\b|\d[\d,]* (video )?tests?\b|\d[\d,]* (of your )?videos tested|tested a (month|day)/i);
        await expect(page.locator("#price table, #price details")).toHaveCount(0);
        /* every card says who it is for and its terms on one line, and its button's words fit */
        const wrapped = await cards.evaluateAll((cs) =>
          cs.flatMap((c) =>
            [...c.querySelectorAll(":scope > p")]
              .filter((p) => !p.querySelector("b"))
              .filter((p) => p.getBoundingClientRect().height > parseFloat(getComputedStyle(p).lineHeight) + 1)
              .map((p) => p.textContent),
          ),
        );
        expect(wrapped).toEqual([]);
        const cut = await offer.locator("a, button").evaluateAll((as) => as.filter((a) => a.scrollWidth > a.clientWidth + 1).length);
        expect(cut).toBe(0);
        /* the three cards the same height (a phone's row, a desktop's three) */
        const heights = await cards.evaluateAll((cs) => cs.map((c) => Math.round(c.getBoundingClientRect().height)));
        expect(new Set(heights).size).toBe(1);
        const pills = offer.getByRole("group", { name: priceWords().card.pick });
        if (s.name === "phone") {
          /* the pills, the plan pricing marks (Pro) picked and its card centred, its neighbours' edges showing */
          await expect(pills.getByRole("button")).toHaveText(plans.map((p) => p.name));
          await expect(pills.getByRole("button", { pressed: true })).toHaveText("Pro");
          const row = await page.evaluate(() => {
            const t = document.querySelector("[data-offer-card] ul")!;
            const r = t.getBoundingClientRect();
            return [...t.children].map((c) => {
              const b = c.getBoundingClientRect();
              return { id: (c as HTMLElement).dataset.planCard, off: Math.round(b.left + b.width / 2 - (r.left + r.width / 2)), left: b.left, right: b.right };
            });
          });
          const pro = row.find((c) => c.id === "pro")!;
          expect(Math.abs(pro.off)).toBeLessThanOrEqual(1);
          expect(row.find((c) => c.id === "starter")!.right).toBeGreaterThan(8);
          expect(row.find((c) => c.id === "studio")!.left).toBeLessThan(s.width - 8);
          /* the headline, the pills and the whole Pro card fit one phone screen under the sticky header (764) */
          const h = await page.evaluate(() => {
            const a = document.querySelector("#attila-price")!.getBoundingClientRect();
            const b = document.querySelector('[data-plan-card="pro"]')!.getBoundingClientRect();
            return Math.round(b.bottom - a.top);
          });
          expect(h).toBeLessThanOrEqual(764 - 56);
        } else {
          /* from 1024 px the three cards stand side by side, the same top, and no pills */
          await expect(pills).toBeHidden();
          const tops = await cards.evaluateAll((cs) => cs.map((c) => Math.round(c.getBoundingClientRect().top)));
          expect(new Set(tops).size).toBe(1);
        }
        expect(errors).toEqual([]);
      });

      if (s.name === "phone")
        test("a pill glides its card to the centre, and a swipe moves the pills", async ({ page }) => {
          await ready(page);
          const offer = page.locator("[data-offer-card]");
          await offer.scrollIntoViewIfNeeded();
          const pills = offer.getByRole("group", { name: priceWords().card.pick });
          const centred = () =>
            page.evaluate(() => {
              const t = document.querySelector("[data-offer-card] ul")!;
              const mid = t.getBoundingClientRect().left + t.clientWidth / 2;
              const near = [...t.children].map((c) => {
                const b = c.getBoundingClientRect();
                return [(c as HTMLElement).dataset.planCard!, Math.abs(b.left + b.width / 2 - mid)] as const;
              });
              const [id, off] = near.sort((a, b) => a[1] - b[1])[0]!;
              /* a card counts once it is at rest in the middle, not while the row still glides past it */
              return off < 2 ? id : "moving";
            });
          for (const [name, id] of [["Creator", "starter"], ["Studio", "studio"], ["Pro", "pro"]] as const) {
            await pills.getByRole("button", { name, exact: true }).click();
            await expect(pills.getByRole("button", { pressed: true })).toHaveText(name);
            await expect.poll(centred).toBe(id);
          }
          /* a swipe: the row scrolled by a finger, one card's width to the left, snaps to Creator, and the pills follow */
          await page.evaluate(() => {
            const t = document.querySelector("[data-offer-card] ul")!;
            t.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
            t.scrollBy({ left: -t.clientWidth / 2 });
          });
          await expect.poll(centred).toBe("starter");
          await expect(pills.getByRole("button", { pressed: true })).toHaveText("Creator");
        });
    });
  }
});

/* ══ the app windows under the hero (sections 1 and 2): drawn in the browser when near, played in view ══ */

const windowOf = (page: Page, name: "steal" | "viewers") => page.locator(`[data-app-window="${name}"]`);
const toWindow = (page: Page, name: "steal" | "viewers") =>
  page.evaluate((n) => {
    const r = document.querySelector(`[data-app-window="${n}"]`)!.getBoundingClientRect();
    scrollBy({ top: r.top - 120, behavior: "instant" });
  }, name);

test.describe("app windows", () => {
  for (const s of SIZES) {
    test.describe(s.name, () => {
      atSize(s);

      test("the server draws them empty; a screen before they come into view the app's screens come in", async ({ page }) => {
        const errors = await ready(page);
        for (const n of ["steal", "viewers"] as const) {
          await expect(windowOf(page, n)).toHaveAttribute("role", "img");
          expect(await windowOf(page, n).evaluate((w) => w.children.length), `${n} at first paint`).toBe(0);
        }
        await toWindow(page, "steal");
        await expect(windowOf(page, "steal").locator('[data-sx="disc"]')).toBeAttached();
        await toWindow(page, "viewers");
        await expect(windowOf(page, "viewers").locator(".ax-aud")).toBeAttached();
        expect(errors).toEqual([]);
      });

      test("section 1 plays Discover → the video → Remix → the chat, and the hook's test lands on 64 would stop to watch", async ({ page }) => {
        const errors = await ready(page);
        await toWindow(page, "steal");
        const win = windowOf(page, "steal");
        await expect(win.locator('[data-sx="sheet"]')).toHaveCSS("transform", /matrix\(1, 0, 0, 1, 0, 0\)/, { timeout: 8000 });
        const slot = win.locator('[data-sx="card"] .ax-slot');
        await expect(slot).toHaveAttribute("data-g", "done", { timeout: 14000 });
        await expect(slot).toContainText("64");
        await expect(slot).toContainText("would stop to watch");
        /* off screen it stops */
        await scrollTop(page, 0);
        const t = await win.locator('[data-sx="all"]').evaluate((n) => (n as HTMLElement).style.cssText);
        await page.waitForTimeout(1500);
        expect(await win.locator('[data-sx="all"]').evaluate((n) => (n as HTMLElement).style.cssText)).toBe(t);
        expect(errors).toEqual([]);
      });

      test("section 2: the ring of 1,000, then the page scrolls to Who they are and back; no group's sheet", async ({ page }) => {
        const errors = await ready(page);
        await toWindow(page, "viewers");
        const aud = windowOf(page, "viewers").locator(".ax-aud");
        await expect(aud.locator(".ax-rc")).toHaveText("1,000viewers");
        await expect(aud.locator(".ax-sheet, .ax-scrim")).toHaveCount(0);
        const pg = aud.locator(".ax-pg");
        await expect.poll(() => pg.evaluate((n) => (n as HTMLElement).style.transform), { timeout: 6000 }).toMatch(/^translateY\(-/);
        await expect.poll(() => pg.evaluate((n) => (n as HTMLElement).style.transform), { timeout: 8000 }).toBe("");
        await expect(aud.locator(".ax-all")).toHaveText("All 10");
        expect(errors).toEqual([]);
      });
    });
  }

  for (const f of FUNNELS)
  test.describe(`${f.name}, phone: one screen each, and the height`, () => {
    atSize(SIZES[0]);
    withFunnel(f);

    // 7,000 at 393: the owner's budget (VolumeReel's 8.3 screens), back in reach since the offer became one card at a
    // time under its pills (owner 2026-12-08, HeyGen's: 7,245 → 6,855 with the funnel on), with every proof section
    // drawn (mock proof: a local build, and production while LANDING_MOCK_PROOF is not off). The funnel's field is the
    // taller one, so funnel on is the page production ships and the one that must fit.
    test("each window with its headline fits one in-app screen; the whole page stays within 7,000 px at 393", async ({ page }) => {
      await ready(page);
      await expectFunnel(page, f);
      await page.waitForLoadState("networkidle");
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
        fits: ["steal", "viewers"].map((n) => {
          const h = document.querySelector(`#attila-${n}`)!.getBoundingClientRect();
          const w = document.querySelector(`[data-app-window="${n}"]`)!.getBoundingClientRect();
          return Math.round(w.bottom - h.top);
        }),
      }));
      console.log(`phone, ${f.name}: the page ${m.page} px; window + headline ${m.fits.join(", ")} px`);
      expect(m.page).toBeLessThanOrEqual(7000);
      for (const f of m.fits) expect(f).toBeLessThanOrEqual(764 - 56);
    });
  });
});

/* ══ the proof (proof-data.ts; mock entries on a preview build, none in production) ══ */

test.describe("proof", () => {
  test.describe("phone", () => {
    atSize(SIZES[0]);

    test("no review pill; the strip of real posts stands under the hero's button in the first screen", async ({ page }) => {
      await ready(page);
      /* the review pill is off the page for now (owner 2026-12-08) */
      await expect(page.locator("[data-trust]")).toHaveCount(0);
      /* under the button, in the first screen: the strip of real posts, moving on its own, stills lazy */
      const strip = page.locator("[data-formats]");
      await expect(strip.locator("p").first()).toBeInViewport();
      expect(await strip.locator("img").evaluateAll((is) => is.every((i) => i.getAttribute("loading") === "lazy" && i.getAttribute("fetchpriority") === "low"))).toBe(true);
      const row = strip.locator("ul");
      const at = () => row.evaluate((r) => r.getBoundingClientRect().left);
      const x0 = await at();
      await page.waitForTimeout(1200);
      expect(await at(), "the strip moves by itself").toBeLessThan(x0 - 10);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(393);
    });

    test("the strip's clips: none before the page has loaded, then the ones on screen play muted, in place", async ({ page }) => {
      const errors = await ready(page);
      await page.waitForLoadState("load");
      const strip = page.locator("[data-formats]");
      await strip.scrollIntoViewIfNeeded();
      /* a clip on screen gets its source and plays (WebKit plays muted inline video without a tap) */
      await expect
        .poll(() => strip.locator("video").evaluateAll((vs) => vs.filter((v) => (v as HTMLVideoElement).getAttribute("src") && !(v as HTMLVideoElement).paused).length), { timeout: 15_000 })
        .toBeGreaterThan(0);
      const playing = await strip.locator("video").evaluateAll((vs) =>
        vs.filter((v) => !(v as HTMLVideoElement).paused).map((v) => ({ muted: (v as HTMLVideoElement).muted, inline: v.hasAttribute("playsinline") })),
      );
      for (const v of playing) expect(v).toEqual({ muted: true, inline: true });
      expect(errors).toEqual([]);
    });

    test("the remixers: a tab per creator in one row you swipe; the picked one's viral post and remix play side by side, the others fetch nothing", async ({ page }) => {
      const errors = await ready(page);
      await page.waitForLoadState("load");
      const sec = page.locator("#remixers");
      await sec.scrollIntoViewIfNeeded();
      await expect(sec.getByRole("heading", { level: 2 })).toHaveText(`${WORDS.remixers.title} ${WORDS.remixers.titleEnd}`);
      const tabs = sec.getByRole("tab");
      await expect(tabs).toHaveCount(REMIXERS.length);
      await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
      /* the row scrolls inside itself; the page never scrolls sideways */
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(393);
      const playing = () =>
        sec.locator('[role="tabpanel"]:not([hidden]) video').evaluateAll((vs) => vs.filter((v) => (v as HTMLVideoElement).getAttribute("src") && !(v as HTMLVideoElement).paused).length);
      /* the pair on screen: both clips play, muted */
      await expect.poll(playing, { timeout: 15_000 }).toBe(2);
      expect(await sec.locator('[role="tabpanel"]:not([hidden]) video').evaluateAll((vs) => vs.every((v) => (v as HTMLVideoElement).muted))).toBe(true);
      /* the hidden pairs fetched nothing */
      expect(await sec.locator('[role="tabpanel"][hidden] video').evaluateAll((vs) => vs.filter((v) => v.getAttribute("src")).length)).toBe(0);
      /* a tap on the second creator: their pair plays, the links open their posts */
      await tabs.nth(1).click();
      const second = REMIXERS[1]!;
      const panel = sec.locator('[role="tabpanel"]:not([hidden])');
      await expect(panel.getByRole("link")).toHaveCount(2);
      await expect(panel.getByRole("link").first()).toHaveAttribute("href", second.original.url);
      await expect(panel.getByRole("link").last()).toHaveAttribute("href", second.remix.url);
      await expect.poll(playing, { timeout: 15_000 }).toBe(2);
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

  for (const f of FUNNELS)
  test.describe(`${f.name}, phone`, () => {
    atSize(SIZES[0]);
    withFunnel(f);
    test("never over an app window, a main button, the funnel's field, the offer card or the footer; shown as a bar across the page where none is on screen", async ({ page }) => {
      await ready(page);
      await expectFunnel(page, f);
      await page.waitForLoadState("networkidle");
      const float = page.locator("[data-float-start]");
      await expect(float).toHaveAttribute("inert");
      /* down the page a step at a time: whenever the bar is out, no blocker is on screen */
      const end = await page.evaluate(() => document.documentElement.scrollHeight);
      /* the first place the bar is out: where the rest of the test brings it back */
      let outAt = -1;
      for (let y = 0; y <= end; y += 160) {
        await scrollTop(page, y);
        await page.waitForTimeout(140);
        const r = await page.evaluate(() => {
          const f = document.querySelector("[data-float-start]")!;
          const sel = "[data-start-main], form[data-handle-field], [data-film-window], [data-story-window], [data-app-window], [data-price-card], footer";
          const onScreen = [...document.querySelectorAll(sel)].filter((n) => {
            const b = n.getBoundingClientRect();
            return b.height > 0 && b.bottom > 0 && b.top < innerHeight;
          });
          return { out: !f.hasAttribute("inert"), blockers: onScreen.map((n) => n.getAttribute("data-app-window") ?? n.tagName) };
        });
        if (r.out) {
          if (outAt < 0) outAt = y;
          expect(r.blockers, `at ${y}`).toEqual([]);
        }
      }
      if (outAt < 0) {
        /* on a tall phone the hero's loop (owner 2026-12-11) leaves no screen-tall stretch between the hero's button and
           the first window, nor between the windows, so the bar may never be out on the way down: find a place with no
           blocker for a whole screen, on a shorter screen (390 × 664, TikTok's in-app browser) if this one has none */
        const gapAt = () =>
          page.evaluate(() => {
            const sel = "[data-start-main], form[data-handle-field], [data-film-window], [data-story-window], [data-app-window], [data-price-card], footer";
            const boxes = [...document.querySelectorAll(sel)]
              .map((n) => n.getBoundingClientRect())
              .filter((b) => b.height > 0)
              .map((b) => [b.top + scrollY, b.bottom + scrollY] as const)
              .sort((a, b) => a[0] - b[0]);
            let reach = 0;
            for (const [top, bottom] of boxes) {
              if (top - reach >= innerHeight + 4) return Math.ceil(reach + 2);
              reach = Math.max(reach, bottom);
            }
            return -1;
          });
        outAt = await gapAt();
        if (outAt < 0) {
          await page.setViewportSize({ width: 390, height: 664 });
          await page.waitForTimeout(300);
          outAt = await gapAt();
        }
      }
      expect(outAt, "the bar shows somewhere").toBeGreaterThanOrEqual(0);
      /* where no window, button or offer card is on screen: out, across the page */
      const toOut = () => scrollTop(page, outAt);
      await toOut();
      await expect.poll(() => shown(page)).toBe(true);
      /* off: to /start; on: to the hero's field, in the same words */
      await expect(float).toHaveAttribute("href", f.on ? "#start" : "/start");
      await expect(float).toHaveText(priceWords().headerAction);
      /* over section 1's window: away */
      await page.evaluate(() => document.querySelector('[data-app-window="steal"]')!.scrollIntoView({ block: "center" }));
      await expect.poll(() => shown(page)).toBe(false);
      /* over the offer card: away */
      await page.locator("[data-offer-card]").scrollIntoViewIfNeeded();
      await expect.poll(() => shown(page)).toBe(false);
      /* at the foot of the page: away (the bar needs no room under the © line) */
      await scrollTop(page, end);
      await expect.poll(() => shown(page)).toBe(false);
      if (!f.on) return;
      /* on: a tap on the bar brings the hero's field into view with the cursor in it */
      await toOut();
      await expect.poll(() => shown(page)).toBe(true);
      await float.click();
      await expect(page.locator("#start input")).toBeFocused();
      await expect(page.locator("#start")).toBeInViewport({ ratio: 1 });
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
  test("every app window holds its final frame: the hook at 64, the audience page at rest; nothing moves", async ({ page }) => {
    await open(page);
    await expect(page.locator("[data-film-count]")).toHaveText(/460/);
    for (const n of ["steal", "viewers"] as const) await windowOf(page, n).scrollIntoViewIfNeeded();
    const slot = windowOf(page, "steal").locator('[data-sx="card"] .ax-slot');
    await expect(slot).toHaveAttribute("data-g", "done");
    await expect(slot).toContainText("64");
    await expect(windowOf(page, "viewers").locator(".ax-aud .ax-rc")).toHaveText("1,000viewers");
    expect(await windowOf(page, "viewers").locator(".ax-pg").evaluate((n) => (n as HTMLElement).style.transform)).toBe("");
    const a = await page.evaluate(() => [...document.querySelectorAll("[data-app-window]")].map((w) => w.innerHTML).join(""));
    await page.waitForTimeout(2600);
    expect(await page.evaluate(() => [...document.querySelectorAll("[data-app-window]")].map((w) => w.innerHTML).join("")), "nothing moves").toBe(a);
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
        expect(a).toMatchObject({ fx: "rest", playing: false, n: "460", words: "of 1,000 watched to the end", chip: "", playhead: false, picture: 1, mark: "play", clip: null, cut: 0 });
        if (s.name === "desktop") expect(a).toMatchObject({ tab: 0, centre: "46 stayed", wedges: "wcwlccwlwc", ringIn: true, rowsIn: true });
        expect(b.html, "nothing moves").toBe(a.html);
        expect((await flatOf(page)).moved).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(s.width);
        expect(errors).toEqual([]);
      });

      test("no pause control anywhere on the page", async ({ page }) => {
        const errors = await ready(page);
        for (let y = 0; y < 30; y++) {
          expect((await pauseControls(page)).n, `no pause control, ${y} screens down`).toBe(0);
          const end = await page.evaluate(() => {
            scrollBy({ top: innerHeight, behavior: "instant" });
            return Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight;
          });
          await page.waitForTimeout(150);
          if (end) break;
        }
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

type Vitals = Window & { __lcp: number; __cls: number; __lcpEl: string };

for (const f of FUNNELS)
test(`speed on a slow phone, ${f.name}: largest paint by 2.0 s, layout shift 0.01 at most`, async ({ page, context, baseURL }) => {
  /* on: the server draws the plain button and the page puts the funnel's taller field in its place once it runs, so
     its layout shift is the field's */
  if (f.on) await context.addCookies([{ name: FUNNEL_COOKIE, value: "1", url: baseURL! }]);
  await page.setViewportSize({ width: 393, height: 852 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const heavy = heavyLoads(page);
  await page.addInitScript(() => {
    const w = window as unknown as Vitals;
    w.__lcp = 0; w.__cls = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as (PerformanceEntry & { element?: Element | null })[]) {
        w.__lcp = e.startTime;
        w.__lcpEl = e.element ? `${e.element.tagName}${e.element.id ? `#${e.element.id}` : ""}` : "";
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { hadRecentInput: boolean; value: number })[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("/", { waitUntil: "load" }); await page.waitForTimeout(3000);
  await expectFunnel(page, f);
  const [lcp, cls, el] = await page.evaluate(() => {
    const w = window as unknown as Vitals;
    return [w.__lcp, w.__cls, w.__lcpEl] as const;
  });
  console.log(`slow phone, ${f.name}: LCP ${Math.round(lcp)} ms (${el}), CLS ${cls.toFixed(4)}`);
  /* the largest paint is the hero's words, never a picture (the remix strip's covers are small, lazy, low priority) */
  expect(el).not.toMatch(/^IMG/);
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
          const moment = el.querySelector("[data-story-moment]")!.getBoundingClientRect();
          return {
            h: r.height, text: s1.textContent ?? "", imgs: s1.querySelectorAll("img").length, out, scroll: document.documentElement.scrollWidth - innerWidth,
            back: el.querySelectorAll("[data-story-back]").length,
            /* the scene strip under the line (owner 2026-12-08), and the last block still inside the window under it */
            strip: s1.querySelectorAll("[data-story-plot] ~ div[aria-hidden] > span").length,
            below: Math.round(moment.bottom - r.bottom),
          };
        });
        /* no top bar (clean-UX pass 2026-12-08): the window opens on the page itself, 52 px shorter than with its band */
        expect(m.h).toBe(532);
        expect(m.back).toBe(0);
        expect(m.text).toContain("of 1,000 still watching");
        expect(m.imgs).toBeGreaterThanOrEqual(2);
        expect(m.out, "parts of the result page past the window's sides").toBe(0);
        expect(m.scroll, "sideways scroll").toBeLessThanOrEqual(0);
        expect(m.strip, "a tile per scene under the line").toBe(7);
        expect(m.below, "the moment's block inside the window").toBeLessThanOrEqual(0);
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

    test("shows the hold before it plays, then plays from 0:01.5: the count falls to 670, the chat ends on the fix; no button under the window", async ({ page }) => {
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
      /* one button in the hero (owner 2026-12-08): none in the simulation's section, where the floating bar takes over */
      await expect(page.locator("#clone a")).toHaveCount(0);
    });

    test("never slides the chat in on an empty picture, even when the poster comes 5 s late", async ({ page }) => {
      /* on a slow phone the poster's request queues behind the page's scripts for seconds (measured on attilalabs.com,
         2026-12-08): held back here the same way */
      await page.route(/\/_next\/image\?url=%2Flanding%2Fcreator\.webp/, async (route) => {
        await new Promise((r) => setTimeout(r, 5000));
        await route.continue().catch(() => {});
      });
      await ready(page);
      await page.evaluate(() => {
        const w = window as unknown as { __s2: { shown: number; empty: number } };
        w.__s2 = { shown: 0, empty: 0 };
        const tick = () => {
          const win = document.querySelector("[data-story-window]")!.getBoundingClientRect();
          const s2 = document.querySelector("[data-story-s2]")!;
          const r = s2.getBoundingClientRect();
          /* any part of the chat's screen inside the window */
          if (r.right > win.left + 1 && r.left < win.right - 1) {
            w.__s2.shown++;
            if ([...s2.querySelectorAll("img")].some((i) => !(i.complete && i.naturalWidth > 0))) w.__s2.empty++;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await page.locator("[data-story-window]").scrollIntoViewIfNeeded();
      const s2 = () => page.evaluate(() => (window as unknown as { __s2: { shown: number; empty: number } }).__s2);
      /* the story plays on past the chat's arrival (a second of frames with it in) */
      await expect.poll(async () => (await s2()).shown, { timeout: 20000 }).toBeGreaterThan(60);
      expect((await s2()).empty, "frames with the chat's screen in and a picture in it still empty").toBe(0);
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
