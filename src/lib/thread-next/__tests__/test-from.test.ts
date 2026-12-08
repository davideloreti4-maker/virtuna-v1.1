import { afterEach, describe, expect, it } from "vitest";

import { TEST_FROM_MS, leaveTestFrom, takeTestFrom } from "../test-from";

const LINK = "https://www.tiktok.com/@budgetbites/video/7300000000000000001";

afterEach(() => {
  takeTestFrom();
});

describe("test-from — the video page leaves a Test for the next new chat", () => {
  it("a TikTok link is left and taken once", () => {
    expect(leaveTestFrom({ url: ` ${LINK} `, platform: "TikTok" }, 1000)).toBe(true);
    expect(takeTestFrom(2000)).toEqual({ url: LINK });
    expect(takeTestFrom(2000)).toBeNull();
  });

  it("an Instagram reel is left and taken once (spec 2026-12-07 §2-C)", () => {
    const reel = "https://www.instagram.com/reel/DgkqUK1xkF0/";
    expect(leaveTestFrom({ url: reel, platform: "Instagram" }, 1000)).toBe(true);
    expect(takeTestFrom(2000)).toEqual({ url: reel });
  });

  it("not a video link, or a link of another platform: nothing left, and an earlier hand-off is dropped", () => {
    leaveTestFrom({ url: LINK, platform: "tiktok" }, 1000);
    expect(leaveTestFrom({ url: "https://www.youtube.com/shorts/dQw4w9WgXcQ", platform: "youtube" }, 1000)).toBe(false);
    expect(takeTestFrom(1000)).toBeNull();
    expect(leaveTestFrom({ url: LINK, platform: "instagram" })).toBe(false);
    expect(leaveTestFrom({ url: "not a link", platform: "tiktok" })).toBe(false);
    expect(leaveTestFrom({ url: null, platform: "tiktok" })).toBe(false);
  });

  it("older than a minute, or from a clock ahead: not taken", () => {
    leaveTestFrom({ url: LINK, platform: "tiktok" }, 0);
    expect(takeTestFrom(TEST_FROM_MS + 1)).toBeNull();
    leaveTestFrom({ url: LINK, platform: "tiktok" }, 10_000);
    expect(takeTestFrom(5_000)).toBeNull();
  });
});
