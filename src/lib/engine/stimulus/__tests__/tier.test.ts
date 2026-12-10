/**
 * IN-02 — `resolveSim1Tier` pure tier rule (RED until Wave 1 lands `../tier`).
 *
 * The SIM-1 tier is resolved purely from the stimulus kind (D-03): audio-bearing
 * video → Max, everything else → Flash. No mocks, no model call — a pure function.
 *
 * NOTE: omni-**flash** (the model name) ≠ SIM-1-**Flash** (the tier). The READ after
 * either tier is text, so both map to the `sim1.read` role; a person-video is heard
 * upstream by the omni watch (profile-bake.ts), never by this map's model.
 *
 * Runner: `node ./node_modules/vitest/vitest.mjs run` (NEVER npm test / npx vitest).
 *
 * EXPECTED-RED: `../tier` does not exist until its Wave-1 implementation plan.
 */
import { afterEach, describe, it, expect, vi } from "vitest";

import { resolveSim1Tier, sim1ModelForTier } from "../tier";
import { roleModel } from "../../qwen/roles";

describe("sim1ModelForTier — the text READ's model", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("max → the sim1.read role, never omni (the READ is text; the watch heard the video)", () => {
    expect(sim1ModelForTier("max")).toBe(roleModel("sim1.read"));
    expect(sim1ModelForTier("max")).not.toBe(roleModel("omni.video"));
  });

  it("flash → the sim1.read role", () => {
    expect(sim1ModelForTier("flash")).toBe(roleModel("sim1.read"));
  });

  it("reads the role at call time on both tiers (QWEN_ROLE_SIM1_READ moves them)", () => {
    vi.stubEnv("QWEN_ROLE_SIM1_READ", "qwen3.8-flash");
    expect(sim1ModelForTier("max")).toBe("qwen3.8-flash");
    expect(sim1ModelForTier("flash")).toBe("qwen3.8-flash");
  });
});

describe("IN-02: resolveSim1Tier (pure)", () => {
  it("video → max (audio-bearing person-video)", () => {
    expect(resolveSim1Tier("video")).toBe("max");
  });

  it("text → flash", () => {
    expect(resolveSim1Tier("text")).toBe("flash");
  });

  it("file_text → flash", () => {
    expect(resolveSim1Tier("file_text")).toBe("flash");
  });

  it("image → flash (the reasoning model is vision-capable)", () => {
    expect(resolveSim1Tier("image")).toBe("flash");
  });
});
