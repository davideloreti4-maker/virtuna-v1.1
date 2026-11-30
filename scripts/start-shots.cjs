#!/usr/bin/env node
/* /start shots (plan 01-start-and-profile, Task 10): every screen of the questions and the account, signed
 * out, at phone 393x852 and desktop 1440x900, device scale 2. Each screen opens with its answers already in
 * local storage (maven.start.v1), as a returning visitor has them. Supabase's send-code call is answered here,
 * so no email is ever sent (and the address is on example.com).
 *
 *   node scripts/start-shots.cjs --out <dir> [--base http://127.0.0.1:3031] [--theme light|dark]
 */
const { chromium } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const next = process.argv[i + 1];
  return next && !next.startsWith("--") ? next : true;
}

const outDir = arg("out", null);
const base = arg("base", "http://127.0.0.1:3031");
const theme = arg("theme", "light");
if (!outDir || !["light", "dark"].includes(theme)) {
  console.error("usage: start-shots.cjs --out <dir> [--base url] [--theme light|dark]");
  process.exit(2);
}

const TIKTOK = { platforms: ["tiktok"], tiktokHandle: "niacooks", nicheSource: "typed" };
const ALL = { ...TIKTOK, niche: "budget meals for students", goal: "growth" };
const SCREENS = [
  { name: "2-platform-empty", step: "platform", stored: null },
  { name: "2-platform", step: "platform", stored: { ...TIKTOK, step: "platform" } },
  { name: "3-niche", step: "niche", stored: { ...TIKTOK, step: "niche" }, act: (page) => page.getByLabel("What your videos are about").fill("budget meals for students") },
  { name: "3-niche-empty-no-handle", step: "niche", stored: { platforms: ["instagram"], nicheSource: "typed", step: "niche" } },
  { name: "4-goal", step: "goal", stored: { ...ALL, step: "goal" } },
  { name: "5-account-email", step: "account", stored: { ...ALL, step: "account" }, act: (page) => page.getByLabel("Email", { exact: true }).fill("nia@example.com") },
  {
    name: "5-account-code",
    step: "account",
    stored: { ...ALL, step: "account" },
    act: async (page) => {
      await page.getByLabel("Email", { exact: true }).fill("nia@example.com");
      await page.getByRole("button", { name: "Send my code" }).click();
      await page.getByLabel("6-digit code").fill("419");
    },
  },
];
const VIEWS = { phone: { width: 393, height: 852 }, desktop: { width: 1440, height: 900 } };

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  let otpAnswered = 0;
  try {
    for (const [view, viewport] of Object.entries(VIEWS)) {
      for (const screen of SCREENS) {
        const context = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: theme });
        await context.addInitScript(
          ([key, value, themeChoice]) => {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
            // The new look paints dark from the stored choice, not from the OS scheme (src/lib/theme/theme.ts).
            localStorage.setItem("maven-theme", themeChoice);
          },
          ["maven.start.v1", screen.stored ? JSON.stringify(screen.stored) : null, theme],
        );
        await context.route("**/auth/v1/otp**", (route) => {
          otpAnswered += 1;
          return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
        });
        const page = await context.newPage();
        await page.goto(`${base}/start?step=${screen.step}`, { waitUntil: "networkidle" });
        await page.locator("h1").first().waitFor();
        if (screen.act) await screen.act(page);
        const file = path.join(outDir, `${screen.name}-${view}-${theme}.png`);
        await page.screenshot({ path: file, animations: "disabled", caret: "hide" });
        console.log(file);
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  if (otpAnswered !== Object.keys(VIEWS).length) {
    console.error(`the send-code call was answered ${otpAnswered} times, expected ${Object.keys(VIEWS).length}: check its address`);
    process.exit(1);
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
