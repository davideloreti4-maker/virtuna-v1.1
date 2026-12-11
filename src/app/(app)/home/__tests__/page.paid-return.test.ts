/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
vi.mock("@/components/app/home/home-page-layout", () => ({ HomePageLayout: () => null }));
vi.mock("@/components/analytics/funnel-view", () => ({ FunnelView: () => null }));

import HomePage from "../page";

describe("/home after Whop", () => {
  it("a failed off-site payment never shows Home", async () => {
    await expect(HomePage({ searchParams: Promise.resolve({ funnel: "paid", status: "failed" }) })).rejects.toThrow(
      "NEXT_REDIRECT /start?step=locked&payment=failed",
    );
  });
  it("a paid return renders Home", async () => {
    await expect(HomePage({ searchParams: Promise.resolve({ funnel: "paid" }) })).resolves.toBeTruthy();
  });
});
