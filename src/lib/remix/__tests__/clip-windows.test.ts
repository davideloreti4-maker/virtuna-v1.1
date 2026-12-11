import { describe, expect, it } from "vitest";
import { buildRemixPageModel } from "../page-model";
import { clipWindows, stillAt, windowAfter, windowAt } from "../clip-windows";
import { TOM_ANSWER, TOM_BLUEPRINT_ID, tomCard } from "./fixtures/tom";

/** The @tom run's media as the page gets them: 6 clips (2/1/1/4/4/4 s from 0, 2, 3, 4, 9, 13) and 30 stills over 19 s. */
const { media } = buildRemixPageModel({ blueprintId: TOM_BLUEPRINT_ID, card: tomCard(2), answer: TOM_ANSWER });
const windows = clipWindows(media.clips);

describe("clipWindows", () => {
  it("one window per clip, as predicted, in time order", () => {
    expect(windows.map((w) => [w.start, w.duration, w.url])).toEqual([
      [0, 2, "/f/c0.mp4"], [2, 1, "/f/c1.mp4"], [3, 1, "/f/c2.mp4"], [4, 4, "/f/c3.mp4"], [9, 4, "/f/c4.mp4"], [13, 4, "/f/c5.mp4"],
    ]);
  });

  it("a measured length beats the prediction: a clip the budget cut short shrinks its window", () => {
    const measured = clipWindows(media.clips, { "/f/c3.mp4": 2.5 });
    expect(measured[3]).toEqual({ url: "/f/c3.mp4", start: 4, duration: 2.5 });
    expect(windowAt(measured, 6.6)).toBeNull();
  });

  it("a clip that failed has no window: its time goes back to the stills", () => {
    const left = clipWindows(media.clips, {}, new Set(["/f/c4.mp4"]));
    expect(left.map((w) => w.url)).not.toContain("/f/c4.mp4");
    expect(windowAt(left, 10)).toBeNull();
  });

  it("no clips, no windows", () => {
    expect(clipWindows([])).toEqual([]);
    expect(windowAt([], 3)).toBeNull();
    expect(windowAfter([], 3)).toBeNull();
  });
});

describe("windowAt / windowAfter", () => {
  it("the window covering a time, half-open: at its end the next one (or none) takes over", () => {
    expect(windowAt(windows, 0)?.url).toBe("/f/c0.mp4");
    expect(windowAt(windows, 1.99)?.url).toBe("/f/c0.mp4");
    expect(windowAt(windows, 2)?.url).toBe("/f/c1.mp4");
    expect(windowAt(windows, 7.99)?.url).toBe("/f/c3.mp4");
    expect(windowAt(windows, 8)).toBeNull();
    expect(windowAt(windows, 17)).toBeNull();
  });

  it("the next window strictly ahead: what a gap preloads", () => {
    expect(windowAfter(windows, 8.5)?.url).toBe("/f/c4.mp4");
    expect(windowAfter(windows, 9)?.url).toBe("/f/c5.mp4");
    expect(windowAfter(windows, 18)).toBeNull();
  });
});

describe("stillAt", () => {
  it("the last still at or before the time, the first before any", () => {
    // stills at (i + 0.5) * 19 / 30: 0.317, 0.95, …
    expect(stillAt(media.scrub, 0)).toBe("/f/s0.jpg");
    expect(stillAt(media.scrub, 0.95)).toBe("/f/s1.jpg");
    expect(stillAt(media.scrub, 8.5)).toBe("/f/s12.jpg");
    expect(stillAt(media.scrub, 19)).toBe("/f/s29.jpg");
  });

  it("none without stills", () => {
    expect(stillAt([], 4)).toBeNull();
  });
});
