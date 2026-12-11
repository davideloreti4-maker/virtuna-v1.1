import { describe, expect, it } from "vitest";

import { CALIBRATION_PLAN, CALIBRATION_PLAN_DESCRIBED } from "@/lib/audience/calibration-stages";

import {
  cardOf,
  gotLine,
  greetingNameOf,
  litOf,
  NO_LOCAL,
  pollMsOf,
  sheetOf,
  statusOf,
  testsUpload,
  uploadRowOf,
} from "../first-run-state";
import type { FirstRunBuild, FirstRunData, FirstRunTest } from "../first-run-types";
import { FIRST_RUN_WORDS as W } from "../first-run-words";

const NOW = new Date("2026-12-10T12:00:00Z");
const TEST: FirstRunTest = { status: "waiting", subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null };
const BUILD: FirstRunBuild = {
  id: "b1", kind: "account", status: "running", step: 0, videosRead: 0, avatarUrl: null, displayName: null, coverUrl: null,
  audienceId: null, handle: "sierra", retrying: false,
};
/** The sheet's line while it builds, whole: what a buyer with an address reads. */
const BACKGROUND_WITH_MAIL = "About two minutes. It keeps going if you close Attila. We'll email you when it's ready.";
const fr = (over: Partial<FirstRunData> = {}, build: Partial<FirstRunBuild> | null = {}, test: Partial<FirstRunTest> = {}): FirstRunData => ({
  plan: true, goal: "grow", platform: "tiktok", handle: "sierra", noAccount: false,
  build: build === null ? null : { ...BUILD, ...build }, test: { ...TEST, ...test },
  email: { address: "a@b.co", confirmed: false, pending: true }, ...over,
});

describe("the ring", () => {
  it("lights 0, 3, 7, 10 by the steps done; all ten once done", () => {
    expect([0, 1, 2, 3].map((step) => litOf(fr({}, { step })))).toEqual([0, 3, 7, 10]);
    expect(litOf(fr({}, { status: "done", step: 2 }))).toBe(10);
    expect(litOf(fr({}, null))).toBe(0);
  });
  it("a build that stopped (thin, failed) is all pale, not the steps it got to", () => {
    expect(litOf(fr({}, { status: "thin", step: 1 }))).toBe(0);
    expect(litOf(fr({}, { status: "failed", step: 2 }))).toBe(0);
    expect(litOf(fr({ noAccount: true }, { kind: "described", status: "thin", step: 1 }))).toBe(0);
    // Retried after a failure of ours, it builds again: its steps light.
    expect(litOf(fr({}, { status: "running", step: 1, retrying: true }))).toBe(3);
  });
});

describe("the status line", () => {
  it("follows the build, word for word", () => {
    expect(statusOf(fr({ plan: false }, null))).toEqual({ text: W.status.startingTrial, tone: "quiet", busy: true });
    expect(statusOf(fr({}, { step: 0 })).text).toBe("Building your audience");
    expect(statusOf(fr({}, { step: 1, videosRead: 9 })).text).toBe("Building your audience · 9 videos read");
    expect(statusOf(fr({}, { status: "done", step: 3 }))).toEqual({ text: "Your 1,000 simulated viewers are ready", tone: "done", busy: false });
    expect(statusOf(fr({ noAccount: true }, { kind: "described", handle: null })).text).toBe("Building your audience from your niche");
    expect(statusOf(fr({}, { status: "queued", retrying: true })).text).toBe("Still building…");
    expect(statusOf(fr({}, { status: "thin" }))).toEqual({ text: "We couldn't read @sierra. It may be private or have no posts yet.", tone: "problem", busy: false });
    expect(statusOf(fr({}, { status: "failed" })).text).toBe("That's on our side. Try again.");
    expect(statusOf(fr({ noAccount: true, handle: null }, null)).text).toBe(W.status.nicheFirst);
  });
});

describe("It got", () => {
  it("the views, 'so far' under three days, left out when missing or 0", () => {
    expect(gotLine(604, "2026-12-09T12:00:00Z", NOW)).toEqual({ number: "604", unit: "views so far" });
    expect(gotLine(12_400, "2026-12-01T12:00:00Z", NOW)).toEqual({ number: "12.4K", unit: "views" });
    expect(gotLine(1, "2026-12-01T12:00:00Z", NOW)).toEqual({ number: "1", unit: "view" });
    expect(gotLine(0, "2026-12-09T12:00:00Z", NOW)).toBeNull();
    expect(gotLine(null, null, NOW)).toBeNull();
  });
});

describe("the first Test card", () => {
  it("waits for the audience, with the cover only once read", () => {
    expect(cardOf(fr({}, { videosRead: 0 }), NO_LOCAL, NOW)).toEqual({
      kind: "pending", head: "Your first Test · More views", title: "Your latest post", line: "Runs when your audience is ready",
      cover: null, running: false, failed: false, picks: false,
    });
    expect(cardOf(fr({}, { videosRead: 9, coverUrl: "https://cdn.example/c.jpg" }), NO_LOCAL, NOW)).toMatchObject({ cover: "https://cdn.example/c.jpg" });
  });

  it("plays, then shows the result with It got", () => {
    expect(cardOf(fr({}, { status: "done" }, { status: "running", subject: "latest" }), NO_LOCAL, NOW)).toMatchObject({ kind: "pending", line: "Playing it to your simulated audience", running: true });
    expect(cardOf(fr({ goal: "sell" }, { status: "done" }, { status: "done", subject: "latest", resultId: "r1", headline: "A third leave by 0:03.", completion: 20, views: 604, postedAt: "2026-12-09T12:00:00Z" }), NO_LOCAL, NOW)).toEqual({
      kind: "result", head: "Your first Test · More sales", title: "Your latest post", headline: "A third leave by 0:03.", completion: 20,
      got: { number: "604", unit: "views so far" }, resultId: "r1",
    });
  });

  it("a latest post that cannot be tested turns the card into the upload", () => {
    const card = cardOf(fr({}, { status: "done" }, { status: "ready" }), { ...NO_LOCAL, testFailure: "untestable" }, NOW);
    expect(card).toMatchObject({ kind: "pending", title: "Your first video", line: W.card.untestable, cover: null, picks: true });
    expect(cardOf(fr({}, { status: "done" }, { status: "ready" }), { ...NO_LOCAL, testFailure: "no_latest" }, NOW)).toMatchObject({ line: W.card.noLatest, picks: true });
  });

  it("our failure: the Test didn't finish, with Try again", () => {
    expect(cardOf(fr({}, { status: "done" }, { status: "ready" }), { ...NO_LOCAL, testFailure: "failed" }, NOW)).toMatchObject({ line: "The Test didn't finish.", failed: true });
    expect(cardOf(fr({}, { status: "done" }, { status: "failed" }), NO_LOCAL, NOW)).toMatchObject({ failed: true });
  });

  it("no account: the niche first; then the first video, held until ready", () => {
    expect(cardOf(fr({ noAccount: true, handle: null }, null), NO_LOCAL, NOW)).toEqual({ kind: "niche", ready: true });
    expect(cardOf(fr({ noAccount: true, handle: null, plan: false }, null), NO_LOCAL, NOW)).toEqual({ kind: "niche", ready: false });
    const described = fr({ noAccount: true, handle: null }, { kind: "described", handle: null });
    expect(cardOf(described, NO_LOCAL, NOW)).toMatchObject({ title: "Your first video", line: "Add one to test it on them", picks: true });
    const held = { ...NO_LOCAL, held: { kind: "upload" as const, storagePath: "u1/x.mp4", platform: "tiktok" as const } };
    expect(cardOf(described, held, NOW)).toMatchObject({ line: "Runs when your audience is ready", picks: false });
  });

  it("a build that could not read the account, or failed on our side: the problem card", () => {
    expect(cardOf(fr({}, { status: "thin" }), NO_LOCAL, NOW)).toEqual({ kind: "problem", problem: "thin", described: false });
    expect(cardOf(fr({}, { status: "failed" }), NO_LOCAL, NOW)).toEqual({ kind: "problem", problem: "failed", described: false });
  });
});

describe("the upload row", () => {
  const result = { status: "done" as const, subject: "latest" as const, resultId: "r1" };
  const link = { ...NO_LOCAL, held: { kind: "link" as const, url: "https://www.tiktok.com/@a/video/1" } };

  it("is not drawn before the first result is in: building, ready, the first Test playing, failed", () => {
    expect(uploadRowOf(fr(), NO_LOCAL)).toBeNull();
    expect(uploadRowOf(fr(), link)).toBeNull();
    expect(uploadRowOf(fr({}, { status: "done" }, { status: "ready" }), NO_LOCAL)).toBeNull();
    expect(uploadRowOf(fr({}, { status: "done" }, { status: "running" }), NO_LOCAL)).toBeNull();
    expect(uploadRowOf(fr({}, { status: "done" }, { status: "failed" }), NO_LOCAL)).toBeNull();
    expect(uploadRowOf(fr({}, { status: "done" }, { status: "done", resultId: null }), NO_LOCAL)).toBeNull();
  });
  it("once the first result is in: plays to the audience; a video of theirs going, playing", () => {
    expect(uploadRowOf(fr({}, { status: "done" }, result), NO_LOCAL)).toEqual({ line: "Play it to your 1,000 simulated viewers", busy: false });
    expect(uploadRowOf(fr({}, { status: "done" }, result), { ...NO_LOCAL, extraRunning: true })).toEqual({ line: "Playing it to your simulated audience", busy: true });
    // Held as the result lands: the provider sends it at once.
    expect(uploadRowOf(fr({}, { status: "done" }, result), link)).toEqual({ line: "Playing it to your simulated audience", busy: true });
  });
  it("is not drawn when the card itself takes the video", () => {
    expect(uploadRowOf(fr({ noAccount: true }, { kind: "described" }), NO_LOCAL)).toBeNull();
    expect(uploadRowOf(fr({ noAccount: true }, { kind: "described", status: "done" }, { ...result, subject: "upload" }), NO_LOCAL)).toBeNull();
    expect(uploadRowOf(fr({}, { status: "done" }), { ...NO_LOCAL, testFailure: "untestable" })).toBeNull();
    expect(uploadRowOf(fr({}, { status: "done" }, { ...result, subject: "upload" }), { ...NO_LOCAL, uploadFirst: true })).toBeNull();
  });
});

describe("the build sheet", () => {
  it("building: the step it is on with its count, how long, Look around; no checklist, no evidence card", () => {
    expect(sheetOf(fr({}, { step: 1, videosRead: 12, coverUrl: "https://cdn.example/c.jpg" }), NO_LOCAL)).toEqual({
      title: "Building your audience", stopped: false, lit: 3,
      caption: { name: CALIBRATION_PLAN[1], detail: "Step 2 of 3 · 12 videos read" },
      line: BACKGROUND_WITH_MAIL, button: { label: "Look around", action: "close" },
    });
  });
  it("building: no count before a video is read; the first step while queued; the last while it settles", () => {
    expect(sheetOf(fr({}, { status: "queued", step: 0 }), NO_LOCAL).caption).toEqual({ name: CALIBRATION_PLAN[0], detail: "Step 1 of 3" });
    expect(sheetOf(fr({}, { step: 2, videosRead: 1 }), NO_LOCAL).caption).toEqual({ name: CALIBRATION_PLAN[2], detail: "Step 3 of 3 · 1 video read" });
    expect(sheetOf(fr({}, { step: 3, videosRead: 30 }), NO_LOCAL).caption).toEqual({ name: CALIBRATION_PLAN[2], detail: "Step 3 of 3 · 30 videos read" });
  });
  it("building from a niche: its own step names, never a count", () => {
    const s = sheetOf(fr({ noAccount: true, handle: null }, { kind: "described", handle: null, step: 1, videosRead: 8 }), NO_LOCAL);
    expect(s.caption).toEqual({ name: CALIBRATION_PLAN_DESCRIBED[1], detail: "Step 2 of 3" });
    expect(s.title).toBe("Building your audience");
  });
  it("building, with no address to mail (no lead email): how long only, no mail promised", () => {
    const noMail = { address: null, confirmed: false, pending: false };
    expect(sheetOf(fr({ email: noMail }, { step: 1 }), NO_LOCAL).line).toBe("About two minutes. It keeps going if you close Attila.");
    expect(sheetOf(fr({ email: noMail }, { status: "queued", retrying: true }), NO_LOCAL).line).toBe(W.sheet.background);
    expect(sheetOf(fr({ email: { address: "a@b.co", confirmed: true, pending: false } }, { step: 1 }), NO_LOCAL).line).toBe(BACKGROUND_WITH_MAIL);
  });
  it("an account buyer before the build's row: building (as the status line says), the first step", () => {
    expect(sheetOf(fr({}, null), NO_LOCAL)).toMatchObject({ stopped: false, lit: 0, caption: { name: CALIBRATION_PLAN[0], detail: "Step 1 of 3" }, button: { label: "Look around" } });
  });
  it("ready, as building: 1,000 simulated viewers in the step's place, what it was built from under it (the first Test playing), Done; no line", () => {
    expect(sheetOf(fr({}, { status: "done", step: 3, videosRead: 12 }, { status: "running" }), NO_LOCAL)).toEqual({
      title: "Your audience is ready", stopped: false, lit: 10,
      caption: { name: "1,000 simulated viewers", detail: "Built from 12 of your videos. Your latest post is playing to them now." },
      line: null, button: { label: "Done", action: "close" },
    });
    expect(sheetOf(fr({}, { status: "done", step: 3, videosRead: 12 }, { status: "done", resultId: "r1" }), NO_LOCAL)).toMatchObject({
      caption: { name: "1,000 simulated viewers", detail: "Built from 12 of your videos." }, line: null, button: { label: "See your first result", action: "result" },
    });
    // An account build that read no video says the account.
    expect(sheetOf(fr({}, { status: "done", step: 3, videosRead: 0 }, { status: "done", resultId: "r1" }), NO_LOCAL).caption?.detail).toBe(W.sheet.builtFromAccount);
  });
  it("ready from a niche: built from your niche", () => {
    const s = sheetOf(fr({ noAccount: true, handle: null }, { kind: "described", handle: null, status: "done", step: 3, videosRead: 8 }, { status: "done", resultId: "r1", subject: "upload" }), NO_LOCAL);
    expect(s).toMatchObject({ caption: { detail: "Built from your niche." }, button: { label: "See your first result", action: "result" } });
  });
});

describe("the build sheet when nothing builds: a short title, the reason under it, Done; no ring", () => {
  const DONE = { label: W.sheet.done, action: "close" };

  it("before the plan lands; a buyer without an account before their niche", () => {
    expect(sheetOf(fr({ plan: false }, null), NO_LOCAL)).toEqual({
      title: "Starting your trial", stopped: true, lit: 0, caption: null, line: W.sheet.trialLine, button: DONE,
    });
    expect(sheetOf(fr({ noAccount: true, handle: null }, null), NO_LOCAL)).toEqual({
      title: W.sheet.nicheTitle, stopped: true, lit: 0, caption: null, line: W.sheet.nicheLine, button: DONE,
    });
  });

  it("a thin build: what could not be read, all pale", () => {
    expect(sheetOf(fr({}, { status: "thin", step: 1 }), NO_LOCAL)).toEqual({
      title: "We couldn't read @sierra", stopped: true, lit: 0, caption: null, line: "It may be private or have no posts yet.", button: DONE,
    });
    expect(sheetOf(fr({ noAccount: true, handle: null }, { kind: "described", handle: null, status: "thin" }), NO_LOCAL)).toMatchObject({
      title: "Not enough videos for that niche", line: "Try other words.", stopped: true, button: DONE,
    });
  });

  it("a failed build: on our side (Home's card has Try again); one retried builds again", () => {
    expect(sheetOf(fr({}, { status: "failed", step: 2 }), NO_LOCAL)).toEqual({
      title: "Something went wrong", stopped: true, lit: 0, caption: null, line: "That's on our side. Try again.", button: DONE,
    });
    expect(sheetOf(fr({}, { status: "queued", retrying: true }), NO_LOCAL)).toMatchObject({ stopped: false, title: W.sheet.building, line: BACKGROUND_WITH_MAIL, button: { label: W.sheet.lookAround, action: "close" } });
  });

  it("stopped exactly when nothing builds", () => {
    expect(sheetOf(fr({}, { status: "running", step: 2 }), NO_LOCAL)).toMatchObject({ stopped: false, title: W.sheet.building });
    expect(sheetOf(fr({}, { status: "done", step: 3 }), NO_LOCAL)).toMatchObject({ stopped: false, title: W.sheet.ready });
  });
});

describe("the polls", () => {
  it("3 s while it builds, 10 s while the Test runs, none otherwise (and none before the plan: the plan wait asks)", () => {
    expect(pollMsOf({ userId: "u", firstRun: fr({}, { status: "running" }), confirm: null })).toBe(3000);
    expect(pollMsOf({ userId: "u", firstRun: fr({}, { status: "done" }, { status: "running" }), confirm: null })).toBe(10_000);
    expect(pollMsOf({ userId: "u", firstRun: fr({}, { status: "done" }, { status: "ready" }), confirm: null })).toBe(10_000);
    expect(pollMsOf({ userId: "u", firstRun: fr({}, { status: "done" }, { status: "done", resultId: "r" }), confirm: null })).toBe(false);
    expect(pollMsOf({ userId: "u", firstRun: fr({ plan: false }, null), confirm: null })).toBe(false);
    expect(pollMsOf({ userId: "u", firstRun: null, confirm: null })).toBe(false);
    expect(pollMsOf(undefined)).toBe(false);
  });
});

describe("the greeting's name", () => {
  it("the first word of the name the build read, else none", () => {
    expect(greetingNameOf(fr({}, { displayName: "Sierra Lane" }))).toBe("Sierra");
    expect(greetingNameOf(fr({}, null))).toBeNull();
  });
});

describe("the build sheet, with this tab's knowledge (the read names the first Test's subject only once its result is in)", () => {
  const readyNiche = (test: Partial<FirstRunTest>) =>
    fr({ noAccount: true, handle: null }, { kind: "described", handle: null, status: "done", step: 3 }, test);
  const readyAccount = (test: Partial<FirstRunTest>) => fr({}, { status: "done", step: 3 }, test);

  const upload = { kind: "upload" as const, storagePath: "u1/x.mp4", platform: "tiktok" as const };

  it("a video of theirs: playing while it runs (or held, about to), else add one", () => {
    expect(sheetOf(readyNiche({ status: "running" }), NO_LOCAL).caption?.detail).toBe(`${W.sheet.builtFromNiche} ${W.sheet.videoPlaying}`);
    expect(sheetOf(readyNiche({ status: "ready" }), { ...NO_LOCAL, held: upload }).caption?.detail).toBe(`${W.sheet.builtFromNiche} ${W.sheet.videoPlaying}`);
    expect(sheetOf(readyNiche({ status: "ready" }), NO_LOCAL).caption?.detail).toBe("Built from your niche. Add your first video on Home to play it to them.");
    expect(sheetOf(readyAccount({ status: "ready" }), { ...NO_LOCAL, testFailure: "untestable" }).caption?.detail).toBe(`${W.sheet.builtFromAccount} ${W.sheet.readyNoAccount}`);
    expect(sheetOf(readyAccount({ status: "running" }), { ...NO_LOCAL, testFailure: "no_latest" }).caption?.detail).toBe(`${W.sheet.builtFromAccount} ${W.sheet.videoPlaying}`);
  });

  it("the latest post playing; a Test that did not finish says so", () => {
    expect(sheetOf(readyAccount({ status: "running" }), NO_LOCAL).caption?.detail).toBe(`${W.sheet.builtFromAccount} ${W.sheet.playing}`);
    expect(sheetOf(readyAccount({ status: "ready" }), { ...NO_LOCAL, testFailure: "failed" })).toMatchObject({ caption: { detail: `${W.sheet.builtFromAccount} ${W.card.failed}` }, button: { label: "Done", action: "close" } });
    expect(sheetOf(readyAccount({ status: "failed" }), NO_LOCAL).caption?.detail).toBe(`${W.sheet.builtFromAccount} ${W.card.failed}`);
    expect(sheetOf(readyNiche({ status: "failed" }), NO_LOCAL).caption?.detail).toBe(`${W.sheet.builtFromNiche} ${W.card.failed}`);
  });
});

describe("an upload Test that fails after the latest post could not be the first Test (uploadFirst)", () => {
  const ready = fr({}, { status: "done", step: 3, coverUrl: "https://cdn.example/c.jpg" }, { status: "ready" });
  const upload = { kind: "upload" as const, storagePath: "u1/x.mp4", platform: "tiktok" as const };

  it("keeps the upload card, its failure line and Try again on the upload", () => {
    const local = { ...NO_LOCAL, uploadFirst: true, testFailure: "failed" as const, held: upload };
    expect(cardOf(ready, local, NOW)).toEqual({
      kind: "pending", head: "Your first Test · More views", title: "Your first video", line: "The Test didn't finish.",
      cover: null, running: false, failed: true, picks: false,
    });
    expect(uploadRowOf(ready, local)).toBeNull();
    expect(sheetOf(ready, local).caption?.detail).toBe(`${W.sheet.builtFromAccount} ${W.card.failed}`);
    // Try again clears the failure only: the first Test is still the held video.
    expect(testsUpload(ready, { ...local, testFailure: null })).toBe(true);
    expect(cardOf(ready, { ...local, testFailure: null }, NOW)).toMatchObject({ title: "Your first video", cover: null, failed: false });
  });

  it("the row's video held while the latest post's Test failed: the latest-post card, Try again on the latest post", () => {
    const local = { ...NO_LOCAL, testFailure: "failed" as const, held: upload };
    expect(NO_LOCAL.uploadFirst).toBe(false);
    expect(cardOf(ready, local, NOW)).toEqual({
      kind: "pending", head: "Your first Test · More views", title: "Your latest post", line: "The Test didn't finish.",
      cover: "https://cdn.example/c.jpg", running: false, failed: true, picks: false,
    });
    // No row before the first result is in.
    expect(uploadRowOf(ready, local)).toBeNull();
    expect(testsUpload(ready, { ...local, testFailure: null })).toBe(false);
  });
});
