import { describe, expect, it } from "vitest";

import * as script from "../hero/film-script";
import { BEAT, CC, countAt, countWords, FILM, frameAt, LAND, NCOUNT, shareWord, tcode } from "../hero/film-script";

describe("the film's loop", () => {
  it("is one screen: rest, the video plays, Brain, the end, about 10 s on a wide window", () => {
    expect(FILM.desk.beats.map((b) => b.id)).toEqual(["rest", "play", "brain", "end"]);
    expect(FILM.desk.total).toBeGreaterThanOrEqual(9);
    expect(FILM.desk.total).toBeLessThanOrEqual(11);
    expect(FILM.desk.total).toBe(10);
  });
  it("is rest, play, the end on a phone, about 7 s, with no Brain beat", () => {
    expect(FILM.phone.beats.map((b) => b.id)).toEqual(["rest", "play", "end"]);
    expect(FILM.phone.total).toBeGreaterThanOrEqual(6);
    expect(FILM.phone.total).toBeLessThanOrEqual(8);
    expect(FILM.phone.total).toBe(7);
  });
  it("runs its beats one after the other without gaps, from 0 to the loop's end", () => {
    for (const { total, beats } of [FILM.desk, FILM.phone]) {
      expect(beats[0]!.start).toBe(0);
      for (let i = 1; i < beats.length; i++) expect(beats[i]!.start).toBe(beats[i - 1]!.end);
      expect(beats.at(-1)!.end).toBe(total);
      for (const b of beats) expect(b.end - b.start).toBeCloseTo(BEAT[b.id]);
    }
  });
  it("holds only the result's beats: no Home, no wait, no chat, no typing, no pan", () => {
    const gone = ["T", "LEAD", "liveAt", "CUE", "TYPED", "ASK", "FILL0", "FILLK", "GLIDE", "PAN0", "PAN_S", "rolled", "landedAt", "shownAt", "STOPN"];
    expect(Object.keys(script).filter((k) => gone.includes(k))).toEqual([]);
    expect(Object.keys(CC)).toEqual(["scoreK"]);
  });
});

describe("frameAt", () => {
  const P0 = BEAT.rest;
  it("opens at rest: the playhead at the clip's end, Audience open", () => {
    expect(frameAt("desk", 0)).toEqual({ beat: "rest", vt: -1, brain: false });
    expect(frameAt("phone", 1.39)).toEqual({ beat: "rest", vt: -1, brain: false });
  });
  it("plays the video from 0:00 when the play beat starts", () => {
    expect(frameAt("desk", P0)).toEqual({ beat: "play", vt: 0, brain: false });
    const mid = frameAt("phone", P0 + 2.6);
    expect(mid.beat).toBe("play");
    expect(mid.vt).toBeCloseTo(2.6);
  });
  it("opens Brain on a wide window only, with the video running on under it", () => {
    const at = P0 + BEAT.play + 1;
    const desk = frameAt("desk", at);
    expect(desk).toMatchObject({ beat: "brain", brain: true });
    expect(desk.vt).toBeCloseTo(BEAT.play + 1);
    /* the same clock on a phone: the video has stopped, the page is at rest */
    expect(frameAt("phone", at)).toEqual({ beat: "end", vt: -1, brain: false });
    for (let f = 0; f < FILM.phone.total; f += 0.05) expect(frameAt("phone", f).brain).toBe(false);
  });
  it("ends at rest, exactly as it opened", () => {
    const { vt, brain } = frameAt("desk", FILM.desk.total - 0.5);
    expect({ vt, brain }).toEqual({ vt: -1, brain: false });
    expect(frameAt("desk", FILM.desk.total - 0.5).beat).toBe("end");
  });
  it("comes round: any clock value is a moment of the loop", () => {
    expect(frameAt("desk", FILM.desk.total + 0.5)).toEqual(frameAt("desk", 0.5));
    const later = frameAt("phone", 3 * FILM.phone.total + P0 + 1);
    expect(later).toMatchObject({ beat: "play", brain: false });
    expect(later.vt).toBeCloseTo(1);
    expect(frameAt("desk", -0.5)).toEqual(frameAt("desk", FILM.desk.total - 0.5));
  });
});

describe("the count under the video", () => {
  it("is 460 watched to the end at rest", () => {
    expect(NCOUNT).toBe(460);
    expect(countAt(-1)).toBe(460);
    expect(countWords(-1)).toBe("of 1,000 watched to the end");
  });
  it("follows the line while the video plays: 1,000 at 0:00, 798 at 2.6 s, 610 at 4.5 s", () => {
    expect(countAt(0)).toBe(1000);
    expect(countAt(2.6)).toBe(798);
    expect(countAt(4.5)).toBe(610);
    expect(countWords(2.6)).toBe("of 1,000 still watching");
    let last = Infinity;
    for (let vt = 0; vt <= 29; vt += 0.05) {
      const n = countAt(vt);
      expect(n).toBeLessThanOrEqual(last);
      last = n;
    }
  });
  it("shows the end's count at once when the video stops: nothing eases down to it", () => {
    for (const layout of ["desk", "phone"] as const) {
      const stop = FILM[layout].beats.at(-1)!.start;
      /* the last playing frame still reads off the line; every frame from the stop on is 460 */
      expect(countAt(frameAt(layout, stop - 0.01).vt)).toBeGreaterThan(500);
      for (let f = stop; f < FILM[layout].total; f += 0.016) expect(countAt(frameAt(layout, f).vt)).toBe(460);
    }
  });
});

describe("the app's words and curves", () => {
  it("writes a time as the app does: rounded to the whole second", () => {
    expect(tcode(7)).toBe("0:07");
    expect(tcode(4.5)).toBe("0:05");
    expect(tcode(4.25)).toBe("0:04");
    expect(tcode(29)).toBe("0:29");
  });
  it("says the share gone by 0:03 the way the app does", () => {
    expect(shareWord(0.33)).toBe("A third");
    expect(shareWord(0.5)).toBe("Half");
    expect(shareWord(0.41)).toBe("41%");
  });
  it("keeps the app's landing curves and the hooks' step for the band and the price pieces", () => {
    expect(LAND.draw(0)).toBe(0);
    expect(LAND.draw(1500)).toBe(1);
    expect(LAND.coral(500)).toBe(0);
    expect(LAND.rest(1400)).toBe(1);
    expect(CC.scoreK).toBe(0.38);
  });
});
