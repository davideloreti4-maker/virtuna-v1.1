import path from "node:path";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { startSupabaseStub, stubSessionCookie, SUPABASE_STUB_PORT, type SupabaseStub } from "./supabase-stub";

/*
 * Funnel v3's first run on a production build (spec 2026-12-10 part 2, "Testing"), the server on preview. Placeholder
 * env only (no .env file is read; nothing real is reached). Home's new look needs NEXT_PUBLIC_AMBIENT_V2 too (without
 * it the composer draws the legacy Home); the service key is a placeholder so service-client routes reach the stand-in:
 *   NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_AMBIENT_V2=true NEXT_PUBLIC_CONCEPT_V8=true \
 *     NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder \
 *     NEXT_PUBLIC_APP_URL=http://localhost:3049 pnpm build
 *   lsof -ti:3049 -sTCP:LISTEN; lsof -ti:54321 -sTCP:LISTEN   # both must print nothing
 *   NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_AMBIENT_V2=true NEXT_PUBLIC_CONCEPT_V8=true \
 *     NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder \
 *     NEXT_PUBLIC_APP_URL=http://localhost:3049 SUPABASE_SERVICE_ROLE_KEY=placeholder FUNNEL_V3=preview \
 *     npx next start -H 127.0.0.1 -p 3049 &
 *   until curl -s -o /dev/null http://localhost:3049/login; do sleep 1; done
 *   E2E_BASE_URL=http://localhost:3049 npx playwright test --config=e2e/playwright.config.ts --project=funnel-v3-first-run
 *   kill $(lsof -ti:3049 -sTCP:LISTEN); sleep 2; lsof -nP -iTCP:3049 -sTCP:LISTEN   # the last must print nothing
 * The stand-in Supabase (127.0.0.1:54321) is started and stopped by this spec (beforeAll / afterAll): start nothing
 * else there. Opened at `localhost` (not 127.0.0.1): the CSRF guard compares a POST's Origin with the host the server
 * sees.
 *
 * Signed in without credentials: a stand-in Supabase on the placeholder's port (`supabase-stub.ts`, started and
 * stopped here) answers the server's and the browser's `getUser` with a made-up anonymous buyer; the browser carries
 * its session cookie. The first-run read is a script the test moves through by hand (`state.stage`), so every wait is
 * on a real poll of the real provider; the build, the plan, the latest post, the Test's thread and the Test itself are
 * stubbed at the network edge. The provider's own requests are checked (the claim, the thread pinned to the audience,
 * analyze's body, `test_done` with the id analyze answered, `result_seen`). Whop's script is answered empty; any other
 * request to another origin than the app's and the stand-in's is aborted, listed, and asserted none. Nothing is built,
 * run, mailed or billed.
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

const HELD = "https://www.tiktok.com/@meals.with.sierra/video/7391234567890009999";

type Stage = "trial" | "niche" | "queued" | "read4" | "read12" | "thin" | "ready" | "running" | "result";
type Body = Record<string, unknown>;
type State = {
  stage: Stage;
  noAccount: boolean;
  confirm: boolean;
  /**
   * Two tabs read "ready" before either claimed: the first claim is granted while the read still says "ready" (it lags);
   * a second claim is refused (409) and the read then says what the server knows ("running").
   */
  claimLag: boolean;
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
    // Stopped: the account could not be read (no retry, no mail).
    thin: { build: build({ status: "thin", step: 1 }), test: testOf({}) },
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
  // Whop's script (the locked screen loads it): an empty one, as part 1's spec answers it (it loads, never runs).
  await page.route(/^https:\/\/([a-z0-9-]+\.)*whop\.com\//, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  await page.route("**/api/funnel", (r) => r.fulfill({ status: 204 }));
  await page.route("**/api/funnel/first-run**", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const body = json(req.postData());
      state.posts.push(body);
      if (body.action === "test_started") {
        // A claim: granted once; refused after (another tab has it), and the read then says what the server knows.
        const claim = state.posts.filter((p) => p.action === "test_started").length;
        if (state.stage === "ready" && (claim > 1 || !state.claimLag)) state.stage = "running";
        if (claim > 1) return route.fulfill({ status: 409, json: { error: "claimed" } });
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

/**
 * The phone's Home is one screen: the document does not scroll, and the face sits under the top bar, not under it.
 * `whole`: an element that must show whole, above the field (not cut at the page's foot, not under the dock).
 */
async function phoneFits(page: Page, whole?: string) {
  const m = await page.evaluate((sel) => {
    const d = document.scrollingElement ?? document.documentElement;
    const band = document.querySelector('[data-part="band"]')?.getBoundingClientRect();
    const face = document.querySelector('[data-part="face-phone"]')?.getBoundingClientRect();
    const field = document.querySelector('[data-part="dock"] > div')?.getBoundingClientRect();
    const el = sel ? document.querySelector(sel)?.getBoundingClientRect() : undefined;
    return {
      overflow: d.scrollHeight - window.innerHeight,
      bandBottom: band?.bottom ?? null,
      faceTop: face?.top ?? null,
      fieldTop: field?.top ?? null,
      wholeBottom: el?.bottom ?? null,
    };
  }, whole ?? null);
  expect(m.overflow, "the phone's Home scrolls").toBeLessThanOrEqual(0);
  if (m.bandBottom !== null && m.faceTop !== null) expect(m.faceTop, "the face is under the top bar").toBeGreaterThanOrEqual(m.bandBottom - 0.5);
  if (whole) {
    expect(m.wholeBottom, `${whole} is drawn`).not.toBeNull();
    expect(m.wholeBottom!, `${whole} ends above the field`).toBeLessThanOrEqual(m.fieldTop! + 0.5);
  }
  return m;
}

/**
 * The phone's skills card is whole or not drawn, never cut at its foot (owner's open item, 375×667): drawn, its last
 * row ends inside the card (the card clips what does not fit: its own box would end above the field even when cut),
 * inside the page's box and above the field. Says which it was.
 */
async function skillsWholeOrGone(page: Page): Promise<"whole" | "gone"> {
  const m = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-part="skill-guide"]');
    if (!card || card.getClientRects().length === 0) return null;
    const rows = card.querySelectorAll("li");
    const last = (rows[rows.length - 1] ?? card).getBoundingClientRect();
    return {
      last: last.bottom,
      card: card.getBoundingClientRect().bottom,
      page: document.querySelector('[data-part="page"]')!.getBoundingClientRect().bottom,
      field: document.querySelector('[data-part="dock"] > div')!.getBoundingClientRect().top,
    };
  });
  if (m === null) return "gone";
  expect(m.last, "the skills card's last row is cut by the card").toBeLessThanOrEqual(m.card + 0.5);
  expect(m.last, "the skills card's last row is past the page's foot").toBeLessThanOrEqual(m.page + 0.5);
  expect(m.last, "the skills card's last row is under the field").toBeLessThanOrEqual(m.field + 0.5);
  return "whole";
}

/** Each line of the pending first-Test card (its head, its subject, its line) on one line: none wraps. */
async function cardLinesOneEach(page: Page) {
  const heights = await page
    .locator('section[data-first-test="pending"] [role="status"] > span')
    .evaluateAll((spans) => spans.map((s) => s.getBoundingClientRect().height));
  expect(heights).toHaveLength(3);
  // One line is 18 (13 / 18) or 21 (the subject); two would be 36 or more.
  for (const h of heights) expect(h, "a line of the first-Test card wraps").toBeLessThan(30);
}

/**
 * The sheet's buttons: `main` and the sheet's own Close, nothing else. By name, not by text: the phone's Close is the
 * bar's glass ✕ (named, no text; the Claude app's sheet, #743), the desk's a keyboard-only "Close".
 */
async function sheetButtons(sheet: Locator, main: string) {
  await expect(sheet.getByRole("button")).toHaveCount(2);
  await expect(sheet.getByRole("button", { name: main, exact: true })).toHaveCount(1);
  await expect(sheet.getByRole("button", { name: "Close", exact: true })).toHaveCount(1);
}

function fresh(): State {
  let release = () => {};
  const analyzeGate = new Promise<void>((ok) => (release = ok));
  return { stage: "trial", noAccount: false, confirm: false, claimLag: false, resultId: null, posts: [], analyze: [], pins: [], offsite: [], release, analyzeGate };
}

let supabase: SupabaseStub | undefined;
test.beforeAll(async () => {
  supabase = await startSupabaseStub();
});
test.afterAll(async () => {
  // Optional: a beforeAll that failed (54321 taken) must show its own error, not a TypeError here.
  if (supabase) console.log("stand-in Supabase was asked:", [...new Set(supabase.asked)].join(", "));
  await supabase?.close();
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
      await expect(status).toHaveText("Building your audience", { timeout: 30_000 });
      // No trial toast (design pass 2026-12-11, F5): the status line says it; Whop sends the receipt.
      await expect(page.getByText("Trial started · $1 paid")).toHaveCount(0);
      // No upload row before the first result is in (F8): the field's + takes a video.
      await expect(page.getByRole("button", { name: /Test a video you haven't posted/ })).toHaveCount(0);

      state.stage = "read4";
      await expect(status).toHaveText("Building your audience · 4 videos read", { timeout: 10_000 });
      await expect(page.locator("[data-first-run-face]").first()).toHaveAttribute("data-first-run-face", "3");
      if (v.name === "desktop") await expect(page.locator("[data-first-run-nav]")).toContainText("Building");
      if (v.name === "phone") await phoneFits(page);
      await shot(page, `${v.name}-2-building`);

      // The build sheet while it builds (F6): the ring with the face, the step it is on and its count, how long.
      await status.click();
      const building = page.getByRole("dialog");
      await expect(building.getByRole("heading", { name: "Building your audience", exact: true })).toBeVisible();
      await expect(building.locator("[data-building-ring]")).toHaveAttribute("data-lit", "3");
      await expect(building.getByText("Watching your videos", { exact: true })).toBeVisible();
      await expect(building.getByText("Step 2 of 3 · 4 videos read", { exact: true })).toBeVisible();
      await expect(building.getByText("About two minutes. It keeps going if you close Attila. We'll email you when it's ready.")).toBeVisible();
      await expect(building.locator("[data-step]")).toHaveCount(0);
      await expect(building.locator("[data-evidence]")).toHaveCount(0);
      await sheetButtons(building, "Look around");
      await shot(page, `${v.name}-2b-building-sheet`);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);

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
      // The provider claims the first Test, pins a thread to the audience, then plays the latest post (held here).
      await expect.poll(() => state.analyze.length, { timeout: 10_000 }).toBe(1);
      expect(state.posts.map((p) => p.action)).toContain("test_started");
      expect(state.pins[0]?.body).toEqual({ active_audience_id: "aud-e2e" });
      expect(state.analyze[0]).toMatchObject({ input_mode: "video_url", video_url: LATEST, content_type: "video", thread_id: "t-e2e" });
      await expect(page.getByText("Playing it to your simulated audience").first()).toBeVisible({ timeout: 15_000 });
      await expect(status).toHaveText("Your 1,000 simulated viewers are ready");
      await expect(page.locator("[data-first-run-face]").first()).toHaveAttribute("data-first-run-face", "10");
      // No ready toast (F5): the first Test starts by itself; the ring and the status line say it.
      await expect(page.getByText("Your simulated audience is ready")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Test a video you haven't posted/ })).toHaveCount(0);
      if (v.name === "phone") await phoneFits(page);
      await shot(page, `${v.name}-3-playing`);

      // Analyze answers with the stored result's id; the provider names the first result by it.
      state.release();
      await expect.poll(() => state.posts.find((p) => p.action === "test_done")).toEqual({ action: "test_done", resultId: RESULT_ID });
      await expect(page.getByText("A third leave by 0:03.")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText("20%", { exact: true })).toBeVisible();
      await expect(page.getByText("604", { exact: true })).toBeVisible();
      await expect(page.getByText("views so far", { exact: true })).toBeVisible();
      // On Home the card turns into the result, which says it: no toast (F5).
      await expect(page.getByText("Your first result is in", { exact: true })).toHaveCount(0);
      // The upload row, now the first result is in (F8).
      await expect(page.getByRole("button", { name: /Test a video you haven't posted/ })).toContainText("Play it to your 1,000 simulated viewers");
      if (v.name === "phone") {
        await phoneFits(page);
        expect(await skillsWholeOrGone(page), "the skills card at 390×844").toBe("whole");
      }
      await shot(page, `${v.name}-4-result`);
      // Still none after the shot (it arrived while on Home).
      await expect(page.getByText("Your first result is in", { exact: true })).toHaveCount(0);

      await status.click();
      const ready = page.getByRole("dialog");
      await expect(ready.getByRole("heading", { name: "Your audience is ready", exact: true })).toBeVisible();
      // The ring full with the face in it (as while building); the figure under it, in the step name's place.
      await expect(ready.locator("[data-building-ring]")).toHaveAttribute("data-lit", "10");
      await expect(ready.locator("[data-building-ring]")).toHaveText("S");
      await expect(ready.getByText("1,000 simulated viewers", { exact: true })).toBeVisible();
      // What it was built from; the result is said once, by the button.
      await expect(ready.getByText("Built from 12 of your videos.", { exact: true })).toBeVisible();
      await expect(ready.getByText(/result is in/)).toHaveCount(0);
      await sheetButtons(ready, "See your first result");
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
      expect(state.offsite, "requests to another origin").toEqual([]);
      console.log(`[${v.name}] posts: ${state.posts.map((p) => p.action).join(", ")}`);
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
      if (v.name === "phone") {
        await phoneFits(page, "form[data-first-run-task]");
        await skillsWholeOrGone(page);
      }
      await shot(page, `${v.name}-7-niche`);

      // "Add your account instead": part 1's account step, compact, inside the card: its label names it, no second h1;
      // the face still clears the menu, and the step shows whole above the field.
      await page.getByRole("button", { name: "Add your account instead" }).click();
      const account = page.locator("section[data-first-run-account]");
      await expect(account).toBeVisible();
      await expect(account.getByText("What's your account?", { exact: true })).toBeVisible();
      await expect(account.getByLabel("Your @")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      if (v.name === "phone") {
        await phoneFits(page, "section[data-first-run-account]");
        await skillsWholeOrGone(page);
      }
      await shot(page, `${v.name}-10-account-step`);
      await account.getByRole("button", { name: "I don't have an account yet" }).click();
      await expect(page.locator("section[data-first-run-account]")).toHaveCount(0);

      await page.getByLabel("What's your niche?").fill("busy parents who meal-prep");
      await page.getByRole("button", { name: "Build my audience", exact: true }).click();
      await expect(page.locator("[data-first-run-status]")).toHaveText("Building your audience from your niche", { timeout: 10_000 });
      expect(state.posts).toContainEqual({ action: "niche", description: "busy parents who meal-prep" });
      // No account: the first Test is a video of theirs from the start (the card asks for it while the audience builds).
      await expect(page.getByText("Your first video")).toBeVisible();
      await expect(page.getByText("Add one to test it on them")).toBeVisible();
      state.stage = "ready";
      await expect(page.locator("[data-first-run-status]")).toHaveText("Your 1,000 simulated viewers are ready", { timeout: 10_000 });
      await expect(page.getByText("Your simulated audience is ready")).toHaveCount(0);
      await expect(page.getByText("Your first video")).toBeVisible();
      await expect(page.getByText("Add one to test it on them")).toBeVisible();
      await expect(page.getByRole("button", { name: "Choose a video" })).toBeVisible();
      // No video yet: nothing is claimed or played.
      expect(state.analyze).toHaveLength(0);
      expect(state.posts.map((p) => p.action)).not.toContain("test_started");
      if (v.name === "phone") {
        await phoneFits(page);
        // "Choose a video" stands under the words, full width: no line of the card wraps beside it.
        await cardLinesOneEach(page);
        expect(await skillsWholeOrGone(page)).toBe("whole");
      }
      await shot(page, `${v.name}-8-first-video`);
      expect(log.pageErrors, "uncaught exceptions").toEqual([]);
      expect(state.offsite, "requests to another origin").toEqual([]);
    });

    test("a stopped build: the problem card, the face all pale, and the sheet is a short title, its reason and Done", async ({ page }) => {
      const state: State = { ...fresh(), stage: "thin" };
      const log = watch(page);
      await stub(page, state);
      await page.goto("/?funnel=v3");
      await page.goto("/home?funnel=paid");
      const thin = "We couldn't read @meals.with.sierra. It may be private or have no posts yet.";
      const status = page.locator("[data-first-run-status]");
      await expect(status).toHaveText(thin);
      await expect(status).toHaveAttribute("data-first-run-status", "problem");
      await expect(page.locator("section[data-first-run-problem=thin]")).toBeVisible();
      await expect(page.getByRole("button", { name: "Use a different @" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Describe your niche instead" })).toBeVisible();
      // A stopped build lights no arc (owner's open item): all pale, not the step it got to.
      await expect(page.locator("[data-first-run-face]").first()).toHaveAttribute("data-first-run-face", "0");
      if (v.name === "phone") await phoneFits(page);

      await status.click();
      const sheet = page.getByRole("dialog");
      await expect(sheet.getByRole("heading", { name: "We couldn't read @meals.with.sierra", exact: true })).toBeVisible();
      await expect(sheet.getByText("It may be private or have no posts yet.", { exact: true })).toBeVisible();
      // No promise: no ring, no steps; one Done (beside the sheet's keyboard-only Close, as every sheet has).
      await expect(sheet.locator("[data-building-ring]")).toHaveCount(0);
      await expect(sheet.locator("[data-step]")).toHaveCount(0);
      await sheetButtons(sheet, "Done");
      await shot(page, `${v.name}-9-stopped-sheet`);
      // The sheet drops a click in its first 320 ms (`SETTLE_MS`, answer-sheet.tsx): Done is pressed after it.
      await page.waitForTimeout(400);
      await sheet.getByRole("button", { name: "Done", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      // Nothing was sent for it.
      expect(state.posts).toEqual([]);
      expect(log.pageErrors, "uncaught exceptions").toEqual([]);
      expect(state.offsite, "requests to another origin").toEqual([]);
    });

    test("the first result lands off Home: one toast under the top bar, View opens it", async ({ page }) => {
      // The first Test plays in another tab (or from before a reload) as the buyer opens Library; its result lands there.
      const state: State = { ...fresh(), stage: "running" };
      const log = watch(page);
      await stub(page, state);
      await page.goto("/?funnel=v3");
      // This tab reads the Test playing first (a result already in at the first read did not arrive here: no toast).
      const firstRead = page.waitForResponse((r) => r.url().includes("/api/funnel/first-run") && r.request().method() === "GET");
      await page.goto("/library");
      await firstRead;
      const toast = page.getByRole("alert").filter({ hasText: "Your first result is in" });
      state.resultId = RESULT_ID;
      state.stage = "result";
      // The read asks every 10 s while the Test plays.
      await expect(toast).toBeVisible({ timeout: 20_000 });
      // On a phone the stack stands 8 under the top bar's band, never over Menu and New chat (F5).
      const box = await page.locator('[aria-label="Notifications"]').boundingBox();
      if (v.name === "phone") {
        const band = await page.locator('[data-part="band"]').first().boundingBox();
        expect(band, "the top bar's band").not.toBeNull();
        expect(box!.y, "the toast is under the top bar").toBeGreaterThanOrEqual(band!.y + band!.height + 8 - 0.5);
      } else {
        expect(box!.y).toBe(16);
      }
      await shot(page, `${v.name}-11-result-toast-off-home`);
      await toast.getByRole("button", { name: "View", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/simulation/${RESULT_ID}$`));
      await expect.poll(() => state.posts.map((p) => p.action)).toContain("result_seen");
      // Nothing ran here: the Test was another tab's.
      expect(state.analyze).toHaveLength(0);
      expect(log.pageErrors, "uncaught exceptions").toEqual([]);
      expect(state.offsite, "requests to another origin").toEqual([]);
    });

    test("a Test sent from the field while the audience builds waits, then goes after the first", async ({ page }) => {
      const state: State = { ...fresh(), stage: "read4" };
      state.release();
      const log = watch(page);
      const madeThreads: string[] = [];
      page.on("request", (r) => {
        if (r.url().includes("/api/threads/new")) madeThreads.push(r.url());
      });
      await stub(page, state);
      await page.goto("/?funnel=v3");
      await page.goto("/home?funnel=paid");
      await expect(page.locator("[data-first-run-status]")).toHaveText("Building your audience · 4 videos read");
      // No upload row before the first result is in (F8): the field takes the video.
      const uploadRow = page.getByRole("button", { name: /Test a video you haven't posted/ });
      await expect(uploadRow).toHaveCount(0);

      // Arm the Test skill, paste a link, send: held for the audience (no chat made, nothing run).
      await page.getByRole("button", { name: "Before you post" }).click();
      await page.locator('[data-part="skill-guide"]').getByRole("button", { name: "Simulate", exact: true }).click();
      const field = page.locator('[data-part="dock"]').getByRole("textbox");
      await field.fill(HELD);
      await page.getByRole("button", { name: "Send to simulate" }).click();
      await expect(field).toHaveValue("");
      const held = await page.evaluate(() => JSON.parse(localStorage.getItem("attila.firstRun.held") ?? "null") as { test?: unknown; userId?: unknown } | null);
      expect(held).toMatchObject({ test: { kind: "link", url: HELD }, userId: "u-e2e" });
      // The field's own toast says where it went (the card's line says the same, so the toast is found by its role).
      await expect(page.getByRole("alert").filter({ hasText: "Runs when your audience is ready" })).toBeVisible();
      expect(madeThreads, "no chat made for a held Test").toEqual([]);
      expect(state.analyze).toHaveLength(0);

      // Ready: the first Test (the latest post) goes first, then the held one in a chat of its own, pinned to the audience.
      state.stage = "ready";
      await expect.poll(() => state.analyze.length, { timeout: 20_000 }).toBe(2);
      expect(state.analyze[0]).toMatchObject({ input_mode: "video_url", video_url: LATEST });
      expect(state.analyze[1]).toMatchObject({ input_mode: "video_url", video_url: HELD, thread_id: "t-e2e" });
      expect(state.pins.map((p) => p.body)).toEqual([{ active_audience_id: "aud-e2e" }, { active_audience_id: "aud-e2e" }]);
      expect(state.posts.filter((p) => p.action === "test_started")).toHaveLength(1);
      expect(state.posts.find((p) => p.action === "test_done")).toEqual({ action: "test_done", resultId: RESULT_ID });
      await expect(page.getByText("Your video's result is in")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole("button", { name: "Library" })).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem("attila.firstRun.held"))).toBeNull();
      // The first result in: the row is there for the next one.
      await expect(uploadRow).toContainText("Play it to your 1,000 simulated viewers");
      expect(log.pageErrors, "uncaught exceptions").toEqual([]);
      expect(state.offsite, "requests to another origin").toEqual([]);
    });
  });
}

test.describe("a small phone (375×667)", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("the result, the niche, the account step, the building: the skills card whole or left out, never cut", async ({ page }) => {
    test.setTimeout(90_000);
    // The result first (the first Test ran before this page): nothing plays here.
    const state: State = { ...fresh(), stage: "result", resultId: RESULT_ID };
    const log = watch(page);
    await stub(page, state);
    await page.goto("/?funnel=v3");
    await page.goto("/home?funnel=paid");
    const status = page.locator("[data-first-run-status]");
    const said: Record<string, "whole" | "gone"> = {};

    await expect(page.getByText("A third leave by 0:03.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Open", exact: true })).toBeVisible();
    await phoneFits(page);
    said.result = await skillsWholeOrGone(page);
    await shot(page, "small-1-result");
    // Already in at this tab's first read: no toast on Home (the card says it), not even while the shell rehydrates.
    await expect(page.getByText("Your first result is in", { exact: true })).toHaveCount(0);

    // The building state (the account read, 4 videos in).
    state.stage = "read4";
    await page.reload();
    await expect(status).toHaveText("Building your audience · 4 videos read", { timeout: 10_000 });
    await phoneFits(page);
    said.building = await skillsWholeOrGone(page);
    await shot(page, "small-4-building");

    // No account: the niche card, then the account step inline.
    state.noAccount = true;
    state.stage = "niche";
    await page.reload();
    await expect(status).toHaveText("Add your niche to build your audience", { timeout: 10_000 });
    await expect(page.getByLabel("What's your niche?")).toBeVisible();
    await phoneFits(page, "form[data-first-run-task]");
    said.niche = await skillsWholeOrGone(page);
    await shot(page, "small-2-niche");

    await page.getByRole("button", { name: "Add your account instead" }).click();
    await expect(page.locator("section[data-first-run-account]")).toBeVisible();
    await phoneFits(page, "section[data-first-run-account]");
    said.account = await skillsWholeOrGone(page);
    await shot(page, "small-3-account-step");

    console.log("[375×667] the skills card:", JSON.stringify(said));
    expect(state.analyze, "nothing played").toHaveLength(0);
    expect(log.pageErrors, "uncaught exceptions").toEqual([]);
    expect(state.offsite, "requests to another origin").toEqual([]);
  });
});

test.describe("a second tab", () => {
  test.use({ viewport: VIEWPORTS[1].viewport });

  test("both read ready; the second tab's claim is refused (409) and it plays nothing", async ({ page, context }) => {
    test.setTimeout(90_000);
    // The first tab's Test is held open; the read lags its claim (still "ready"), as when both tabs read before it.
    const state: State = { ...fresh(), stage: "ready", claimLag: true };
    await stub(page, state);
    await page.goto("/?funnel=v3");
    await page.goto("/home?funnel=paid");
    await expect.poll(() => state.analyze.length, { timeout: 15_000 }).toBe(1);
    expect(state.posts.filter((p) => p.action === "test_started")).toHaveLength(1);
    expect(state.stage, "the read still lags the first claim").toBe("ready");

    const second = await context.newPage();
    const claims: number[] = [];
    const played: string[] = [];
    second.on("response", (r) => {
      const req = r.request();
      if (r.url().includes("/api/funnel/first-run") && req.method() === "POST" && json(req.postData()).action === "test_started") claims.push(r.status());
    });
    second.on("request", (r) => {
      if (r.url().includes("/api/analyze") || r.url().includes("/api/threads/new")) played.push(r.url());
    });
    await stub(second, state);
    await second.goto("/home");
    await expect.poll(() => claims, { timeout: 15_000 }).toEqual([409]);
    // Refused: nothing runs there; the read now says what the server knows, so it shows the Test playing, not a failure.
    await expect(second.getByText("Playing it to your simulated audience").first()).toBeVisible({ timeout: 10_000 });
    await expect(second.getByRole("button", { name: "Try again" })).toHaveCount(0);
    expect(played, "the refused tab made no chat and played nothing").toEqual([]);

    // The first tab's Test answers: one result, seen in both tabs.
    state.release();
    await expect(page.getByText("A third leave by 0:03.")).toBeVisible({ timeout: 15_000 });
    await expect(second.getByText("A third leave by 0:03.")).toBeVisible({ timeout: 15_000 });
    expect(state.analyze).toHaveLength(1);
    expect(state.posts.filter((p) => p.action === "test_started")).toHaveLength(2);
    expect(played).toEqual([]);
    expect(state.offsite, "requests to another origin").toEqual([]);
  });
});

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
  expect(state.offsite, "requests to another origin").toEqual([]);
});
