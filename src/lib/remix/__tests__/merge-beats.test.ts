import { describe, expect, it } from "vitest";
import type { BlueprintBeat } from "@/lib/engine/remix/blueprint";
import { mergeShortBeats, type ScriptLine } from "../merge-beats";

const beat = (index: number, role: BlueprintBeat["role"], t_start: number, t_end: number, spoken: string | null, on_screen_text: string | null = null): BlueprintBeat => ({
  index, role, t_start, t_end, duration_s: t_end - t_start, spoken, spoken_span_s: null, on_screen_text,
  visual_event: `v${index}`, audio_event: `a${index}`, cuts: 1, weakness: null,
});
const TOM_BEATS = [
  beat(0, "hook", 0, 2, "If you catch it, you keep it.", "IF YOU CATCH IT"),
  beat(1, "hook", 2, 3, "If you catch it, you keep it. [inaudible]", "?"),
  beat(2, "setup", 3, 4, null, "?"),
  beat(3, "turn", 4, 9, "Damn. You needed those? Respect bro.", "DAMN"),
  beat(4, "payoff", 9, 13, "You needed those? Respect bro. Catch it, you keep it.", "CATCH IT"),
  beat(5, "close", 13, 19, "Brand new AirPods! Let's go!", "BRAND NEW AIRPODS"),
];
const line = (index: number, spoken: string, shot = `shot ${index}`, on_screen_text = ""): ScriptLine => ({ index, spoken, on_screen_text, shot });
const V2 = [line(0, "If you catch it, you keep it."), line(1, "Go."), line(2, ""), line(3, "Damn. You needed those? Respect bro."), line(4, "Catch it, you keep it. Oh! Open it up."), line(5, "Brand new Whisk! Let's go!")];

describe("mergeShortBeats", () => {
  it("folds the 1-second beats into the hook (same role first, else the previous beat)", () => {
    const { beats } = mergeShortBeats(TOM_BEATS, [V2]);
    expect(beats.map((b) => [b.role, b.t_start, b.t_end, b.members])).toEqual([
      ["hook", 0, 4, [0, 1, 2]], ["turn", 4, 9, [3]], ["payoff", 9, 13, [4]], ["close", 13, 19, [5]],
    ]);
  });
  it("joins the cleaned speech and the distinct on-screen text of merged beats", () => {
    const { beats } = mergeShortBeats(TOM_BEATS, [V2]);
    expect(beats[0]!.spoken).toBe("If you catch it, you keep it.");
    expect(beats[0]!.on_screen_text).toBe("IF YOU CATCH IT\n?");
    expect(beats[2]!.spoken).toBe("Catch it, you keep it.");
  });
  it("joins each version's lines the same way, beat for beat", () => {
    const { versions } = mergeShortBeats(TOM_BEATS, [V2]);
    expect(versions[0]!.map((l) => l.spoken)).toEqual(["If you catch it, you keep it. Go.", "Damn. You needed those? Respect bro.", "Catch it, you keep it. Oh! Open it up.", "Brand new Whisk! Let's go!"]);
    // Each member's shot on its own line (a merged beat's shots are separate set-ups, not one sentence).
    expect(versions[0]![0]!.shot).toBe("shot 0\nshot 1\nshot 2");
  });
  it("leaves a blueprint with no short beats as it is", () => {
    const long = [beat(0, "hook", 0, 3, "a b c"), beat(1, "close", 3, 8, "d e f")];
    expect(mergeShortBeats(long, []).beats.map((b) => b.members)).toEqual([[0], [1]]);
  });
  it("pairs a version's lines with beats by line index, not by position", () => {
    // the adapt schema does not force one line per beat: a version that skipped beat 1 must not shift "c2" up
    const three = [beat(0, "hook", 0, 3, "a"), beat(1, "turn", 3, 6, "b"), beat(2, "close", 6, 9, "c")];
    const { versions } = mergeShortBeats(three, [[line(0, "c0"), line(2, "c2")]]);
    expect(versions[0]!.map((l) => l.spoken)).toEqual(["c0", "", "c2"]);
  });
  it("falls back to position when the line indexes are not a clean set", () => {
    const three = [beat(0, "hook", 0, 3, "a"), beat(1, "turn", 3, 6, "b"), beat(2, "close", 6, 9, "c")];
    const { versions } = mergeShortBeats(three, [[line(0, "x"), line(0, "y"), line(0, "z")]]);
    expect(versions[0]!.map((l) => l.spoken)).toEqual(["x", "y", "z"]);
  });
  it("gives empty lines for a version with no lines at all", () => {
    const { versions } = mergeShortBeats(TOM_BEATS, [[]]);
    expect(versions).toEqual([[0, 1, 2, 3].map((index) => ({ index, spoken: "", on_screen_text: "", shot: "" }))]);
  });
});
