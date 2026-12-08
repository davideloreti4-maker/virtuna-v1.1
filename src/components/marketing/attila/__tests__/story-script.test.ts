import { describe, expect, it } from "vitest";

import { shareWord } from "../hero/film-script";
import { STORY, STORY_END, STORY_HOLD, storyAt, storyTime, typedAt } from "../hero/story-script";
import { ASK, P1, P2 } from "../platform/panels/strategist-words";

describe("the hero's story on phones: the result, then the chat", () => {
  it("is drawn by the server at the hold: 0:03, 670 still watching, the named scene and the moment lit, no chat yet", () => {
    expect(STORY_HOLD).toMatchObject({ vt: 3, playing: false, count: "670", bandLit: true, momentLit: true, slide: 0, typed: "", asked: false, p1: "", p2: "", chips: false, fade: 1 });
  });

  it("plays from 0:01.5, just before the drop, nearly the whole audience still watching (the line's own 995)", () => {
    expect(STORY.start).toBe(1.5);
    const f = storyAt(STORY.start);
    expect(f).toMatchObject({ vt: 1.5, playing: true, count: "995", slide: 0, asked: false, chips: false, fade: 1 });
    expect(f.bandLit).toBe(false);
    expect(f.momentLit).toBe(false);
    /* and falls to 670 in the 1.5 s to 0:03 */
    expect(Number(storyAt(2.5).count.replace(",", ""))).toBeLessThan(995);
    expect(storyAt(3).count).toBe("670");
  });

  it("plays to exactly 0:03 and holds on 670: a third gone, as the sentence says", () => {
    expect(storyAt(2.9).playing).toBe(true);
    for (const t of [3, 3.3, 3.8, 4.3]) expect(storyAt(t)).toMatchObject({ vt: 3, playing: false, count: "670", slide: 0 });
    expect(shareWord(1 - 0.67)).toBe("A third");
  });

  it("lights the named scene and the moment as the drop comes", () => {
    expect(storyAt(1.8).bandLit).toBe(false);
    expect(storyAt(1.95).bandLit).toBe(true);
    expect(storyAt(1.99).momentLit).toBe(false);
    expect(storyAt(2).momentLit).toBe(true);
  });

  it("holds the result page on 670 long enough to read it (owner 2026-12-08: a second more), then presses Back and slides to the chat", () => {
    expect(STORY.back[0] - STORY.hold).toBeGreaterThanOrEqual(1.2);
    expect(storyAt(4.3).backPressed).toBe(false);
    expect(storyAt(4.5).backPressed).toBe(true);
    expect(storyAt(4.8).backPressed).toBe(false);
    expect(storyAt(4.7).slide).toBe(0);
    expect(storyAt(4.9).slide).toBeGreaterThan(0);
    expect(storyAt(4.9).slide).toBeLessThan(1);
    expect(storyAt(5.1).slide).toBe(1);
  });

  it("types her question a word at a time, sends it, and it lands", () => {
    const mid = storyAt(5.55).typed;
    expect(ASK.startsWith(mid)).toBe(true);
    expect(mid.length).toBeGreaterThan(0);
    expect(mid).not.toBe(ASK);
    expect(storyAt(5.9)).toMatchObject({ typed: ASK, sendPressed: true, asked: false });
    expect(storyAt(6.05)).toMatchObject({ typed: "", sendPressed: false, asked: true });
  });

  it("writes the answer, the fix whole by 7.9 s, then the chips", () => {
    expect(storyAt(6.4).p1).toBe("");
    expect(P1.startsWith(storyAt(6.8).p1)).toBe(true);
    expect(storyAt(7.3).p1).toBe(P1);
    expect(storyAt(7.4).p2).toBe("");
    expect(storyAt(7.9)).toMatchObject({ p1: P1, p2: P2, chips: false });
    expect(storyAt(8.0).chips).toBe(true);
  });

  it("stands still on the finished chat only as long as it takes to read the fix (owner 2026-12-08: less still at the end)", () => {
    const still = STORY.fadeOut[0] - STORY.chips;
    expect(still).toBeGreaterThanOrEqual(2);
    expect(still).toBeLessThanOrEqual(3);
  });

  it("fades out, comes back at 0:01.5, and loops from there", () => {
    expect(storyAt(10.5).fade).toBe(1);
    expect(storyAt(10.75).fade).toBeGreaterThan(0);
    expect(storyAt(10.75).fade).toBeLessThan(1);
    const back = storyAt(11.05);
    expect(back).toMatchObject({ count: "995", slide: 0, p2: "", vt: STORY.start });
    expect(back.fade).toBeGreaterThan(0);
    expect(back.fade).toBeLessThan(1);
    /* a clock past the loop comes round into [start, loop): the next loop starts at 0:01.5, not 0:00 */
    expect(storyTime(STORY.loop)).toBeCloseTo(STORY.start, 9);
    expect(storyTime(STORY.loop + 0.4)).toBeCloseTo(STORY.start + 0.4, 9);
    for (const [a, b] of [[STORY.loop + 1.2, STORY.start + 1.2], [-0.5, STORY.loop - STORY.start - 0.5]] as const) {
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
