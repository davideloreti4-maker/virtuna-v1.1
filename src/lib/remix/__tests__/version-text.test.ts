/**
 * `remixVersionText`: the Film it sheet's Copy (polish round 1, item 2) on the real @tom run, built by the real
 * `buildRemixPageModel`: one version as plain text, beat by beat, then the shoot.
 */
import { describe, expect, it } from "vitest";
import type { BlueprintBeat } from "@/lib/engine/remix/blueprint";
import type { RemixCardBlock } from "@/lib/tools/blocks";
import type { BlueprintAnswer } from "../blueprint-answer";
import { buildRemixPageModel, type RemixPageModel } from "../page-model";
import { remixVersionText } from "../version-text";
import { TOM_ANSWER, TOM_BLUEPRINT_ID, tomCard } from "./fixtures/tom";

type Card = RemixCardBlock["props"];

const model = ({ version, card = tomCard(2), answer = TOM_ANSWER }: { version?: number; card?: Card; answer?: BlueprintAnswer } = {}): RemixPageModel =>
  buildRemixPageModel({ blueprintId: TOM_BLUEPRINT_ID, card, answer, version });

const beat = (index: number, role: BlueprintBeat["role"], t_start: number, t_end: number, spoken: string | null, on_screen_text: string | null): BlueprintBeat => ({
  index, role, t_start, t_end, duration_s: t_end - t_start, spoken, spoken_span_s: null, on_screen_text,
  visual_event: `v${index}`, audio_event: `a${index}`, cuts: 1, weakness: null,
});

describe("remixVersionText", () => {
  it("@tom, version 3: the header, each beat (Say, On screen, Shot), then the shoot", () => {
    expect(remixVersionText(model())).toBe(
      [
        "Remix of @tom, version 3",
        "",
        "Hook  0:00–0:04",
        "Say: If you catch it, you keep it. Go.",
        "On screen: IF YOU CATCH IT / ?",
        "Shot:",
        "1. Close-up: Chef holds up a single, ugly raw onion. Text overlay appears instantly.",
        "2. Close-up: Onion is tossed straight up, spinning rapidly.",
        "3. Low Angle: Onion rises against the ceiling lights. Red trajectory line follows it.",
        "",
        "Turn  0:04–0:09",
        "Say: Damn. You needed those? Respect bro.",
        "On screen: DAMN / IT'S ALRIGHT ACTUALLY",
        "Shot: Wide Shot: Chef catches the onion, looks disappointed, then laughs. Text 'DAMN' appears.",
        "",
        "Payoff  0:09–0:13",
        "Say: Catch it, you keep it. Oh! Open it up.",
        "On screen: CATCH IT / AIRPODS",
        "Shot: Medium Shot: Chef tosses a small, elegant blue box. Graphic shows a gold whisk inside.",
        "",
        "Close  0:13–0:19",
        "Say: Brand new Whisk! Let's go!",
        "On screen: OPEN IT UP X2 / BRAND NEW WHISK",
        "Shot: Action Shot: Chef catches the box, opens it to reveal a gold-plated whisk, does a fist pump.",
        "",
        "The shoot",
        "Setup: Bright, even lighting (ring light).",
        "Shots: Chef stands in a bright, clean kitchen. First throw is a raw yellow onion. Second throw is a small velvet pouch.",
        "On screen: IF YOU CATCH IT",
        "Edit: Fast cuts between the throw, the catch, and the reveal.",
      ].join("\n"),
    );
  });

  it("another version: its own lines, and no shoot (the plan is the card's own version's)", () => {
    const m = model({ version: 0 });
    expect(m.production).toBeNull();
    const text = remixVersionText(m);
    expect(text.startsWith("Remix of @tom, version 1\n\nHook  0:00–0:04\n")).toBe(true);
    expect(text).toContain("Say: Brand New Meal Plan! Let's go!");
    expect(text).not.toContain("The shoot");
  });

  it("a silent beat: no Say line, its On screen stands; a side with nothing leaves the field out", () => {
    const answer: BlueprintAnswer = {
      blueprint: { duration_s: 12, beats: [beat(3, "hook", 0, 4, "Watch this.", "WATCH"), beat(7, "setup", 4, 8, null, "STEP ONE"), beat(9, "close", 8, 12, "Done.", null)] },
      script: [[
        { index: 3, spoken: "Look at this.", on_screen_text: "LOOK", shot: "shot 3" },
        { index: 7, spoken: "", on_screen_text: "YOUR STEP", shot: "shot 7" },
        { index: 9, spoken: "", on_screen_text: "", shot: "" },
      ]],
      frames: {}, scrubFrames: {}, clips: {}, sourceUrl: null,
    };
    const text = remixVersionText(model({ card: tomCard(0), answer }));
    expect(text).toBe(
      [
        "Remix of @tom",
        "",
        "Hook  0:00–0:04",
        "Say: Look at this.",
        "On screen: LOOK",
        "Shot: shot 3",
        "",
        "Setup  0:04–0:08",
        "On screen: YOUR STEP",
        "Shot: shot 7",
        "",
        "Close  0:08–0:12",
        "",
        "The shoot",
        "Setup: Bright, even lighting (ring light).",
        "Shots: Chef stands in a bright, clean kitchen. First throw is a raw yellow onion. Second throw is a small velvet pouch.",
        "On screen: IF YOU CATCH IT",
        "Edit: Fast cuts between the throw, the catch, and the reveal.",
      ].join("\n"),
    );
  });

  it("a timing that was never read (no beats): the header and the shoot only", () => {
    const answer: BlueprintAnswer = { ...TOM_ANSWER, blueprint: { ...TOM_ANSWER.blueprint, from_fixed_buckets: true } };
    const m = model({ answer });
    expect(m.beats).toEqual([]);
    expect(remixVersionText(m)).toBe(
      [
        "Remix of @tom, version 3",
        "",
        "The shoot",
        "Setup: Bright, even lighting (ring light).",
        "Shots: Chef stands in a bright, clean kitchen. First throw is a raw yellow onion. Second throw is a small velvet pouch.",
        "On screen: IF YOU CATCH IT",
        "Edit: Fast cuts between the throw, the catch, and the reveal.",
      ].join("\n"),
    );
  });

  it("the shoot's empty rows are left out", () => {
    const card = { ...tomCard(2), production: { setup: "", shots: "One take.", onScreenText: "  ", edit: "" } } as Card;
    expect(remixVersionText(model({ card })).endsWith("\n\nThe shoot\nShots: One take.")).toBe(true);
  });

  it("no em dash anywhere: the run's own become commas", () => {
    const answer: BlueprintAnswer = {
      ...TOM_ANSWER,
      script: TOM_ANSWER.script.map((lines, v) =>
        v === 2 ? lines.map((l, i) => (i === 3 ? { ...l, spoken: "Damn \u2014 you needed those?", shot: "Wide\u2014the catch." } : l)) : lines),
    };
    const card = { ...tomCard(2), production: { ...tomCard(2).production!, edit: "Fast cuts \u2014 throw, catch, reveal." } } as Card;
    const text = remixVersionText(model({ answer, card }));
    expect(text).not.toContain("\u2014");
    expect(text).toContain("Say: Damn, you needed those?");
    expect(text).toContain("Shot: Wide, the catch.");
    expect(text).toContain("Edit: Fast cuts, throw, catch, reveal.");
    // The times keep their en dash: a range, not a pause.
    expect(text).toContain("Turn  0:04–0:09");
  });

  it("a run that names no one: 'Remix, version 3'", () => {
    const card = { ...tomCard(2), proof: { ...tomCard(2).proof!, handle: "" } } as Card;
    expect(remixVersionText(model({ card })).split("\n")[0]).toBe("Remix, version 3");
  });
});
