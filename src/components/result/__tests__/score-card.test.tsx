/** @vitest-environment happy-dom */
/**
 * The score and its breakdown. Real component on real runs, inside the real playhead:
 * `plays-steady` is a recorded run of a 29 s file whose three plays agree, `plays-split` the three
 * stored plays of a 9.5 s file where one play lies far from the others, `plays-talking` the first real
 * production run on engine 3.27.0 (a 12.7 s talking clip, 7 Dec 2026), `early` a row from before plays
 * were kept.
 */
import { describe, expect, it } from "vitest";
import { fireEvent } from "@testing-library/react";
import early from "@/lib/result/__tests__/fixtures/early.json";
import split from "@/lib/result/__tests__/fixtures/plays-split.json";
import steady from "@/lib/result/__tests__/fixtures/plays-steady.json";
import talking from "@/lib/result/__tests__/fixtures/plays-talking.json";
import { ScoreCard } from "../score-card";
import { modelOf, playhead, renderWithPlayhead } from "./hero-harness";

function mount(fixture: unknown) {
  const model = modelOf(fixture);
  return { model, c: renderWithPlayhead(model, <ScoreCard model={model} />).container };
}
const part = (c: HTMLElement, name: string) => c.querySelector<HTMLElement>(`[data-part="${name}"]`);
/** The text as a reader gets it: the no-break spaces that keep a time with its words read as spaces. */
const read = (el: Element | null | undefined) => el?.textContent?.replace(/ /g, " ") ?? null;
/** The stats in order: figure, name, and the "Varies" line (null when the simulations agreed). */
const stats = (c: HTMLElement) =>
  [...c.querySelectorAll('[data-part="stat"]')].map((s) => ({
    value: read(s.querySelector('[data-part="stat-value"]')),
    name: read(s.querySelector('[data-part="stat-name"]')),
    varies: read(s.querySelector('[data-part="stat-varies"]')),
  }));

describe("ScoreCard — plays that lie apart", () => {
  it("shows the score once, with how far the simulations lie apart", () => {
    const { c } = mount(split);
    expect(read(part(c, "score-number"))).toBe("80%");
    expect(read(part(c, "score"))).toBe("80% watch to the end");
    expect(read(part(c, "score-margin"))).toBe("Between 36% and 81% across 3 simulations");
    // The old "End" row said the score a second time.
    expect(c.textContent).not.toMatch(/End ·/);
    expect(c.textContent!.match(/80%/g)).toHaveLength(1);
  });

  it("breaks it down into three stats, each saying how far it varies when it does", () => {
    const { c } = mount(split);
    expect(stats(c)).toEqual([
      { value: "100%", name: "Still watching at 0:03", varies: null },
      { value: "87%", name: "Still watching at 0:05", varies: "Varies 83–87%" },
      { value: "0:09", name: "Average watch of 0:10", varies: "Varies 0:07–0:09" },
    ]);
  });

  it("names where most leave, and in how many simulations when they did not all agree", () => {
    const { c } = mount(split);
    expect(read(part(c, "most-leave-when"))).toBe("Most leave between 0:03 and 0:05");
    expect(read(part(c, "most-leave-share"))).toBe("15% of viewers · in 2 of 3 simulations");
  });
});

describe("ScoreCard — the first real 3.27.0 run (talking clip)", () => {
  it("says the simulations agreed on the score and moved on halfway only", () => {
    const { c } = mount(talking);
    expect(read(part(c, "score"))).toBe("73% watch to the end");
    expect(read(part(c, "score-margin"))).toBe("Same in all 3 simulations");
    expect(stats(c)).toEqual([
      { value: "100%", name: "Still watching at 0:03", varies: null },
      { value: "75%", name: "Still watching at 0:06", varies: "Varies 75–77%" },
      { value: "0:10", name: "Average watch of 0:12", varies: null },
    ]);
    // All three simulations lose the most in the same scene: nothing to add.
    expect(read(part(c, "most-leave-share"))).toBe("25% of viewers");
  });

  it("plays the video from where most leave", () => {
    const { model, c } = mount(talking);
    expect(playhead.current.t).toBe(model.clipS); // at rest
    fireEvent.click(part(c, "most-leave")!);
    expect(playhead.current.t).toBe(3);
    expect(part(c, "most-leave")!.getAttribute("aria-label")).toBe("Play from 0:03, where most viewers leave");
  });
});

describe("ScoreCard — plays that agree", () => {
  it("gives a narrow range", () => {
    const { c } = mount(steady);
    expect(read(part(c, "score-number"))).toBe("70%");
    expect(read(part(c, "score-margin"))).toBe("Between 70% and 71% across 3 simulations");
  });
});

describe("ScoreCard — a row from before plays were kept", () => {
  it("shows the numbers and says there is no range", () => {
    const { c } = mount(early);
    expect(read(part(c, "score-number"))).toBe("46%");
    expect(read(part(c, "score-margin"))).toBe("Simulated once, so there is no range");
    for (const s of stats(c)) expect(s.varies, s.name!).toBeNull();
    // Where most leave is a reading of the one play: no "in N of M simulations".
    expect(read(part(c, "most-leave-share"))).toMatch(/^\d+% of viewers$/);
  });
});
