import { expect, test, type Page } from "@playwright/test";

/**
 * Captures of the guided first look (funnel spec 3.3, screens 6–9) at 393×852 and 1440×900, plus the
 * phone in dark, with the guide and the build served by fixtures, so no scrape runs. Compare each
 * capture with the sketch's Building / AudienceReal / Discover / Video frames.
 *
 * The held build is a stream that never closes: a body that ends without `done` is a failed read, and
 * the guided build would retry, fall back to words, then to general viewers before the capture.
 * `page.route` can only answer with a whole body, so the stream is served from an init script instead.
 *
 * Run against a dev server with the new look on, signed in (`--project chromium`), and with
 * `--output` outside `test-results/guided-first-look` (Playwright empties its output folder first).
 */
const OUT = "test-results/guided-first-look";
const guide = {
  step: 1,
  dismissed: false,
  niche: "budget meals for students",
  nicheSource: "typed",
  tiktokHandle: "nia.tests",
  platforms: ["tiktok"],
  goal: "growth",
  displayName: null,
  hasAudience: false,
  searchWords: "budget meals for students",
};

const HELD_FRAMES = [
  `event: stage\ndata: {"name":"Reading your followers","status":"done"}\n\n`,
  `event: stage\ndata: {"name":"Watching your videos","status":"active"}\n\n`,
  `event: evidence\ndata: {"handle":"nia.tests","avatarUrl":null,"videos":[{},{},{},{},{},{},{},{},{},{},{},{}]}\n\n`,
];

async function fixtures(page: Page, opts: { holdBuild: boolean; dark: boolean }) {
  await page.route("**/api/guide", (route) =>
    route.request().method() === "GET" ? route.fulfill({ json: guide }) : route.fulfill({ status: 204 }),
  );
  await page.route("**/api/subscription", (route) => route.fulfill({ json: { tier: "free", isTrial: false } }));
  // Never a real build from a capture.
  await page.route("**/api/audiences/calibrate", (route) => route.fulfill({ status: 500 }));
  // The app's theme is the stored choice, not the OS setting.
  await page.addInitScript((dark) => {
    try {
      window.localStorage.setItem("maven-theme", dark ? "dark" : "light");
    } catch {
      /* storage blocked: light */
    }
  }, opts.dark);
  if (!opts.holdBuild) return;
  await page.addInitScript((frames) => {
    // As `/start` leaves it (part 1's `holdFirstBuild`): the first build waiting in session storage.
    window.sessionStorage.setItem(
      "maven.start.build.v1",
      JSON.stringify({ handle: "nia.tests", type: "personal", platform: "tiktok", goalIntent: "grow", name: "@nia.tests" }),
    );
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.includes("/api/audiences/calibrate")) return realFetch(input, init);
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const frame of frames) controller.enqueue(encoder.encode(frame));
          // Left open: the read is still running.
        },
      });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
  }, HELD_FRAMES);
}

const shot = (page: Page, name: string) =>
  page.screenshot({
    path: `${OUT}/${name}.png`,
    animations: "disabled",
    caret: "hide",
    clip: { x: 0, y: 0, ...page.viewportSize()! },
  });

const RUNS = [
  ["phone", { width: 393, height: 852 }, false],
  ["desk", { width: 1440, height: 900 }, false],
  ["phone-dark", { width: 393, height: 852 }, true],
] as const;

for (const [label, viewport, dark] of RUNS) {
  test.describe(label, () => {
    test.use({ viewport });

    test("6 building, 8 Discover with the pill", async ({ page }) => {
      await fixtures(page, { holdBuild: true, dark });
      await page.goto("/audience/new?guide=1", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("region", { name: "Getting started · 1 of 4" })).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(800);
      await shot(page, `${label}-6-building`);
      await page.getByRole("button", { name: "Look around" }).click();
      await expect(page.getByRole("region", { name: "Getting started · 3 of 4" })).toBeVisible({ timeout: 60_000 });
      await expect(page.getByRole("button", { name: /Building your audience/ })).toBeVisible();
      await page.waitForTimeout(1500);
      await shot(page, `${label}-8-discover`);
    });

    test("7 Audience, 9 video", async ({ page }) => {
      await fixtures(page, { holdBuild: false, dark });
      await page.goto("/audience?guide=1", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("region", { name: "Getting started · 2 of 4" })).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(1500);
      await shot(page, `${label}-7-audience`);
      await page.goto("/feed?guide=1", { waitUntil: "domcontentloaded" });
      const links = page.locator("a[href^='/feed/video/']");
      await links.first().waitFor({ timeout: 60_000 });
      const hrefs = [...new Set(await links.evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? "")))];
      // The first one, as the card says; then the first with "Test on my viewers" (TikTok only).
      const test = page.getByRole("button", { name: /Test on my viewers/ });
      for (const [i, href] of hrefs.slice(0, 12).entries()) {
        await page.goto(href, { waitUntil: "domcontentloaded" });
        await expect(page.getByRole("region", { name: "Getting started · 4 of 4" })).toBeVisible({ timeout: 60_000 });
        await page.waitForTimeout(1500);
        const offered = await test.isVisible();
        if (i === 0) await shot(page, `${label}-9-video-first${offered ? "" : "-no-test"}`);
        if (offered) {
          if (i > 0) await shot(page, `${label}-9-video`);
          return;
        }
      }
      throw new Error("no video with Test on my viewers among the first 12");
    });
  });
}
