import { expect, test, type Page } from "@playwright/test";

/*
 * Funnel v3 on a production build, its server on preview. Placeholder env only (no .env file is read; nothing real is
 * reached), the same for the build and the server:
 *   NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder \
 *     NEXT_PUBLIC_APP_URL=http://127.0.0.1:3048 pnpm build
 *   NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder \
 *     NEXT_PUBLIC_APP_URL=http://127.0.0.1:3048 FUNNEL_V3=preview npx next start -H 127.0.0.1 -p 3048
 *   E2E_BASE_URL=http://127.0.0.1:3048 npx playwright test --config=e2e/playwright.config.ts --project=funnel-v3
 * One browser context per viewport. Nothing real is created: sign-in, the lead and the checkout are stubbed here, and
 * every request to another origin than the app's is answered here (Whop's script with an empty one; the rest aborted
 * and listed), so the run reaches no outside service.
 *
 * Whop's script is stubbed empty, so it "loads but does not initialise": the card step shows its title, asks Whop once
 * more with a new session (the one renewal) and then says the failed sentence. A real Whop form, 3DS, the iOS keyboard
 * and real Mobile Safari are not checked here (owner / live steps).
 */

const VIEWPORTS = [
  { name: "phone", viewport: { width: 390, height: 844 } },
  { name: "desktop", viewport: { width: 1440, height: 900 } },
] as const;

const SUPABASE = /127\.0\.0\.1:54321/;
const WHOP = /^https:\/\/([a-z0-9-]+\.)*whop\.com\//;
const FAILED = "Checkout didn't open. Try again in a minute.";
/** The locked screen's button (spec 2026-12-11, F3: the price is in the line under it, not in the button). */
const BUILD = { name: "Build my audience", exact: true } as const;

/** `plans`: each checkout request's plan, in order. */
type Stubs = { leads: unknown[]; checkouts: number; plans: string[]; offsite: string[] };

async function stub(page: Page, whop: "empty" | "abort" = "empty"): Promise<Stubs> {
  const s: Stubs = { leads: [], checkouts: 0, plans: [], offsite: [] };
  const app = new URL(test.info().project.use.baseURL ?? "http://127.0.0.1:3048").host;
  // Registered first, so every route below wins over it: any other origin is aborted and listed.
  await page.route(
    (url) => url.host !== app,
    (r) => (s.offsite.push(r.request().url()), r.abort()),
  );
  await page.route(WHOP, (r) => (whop === "abort" ? r.abort() : r.fulfill({ status: 200, contentType: "text/javascript", body: "" })));
  await page.route("**/auth/v1/signup**", (r) =>
    r.fulfill({
      json: {
        access_token: "e2e",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: "e2e",
        user: { id: "00000000-0000-4000-8000-0000000000e2", aud: "authenticated", role: "authenticated", is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
      },
    }),
  );
  await page.route("**/api/funnel", (r) => r.fulfill({ status: 204 }));
  await page.route("**/api/funnel/lead", async (r) => (s.leads.push(JSON.parse(r.request().postData() ?? "{}")), r.fulfill({ status: 204 })));
  // A new session id per call, as Whop makes one per checkout configuration, for the plan asked.
  await page.route("**/api/whop/checkout", (r) => {
    const planId = (JSON.parse(r.request().postData() ?? "{}") as { planId?: string }).planId ?? "starter";
    s.plans.push(planId);
    return r.fulfill({ json: { checkoutConfigId: `ch_e2e_${++s.checkouts}`, planId, trialApplied: true, trialDenied: false } });
  });
  return s;
}

/**
 * Console errors and uncaught exceptions. The placeholder Supabase's refused connections are left out; `expected` names
 * our own deliberate error lines a test causes (kept apart, and reported).
 */
function watchConsole(page: Page, expected: RegExp[] = []) {
  const out = { errors: [] as string[], expected: [] as string[] };
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const line = `${m.text()} @ ${m.location().url}`;
    if (SUPABASE.test(line)) return;
    (expected.some((e) => e.test(m.text())) ? out.expected : out.errors).push(line);
  });
  page.on("pageerror", (e) => out.errors.push(`pageerror: ${e.message}`));
  return out;
}

const shot = (page: Page, name: string, fullPage = false) =>
  page.screenshot({ path: `test-results/funnel-v3-${name}.png`, fullPage, animations: "disabled", caret: "hide" });

/** The page's ground under /start: dark (luminance of `<main>`'s background, 0–1). */
async function groundLuminance(page: Page): Promise<{ theme: string | undefined; luminance: number }> {
  return page.evaluate(() => {
    const [r, g, b] = getComputedStyle(document.querySelector("main")!).backgroundColor.match(/\d+(\.\d+)?/g)!.map(Number);
    return { theme: document.documentElement.dataset.theme, luminance: (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) / 255 };
  });
}

/** The locked screen's pinned bar (the sticky box around the visible "Build my audience"), in viewport px. */
async function pinnedBar(page: Page) {
  return page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "Build my audience" && b.offsetParent !== null).at(-1);
    let el: HTMLElement | null = button ?? null;
    while (el && getComputedStyle(el).position !== "sticky") el = el.parentElement;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, innerHeight: window.innerHeight };
  });
}

async function toLocked(page: Page, handle: string | null, goal: "More views" | "More sales" = "More views") {
  await page.goto("/?funnel=v3");
  await page.goto("/start");
  await page.getByText(goal).click();
  await expect(page).toHaveURL(/step=account/);
  if (handle === null) await page.getByRole("button", { name: "I don't have an account yet" }).click();
  else {
    await page.getByLabel("Your @").fill(handle);
    await page.getByRole("button", { name: "Continue" }).click();
  }
  await expect(page.getByRole("heading", { name: "Your audience is ready to build" })).toBeVisible();
}

for (const v of VIEWPORTS) {
  test.describe(`funnel v3 (${v.name})`, () => {
    test.use({ viewport: v.viewport });

    test("landing → goal → account → locked → email → card", async ({ page }) => {
      const s = await stub(page);
      const log = watchConsole(page, [/^\[funnel-v3\] Whop refused the checkout/]);
      await page.goto("/?funnel=v3");
      await page.getByRole("link", { name: /Try (Attila )?for \$1/ }).first().click();
      await expect(page).toHaveURL(/\/start\?step=goal$/);
      await expect(page.locator('[data-segment="on"]')).toHaveCount(1);
      await shot(page, `${v.name}-1-goal`);
      await page.getByText("More views").click();
      await expect(page).toHaveURL(/step=account/);
      await page.getByLabel("Your @").fill("sierra");
      // The field and the switch say it: no card repeating the @, no read-only line.
      await expect(page.getByText(/Attila reads your latest videos|Read only/)).toHaveCount(0);
      await shot(page, `${v.name}-2-account`);
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "Your audience is ready to build" })).toBeVisible();
      await expect(page.getByText("First Test: see your result")).toBeVisible();
      await expect(page.getByText("$1 for 3 days, then $49/mo. Cancel anytime.").filter({ visible: true }).first()).toBeVisible();
      await shot(page, `${v.name}-3-locked`, true);
      await page.getByRole("button", BUILD).first().click();
      await expect(page).toHaveURL(/pay=email/);
      // The one real case, between the timeline and the email.
      await expect(page.getByRole("dialog").getByText("2M views, then 604.", { exact: true })).toBeVisible();
      await expect(page.getByRole("dialog").getByText("@meals.with.sierra on TikTok", { exact: true })).toBeVisible();
      await page.getByLabel("Email").fill("e2e+v3@example.com");
      await shot(page, `${v.name}-4-email`);
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page).toHaveURL(/pay=card/);
      await expect(page.getByRole("heading", { name: "Start your trial" })).toBeVisible();
      await shot(page, `${v.name}-5-card`);
      await expect
        .poll(() => s.leads)
        .toEqual(
          expect.arrayContaining([expect.objectContaining({ goal: "grow" }), expect.objectContaining({ handle: "sierra" }), expect.objectContaining({ email: "e2e+v3@example.com" })]),
        );
      // The stubbed (empty) Whop script never initialises: one renewal, then the sentence. Not a crash.
      await expect(page.getByText(FAILED)).toBeVisible();
      expect(s.checkouts).toBe(2);
      await shot(page, `${v.name}-6-card-failed`);
      expect(log.errors, "console errors").toEqual([]);
      console.log(`[${v.name}] off-site requests aborted:`, s.offsite.length ? s.offsite : "none", "| expected error lines:", log.expected);
    });

    test("Back walks the sheet, then the steps; a reload keeps the step", async ({ page }) => {
      await stub(page);
      const log = watchConsole(page, [/^\[funnel-v3\] Whop refused the checkout/]);
      await page.goto("/?funnel=v3");
      await page.goto("/start");
      await page.getByText("More sales").click();
      await page.getByRole("button", { name: "I don't have an account yet" }).click();
      // Exact: the ready line also says "…built from your niche."
      await expect(page.getByText("Your niche", { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByText("Your niche", { exact: true })).toBeVisible();
      await page.getByRole("button", BUILD).first().click();
      await expect(page).toHaveURL(/pay=email/);
      await page.goBack();
      await expect(page).toHaveURL(/step=locked$/);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(log.errors, "console errors").toEqual([]);
    });

    test("a failed off-site payment comes back to the locked screen with the sentence", async ({ page }) => {
      await stub(page);
      const log = watchConsole(page);
      await page.goto("/?funnel=v3");
      await page.goto("/start");
      await page.getByText("More views").click();
      await page.getByRole("button", { name: "I don't have an account yet" }).click();
      await page.goto("/start?step=locked&payment=failed");
      // Said once on each layout: over the pinned button on the phone, over the first button on desktop.
      await expect(page.getByText("The payment didn't go through. Nothing was charged.").filter({ visible: true })).toHaveCount(1);
      expect(log.errors, "console errors").toEqual([]);
    });

    test("a fresh visitor's screens are dark; the header fills (two questions, Back alone after them); the @ field is 17 px", async ({ page }) => {
      await stub(page);
      const log = watchConsole(page);
      await page.goto("/?funnel=v3");
      await page.goto("/start");
      const segments = page.locator("[data-segment]");
      for (const [step, on] of [
        ["goal", 1],
        ["account", 2],
        ["locked", 0],
      ] as const) {
        if (step === "account") {
          await page.getByText("More views").click();
          await expect(page).toHaveURL(/step=account/);
          await expect(page.getByLabel("Your @")).toHaveCSS("font-size", "17px");
        }
        if (step === "locked") {
          await page.getByLabel("Your @").fill("sierra");
          await page.getByRole("button", { name: "Continue" }).click();
          await expect(page.getByRole("heading", { name: "Your audience is ready to build" })).toBeVisible();
        }
        const ground = await groundLuminance(page);
        expect(ground.theme, `${step}: <html data-theme>`).toBe("dark");
        expect(ground.luminance, `${step}: the ground's luminance`).toBeLessThan(0.15);
        await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
        if (step === "locked") {
          // Past the two questions: Back alone, no label, no bar.
          await expect(segments).toHaveCount(0);
          await expect(page.getByRole("progressbar")).toHaveCount(0);
          await expect(page.getByText("2 quick questions")).toHaveCount(0);
          continue;
        }
        await expect(segments).toHaveCount(2);
        await expect(page.locator('[data-segment="on"]'), `${step}: filled segments`).toHaveCount(on);
        const colours = await segments.evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
        expect(new Set(colours.slice(0, on)).size, `${step}: filled segments share a colour`).toBe(1);
        if (on < 2) expect(colours[on], `${step}: an empty segment differs from a filled one`).not.toBe(colours[0]);
      }
      expect(log.errors, "console errors").toEqual([]);
    });

    test("goal cards: Tab reaches them, Enter and Space pick and go on, arrows do nothing", async ({ page }) => {
      await stub(page);
      const log = watchConsole(page);
      await page.goto("/?funnel=v3");
      await page.goto("/start");
      const views = page.getByRole("radio", { name: /More views/ });
      const sales = page.getByRole("radio", { name: /More sales/ });
      await expect(views).toBeVisible();
      // Tab from the top of the page: the header's Back, then the first card, then the second.
      let tabs = 0;
      while (tabs < 4 && !(await views.evaluate((e) => e === document.activeElement))) {
        await page.keyboard.press("Tab");
        tabs++;
      }
      await expect(views).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(sales).toBeFocused();
      // Arrows: no pick, no move.
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(800);
      await expect(page).toHaveURL(/step=goal$/);
      await expect(views).toHaveAttribute("aria-checked", "false");
      await expect(sales).toHaveAttribute("aria-checked", "false");
      // Enter picks and goes on.
      await views.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/step=account/);
      // Back, then Space on the other card.
      await page.getByRole("button", { name: "Back" }).click();
      await expect(page).toHaveURL(/step=goal$/);
      await expect(views).toHaveAttribute("aria-checked", "true");
      await sales.focus();
      await page.keyboard.press(" ");
      await expect(page).toHaveURL(/step=account/);
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem("attila.funnel.v3") ?? "{}").goal)).toBe("sell");
      expect(log.errors, "console errors").toEqual([]);
    });

    test("the checkout sheet: white, its place on the screen, Back walks it, Close returns", async ({ page }) => {
      const s = await stub(page);
      const log = watchConsole(page, [/^\[funnel-v3\] Whop refused the checkout/]);
      await toLocked(page, "sierra");
      await page.getByRole("button", BUILD).first().click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("heading", { name: "How your trial works" })).toBeVisible();
      await expect(dialog).toHaveCSS("background-color", "rgb(255, 255, 255)");
      await expect(dialog.getByRole("heading", { name: "How your trial works" })).toHaveCSS("color", "rgb(25, 25, 24)");
      await page.waitForTimeout(400); // the slide / zoom in
      const box = (await dialog.boundingBox())!;
      if (v.name === "phone") {
        // A bottom sheet: full width, on the bottom edge.
        expect(box.x).toBe(0);
        expect(box.width).toBe(v.viewport.width);
        expect(Math.abs(box.y + box.height - v.viewport.height)).toBeLessThanOrEqual(1);
      } else {
        // A centred 480 px dialog.
        expect(box.width).toBe(480);
        expect(Math.abs(box.x + box.width / 2 - v.viewport.width / 2)).toBeLessThanOrEqual(1);
        expect(Math.abs(box.y + box.height / 2 - v.viewport.height / 2)).toBeLessThanOrEqual(1);
      }
      await dialog.getByLabel("Email").fill("e2e+v3@example.com");
      await dialog.getByRole("button", { name: "Continue" }).click();
      await expect(page).toHaveURL(/pay=card/);
      await expect(dialog.getByRole("heading", { name: "Start your trial" })).toBeVisible();
      // The browser's Back: card → email → the locked screen alone.
      await page.goBack();
      await expect(page).toHaveURL(/pay=email/);
      await expect(dialog.getByRole("heading", { name: "How your trial works" })).toBeVisible();
      await expect(dialog.getByLabel("Email")).toHaveValue("e2e+v3@example.com");
      await page.goBack();
      await expect(page).toHaveURL(/step=locked$/);
      await expect(dialog).toHaveCount(0);
      // "Change email" is the card step's own Back (it pushes the email step: the browser's Back then returns to the card).
      await page.getByRole("button", BUILD).first().click();
      await dialog.getByRole("button", { name: "Continue" }).click();
      await expect(page).toHaveURL(/pay=card/);
      await dialog.getByRole("button", { name: "Change email" }).click();
      await expect(page).toHaveURL(/pay=email/);
      await expect(dialog.getByLabel("Email")).toHaveValue("e2e+v3@example.com");
      // Close: back on the locked screen.
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(/step=locked$/);
      await expect(page.getByRole("heading", { name: "Your audience is ready to build" })).toBeVisible();
      expect(s.offsite.filter((u) => !SUPABASE.test(u) && !WHOP.test(u)), "other origins reached").toEqual([]);
      expect(log.errors, "console errors").toEqual([]);
    });

    test("the plan row: Change opens the plans under it; Pro renews the checkout for Pro; the card step mounts with it", async ({ page }) => {
      const s = await stub(page);
      const log = watchConsole(page, [/^\[funnel-v3\] Whop refused the checkout/]);
      await toLocked(page, "sierra");
      await page.getByRole("button", BUILD).first().click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByText("Creator, $49/mo")).toBeVisible();
      await expect.poll(() => s.plans).toEqual(["starter"]);
      const change = dialog.getByRole("button", { name: "Change plan" });
      await expect(change).toHaveText("Change");
      await expect(change).toHaveAttribute("aria-expanded", "false");
      // A 44 px tap target, however small the word: its layout height (a box measured during the dialog's zoom-in reads
      // 44 × 0.95).
      expect(await change.evaluate((el) => (el as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(44);
      await change.click();
      const plans = dialog.getByRole("radiogroup", { name: "Plans" });
      await expect(plans.getByRole("radio")).toHaveCount(3);
      await expect(plans.getByRole("radio", { name: /^Creator/ })).toHaveAttribute("aria-checked", "true");
      await shot(page, `${v.name}-4b-email-plans`);
      await plans.getByRole("radio", { name: /^Pro/ }).click();
      await expect(plans).toHaveCount(0);
      await expect(dialog.getByText("Pro, $99/mo")).toBeVisible();
      await expect.poll(() => s.plans).toEqual(["starter", "pro"]);
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem("attila.plan.v1") ?? "null"))).toEqual({ plan: "pro", annual: false });
      await dialog.getByLabel("Email").fill("e2e+v3@example.com");
      await dialog.getByRole("button", { name: "Continue" }).click();
      await expect(dialog.getByRole("heading", { name: "Start your trial" })).toBeVisible();
      // The stubbed Whop never initialises: the card step's one renewal is for Pro too, then the sentence.
      await expect(page.getByText(FAILED)).toBeVisible();
      expect(s.plans).toEqual(["starter", "pro", "pro"]);
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(page.getByText("$1 for 3 days, then $99/mo. Cancel anytime.").filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText("$1 for 3 days, then $49/mo. Cancel anytime.")).toHaveCount(0);
      expect(log.errors, "console errors").toEqual([]);
    });

    test("a pasted profile link becomes its handle and sets the switch", async ({ page }) => {
      await stub(page);
      const log = watchConsole(page);
      await page.goto("/?funnel=v3");
      await page.goto("/start");
      await page.getByText("More views").click();
      const field = page.getByLabel("Your @");
      await expect(field).toBeVisible();
      await field.evaluate((el, text) => {
        const data = new DataTransfer();
        data.setData("text/plain", text);
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      }, "https://www.instagram.com/sierra.eats/");
      await expect(field).toHaveValue("sierra.eats");
      await expect(page.getByRole("radio", { name: "Instagram" })).toHaveAttribute("aria-checked", "true");
      // No "doesn't look like a handle" (scoped: Next's route announcer is an empty role=alert too).
      await expect(page.locator("p[role=alert]")).toHaveCount(0);
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByText("@sierra.eats")).toBeVisible();
      await expect(page.getByText("Your account · Instagram")).toBeVisible();
      expect(log.errors, "console errors").toEqual([]);
    });

    test("Whop's script cannot load: the card step keeps its title, renews once, then says so", async ({ page }) => {
      const s = await stub(page, "abort");
      const log = watchConsole(page, [/^\[funnel-v3\] Whop refused the checkout/, /^Failed to load resource: net::ERR_FAILED/]);
      await toLocked(page, null);
      await page.getByRole("button", BUILD).first().click();
      await page.getByRole("dialog").getByLabel("Email").fill("e2e+v3@example.com");
      await page.getByRole("dialog").getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "Start your trial" })).toBeVisible();
      await expect(page.getByText(FAILED)).toBeVisible();
      expect(s.checkouts, "the first session and one renewal").toBe(2);
      await expect(page.getByRole("heading", { name: "Start your trial" })).toBeVisible();
      await shot(page, `${v.name}-7-card-whop-unreachable`);
      expect(log.errors, "console errors").toEqual([]);
      expect(log.expected.filter((l) => l.startsWith("[funnel-v3]")), "one refusal per session").toHaveLength(2);
    });
  });
}

/*
 * The pinned bar under 1024 px: at the top of the locked screen the last Set-up row and "Built on …" stand above it;
 * at the end of the scroll it sits on the bottom edge (no gap under it), on a phone and on tablet widths.
 */
const PINNED = [
  { name: "phone", viewport: { width: 390, height: 844 } },
  { name: "tablet-768", viewport: { width: 768, height: 1024 } },
  { name: "tablet-1023", viewport: { width: 1023, height: 768 } },
] as const;

for (const p of PINNED) {
  test.describe(`funnel v3 pinned bar (${p.name})`, () => {
    test.use({ viewport: p.viewport });

    test("the Set-up card and Built on stand above the pinned bar; the bar ends flush", async ({ page }) => {
      await stub(page);
      const log = watchConsole(page);
      await toLocked(page, "sierra");
      await page.waitForTimeout(300);
      const lastRow = page.getByRole("heading", { name: "Set up for you" }).locator("xpath=following-sibling::ul[1]/li[last()]");
      const builtOn = page.getByText(/^Built on [\d,]+ analyzed videos$/);
      const top = await pinnedBar(page);
      expect(top, "a pinned bar under 1024 px").not.toBeNull();
      expect(top!.bottom, "the pinned bar on the bottom edge").toBeCloseTo(top!.innerHeight, 0);
      await shot(page, `${p.name}-8-locked-top`);
      const row = (await lastRow.boundingBox())!;
      const built = (await builtOn.boundingBox())!;
      console.log(`[${p.name}] bar top ${top!.top}, last row bottom ${row.y + row.height}, Built on bottom ${built.y + built.height}`);
      if (p.name === "phone") {
        expect(row.y + row.height, "the last Set-up row above the bar").toBeLessThanOrEqual(top!.top);
        expect(built.y + built.height, "Built on above the bar").toBeLessThanOrEqual(top!.top);
      }
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(200);
      const end = (await pinnedBar(page))!;
      const doc = await page.evaluate(() => ({ scrollY: window.scrollY, max: document.documentElement.scrollHeight - window.innerHeight }));
      expect(doc.scrollY).toBe(doc.max);
      expect(end.bottom, "the bar on the bottom edge at the end of the scroll").toBeCloseTo(end.innerHeight, 0);
      await shot(page, `${p.name}-9-locked-end`);
      expect(log.errors, "console errors").toEqual([]);
    });
  });
}

test("FUNNEL_V3 off for this browser: the landing is as today", async ({ page, context }) => {
  await stub(page);
  await page.goto("/");
  await expect(page.locator("form[data-handle-field]").or(page.getByRole("link", { name: /Try (Attila )?for \$1/ })).first()).toBeVisible();
  // Nothing opted this browser in (`/?funnel=v3` sets the cookie), so v3 is off for it under preview. The start button's
  // address alone is the same either way (`/start`; v3 writes `?step=goal` once /start runs), so /start is opened too:
  // today's, never v3's first question. With FUNNEL_V3=on this test fails.
  expect((await context.cookies()).map((c) => c.name)).not.toContain("funnel_v3");
  for (const href of await page.getByRole("link", { name: /Try (Attila )?for \$1/ }).evaluateAll((as) => as.map((a) => a.getAttribute("href")))) {
    expect(href).not.toBe("/start?step=goal");
  }
  await page.goto("/start");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "What do you want from your next post?" })).toHaveCount(0);
  expect(new URL(page.url()).search).not.toContain("step=goal");
});
