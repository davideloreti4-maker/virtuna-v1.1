import { describe, expect, it } from "vitest";
import { countAt, FILM, LEAD, liveAt } from "../hero/film-script";
import { landedAt, shareWord, shownAt, T } from "../hero/film-script";

describe("the film's clock", () => {
  it("starts the film clock at the landing", () => {
    expect(LEAD).toBe(0.25);
    expect(liveAt(-0.1)).toBe(T.L0);
    expect(liveAt(0)).toBe(T.L0);
    expect(liveAt(T.TOTAL - T.L0)).toBeCloseTo(0);
    expect(liveAt(T.TOTAL)).toBeCloseTo(T.L0);
  });
});

describe("FILM", () => {
  it("runs its scenes in the app's order without gaps", () => {
    expect(FILM.scenes.map((s) => s.id)).toEqual(["home", "wait", "land", "play", "brain", "audience", "chat"]);
    for (let i = 1; i < FILM.scenes.length; i++) expect(FILM.scenes[i]!.startMs).toBe(FILM.scenes[i - 1]!.endMs);
    expect(FILM.scenes.at(-1)!.endMs).toBe(FILM.totalMs);
  });
  it("only ever counts down, from 1,000 to 460", () => {
    let last = Infinity;
    for (let ms = 0; ms <= FILM.totalMs; ms += 50) { const n = countAt(ms); expect(n).toBeLessThanOrEqual(last); last = n; }
    expect(countAt(0)).toBe(1000);
    expect(countAt(FILM.totalMs)).toBe(460);
  });
});

describe("the film's other counts", () => {
  it("shows the roll as the result lands, then 1,000 again when the video starts and the viewers still watching", () => {
    const ms = (s: number) => Math.round(s * 1000);
    expect(shownAt(ms(T.L0) - 1)).toBe(1000);
    expect(shownAt(ms(T.L0 + 1.5))).toBe(460);
    expect(shownAt(ms(T.P0))).toBe(1000);
    expect(shownAt(ms(T.P0 + 2.6))).toBe(798);
    expect(shownAt(ms(T.C0))).toBe(460);
  });
  it("reports the revealed count only downward within a loop, from the landing on", () => {
    let last = Infinity;
    for (let ms = 0; ms <= FILM.totalMs; ms += 50) { const n = landedAt(ms); expect(n).toBeLessThanOrEqual(last); last = n; }
    expect(landedAt(Math.round(T.L0 * 1000) - 1)).toBe(1000);
    expect(landedAt(FILM.totalMs)).toBe(460);
  });
  it("says the share gone by 0:03 the way the app does", () => {
    expect(shareWord(0.33)).toBe("A third");
    expect(shareWord(0.5)).toBe("Half");
    expect(shareWord(0.41)).toBe("41%");
  });
});
