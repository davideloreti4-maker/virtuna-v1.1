import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CalibrationEvidence } from "@/lib/audience/calibration";
import { CALIBRATION_PLAN } from "@/lib/audience/calibration-stages";

import type { AudienceBuildRow } from "../builds";
import { progressAfter, progressOfRow, progressWriter, type BuildProgress } from "../build-progress";

const NONE: BuildProgress = { step: 0, videos_read: 0, avatar_url: null, display_name: null, latest_cover_url: null };
const PLAN = CALIBRATION_PLAN;
const evidence = (videos: Array<{ coverUrl: string | null }>, extra: Partial<CalibrationEvidence> = {}) => ({
  event: "evidence" as const,
  data: {
    handle: "sierra",
    displayName: "Sierra Lane",
    avatarUrl: "https://cdn.example/s.jpg",
    followerCount: 1,
    heartCount: 1,
    videoCount: 1,
    videos: videos.map((v) => ({ ...v, views: 1 })),
    ...extra,
  } satisfies CalibrationEvidence,
});

describe("progressOfRow", () => {
  it("reads the five progress columns off the row", () => {
    const row = {
      step: 2,
      videos_read: 12,
      avatar_url: "https://cdn.example/a.jpg",
      display_name: "Sierra Lane",
      latest_cover_url: null,
      status: "running",
    } as AudienceBuildRow;
    expect(progressOfRow(row)).toEqual({
      step: 2,
      videos_read: 12,
      avatar_url: "https://cdn.example/a.jpg",
      display_name: "Sierra Lane",
      latest_cover_url: null,
    });
  });
});

describe("progressAfter", () => {
  it("counts the steps done, never back, and all three on done", () => {
    let p = progressAfter(NONE, { event: "stage", data: { name: PLAN[0]!, status: "active" } }, PLAN);
    expect(p.step).toBe(0);
    p = progressAfter(p, { event: "stage", data: { name: PLAN[0]!, status: "done" } }, PLAN);
    expect(p.step).toBe(1);
    p = progressAfter(p, { event: "stage", data: { name: PLAN[1]!, status: "done" } }, PLAN);
    expect(p.step).toBe(2);
    expect(progressAfter(p, { event: "stage", data: { name: PLAN[0]!, status: "done" } }, PLAN).step).toBe(2);
    expect(progressAfter(p, { event: "done", data: { audience: {} as never, reveal: null } }, PLAN).step).toBe(3);
  });

  it("a stage outside the plan changes nothing", () => {
    expect(progressAfter(NONE, { event: "stage", data: { name: "Something else", status: "done" } }, PLAN)).toBe(NONE);
  });

  it("takes the count, the face, the name and the newest cover from the evidence; https only", () => {
    const p = progressAfter(NONE, evidence([{ coverUrl: "https://cdn.example/c0.jpg" }, { coverUrl: null }]), PLAN);
    expect(p).toEqual({ step: 0, videos_read: 2, avatar_url: "https://cdn.example/s.jpg", display_name: "Sierra Lane", latest_cover_url: "https://cdn.example/c0.jpg" });
    const insecure = progressAfter(NONE, evidence([{ coverUrl: "http://cdn.example/c.jpg" }], { avatarUrl: "javascript:alert(1)" }), PLAN);
    expect(insecure.avatar_url).toBeNull();
    expect(insecure.latest_cover_url).toBeNull();
  });

  it("the literal 'https://' prefix only, as the table's check is (`like 'https://%'`, case-sensitive)", () => {
    const shouted = progressAfter(NONE, evidence([{ coverUrl: "HTTPS://cdn.example/c.jpg" }], { avatarUrl: "Https://cdn.example/a.jpg" }), PLAN);
    expect(shouted.avatar_url).toBeNull();
    expect(shouted.latest_cover_url).toBeNull();
    expect(shouted.videos_read).toBe(1);
  });

  it("a later, smaller partial never lowers the count or blanks the face", () => {
    const first = progressAfter(NONE, evidence([{ coverUrl: null }, { coverUrl: null }, { coverUrl: null }]), PLAN);
    const later = progressAfter(first, evidence([{ coverUrl: null }], { avatarUrl: "", displayName: "" }), PLAN);
    expect(later.videos_read).toBe(3);
    expect(later.avatar_url).toBe("https://cdn.example/s.jpg");
    expect(later.display_name).toBe("Sierra Lane");
  });

  it("status, error and fallback change nothing", () => {
    expect(progressAfter(NONE, { event: "status", data: { message: "x" } }, PLAN)).toBe(NONE);
    expect(progressAfter(NONE, { event: "error", data: { message: "x", retry: true } }, PLAN)).toBe(NONE);
    expect(progressAfter(NONE, { event: "fallback", data: { reason: "thin", message: "x" } }, PLAN)).toBe(NONE);
  });
});

describe("progressWriter", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("writes at most once a second, always the latest, and flushes what is pending", async () => {
    const writes: number[] = [];
    const w = progressWriter(async (p) => {
      writes.push(p.videos_read);
    });
    w.push({ ...NONE, videos_read: 1 });
    w.push({ ...NONE, videos_read: 2 });
    w.push({ ...NONE, videos_read: 3 });
    await vi.advanceTimersByTimeAsync(0);
    expect(writes).toEqual([1]);
    await vi.advanceTimersByTimeAsync(999);
    expect(writes).toEqual([1]);
    await vi.advanceTimersByTimeAsync(1);
    expect(writes).toEqual([1, 3]);
    w.push({ ...NONE, videos_read: 4 });
    await w.flush();
    expect(writes).toEqual([1, 3, 4]);
  });

  it("a failed write never throws into the run", async () => {
    const w = progressWriter(async () => {
      throw new Error("db down");
    });
    w.push(NONE);
    await expect(w.flush()).resolves.toBeUndefined();
  });

  it("a write that throws before it returns a promise never throws from push either", async () => {
    const w = progressWriter(() => {
      throw new Error("bad client");
    });
    expect(() => w.push(NONE)).not.toThrow();
    await expect(w.flush()).resolves.toBeUndefined();
  });

  it("a failed write does not stop the next one", async () => {
    const writes: number[] = [];
    let fail = true;
    const w = progressWriter(async (p) => {
      if (fail) {
        fail = false;
        throw new Error("db blip");
      }
      writes.push(p.videos_read);
    });
    w.push({ ...NONE, videos_read: 1 });
    await vi.advanceTimersByTimeAsync(1000);
    w.push({ ...NONE, videos_read: 2 });
    await w.flush();
    expect(writes).toEqual([2]);
  });

  it("writes one at a time, in order, and flush waits until the last one has landed", async () => {
    const started: number[] = [];
    const landed: number[] = [];
    const release: Array<() => void> = [];
    const w = progressWriter(
      (p) =>
        new Promise<void>((resolve) => {
          started.push(p.videos_read);
          release.push(() => {
            landed.push(p.videos_read);
            resolve();
          });
        }),
    );

    w.push({ ...NONE, videos_read: 1 });
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toEqual([1]);

    // The gap is over, so push 2 is due at once — but it may not start while write 1 is still in flight.
    await vi.advanceTimersByTimeAsync(1000);
    w.push({ ...NONE, videos_read: 2 });
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toEqual([1]);

    let flushed = false;
    const flushing = w.flush().then(() => {
      flushed = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(flushed).toBe(false);

    release[0]!();
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toEqual([1, 2]);
    expect(flushed).toBe(false);

    release[1]!();
    await flushing;
    expect(flushed).toBe(true);
    expect(landed).toEqual([1, 2]);
  });
});
