/**
 * THE METERING GUARD — a source scan, like route-wiring.test.ts, and it says so: it proves the seams
 * are PRESENT, not that they behave (usage-context, cost-ledger and metered-fetch tests cover that).
 * Its job is the regression a green suite never notices: a new route, client or scrape that spends
 * money the usage ledger never sees.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "../../..");
const API = join(SRC, "app/api");
const read = (path: string) => readFileSync(path, "utf8");
const sourceFiles = (dir: string) =>
  (readdirSync(dir, { recursive: true }) as string[])
    .map((f) => f.split("\\").join("/"))
    .filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__") && !f.includes("__mocks__") && !f.includes("_dormant"));

/** Routes whose handler runs inside a usage scope. Relative to `src/app/api`. */
const METERED_ROUTES = [
  "account-read/route.ts",
  "analyze/route.ts",
  "analyze/[id]/chat/route.ts",
  "audiences/calibrate/route.ts",
  "discover/route.ts",
  "tools/chat/route.ts",
  "tools/explore/route.ts",
  "tools/hooks/route.ts",
  "tools/ideas/route.ts",
  "tools/ideas/develop/route.ts",
  "tools/predict/route.ts",
  "tools/profile/route.ts",
  "tools/react/route.ts",
  "tools/read/route.ts",
  "tools/refine/route.ts",
  "tools/remix/run/route.ts",
  "tools/script/route.ts",
  "tools/simulate/route.ts",
];

/** Reads the verdict to show a balance; makes no model call or scrape. */
const VERDICT_ONLY = ["subscription/route.ts"];

const BILLING_CALL = /creditGate\(|chatGate\(|getCreditQuotaVerdict\(|checkCreditQuota\(|freeBuildRefusal\(|recordUsage\(|billUsage\(/;

describe("metering guard", () => {
  it.each(METERED_ROUTES)("%s exports POST through metered()", (rel) => {
    const src = read(join(API, rel));
    expect(src).toContain("export const POST = metered(handlePost);");
    expect(src).not.toMatch(/export async function POST\b/);
  });

  it("every route that gates, bills or reads a verdict is on the metered list", () => {
    const billing = sourceFiles(API)
      .filter((f) => f.endsWith("route.ts"))
      .filter((f) => BILLING_CALL.test(read(join(API, f))));
    expect(billing.filter((f) => !METERED_ROUTES.includes(f) && !VERDICT_ONLY.includes(f))).toEqual([]);
  });

  it("the chat route names its user and marks its turn delivered", () => {
    const src = read(join(API, "tools/chat/route.ts"));
    expect(src).toContain('noteUsageUser(user.id, "chat")');
    expect(src).toContain('markDelivered("chat")');
  });

  it("a skill dispatched in chat is tagged with the skill", () => {
    expect(read(join(SRC, "lib/tools/chat-agent-loop.ts"))).toContain("withUsageAction(");
  });

  it("every OpenAI client in src is metered", () => {
    const clients = sourceFiles(SRC).filter((f) => read(join(SRC, f)).includes("new OpenAI("));
    expect(clients.sort()).toEqual(["lib/ai/strategy-analysis.ts", "lib/ai/viral-explainer.ts", "lib/engine/qwen/client.ts"]);
    for (const f of clients) expect(read(join(SRC, f))).toContain("fetch: meteredFetch(");
  });

  it("every file in src that reads the DashScope key writes its calls' cost to the ledger", () => {
    const callers = sourceFiles(SRC).filter((f) => read(join(SRC, f)).includes("process.env.DASHSCOPE_API_KEY"));
    expect(callers).toContain("lib/engine/qwen/client.ts"); // the scan found the key readers at all
    const unmetered = callers.filter((f) => !/fetch: meteredFetch\(|recordCost\(|recordQwenUsage\(/.test(read(join(SRC, f))));
    expect(unmetered).toEqual([]);
  });

  it("Apify runs start only in the metered run helper or allowlisted offline paths", () => {
    // scrape-trending: an unscheduled cron, kept off on purpose (cost control). corpus: offline jobs.
    const ALLOWED = ["lib/scraping/apify-run.ts", "app/api/cron/scrape-trending/route.ts"];
    const starters = sourceFiles(SRC).filter((f) => /\.actor\([^)]*\)\s*\.(start|call)\(/.test(read(join(SRC, f))));
    expect(starters.filter((f) => !ALLOWED.includes(f) && !f.startsWith("lib/engine/corpus/"))).toEqual([]);
  });
});
