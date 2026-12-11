import { describe, expect, it } from "vitest";
import type { BlueprintBeat } from "@/lib/engine/remix/blueprint";
import { RemixCardBlockSchema, type RemixCardBlock } from "@/lib/tools/blocks";
import type { BlueprintAnswer } from "../blueprint-answer";
import type { ScriptLine } from "../merge-beats";
import { buildRemixPageModel } from "../page-model";
import { TOM_ANSWER, TOM_BLUEPRINT_ID, tomCard } from "./fixtures/tom";

type Card = RemixCardBlock["props"];

const tom = (version?: number, card: Card = tomCard(2), answer: BlueprintAnswer = TOM_ANSWER) =>
  buildRemixPageModel({ blueprintId: TOM_BLUEPRINT_ID, card, answer, version });

/** A card carrying fields today's schema does not have yet (Part 2), as a stored row would. */
const withFuture = (card: Card, extra: Record<string, unknown>): Card => ({ ...card, ...extra }) as Card;

/** The @tom answer with each version's line `at` (pre-merge position) changed. */
const withLine = (at: number, patch: Record<string, unknown>, versions = [0, 1, 2]): BlueprintAnswer => ({
  ...TOM_ANSWER,
  script: TOM_ANSWER.script.map((lines, v) =>
    versions.includes(v) ? lines.map((l, i) => (i === at ? ({ ...l, ...patch } as ScriptLine) : l)) : lines),
});

const beat = (index: number, role: BlueprintBeat["role"], t_start: number, t_end: number, spoken: string | null, on_screen_text: string | null): BlueprintBeat => ({
  index, role, t_start, t_end, duration_s: t_end - t_start, spoken, spoken_span_s: null, on_screen_text,
  visual_event: `v${index}`, audio_event: `a${index}`, cuts: 1, weakness: null,
});
const line = (index: number, spoken: string, on_screen_text: string): ScriptLine => ({ index, spoken, on_screen_text, shot: `shot ${index}` });

/** Three long beats, the middle one silent on both sides, indexes 3/7/9 (non-contiguous, as real rows can be). */
const SILENT: BlueprintAnswer = {
  blueprint: {
    duration_s: 12,
    beats: [beat(3, "hook", 0, 4, "Watch this.", "WATCH"), beat(7, "setup", 4, 8, null, "STEP ONE"), beat(9, "close", 8, 12, "Done.", null)],
  },
  script: [[line(3, "Look at this.", "LOOK"), line(7, "", "YOUR STEP"), line(9, "Done.", "")]],
  frames: { 3: "/f/b3.jpg", 9: "/f/b9.jpg" },
  scrubFrames: {},
  clips: { 7: "/f/c7.mp4" },
  sourceUrl: null,
};

describe("buildRemixPageModel on the @tom row", () => {
  it("names the four merged beats and their spans", () => {
    expect(tom().beats.map((b) => [b.name, b.start, b.end])).toEqual([
      ["Hook", 0, 4], ["Turn", 4, 9], ["Payoff", 9, 13], ["Close", 13, 19],
    ]);
  });

  it("gives their lines cleaned at beat boundaries, without bracketed noise", () => {
    expect(tom().beats.map((b) => b.theirs)).toEqual([
      "If you catch it, you keep it.",
      "Let's see what he got. Damn. You needed those? Respect bro.",
      "Catch it, you keep it. Oh! Open it up, open it up.",
      "Brand new AirPods! Let's go!",
    ]);
    expect(tom().beats[0]!.theirsOnScreen).toBe("IF YOU CATCH IT\n?");
  });

  it("gives version 2's lines merged beat for beat, with its shots and on-screen text", () => {
    const { beats } = tom(2);
    expect(beats.map((b) => b.yours)).toEqual([
      "If you catch it, you keep it. Go.",
      "Damn. You needed those? Respect bro.",
      "Catch it, you keep it. Oh! Open it up.",
      "Brand new Whisk! Let's go!",
    ]);
    expect(beats[0]!.yoursOnScreen).toBe("IF YOU CATCH IT\n?");
    expect(beats[3]!.yoursOnScreen).toBe("OPEN IT UP X2\nBRAND NEW WHISK");
    expect(beats[0]!.shot).toBe(
      "Close-up: Chef holds up a single, ugly raw onion. Text overlay appears instantly.\nClose-up: Onion is tossed straight up, spinning rapidly.\nLow Angle: Onion rises against the ceiling lights. Red trajectory line follows it.",
    );
  });

  it("marks the words a version changed, and calls no line of @tom's version 2 the same", () => {
    const { beats } = tom(2);
    expect(beats.map((b) => b.same)).toEqual([false, false, false, false]);
    const changed = (i: number) => beats[i]!.tokens.filter((t) => t.changed).map((t) => t.text);
    expect(changed(0)).toEqual(["Go."]);
    expect(changed(1)).toEqual([]);
    expect(changed(3)).toEqual(["Whisk!"]);
  });

  it("calls a merged line the same when the version says exactly their words", () => {
    // version 2 with the hook's 2nd member silent: its merged hook line is their merged hook line
    const { beats } = tom(2, tomCard(2), withLine(1, { spoken: "" }, [2]));
    expect(beats[0]!.yours).toBe("If you catch it, you keep it.");
    expect(beats[0]!.same).toBe(true);
  });

  it("takes each beat's still and clip from its first member's own frame and clip", () => {
    const { beats } = tom();
    expect(beats.map((b) => [b.still, b.clip])).toEqual([
      ["/f/b0.jpg", "/f/c0.mp4"], ["/f/b3.jpg", "/f/c3.mp4"], ["/f/b4.jpg", "/f/c4.mp4"], ["/f/b5.jpg", "/f/c5.mp4"],
    ]);
  });

  it("opens on the card's version, takes an asked one, and clamps it into the run's versions", () => {
    expect(tom(undefined, tomCard(1))).toMatchObject({ version: 1, versionCount: 3 });
    expect(tom(undefined, tomCard(1)).beats[3]!.yours).toBe("Brand new Le Creuset! Let's go!");
    expect(tom(0, tomCard(1)).version).toBe(0);
    expect(tom(9).version).toBe(2);
    expect(tom(-1).version).toBe(0);
    const { blueprintVariant: _drop, ...noVariant } = tomCard(2);
    expect(tom(undefined, noVariant).version).toBe(0);
  });

  it("names the source from the card's proof, its cover from the first scrub still we hold", () => {
    expect(tom()).toMatchObject({
      blueprintId: TOM_BLUEPRINT_ID,
      source: {
        handle: "tom",
        url: "https://www.tiktok.com/@tom/video/7197844316943928577",
        views: 39800000,
        likes: null,
        cover: "/f/s0.jpg",
      },
    });
  });

  it("leaves out what the row does not hold: the whole-video line, madeFor, why, swap, verdict", () => {
    const model = tom();
    expect(model.whyPlain).toBeNull();
    expect(model.madeFor).toBeNull();
    expect(model.verdict).toBeNull();
    expect(model.beats.every((b) => b.why === null && b.swap === null)).toBe(true);
  });

  it("plays the original over its whole 19 s from the run's clips, stills where no clip covers", () => {
    const { media } = tom();
    expect(media.durationS).toBe(19);
    expect(media.scrub).toHaveLength(30);
    expect(media.scrub[0]).toEqual({ t: (0.5 * 19) / 30, url: "/f/s0.jpg" });
    expect(media.scrub[29]).toEqual({ t: (29.5 * 19) / 30, url: "/f/s29.jpg" });
    expect(media.clips).toEqual([
      { start: 0, duration: 2, url: "/f/c0.mp4" },
      { start: 2, duration: 1, url: "/f/c1.mp4" },
      { start: 3, duration: 1, url: "/f/c2.mp4" },
      { start: 4, duration: 4, url: "/f/c3.mp4" },
      { start: 9, duration: 4, url: "/f/c4.mp4" },
      { start: 13, duration: 4, url: "/f/c5.mp4" },
    ]);
  });

  it("the fixture card is a valid card today (no future field needed)", () => {
    expect(RemixCardBlockSchema.safeParse({ type: "remix-card", props: tomCard(2) }).success).toBe(true);
  });
});

describe("buildRemixPageModel on rows the @tom row does not cover", () => {
  it("a silent beat has no line on either side, only its on-screen text", () => {
    const b = buildRemixPageModel({ blueprintId: "silentRow01", card: tomCard(0), answer: SILENT }).beats[1]!;
    expect(b).toMatchObject({ name: "Setup", theirs: null, theirsOnScreen: "STEP ONE", yours: null, yoursOnScreen: "YOUR STEP", same: false, tokens: [] });
  });

  it("never gives an empty string where a line or text is missing", () => {
    const { beats } = buildRemixPageModel({ blueprintId: "silentRow01", card: tomCard(0), answer: SILENT });
    expect(beats[2]!.yoursOnScreen).toBeNull();
    expect(beats[2]!.theirsOnScreen).toBeNull();
    for (const b of beats) for (const v of [b.theirs, b.theirsOnScreen, b.yours, b.yoursOnScreen, b.shot, b.still, b.clip]) expect(v).not.toBe("");
  });

  it("reads frames and clips by the beat's own index, not its position", () => {
    const { beats, media } = buildRemixPageModel({ blueprintId: "silentRow01", card: tomCard(0), answer: SILENT });
    expect(beats.map((b) => [b.still, b.clip])).toEqual([["/f/b3.jpg", null], [null, "/f/c7.mp4"], ["/f/b9.jpg", null]]);
    expect(media.clips).toEqual([{ start: 4, duration: 4, url: "/f/c7.mp4" }]);
  });

  it("has no version line when the run wrote no versions", () => {
    const model = buildRemixPageModel({ blueprintId: "silentRow01", card: tomCard(0), answer: { ...SILENT, script: [] } });
    expect(model).toMatchObject({ version: 0, versionCount: 0 });
    expect(model.beats.map((b) => [b.yours, b.yoursOnScreen, b.shot])).toEqual([[null, null, null], [null, null, null], [null, null, null]]);
  });

  it("has no version line in a run whose versions are empty (script = [[],[],[]], as a real row stores it)", () => {
    const model = buildRemixPageModel({ blueprintId: "emptyRunDev1", card: tomCard(1), answer: { ...SILENT, script: [[], [], []] } });
    expect(model).toMatchObject({ version: 1, versionCount: 3 });
    expect(model.beats.map((b) => b.theirs)).toEqual(["Watch this.", null, "Done."]);
    for (const b of model.beats) {
      expect(b).toMatchObject({ yours: null, yoursOnScreen: null, shot: null, swap: null, same: false, tokens: [] });
    }
  });

  it("sorts scrub stills by number and covers with the lowest one", () => {
    const answer = { ...TOM_ANSWER, scrubFrames: { 10: "/f/s10.jpg", 2: "/f/s2.jpg" } };
    const model = tom(2, tomCard(2), answer);
    expect(model.media.scrub.map((s) => s.url)).toEqual(["/f/s2.jpg", "/f/s10.jpg"]);
    expect(model.source.cover).toBe("/f/s2.jpg");
  });

  it("covers with the proof's cover, then the card's, when no scrub still was cut", () => {
    const answer = { ...TOM_ANSWER, scrubFrames: {} };
    const card = tomCard(2);
    expect(tom(2, { ...card, proof: { ...card.proof!, coverUrl: "https://example.invalid/proof.jpg" } }, answer).source.cover).toBe("https://example.invalid/proof.jpg");
    expect(tom(2, { ...card, proof: { ...card.proof!, coverUrl: null }, coverUrl: "https://example.invalid/card.jpg" }, answer).source.cover).toBe("https://example.invalid/card.jpg");
    expect(tom(2, { ...card, proof: null, coverUrl: undefined }, answer).source.cover).toBeNull();
  });

  it("reads the proof as the chat's pointer does: no leading @ on the handle, no count for a stored 0", () => {
    const proof = tomCard(2).proof!;
    const withProof = (patch: Partial<typeof proof>) => tom(2, { ...tomCard(2), proof: { ...proof, ...patch } }).source;
    expect(withProof({ handle: "@tom" }).handle).toBe("tom");
    expect(withProof({ handle: "@@tom " }).handle).toBe("tom");
    expect(withProof({ handle: "@" }).handle).toBeNull();
    expect(withProof({ views: 0 }).views).toBeNull();
    expect(withProof({ views: -5 }).views).toBeNull();
    expect(withProof({ views: Number.NaN }).views).toBeNull();
    expect(withProof({ views: Number.POSITIVE_INFINITY }).views).toBeNull();
    expect(withProof({ views: 999_950 }).views).toBe(999_950);
  });

  it("links the source post from the run when the card has no proof", () => {
    const { proof: _drop, ...card } = tomCard(2);
    expect(tom(2, card).source).toEqual({ handle: null, url: "https://www.tiktok.com/@tom/video/7197844316943928577", views: null, likes: null, cover: "/f/s0.jpg" });
    expect(tom(2, card, { ...TOM_ANSWER, sourceUrl: null }).source.url).toBeNull();
  });

  it("times the media over the last beat's end when the blueprint has no duration", () => {
    const answer: BlueprintAnswer = { ...TOM_ANSWER, blueprint: { beats: TOM_ANSWER.blueprint.beats, duration_s: 0 } };
    expect(tom(2, tomCard(2), answer).media.durationS).toBe(19);
    expect(tom(2, tomCard(2), answer).media.scrub[0]!.t).toBe((0.5 * 19) / 30);
    const { duration_s: _drop, ...noDuration } = TOM_ANSWER.blueprint;
    expect(tom(2, tomCard(2), { ...TOM_ANSWER, blueprint: noDuration }).media.durationS).toBe(19);
  });

  it("times the stills on the span they were cut over, not on a duration shorter than the beats", () => {
    // buildBlueprint's duration_s is last.t_end - first.t_start: a first beat at 0.5 s gives 18.5 over beats ending at 19
    const [first, ...rest] = TOM_ANSWER.blueprint.beats;
    const beats = [{ ...first!, t_start: 0.5, duration_s: 1.5 }, ...rest];
    const { media } = tom(2, tomCard(2), { ...TOM_ANSWER, blueprint: { ...TOM_ANSWER.blueprint, beats, duration_s: 18.5 } });
    expect(media.durationS).toBe(19);
    expect(media.scrub[29]).toEqual({ t: (29.5 * 19) / 30, url: "/f/s29.jpg" });
  });

  it("cuts the grid over the first 8 beats only, but runs the clock to the last beat's end", () => {
    const ten = Array.from({ length: 10 }, (_, i) => beat(i, i === 0 ? "hook" : "turn", 2 * i, 2 * i + 2, `line ${i}`, null));
    const { media } = tom(0, tomCard(0), { ...TOM_ANSWER, script: [], blueprint: { beats: ten, duration_s: 15 } });
    expect(media.scrub[29]!.t).toBe((29.5 * 16) / 30);
    expect(media.durationS).toBe(20);
  });

  it("takes the whole-video line only from whyPlain, never from the decode's prose", () => {
    const card = tomCard(2);
    const sourceDecode = { ...card.sourceDecode!, whyPlain: "A cheap gift, then a real one: the second catch pays off the first." };
    expect(tom(2, { ...card, sourceDecode }).whyPlain).toBe("A cheap gift, then a real one: the second catch pays off the first.");
    expect(tom(2, { ...card, sourceDecode: undefined }).whyPlain).toBeNull();
  });
});

describe("buildRemixPageModel reads Part 2's fields once rows carry them", () => {
  it("madeFor, likes and the verdict from the card", () => {
    const card = withFuture(tomCard(2), {
      madeFor: "Home cooks",
      verdict: { provenance: "projected", mode: "end", yours: 47, original: 41 },
      proof: { ...tomCard(2).proof!, likes: 2400000 },
    });
    const model = tom(2, card);
    expect(model.madeFor).toBe("Home cooks");
    expect(model.verdict).toEqual({ provenance: "projected", mode: "end", yours: 47, original: 41 });
    expect(model.source.likes).toBe(2400000);
  });

  it("shows a card's madeFor and verdict only on that card's own version", () => {
    const card = withFuture(tomCard(2), { madeFor: "Home cooks", verdict: { provenance: "projected", mode: "hook", yours: 78, original: 72 } });
    expect(tom(0, card)).toMatchObject({ version: 0, madeFor: null, verdict: null });
  });

  it("drops a verdict or swap of the wrong shape rather than show it", () => {
    expect(tom(2, withFuture(tomCard(2), { verdict: { provenance: "measured", mode: "end", yours: 47, original: 41 } })).verdict).toBeNull();
    expect(tom(2, withFuture(tomCard(2), { verdict: { provenance: "projected", mode: "end", yours: "47", original: 41 } })).verdict).toBeNull();
    expect(tom(2, tomCard(2), withLine(3, { swap: ["Diapers"] })).beats[1]!.swap).toBeNull();
  });

  it("a beat's why from the first member beat that has one", () => {
    const answer: BlueprintAnswer = {
      ...TOM_ANSWER,
      blueprint: { ...TOM_ANSWER.blueprint, beats: TOM_ANSWER.blueprint.beats.map((b) => (b.index === 1 || b.index === 2 ? { ...b, why: `why ${b.index}` } : b)) },
    };
    expect(tom(2, tomCard(2), answer).beats.map((b) => b.why)).toEqual(["why 1", null, null, null]);
  });

  it("a beat's swap from the version's first member line that has one", () => {
    const { beats } = tom(2, tomCard(2), withLine(3, { swap: ["Diapers", "a raw onion"] }));
    expect(beats[1]!.swap).toEqual(["Diapers", "a raw onion"]);
    expect(beats[0]!.swap).toBeNull();
  });

  it("takes a beat's swap from the same line as its words when the lines are out of order", () => {
    const answer: BlueprintAnswer = {
      ...SILENT,
      script: [[{ ...line(9, "Done.", ""), swap: ["a box", "a pan"] } as ScriptLine, line(3, "Look at this.", "LOOK"), line(7, "", "YOUR STEP")]],
    };
    const { beats } = buildRemixPageModel({ blueprintId: "silentRow01", card: tomCard(0), answer });
    expect(beats.map((b) => [b.yours, b.swap])).toEqual([["Look at this.", null], [null, null], ["Done.", ["a box", "a pan"]]]);
  });
});

describe("buildRemixPageModel on a timing that was never read", () => {
  /** The deterministic fallback grid (`from_fixed_buckets`): evenly spaced cells over a likely invented duration. */
  const FIXED: BlueprintAnswer = { ...TOM_ANSWER, blueprint: { ...TOM_ANSWER.blueprint, from_fixed_buckets: true } };

  it("prints no beat rows and plays no clips, but keeps the stills and the rest of the page", () => {
    const model = tom(2, tomCard(2), FIXED);
    expect(model.timingRead).toBe(false);
    expect(model.beats).toEqual([]);
    expect(model.media.clips).toEqual([]);
    expect(model.media.scrub).toHaveLength(30);
    expect(model.media.durationS).toBe(19);
    expect(model).toMatchObject({ version: 2, versionCount: 3, whyPlain: null, source: { handle: "tom", views: 39800000, cover: "/f/s0.jpg" } });
  });

  it("reads the timing as real unless the flag is exactly true", () => {
    expect(tom().timingRead).toBe(true);
    expect(buildRemixPageModel({ blueprintId: "silentRow01", card: tomCard(0), answer: SILENT }).timingRead).toBe(true);
    expect(tom(2, tomCard(2), { ...TOM_ANSWER, blueprint: { ...TOM_ANSWER.blueprint, from_fixed_buckets: false } }).timingRead).toBe(true);
  });
});

describe("buildRemixPageModel's shoot plan (Film it)", () => {
  it("takes the card's production rows for the card's own version", () => {
    expect(tom().production).toEqual({
      setup: "Bright, even lighting (ring light).",
      shots: "Chef stands in a bright, clean kitchen. First throw is a raw yellow onion. Second throw is a small velvet pouch.",
      onScreenText: "IF YOU CATCH IT",
      edit: "Fast cuts between the throw, the catch, and the reveal.",
    });
  });

  it("gives another version none: the plan describes the card's own version", () => {
    expect(tom(0, tomCard(2)).production).toBeNull();
  });

  it("leaves out an empty row, and has no plan when every row is empty or the card has none", () => {
    const card = tomCard(2);
    expect(tom(2, { ...card, production: { ...card.production!, onScreenText: "  ", edit: null } }).production).toEqual({
      setup: "Bright, even lighting (ring light).",
      shots: card.production!.shots,
      onScreenText: null,
      edit: null,
    });
    expect(tom(2, { ...card, production: { shots: "", onScreenText: "", setup: "" } }).production).toBeNull();
    expect(tom(2, { ...card, production: null }).production).toBeNull();
    const { production: _drop, ...none } = card;
    expect(tom(2, none).production).toBeNull();
  });
});
