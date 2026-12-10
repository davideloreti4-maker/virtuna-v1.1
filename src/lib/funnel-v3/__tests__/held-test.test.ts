/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn(async (..._args: unknown[]) => ({ error: null as null | { message: string } }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    storage: { from: (bucket: string) => ({ upload: (...args: unknown[]) => upload(bucket, ...args) }) },
  }),
}));

import {
  clearHeld,
  firstRunHoldOn,
  HELD_TTL_MS,
  holdLinkForFirstRun,
  holdUploadForFirstRun,
  readHeld,
  setFirstRunHold,
  subscribeHeld,
  writeHeld,
} from "../held-test";

afterEach(() => {
  clearHeld();
  setFirstRunHold(false);
  upload.mockClear();
  vi.restoreAllMocks();
});

describe("the held Test", () => {
  it("holds a link; a newer Test replaces it", () => {
    holdLinkForFirstRun("https://www.tiktok.com/@a/video/1");
    expect(readHeld()).toEqual({ kind: "link", url: "https://www.tiktok.com/@a/video/1" });
    holdLinkForFirstRun("https://www.tiktok.com/@a/video/2");
    expect(readHeld()).toEqual({ kind: "link", url: "https://www.tiktok.com/@a/video/2" });
  });

  it("an upload goes to the videos bucket first; the held Test is its storage path", async () => {
    const file = new File(["bytes"], "Take.MOV", { type: "video/quicktime" });
    expect(await holdUploadForFirstRun(file, "instagram")).toBe(true);
    expect(upload).toHaveBeenCalledWith("videos", expect.stringMatching(/^u1\/[\w-]+\.mov$/), file, { contentType: "video/quicktime", upsert: false });
    expect(readHeld()).toEqual({ kind: "upload", storagePath: expect.stringMatching(/^u1\//), platform: "instagram" });
  });

  it("a refused upload holds nothing", async () => {
    upload.mockResolvedValueOnce({ error: { message: "too big" } });
    expect(await holdUploadForFirstRun(new File(["b"], "a.mp4", { type: "video/mp4" }), "tiktok")).toBe(false);
    expect(readHeld()).toBeNull();
  });

  it("an old or unreadable entry is no held Test", () => {
    const now = Date.now();
    writeHeld({ kind: "link", url: "https://www.tiktok.com/@a/video/1" }, window.localStorage, now - HELD_TTL_MS - 1);
    expect(readHeld(window.localStorage, now)).toBeNull();
    window.localStorage.setItem("attila.firstRun.held", "{not json");
    expect(readHeld()).toBeNull();
    window.localStorage.setItem("attila.firstRun.held", JSON.stringify({ test: { kind: "upload" }, at: now }));
    expect(readHeld(window.localStorage, now)).toBeNull();
  });

  it("the hold switch, and who hears it", () => {
    const heard = vi.fn();
    const stop = subscribeHeld(heard);
    expect(firstRunHoldOn()).toBe(false);
    setFirstRunHold(true);
    expect(firstRunHoldOn()).toBe(true);
    holdLinkForFirstRun("https://www.tiktok.com/@a/video/1");
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    clearHeld();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  // A link is held when /api/analyze would take it (`parseVideoLink`, the rule the composer and the route share),
  // so a held link is never one that reads back as nothing once the field has been cleared.
  it("an http link the field takes is held as pasted; a text that is no video link is not held", () => {
    expect(holdLinkForFirstRun("http://www.tiktok.com/@a/video/3")).toBe(true);
    expect(readHeld()).toEqual({ kind: "link", url: "http://www.tiktok.com/@a/video/3" });
    expect(holdLinkForFirstRun("https://example.com/watch/1")).toBe(false);
    expect(readHeld()).toEqual({ kind: "link", url: "http://www.tiktok.com/@a/video/3" });
  });

  it("a browser that cannot keep it holds nothing (the field keeps the Test)", () => {
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(holdLinkForFirstRun("https://www.tiktok.com/@a/video/1")).toBe(false);
    expect(readHeld()).toBeNull();
  });

  it("an upload whose storage call throws holds nothing", async () => {
    upload.mockRejectedValueOnce(new Error("offline"));
    expect(await holdUploadForFirstRun(new File(["b"], "a.mp4", { type: "video/mp4" }), "tiktok")).toBe(false);
    expect(readHeld()).toBeNull();
  });
});
