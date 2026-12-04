import { describe, expect, it } from "vitest";
import { SAMPLE } from "../sample";

describe("SAMPLE", () => {
  const { curve, groups } = SAMPLE;
  const at = (s: number) => curve[s] ?? NaN; // out of range fails every comparison below

  it("has one curve point per second of the clip, never rising, ending at 46%", () => {
    expect(curve).toHaveLength(30);
    expect(curve).toHaveLength(SAMPLE.clipSeconds + 1);
    for (let s = 1; s < curve.length; s++) expect(at(s)).toBeLessThanOrEqual(at(s - 1));
    expect(at(29)).toBe(0.46);
    expect(Math.round(at(29) * 1000)).toBe(460);
  });

  it("splits the 1,000 into ten groups that add up to everyone", () => {
    expect(groups).toHaveLength(10);
    expect(groups.reduce((sum, g) => sum + g.share, 0)).toBe(100);
  });

  it("tells the same story as the curve: the groups that stay are the 46%, the four gone by 0:03 the first drop", () => {
    const share = (pick: (g: (typeof groups)[number]) => boolean) => groups.filter(pick).reduce((sum, g) => sum + g.share, 0);
    expect(share((g) => g.goneBy === null)).toBe(Math.round(at(29) * 100));
    expect(groups.filter((g) => g.goneBy === 3)).toHaveLength(4);
    expect(share((g) => g.goneBy === 3)).toBe(Math.round((1 - at(3)) * 100));
  });

  it("has five openings, best first", () => {
    expect(SAMPLE.hooks.map((h) => h.score)).toEqual([64, 52, 41, 38, 33]);
  });

  it("keys its four attention signals over the whole clip, with focus highest at 0:07 and lowest at 0:23", () => {
    for (const keys of Object.values(SAMPLE.attention)) {
      expect(keys[0]![0]).toBe(0);
      expect(keys.at(-1)![0]).toBe(SAMPLE.clipSeconds);
      for (let i = 1; i < keys.length; i++) expect(keys[i]![0]).toBeGreaterThan(keys[i - 1]![0]);
    }
    const focus = SAMPLE.attention.focus;
    const by = (pick: (a: number, b: number) => boolean) => focus.reduce((m, k) => (pick(k[1], m[1]) ? k : m))[0];
    expect(by((a, b) => a > b)).toBe(7);
    expect(by((a, b) => a < b)).toBe(23);
  });

  it("has eight proven videos; the chat's three carry their creators, and the remix is the first one's", () => {
    expect(SAMPLE.proven).toHaveLength(8);
    expect(SAMPLE.proven.slice(0, 3).every((p) => p.by?.startsWith("@"))).toBe(true);
    expect(SAMPLE.remix.source.startsWith(SAMPLE.proven[0]!.title)).toBe(true);
    expect(SAMPLE.remix.beats).toHaveLength(4);
    for (const s of SAMPLE.remix.script) expect(s.line).toMatch(/\.$/);
  });
});
