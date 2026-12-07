/** @vitest-environment happy-dom */
/**
 * The score and its breakdown, from the simulated audience. Real component on real runs:
 * `plays-talking` is the first real production run on engine 3.27.0 (a 12.7 s talking clip,
 * 7 Dec 2026), `plays-split` a 9.5 s file, `early` a row from before plays were kept.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import early from "@/lib/result/__tests__/fixtures/early.json";
import split from "@/lib/result/__tests__/fixtures/plays-split.json";
import talking from "@/lib/result/__tests__/fixtures/plays-talking.json";
import { scoreOf } from "@/lib/result/score";
import { ScoreCard } from "../score-card";
import { modelOf } from "./hero-harness";

const mount = (fixture: unknown) => render(<ScoreCard model={modelOf(fixture)} />).container;
/** Each row as drawn: its name, its number, and how far its bar is filled. */
const rows = (c: HTMLElement) =>
  [...c.querySelectorAll<HTMLElement>('[data-part="breakdown-row"]')].map((r) => ({
    name: r.querySelector("dt")!.textContent,
    value: r.querySelector('[data-part="row-value"]')!.textContent,
    fill: r.querySelector<HTMLElement>("[data-fill]")!.style.width,
  }));

describe("ScoreCard", () => {
  it("shows the score out of 100", () => {
    const c = mount(talking);
    const score = scoreOf(modelOf(talking)).value;
    expect(c.querySelector('[data-part="score-number"]')!.textContent).toBe(String(score));
    expect(c.querySelector('[data-part="score"]')!.textContent).toBe(`${score}/100`);
  });

  it("breaks it down into six rows, each a number and a bar filled to it", () => {
    const drawn = rows(mount(talking));
    expect(drawn.map((r) => r.name)).toEqual(["Hook", "Hold", "Finish", "Shares", "Saves", "Comments"]);
    for (const r of drawn) expect(r.fill).toBe(`${r.value}%`);
    expect(drawn[0]).toMatchObject({ name: "Hook", value: "100" });
    expect(drawn[2]).toMatchObject({ name: "Finish", value: "73" });
  });

  it("says nothing but the score and its rows: no ranges, no sentences", () => {
    const c = mount(split);
    expect(c.textContent).not.toMatch(/simulat|varies|between|leave/i);
  });

  it("draws an old row too", () => {
    expect(rows(mount(early))).toHaveLength(scoreOf(modelOf(early)).rows.length);
  });
});
