/**
 * Which guard each seal site uses (spec part 2, "Unsealing paid buyers"): the product's sites seal an anonymous user
 * only without a plan (one plan read per request); the account's sites stay anonymous-only. Reads the source: a new
 * call site must be put on one of these lists on purpose.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const PRODUCT = [
  "app/api/analysis/[id]/route.ts",
  "app/api/analyze/[id]/stream/route.ts",
  "app/api/analyze/route.ts",
  "app/api/discover/route.ts",
  "app/api/threads/[id]/seals/[key]/route.ts",
  "app/api/threads/library/route.ts",
  "app/api/threads/open/route.ts",
  "app/api/tools/chat/route.ts",
  "app/api/tools/react/route.ts",
  "app/api/tools/simulate/route.ts",
  "lib/posted/route-gate.ts",
];
const ACCOUNT = [
  "app/(app)/earn/page.tsx",
  "app/(app)/profile/page.tsx",
  "app/(app)/settings/page.tsx",
  "app/api/earn/route.ts",
  "app/api/earn/whop/route.ts",
  "app/api/onboarding/start/route.ts",
  "app/api/profile/creator-profile/route.ts",
  "app/api/settings/account/delete/route.ts",
];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}
const read = (rel: string) => readFileSync(join(SRC, rel), "utf8");
const count = (text: string, call: string) => text.split(call).length - 1;

describe("seal sites", () => {
  it("every product site reads the plan-aware seal once, and never the bare one", () => {
    for (const rel of PRODUCT) {
      const text = read(rel);
      expect(count(text, "isProductSealed("), rel).toBe(1);
      expect(count(text, "isSealedVisitor("), rel).toBe(0);
    }
  });

  it("the bare seal is left only at the account's sites", () => {
    const bare = sources(SRC)
      .filter((p) => readFileSync(p, "utf8").includes("isSealedVisitor("))
      .map((p) => relative(SRC, p))
      .filter((rel) => rel !== "lib/onboarding/verdict-seal.ts" && rel !== "lib/onboarding/product-seal.ts");
    expect(bare.sort()).toEqual([...ACCOUNT].sort());
  });
});
