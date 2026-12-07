import { describe, expect, it } from "vitest";

import { runPlatform } from "@/lib/run-platform";

describe("runPlatform — the platform a run is written for", () => {
  it("an audience that names a platform decides it, whatever the profile says", () => {
    expect(runPlatform("instagram", ["tiktok"])).toBe("instagram");
    expect(runPlatform("youtube", ["instagram"])).toBe("youtube");
    expect(runPlatform("tiktok", ["instagram"])).toBe("tiktok");
  });

  it("the General audience (no platform) takes the platform the creator picked at /start", () => {
    expect(runPlatform(undefined, ["instagram", "tiktok"])).toBe("instagram");
    expect(runPlatform(null, ["instagram"])).toBe("instagram");
  });

  it("a described audience ('custom') names no platform either", () => {
    expect(runPlatform("custom", ["instagram"])).toBe("instagram");
  });

  it("skips profile values that are not a run platform", () => {
    expect(runPlatform(undefined, ["twitter", "youtube"])).toBe("youtube");
  });

  it("with no audience platform and no profile platform it is TikTok, as before", () => {
    expect(runPlatform(undefined)).toBe("tiktok");
    expect(runPlatform(undefined, [])).toBe("tiktok");
    expect(runPlatform(null, null)).toBe("tiktok");
    expect(runPlatform("custom", undefined)).toBe("tiktok");
  });
});
