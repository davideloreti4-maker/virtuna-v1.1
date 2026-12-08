// src/lib/tools/__tests__/run-steps.test.ts
import { describe, it, expect } from "vitest";
import {
  MAX_STEPS,
  activeStepWords,
  applyStepFrame,
  parseRunStep,
  parseRunSteps,
  parseStoredRun,
  stepsSummary,
  type RunStep,
} from "../run-steps";
import { parseEvidenceItems } from "../evidence";

const FIND: RunStep = { id: "find", words: "Looking through proven videos", status: "active" };
const FOUND: RunStep = { id: "find", words: "Looked through proven videos", status: "done" };
const PICKED: RunStep = {
  id: "source",
  words: "Picked the video to build on",
  status: "done",
  evidence: { source: { handle: "nia.makes", image: "https://cdn.example/c.jpg", href: "https://www.tiktok.com/@nia.makes/video/1", metric: "2.1M views" } },
};

describe("parseRunStep", () => {
  it("keeps a well-formed step", () => {
    expect(parseRunStep(PICKED)).toEqual(PICKED);
  });

  it("refuses a step without an id, words or a known status", () => {
    expect(parseRunStep({ words: "x", status: "done" })).toBeNull();
    expect(parseRunStep({ id: "a", status: "done" })).toBeNull();
    expect(parseRunStep({ id: "a", words: "x", status: "pending" })).toBeNull();
    expect(parseRunStep({ id: "a", words: "   ", status: "done" })).toBeNull();
    expect(parseRunStep({ id: "a".repeat(65), words: "x", status: "done" })).toBeNull();
  });

  it("drops evidence it would not draw: unsafe links, a bad domain; strips the '@'; clips a long query", () => {
    const step = parseRunStep({
      id: "web:1",
      words: "Searching the web",
      status: "active",
      evidence: {
        source: { handle: "@nia.makes", image: "javascript:alert(1)", href: "//evil.example/x", metric: `  ${"9".repeat(60)}  ` },
        query: `  ${"q".repeat(400)}  `,
        pages: ["Lidl.de", "bad domain", "aldi.de/path", "lidl.de", "a.bc", "c.de", "e.fg", "g.hi"],
        items: [{ kind: "video", image: "https://cdn.example/v.jpg" }, { kind: "nope" }],
      },
    });
    // A stat past 40 characters is not a stat: dropped, never clipped into a different number.
    expect(step!.evidence!.source).toEqual({ handle: "nia.makes" });
    expect(step!.evidence!.query).toHaveLength(160);
    expect(step!.evidence!.pages).toEqual(["lidl.de", "a.bc", "c.de", "e.fg", "g.hi"]);
    expect(step!.evidence!.items).toEqual([{ kind: "video", image: "https://cdn.example/v.jpg" }]);
  });

  it("the picked video's stat rides its chip, trimmed; a blank or non-text one is no stat", () => {
    const withMetric = (metric: unknown) => parseRunStep({ ...PICKED, evidence: { source: { handle: "nia.makes", metric } } })!.evidence!.source;
    expect(withMetric("  2.1M views ")).toEqual({ handle: "nia.makes", metric: "2.1M views" });
    expect(withMetric("x".repeat(40))).toEqual({ handle: "nia.makes", metric: "x".repeat(40) });
    expect(withMetric("x".repeat(41))).toEqual({ handle: "nia.makes" });
    expect(withMetric("   ")).toEqual({ handle: "nia.makes" });
    expect(withMetric(2_100_000)).toEqual({ handle: "nia.makes" });
  });

  it("a page is a public site: an alphabetic TLD; never an IP literal, localhost or a private-use name (its icon is fetched from it)", () => {
    const pagesOf = (pages: unknown[]) => parseRunStep({ id: "a", words: "x", status: "done", evidence: { pages } })?.evidence?.pages ?? [];
    // A chip's favicon is GET https://<domain>/favicon.ico from the creator's browser: none of these may
    // point it inside their own network.
    expect(
      pagesOf([
        "127.0.0.1", "192.168.1.1", "10.0.0.1", "169.254.169.254", "0x7f.0.0.1", "1.2.3.4.5", "2130706433",
        "[::1]", "::1", "localhost", "LOCALHOST", "nas.localhost", "app.LocalHost", "printer.local", "db.internal",
        "router.home.arpa", "a.b", "example.c0m", "-bad.com", "bad-.com", "late r.com", "later.com.",
        // The names home and office networks use (final review B6).
        "nas.lan", "NAS.LAN", "router.home", "dc.corp", "box.localdomain", "wiki.intranet", "files.private",
      ]),
    ).toEqual([]);
    expect(pagesOf(["later.com", "Sprout-Social.co.uk", "news.ycombinator.com", "a1.io", "example.xn--p1ai"])).toEqual([
      "later.com",
      "sprout-social.co.uk",
      "news.ycombinator.com",
      "a1.io",
      // An internationalised TLD as a URL's host carries it (.рф).
      "example.xn--p1ai",
    ]);
    // A private-use word anywhere but the end is a public name.
    expect(pagesOf(["lan.com", "home.example.org", "corp.private-equity.com"])).toEqual(["lan.com", "home.example.org", "corp.private-equity.com"]);
  });

  it("an evidence with nothing drawable is no evidence", () => {
    expect(parseRunStep({ id: "a", words: "x", status: "done", evidence: { pages: ["nope nope"] } })).toEqual({ id: "a", words: "x", status: "done" });
  });
});

describe("applyStepFrame", () => {
  it("appends a new step and replaces a known one in place", () => {
    const one = applyStepFrame([], FIND);
    expect(one).toEqual([FIND]);
    const two = applyStepFrame(one, PICKED);
    expect(two).toEqual([FIND, PICKED]);
    expect(applyStepFrame(two, FOUND)).toEqual([FOUND, PICKED]);
  });

  it("returns the same list for anything malformed, and never throws", () => {
    const steps = [FIND];
    for (const raw of [null, undefined, 42, "step", [], {}, { id: "x" }, { id: 1, words: "x", status: "done" }]) {
      expect(applyStepFrame(steps, raw)).toBe(steps);
    }
  });

  it("stops growing at MAX_STEPS, but still updates a known step", () => {
    let steps: RunStep[] = [];
    for (let i = 0; i < MAX_STEPS + 5; i++) steps = applyStepFrame(steps, { id: `s${i}`, words: "w", status: "done" });
    expect(steps).toHaveLength(MAX_STEPS);
    expect(applyStepFrame(steps, { id: "s0", words: "again", status: "failed" })[0]!.words).toBe("again");
  });
});

describe("parseRunSteps", () => {
  it("reads a stored list: malformed entries dropped, a repeated id keeps its first place and last value", () => {
    expect(parseRunSteps([FIND, { nope: true }, PICKED, FOUND])).toEqual([FOUND, PICKED]);
    expect(parseRunSteps("not a list")).toEqual([]);
  });
});

describe("parseStoredRun", () => {
  it("reads the question row's run", () => {
    const run = { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: [FIND, { bad: 1 }], ended: "failed", analysisId: "an-1" };
    expect(parseStoredRun(run)).toEqual({ skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: [FIND], ended: "failed", analysisId: "an-1" });
  });

  it("refuses a run with no skill or no readable start", () => {
    expect(parseStoredRun({ startedAt: "2026-12-07T10:00:00.000Z", steps: [] })).toBeNull();
    expect(parseStoredRun({ skill: "hooks", startedAt: "yesterday", steps: [] })).toBeNull();
    expect(parseStoredRun(null)).toBeNull();
  });

  it("ignores an `ended` it does not know", () => {
    expect(parseStoredRun({ skill: "chat", startedAt: "2026-12-07T10:00:00.000Z", steps: [], ended: "maybe" })).toEqual({
      skill: "chat",
      startedAt: "2026-12-07T10:00:00.000Z",
      steps: [],
    });
  });
});

describe("stepsSummary", () => {
  it("a run built on a video: 'Built on @handle', then the count", () => {
    expect(stepsSummary([FOUND, PICKED, { id: "write", words: "Wrote hooks on its shape", status: "done" }])).toBe("Built on @nia.makes · 3 steps");
  });

  it("otherwise the first step's words", () => {
    const web: RunStep[] = [
      { id: "web:1", words: "Searched the web", status: "done", evidence: { query: "x" } },
      { id: "web:1:read", words: "Read these pages", status: "done", evidence: { pages: ["lidl.de"] } },
    ];
    expect(stepsSummary(web)).toBe("Searched the web · 2 steps");
    expect(stepsSummary(web.slice(0, 1))).toBe("Searched the web · 1 step");
  });

  it("nothing for no steps", () => {
    expect(stepsSummary([])).toBeNull();
  });
});

describe("activeStepWords", () => {
  it("the latest active step's words, else null", () => {
    expect(activeStepWords([FOUND, { id: "b", words: "Counting who stops", status: "active" }])).toBe("Counting who stops");
    expect(activeStepWords([FOUND])).toBeNull();
    expect(activeStepWords(null)).toBeNull();
  });
});

describe("parseEvidenceItems", () => {
  it("the rules of an evidence frame's items, on a bare list", () => {
    expect(parseEvidenceItems([{ kind: "profile", image: "https://cdn.example/a.jpg", label: "@x" }, { kind: "frame" }, "junk"])).toEqual([
      { kind: "profile", image: "https://cdn.example/a.jpg", label: "@x" },
    ]);
    expect(parseEvidenceItems(undefined)).toEqual([]);
  });
});
