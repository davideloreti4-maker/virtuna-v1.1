/** @vitest-environment happy-dom */
/**
 * The score and its breakdown. Real component on real plays: `plays-steady` is a recorded run of a 29 s
 * file whose three plays agree, `plays-split` the three stored plays of a 9.5 s file where one play
 * lies far from the others, `early` a row from before plays were kept.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import early from "@/lib/result/__tests__/fixtures/early.json";
import split from "@/lib/result/__tests__/fixtures/plays-split.json";
import steady from "@/lib/result/__tests__/fixtures/plays-steady.json";
import { ScoreCard } from "../score-card";
import { modelOf } from "./hero-harness";

const mount = (fixture: unknown) => render(<ScoreCard model={modelOf(fixture)} />).container;
const part = (c: HTMLElement, name: string) => c.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
/** A row of the breakdown by its name: its figure and the note under it. */
function row(c: HTMLElement, name: string) {
  const el = [...c.querySelectorAll<HTMLElement>('[data-part="figure"]')].find((r) => r.querySelector("dt")?.textContent?.startsWith(name));
  if (!el) throw new Error(`no row "${name}"`);
  const text = (name: string) => el.querySelector(`[data-part="${name}"]`)?.textContent ?? null;
  const suffix = text("figure-suffix");
  return { value: suffix ? `${text("figure-value")} ${suffix}` : text("figure-value"), note: text("figure-note") };
}

describe("ScoreCard — plays that lie apart", () => {
  // Mounted for each test: the library unmounts what a test rendered when it ends.
  let c: HTMLElement;
  beforeEach(() => {
    c = mount(split);
  });

  it("shows the share who watch to the end as the score", () => {
    expect(part(c, "score-number").textContent).toBe("80%");
    expect(part(c, "score")).toHaveTextContent("80% watch to the end");
  });

  it("says how far the three simulations lie apart", () => {
    expect(part(c, "score-margin").textContent).toBe("Simulated 3 times: between 36% and 81%.");
  });

  it("breaks it down into hook, middle, end, average watch and where most leave", () => {
    expect(row(c, "Hook")).toEqual({ value: "100%", note: null });
    expect(row(c, "Middle")).toEqual({ value: "87%", note: "83% to 87%" });
    expect(row(c, "End")).toEqual({ value: "80%", note: "36% to 81%" });
    expect(row(c, "Average watch")).toEqual({ value: "0:09 of 0:10", note: "0:07 to 0:09" });
    expect(row(c, "Most leave")).toEqual({ value: "0:03 to 0:05", note: "15% leave here, 2 of 3 times" });
  });

  it("names each stop's moment", () => {
    const names = [...c.querySelectorAll("dt")].map((dt) => dt.textContent);
    expect(names).toEqual(["Hook · 0:03", "Middle · 0:05", "End · 0:10", "Average watch", "Most leave"]);
  });
});

describe("ScoreCard — plays that agree", () => {
  // Mounted for each test: the library unmounts what a test rendered when it ends.
  let c: HTMLElement;
  beforeEach(() => {
    c = mount(steady);
  });

  it("gives a narrow range", () => {
    expect(part(c, "score-number").textContent).toBe("70%");
    expect(part(c, "score-margin").textContent).toBe("Simulated 3 times: between 70% and 71%.");
  });
});

describe("ScoreCard — a row from before plays were kept", () => {
  // Mounted for each test: the library unmounts what a test rendered when it ends.
  let c: HTMLElement;
  beforeEach(() => {
    c = mount(early);
  });

  it("shows the numbers and says there is no range", () => {
    expect(part(c, "score-number").textContent).toBe("46%");
    expect(part(c, "score-margin").textContent).toBe("Simulated once, so there is no range.");
    for (const name of ["Hook", "Middle", "End", "Average watch"]) expect(row(c, name).note, name).toBeNull();
    // Where most leave is a reading of the one play, not a range: it stays, without "N of M times".
    expect(row(c, "Most leave").note).toMatch(/^\d+% leave here$/);
  });
});
