import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { SCENES } from "../hero/film-script";
import { SAMPLE, scenePic } from "../sample";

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

  it("lets the app's sentence name the first drop: two of the groups gone by 0:03 carry a tenth of the audience or more", () => {
    /* lib/result/verdict.ts names a scene only when two heavy viewers (10% or more each) leave in it */
    expect(groups.filter((g) => g.goneBy === 3 && g.share >= 10).length).toBeGreaterThanOrEqual(2);
    /* and every group leaves at the end of a scene, as a viewer does in the app */
    const ends = SCENES.map(([, t1]) => t1);
    for (const g of groups) if (g.goneBy !== null) expect(ends, g.name).toContain(g.goneBy);
  });

  it("gives every group the two texts its sheet shows in the app, each a full sentence, and no invented row", () => {
    for (const g of groups) {
      expect(g.quote.length).toBeGreaterThan(10);
      expect(g.judge, g.name).toMatch(/\.$/);
      expect(g.seen, g.name).toMatch(/\.$/);
      expect(g).not.toHaveProperty("staysFor");
      expect(g).not.toHaveProperty("scrollsWhen");
    }
  });

  it("has five hooks, best first, and the writer's reason for the first", () => {
    expect(SAMPLE.hooks.map((h) => h.score)).toEqual([64, 52, 41, 38, 33]);
    expect(SAMPLE.pick).toMatch(/^[A-Z].*\.$/);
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

  it("has eight proven videos, each with a creator and its views, as Discover's card shows them", () => {
    expect(SAMPLE.proven).toHaveLength(8);
    for (const p of SAMPLE.proven) {
      expect(p.by).toMatch(/^@[a-z0-9-]+$/);
      expect(p.views).toBeGreaterThan(0);
      expect(p.times).toBeGreaterThan(1);
    }
  });

  it("uses no handle that could be a real account: every one holds a hyphen, which TikTok and Instagram do not allow", () => {
    for (const handle of [SAMPLE.creator.handle, ...SAMPLE.proven.map((p) => p.by)]) expect(handle, handle).toContain("-");
    expect(new Set(SAMPLE.proven.map((p) => p.by)).size).toBe(SAMPLE.proven.length);
  });

  it("holds the remix as the app's cards do: her own hook, four steps, a named beat at every time", () => {
    expect(SAMPLE.remix.source.startsWith(SAMPLE.proven[0]!.title)).toBe(true);
    expect(SAMPLE.remix.hook).toBe(SAMPLE.hooks[0]!.text);
    expect(SAMPLE.remix.hook).not.toBe(SAMPLE.remix.source);
    expect(SAMPLE.remix.steps).toHaveLength(4);
    expect(SAMPLE.remix.script.map((s) => s.name)).toEqual(["Setup", "Turn", "Payoff", "Call to action"]);
    for (const s of SAMPLE.remix.script) expect(s.line).toMatch(/\.$/);
  });

  it("says what happens in the named scene and what is said in it, without quotes of its own", () => {
    expect(SAMPLE.moment.description).toMatch(/\.$/);
    expect(SAMPLE.moment.spoken).toMatch(/^[^“”"]+\.$/);
  });

  it("has a frame on file for each of the clip's scenes", () => {
    const pub = fileURLToPath(new URL("../../../../../public", import.meta.url));
    SCENES.forEach((_, k) => expect(existsSync(`${pub}${scenePic(k)}`), scenePic(k)).toBe(true));
  });
});
