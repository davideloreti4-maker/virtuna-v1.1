import { describe, expect, it, vi } from "vitest";

// vi.hoisted: vi.mock's factory is lifted above every other line, so a plain `const track` is not yet initialised when
// it runs.
const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/funnel-events", async (orig) => ({ ...(await orig<object>()), track }));

import { trackStep } from "../events";

describe("trackStep", () => {
  it("records funnel_step with the flow and the answers, never the handle or email", () => {
    trackStep("locked", { goal: "grow", platform: "tiktok", noAccount: false, handle: "sierra", email: "a@b.co" } as Record<string, unknown>);
    expect(track).toHaveBeenCalledWith("funnel_step", { step: "locked", flow: "v3", goal: "grow", platform: "tiktok", noAccount: false });
  });

  it("takes part 2's steps", () => {
    trackStep("first_test_sent");
    expect(track).toHaveBeenLastCalledWith("funnel_step", { step: "first_test_sent", flow: "v3" });
  });
});
