import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { startSupabaseStub, stubSessionCookie, SUPABASE_STUB_PORT, type SupabaseStub } from "./supabase-stub";

/*
 * Funnel v3's first run on a production build (spec 2026-12-10 part 2, "Testing"), the server on preview. Placeholder
 * env only (no .env file is read; nothing real is reached), the same for the build and the server:
 *   NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder \
 *     NEXT_PUBLIC_APP_URL=http://localhost:3049 pnpm build
 *   <same env> FUNNEL_V3=preview npx next start -H 127.0.0.1 -p 3049
 *   E2E_BASE_URL=http://localhost:3049 npx playwright test --config=e2e/playwright.config.ts --project=funnel-v3-first-run
 * Opened at `localhost` (not 127.0.0.1): the CSRF guard compares a POST's Origin with the host the server sees.
 *
 * Signed in without credentials: a stand-in Supabase on the placeholder's port (`supabase-stub.ts`, started and
 * stopped here) answers the server's and the browser's `getUser` with a made-up anonymous buyer; the browser carries
 * its session cookie. The first-run read is a script the test moves through by hand (`state.stage`), so every wait is
 * on a real poll of the real provider; the build, the plan, the latest post, the Test's thread and the Test itself are
 * stubbed at the network edge. The provider's own requests are checked (the claim, the thread pinned to the audience,
 * analyze's body, `test_done` with the id analyze answered, `result_seen`). Any request to another origin than the
 * app's and the stand-in's is aborted and listed. Nothing is built, run, mailed or billed.
 */

const VIEWPORTS = [
  { name: "phone", viewport: { width: 390, height: 844 } },
  { name: "desktop", viewport: { width: 1440, height: 900 } },
] as const;
const OUT = "test-results/funnel-v3-first-run";
const COVER = "https://cover.attila.test/latest.webp";
const LATEST = "https://www.tiktok.com/@meals.with.sierra/video/7391234567890123456";
const YESTERDAY = new Date(Date.now() - 86_400_000).toISOString();
const RESULT_ID = "r-e2e";
const SUPABASE_HOST = `127.0.0.1:${SUPABASE_STUB_PORT}`;

type Stage = "trial" | "niche" | "queued" | "read4" | "read12" | "ready" | "running" | "result";
type Body = Record<string, unknown>;
type State = {
  stage: Stage;
  noAccount: boolean;
  confirm: boolean;
  /** The id `test_done` named (the read's result names it). */
  resultId: string | null;
  posts: Body[];
  analyze: Body[];
  pins: Array<{ url: string; body: Body }>;
  offsite: string[];
  /** Analyze answers once this is called (the test holds the Test "playing" to look at it). */
  release: () => void;
  analyzeGate: Promise<void>;
};

function readAt(state: State) {
  const { stage, noAccount } = state;
  const build = (over: Body) => ({
    id: "b-e2e",
    kind: noAccount ? "described" : "account",
    status: "running",
    step: 0,
    videosRead: 0,
    avatarUrl: null,
    displayName: null,
    coverUrl: null,
    audienceId: null,
    handle: noAccount ? null : "meals.with.sierra",
    retrying: false,
    ...over,
  });
  const testOf = (over: Body) => ({ status: "waiting", subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null, ...over });
  const ready = { status: "done", step: 3, videosRead: noAccount ? 0 : 12, displayName: noAccount ? null : "Sierra", coverUrl: noAccount ? null : COVER, audienceId: "aud-e2e" };
  const byStage: Record<Stage, { build: unknown; test: unknown }> = {
    trial: { build: null, test: testOf({}) },
    niche: { build: null, test: testOf({}) },
    queued: { build: build({ status: "queued" }), test: testOf({}) },
    read4: { build: build({ step: 1, videosRead: 4, displayName: "Sierra", coverUrl: COVER }), test: testOf({}) },
    read12: { build: build({ step: 2, videosRead: 12, displayName: "Sierra", coverUrl: COVER }), test: testOf({}) },
    ready: { build: build(ready), test: testOf({ status: "ready" }) },
    // Claimed, no result named yet: the read never names the subject while it runs.
    running: { build: build(ready), test: testOf({ status: "running" }) },
    result: {
      build: build(ready),
      test: testOf({ status: "done", subject: "latest", resultId: state.resultId, headline: "A third leave by 0:03.", completion: 20, views: 604, postedAt: YESTERDAY }),
    },
  };
  return {
    plan: stage !== "trial",
    goal: "grow",
    platform: noAccount ? null : "tiktok",
    handle: noAccount ? null : "meals.with.sierra",
    noAccount,
    email: { address: "e2e+v3@example.com", confirmed: true, pending: false },
    ...byStage[stage],
  };
}

const json = (body: string | null): Body => JSON.parse(body ?? "{}") as Body;

async function stub(page: Page, state: State) {
  const app = new URL(test.info().project.use.baseURL ?? "http://localhost:3049").host;
  // Registered first, so every route below wins over it: any origin but the app's and the stand-in Supabase's is
  // aborted and listed.
  await page.route(
    (url) => url.host !== app && url.host !== SUPABASE_HOST,
    (r) => (state.offsite.push(r.request().url()), r.abort()),
  );
  await page.route("**/api/funnel", (r) => r.fulfill({ status: 204 }));
  await page.route("**/api/funnel/first-run**", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const body = json(req.postData());
      state.posts.push(body);
      if (body.action === "test_started") {
        // A claim: granted once, refused after (another tab has it).
        if (state.posts.filter((p) => p.action === "test_started").length > 1) return route.fulfill({ status: 409, json: { error: "claimed" } });
        state.stage = "running";
      }
      if (body.action === "test_done") {
        state.resultId = typeof body.resultId === "string" ? body.resultId : null;
        state.stage = "result";
      }
      if (body.action === "niche") state.stage = "queued";
      return route.fulfill({ status: 204 });
    }
    if (state.confirm) return route.fulfill({ json: { userId: "u-e2e", firstRun: null, confirm: { email: "e2e+v3@example.com" } } });
    return route.fulfill({ json: { userId: "u-e2e", firstRun: readAt(state), confirm: null } });
  });
  // Whop's webhook lands when the script leaves "trial": until then the plan does not show.
  await page.route(/\/api\/subscription(\?|$)/, (r) =>
    r.fulfill({ json: state.stage === "trial" ? { tier: "free", isTrial: false } : { tier: "starter", isTrial: true } }),
  );
  await page.route("**/api/account-posts/latest**", (r) => r.fulfill({ json: { url: LATEST, coverUrl: COVER, postedAt: YESTERDAY, views: 604 } }));
  await page.route("**/api/threads/new", (r) => r.fulfill({ json: { threadId: "t-e2e" } }));
  await page.route("**/api/threads/t-e2e", (r) => {
    state.pins.push({ url: r.request().url(), body: json(r.request().postData()) });
    return r.fulfill({ json: {} });
  });
  await page.route("**/api/analyze", async (r) => {
    state.analyze.push(json(r.request().postData()));
    await state.analyzeGate;
    return r.fulfill({ json: { id: RESULT_ID } });
  });
  await page.route(COVER, (r) => r.fulfill({ path: path.join(__dirname, "../public/landing/vs/flop.webp"), contentType: "image/webp" }));
}

/** Uncaught exceptions (asserted none) and console errors (listed: the stand-in answers "nothing" to most reads). */
function watch(page: Page) {
  const out = { pageErrors: [] as string[], consoleErrors: [] as string[] };
  page.on("pageerror", (e) => out.pageErrors.push(e.message.split("\n")[0]!));
  page.on("console", (m) => {
    if (m.type() === "error") out.consoleErrors.push(`${m.text().split("\n")[0]!.slice(0, 200)} @ ${m.location().url}`);
  });
  return out;
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled", caret: "hide", clip: { x: 0, y: 0, ...page.viewportSize()! } });

/** The phone's Home is one screen: the document does not scroll, and the face sits under the top bar, not under it. */
async function phoneFits(page: Page) {
  const m = await page.evaluate(() => {
    const d = document.scrollingElement ?? document.documentElement;
    const band = document.querySelector('[data-part="band"]')?.getBoundingClientRect();
    const face = document.querySelector('[data-part="face-phone"]')?.getBoundingClientRect();
    return { overflow: d.scrollHeight - window.innerHeight, bandBottom: band?.bottom ?? null, faceTop: face?.top ?? null };
  });
  expect(m.overflow, "the phone's Home scrolls").toBeLessThanOrEqual(0);
  if (m.bandBottom !== null && m.faceTop !== null) expect(m.faceTop, "the face is under the top bar").toBeGreaterThanOrEqual(m.bandBottom - 0.5);
  return m;
}

function fresh(): State {
  let release = () => {};
  const analyzeGate = new Promise<void>((ok) => (release = ok));
  return { stage: "trial", noAccount: false, confirm: false, resultId: null, posts: [], analyze: [], pins: [], offsite: [], release, analyzeGate };
}

let supabase: SupabaseStub;
test.beforeAll(async () => {
  supabase = await startSupabaseStub();
});
test.afterAll(async () => {
  console.log("stand-in Supabase was asked:", [...new Set(supabase.asked)].join(", "));
  await supabase.close();
});
test.beforeEach(async ({ context }) => {
  const host = new URL(test.info().project.use.baseURL ?? "http://localhost:3049").hostname;
  await context.addCookies([stubSessionCookie(host)]);
});

for (const v of VIEWPORTS) {
  test.describe(`funnel v3 first run (${v.name})`, () => {
    test.use({ viewport: v.viewport });

    test("paid → building → ready → the first Test → the result → the sheet → Open → the confirm line", async ({ page }) => {
      test.setTimeout(150_000);
      const state = fresh();
      const log = watch(page);
      await stub(page, state);
      await page.goto("/?funnel=v3");
      await page.goto("/home?funnel=paid");

      const status = page.locator("[data-first-run-status]");
      await expect(status).toHaveText("Starting your trial…");
      if (v.name === "phone") await phoneFits(page);
      await shot(page, `${v.name}-1-starting`);

      state.stage = "queued";
      await expect(page.getByText("Trial started · $1 paid")).toBeVisible({ timeout: 30_000 });
      await expect(status).toHaveText("Building your audience");

      state.stage = "read4";
      await expect(status).toHaveText("Building your audience · 4 videos read", { timeout: 10_000 });
      await expect(page.locator("[data-first-run-face]").first()).toHaveAttribute("data-first-run-face", "3");
      if (v.name === "desktop") await expect(page.locator("[data-first-run-nav]")).toContainText("Building");
      if (v.name === "phone") await phoneFits(page);
      await shot(page, `${v.name}-2-building`);

      // A reload mid-build keeps the ring and the count (the server holds them).
      await page.reload();
      await expect(status).toHaveText("Building your audience · 4 videos read");
      await expect(page.locator("[data-first-run-face]").first()).toHaveAttribute("data-first-run-face", "3");

      state.stage = "read12";
      await expect(status).toHaveText("Building your audience · 12 videos read", { timeout: 10_000 });
      await expect(page.locator("[data-first-run-face]").first()).toHaveAttribute("data-first-run-face", "7");
      await expect(page.locator('section[data-first-test="pending"] img')).toHaveAttribute("src", COVER);
      expect(state.analyze, "no Test while the audience builds").toHaveLength(0);

      state.stage = "ready";
      await expect(page.getByText("Your simulated audience is ready")).toBeVisible({ timeout: 10_000 });
      // The provider claims the first Test, pins a thread to the audience, then plays the latest post (held here).
      await expect.poll(() => state.analyze.length, { timeout: 10_000 }).toBe(1);
      expect(state.posts.map((p) => p.action)).toContain("test_started");
      expect(state.pins[0]?.body).toEqual({ active_audience_id: "aud-e2e" });
      expect(state.analyze[0]).toMatchObject({ input_mode: "video_url", video_url: LATEST, content_type: "video", thread_id: "t-e2e" });
      await expect(page.getByText("Playing it to your simulated audience").first()).toBeVisible({ timeout: 15_000 });
      await expect(status).toHaveText("Your 1,000 simulated viewers are ready");
      await expect(page.locator("[data-first-run-face]").first()).toHaveAttribute("data-first-run-face", "10");
      if (v.name === "phone") await phoneFits(page);
      await shot(page, `${v.name}-3-playing`);

      // Analyze answers with the stored result's id; the provider names the first result by it.
      state.release();
      await expect.poll(() => state.posts.find((p) => p.action === "test_done")).toEqual({ action: "test_done", resultId: RESULT_ID });
      await expect(page.getByText("A third leave by 0:03.")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText("20%", { exact: true })).toBeVisible();
      await expect(page.getByText("604", { exact: true })).toBeVisible();
      await expect(page.getByText("views so far", { exact: true })).toBeVisible();
      await expect(page.getByText("Your first result is in", { exact: true })).toBeVisible();
      if (v.name === "phone") await phoneFits(page);
      await shot(page, `${v.name}-4-result`);

      await status.click();
      await expect(page.getByRole("heading", { name: "Your audience is ready", exact: true })).toBeVisible();
      await expect(page.getByText("Your first result is in. It's on Home.")).toBeVisible();
      await expect(page.getByRole("button", { name: "See your first result" })).toBeVisible();
      await shot(page, `${v.name}-5-sheet`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("heading", { name: "Your audience is ready", exact: true })).toBeHidden();

      await page.getByRole("button", { name: "Open", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/simulation/${RESULT_ID}$`));
      await expect.poll(() => state.posts.map((p) => p.action)).toContain("result_seen");
      // One claim, one result: nothing ran twice.
      expect(state.posts.filter((p) => p.action === "test_started")).toHaveLength(1);
      expect(state.analyze).toHaveLength(1);

      state.confirm = true;
      await page.goto("/home");
      await expect(page.getByText("Confirm your email to keep your account")).toBeVisible({ timeout: 10_000 });
      await expect(page.locator("[data-first-run-status]")).toHaveCount(0);
      // The whole sentence shows (not cut), in the field's 44 row.
      const line = await page.locator("[data-confirm-line]").evaluate((row) => {
        const text = row.querySelector("[data-confirm-text]")!;
        return { cut: text.scrollWidth - text.clientWidth, rowHeight: row.getBoundingClientRect().height };
      });
      expect(line.cut, "the confirm line is cut").toBeLessThanOrEqual(0);
      expect(line.rowHeight).toBe(44);
      if (v.name === "phone") await phoneFits(page);
      await shot(page, `${v.name}-6-confirm-line`);

      expect(log.pageErrors, "uncaught exceptions").toEqual([]);
      console.log(`[${v.name}] posts: ${state.posts.map((p) => p.action).join(", ")} | off-site aborted: ${state.offsite.length ? state.offsite.join(", ") : "none"}`);
      console.log(`[${v.name}] console errors (${log.consoleErrors.length}):`, [...new Set(log.consoleErrors)].slice(0, 12));
    });

    test("no account: the niche, then the build from it, then the first video", async ({ page }) => {
      const state: State = { ...fresh(), stage: "niche", noAccount: true };
      const log = watch(page);
      await stub(page, state);
      await page.goto("/?funnel=v3");
      await page.goto("/home?funnel=paid");
      await expect(page.locator("[data-first-run-status]")).toHaveText("Add your niche to build your audience");
      await expect(page.getByLabel("What's your niche?")).toBeVisible();
      if (v.name === "phone") await phoneFits(page);
      await shot(page, `${v.name}-7-niche`);
      await page.getByLabel("What's your niche?").fill("busy parents who meal-prep");
      await page.getByRole("button", { name: "Build my audience", exact: true }).click();
      await expect(page.locator("[data-first-run-status]")).toHaveText("Building your audience from your niche", { timeout: 10_000 });
      expect(state.posts).toContainEqual({ action: "niche", description: "busy parents who meal-prep" });
      // No account: the first Test is a video of theirs from the start (the card asks for it while the audience builds).
      await expect(page.getByText("Your first video")).toBeVisible();
      await expect(page.getByText("Add one to test it on them")).toBeVisible();
      state.stage = "ready";
      await expect(page.locator("[data-first-run-status]")).toHaveText("Your 1,000 simulated viewers are ready", { timeout: 10_000 });
      await expect(page.getByText("Your simulated audience is ready")).toBeVisible();
      await expect(page.getByText("Your first video")).toBeVisible();
      await expect(page.getByText("Add one to test it on them")).toBeVisible();
      await expect(page.getByRole("button", { name: "Choose a video" })).toBeVisible();
      // No video yet: nothing is claimed or played.
      expect(state.analyze).toHaveLength(0);
      expect(state.posts.map((p) => p.action)).not.toContain("test_started");
      if (v.name === "phone") await phoneFits(page);
      await shot(page, `${v.name}-8-first-video`);
      expect(log.pageErrors, "uncaught exceptions").toEqual([]);
      console.log(`[${v.name} niche] off-site aborted: ${state.offsite.length ? state.offsite.join(", ") : "none"}`);
    });
  });
}

test("Whop's failed off-site payment goes back to the locked screen", async ({ page }) => {
  const state = fresh();
  await stub(page, state);
  // The buyer's answers in this tab, as before the checkout.
  await page.goto("/?funnel=v3");
  await page.goto("/start");
  await page.getByText("More views").click();
  await page.getByRole("button", { name: "I don't have an account yet" }).click();
  await expect(page.getByRole("heading", { name: "Your audience is ready to build" })).toBeVisible();
  // Whop's return with a failed bank step: a real 307 from the proxy (`paidReturnRedirectFor`), before Home's page runs.
  const res = await page.request.get("/home?funnel=paid&status=failed&payment=pay_e2e", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  const to = new URL(res.headers().location!, "http://x");
  expect(to.pathname + to.search).toBe("/start?step=locked&payment=failed");
  // In the browser: the locked screen with part 1's sentence (its first render reads the address it landed on).
  await page.goto("/home?funnel=paid&status=failed&payment=pay_e2e");
  await expect(page).toHaveURL(/\/start\?step=locked/);
  await expect(page.getByText("The payment didn't go through. Nothing was charged.").filter({ visible: true })).toHaveCount(1);
  // Not a paid return: no first run on screen, and this tab is not marked as back from paying.
  await expect(page.locator("[data-first-run-status]")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("attila.firstRun.paidReturn"))).toBeNull();
});
