import { describe, expect, it } from "vitest";

import { shareWord } from "../hero/film-script";
import { STORY, STORY_END, storyAt, typedAt } from "../hero/story-script";
import { ASK, P1, P2 } from "../platform/panels/strategist-words";

describe("the hero's story on phones: the result, then the chat", () => {
  it("starts on the result page at 0:00, the whole audience watching", () => {
    const f = storyAt(0);
    expect(f).toMatchObject({ vt: 0, playing: true, count: "1,000", readout: "100% · 0:00", x: 0, slide: 0, typed: "", asked: false, p1: "", p2: "", chips: false, fade: 1 });
    expect(f.momentLit).toBe(false);
  });

  it("plays to exactly 0:03 and holds on 670: a third gone, as the sentence says", () => {
    expect(storyAt(2.9).playing).toBe(true);
    for (const t of [3, 3.3, 3.8]) expect(storyAt(t)).toMatchObject({ vt: 3, playing: false, count: "670" });
    expect(shareWord(1 - 0.67)).toBe("A third");
  });

  it("lights the named scene and the moment as the drop comes", () => {
    expect(storyAt(1.8).bandLit).toBe(false);
    expect(storyAt(1.95).bandLit).toBe(true);
    expect(storyAt(1.99).momentLit).toBe(false);
    expect(storyAt(2).momentLit).toBe(true);
  });

  it("presses Back, then slides to the chat", () => {
    expect(storyAt(3.1).backPressed).toBe(false);
    expect(storyAt(3.3).backPressed).toBe(true);
    expect(storyAt(3.6).backPressed).toBe(false);
    expect(storyAt(3.5).slide).toBe(0);
    expect(storyAt(3.7).slide).toBeGreaterThan(0);
    expect(storyAt(3.7).slide).toBeLessThan(1);
    expect(storyAt(3.9).slide).toBe(1);
  });

  it("types her question a word at a time, sends it, and it lands", () => {
    const mid = storyAt(4.35).typed;
    expect(ASK.startsWith(mid)).toBe(true);
    expect(mid.length).toBeGreaterThan(0);
    expect(mid).not.toBe(ASK);
    expect(storyAt(4.7)).toMatchObject({ typed: ASK, sendPressed: true, asked: false });
    expect(storyAt(4.85)).toMatchObject({ typed: "", sendPressed: false, asked: true });
  });

  it("writes the answer, the fix whole by 6.7 s, then the chips", () => {
    expect(storyAt(5.2).p1).toBe("");
    expect(P1.startsWith(storyAt(5.6).p1)).toBe(true);
    expect(storyAt(6.1).p1).toBe(P1);
    expect(storyAt(6.2).p2).toBe("");
    expect(storyAt(6.7)).toMatchObject({ p1: P1, p2: P2, chips: false });
    expect(storyAt(6.8).chips).toBe(true);
  });

  it("fades out, comes back at 0:00, and loops", () => {
    expect(storyAt(10.9).fade).toBe(1);
    expect(storyAt(11.15).fade).toBeGreaterThan(0);
    expect(storyAt(11.15).fade).toBeLessThan(1);
    const back = storyAt(11.45);
    expect(back).toMatchObject({ count: "1,000", slide: 0, p2: "", vt: 0 });
    expect(back.fade).toBeGreaterThan(0);
    expect(back.fade).toBeLessThan(1);
    for (const [a, b] of [[STORY.loop + 1.5, 1.5], [-0.5, STORY.loop - 0.5]] as const) {
      const [x, y] = [storyAt(a), storyAt(b)];
      expect(x.count).toBe(y.count);
      expect(x.readout).toBe(y.readout);
      expect(x.x).toBeCloseTo(y.x, 9);
      expect(x.fade).toBeCloseTo(y.fade, 9);
    }
  });

  it("ends, for reduced motion, on the chat with the fix", () => {
    expect(STORY_END).toMatchObject({ slide: 1, asked: true, p1: P1, p2: P2, chips: true, count: "670", fade: 1, playing: false });
  });

  it("never cuts a word", () => {
    for (let t = 5.2; t <= 6.1; t += 0.05) {
      const s = typedAt(P1, t, [5.2, 6.1]);
      expect(s === "" || s === P1 || P1.startsWith(s + " ")).toBe(true);
    }
  });
});
