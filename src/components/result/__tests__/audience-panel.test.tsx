/** @vitest-environment happy-dom */
/**
 * The Audience panel on recorded runs (spec §5 "Audience", plan Task 4). The state function, the
 * ring's layout, the playhead and the panel are real; nothing is stood in for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { act, render, screen, within } from "@testing-library/react";

// The flag is a build-time constant; this file is the flag-on build (the page exists only there).
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { videoStateOf } from "@/lib/result/video-model";
import { groupsAt } from "@/lib/result/group-state";
import { ringDots, wedgeLooks, wedgesOf } from "@/lib/result/ring-layout";
import type { ResultRow, VideoModel } from "@/lib/result/types";
import early from "@/lib/result/__tests__/fixtures/early.json";
import ending from "@/lib/result/__tests__/fixtures/ending.json";
import holds from "@/lib/result/__tests__/fixtures/holds.json";
import leak from "@/lib/result/__tests__/fixtures/leak.json";
import { PlayheadProvider, usePlayhead, type Playhead } from "../playhead";
import { AudiencePanel } from "../audience-panel";
import { AudienceRing } from "../audience-ring";

function modelOf(fixture: unknown): VideoModel {
  const state = videoStateOf(fixture as ResultRow);
  if (state.kind !== "result") throw new Error(`fixture is ${state.kind}, not a result`);
  return state.model;
}

const realWidth = window.innerWidth;
const setWidth = (value: number) =>
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value });
afterEach(() => setWidth(realWidth));

let playhead: Playhead;
function Probe() {
  const current = usePlayhead();
  useEffect(() => {
    playhead = current;
  });
  return null;
}

function mount(fixture: unknown, view: "phone" | "desktop" = "phone") {
  setWidth(view === "phone" ? 393 : 1440);
  const model = modelOf(fixture);
  render(
    <PlayheadProvider clipS={model.clipS} scenes={model.audience.scenes}>
      <Probe />
      <AudiencePanel model={model} />
    </PlayheadProvider>,
  );
  return model;
}

const seek = (t: number) => act(() => playhead.seek(t));
const panel = () => document.querySelector<HTMLElement>('[data-result="audience"]')!;
const rowsOf = (heading: string) => {
  const list = screen.getByRole("list", { name: heading });
  return within(list)
    .getAllByRole("listitem")
    .map((li) => [li.querySelector("[data-name]")!.textContent, li.querySelector("[data-word]")?.textContent ?? null]);
};
const allRows = () => Array.from(panel().querySelectorAll<HTMLElement>("li[data-group]"));
const centre = () => panel().querySelector<SVGElement>("[data-ring-centre]")!.textContent;
const wedges = () => Array.from(panel().querySelectorAll<SVGGElement>("[data-wedge]"));
const legend = () => panel().querySelector('[data-result="ring-legend"]')!.textContent;

describe("AudiencePanel, rows", () => {
  it("early at rest: who left (earliest first), then who stayed, with the time they left by", () => {
    mount(early);
    expect(rowsOf("Left")).toEqual([
      ["Fast scrollers", "Left by 0:03"],
      ["Searchers", "Left by 0:03"],
      ["Savers", "Left by 0:07"],
      ["Shoppers", "Left by 0:14"],
      ["Niche experts", "Left by 0:14"],
      ["From other niches", "Left by 0:14"],
    ]);
    expect(rowsOf("Stayed")).toEqual([
      ["Commenters", "To the end"],
      ["Silent viewers", "To the end"],
      ["Sharers", "To the end"],
      ["Loyal followers", "To the end"],
    ]);
    expect(screen.queryByRole("heading", { name: "Watching" })).toBeNull();
  });

  it("orange marks who left (owner 2026-12-07): the groups of the named scene strongest, the others lighter, nobody who stayed", () => {
    mount(early);
    const named = allRows().filter((li) => li.dataset.look === "named");
    expect(named.map((li) => li.querySelector("[data-name]")!.textContent)).toEqual(["Fast scrollers", "Searchers"]);
    for (const li of named) {
      expect(li.querySelector("[data-dot]")!.className).toContain("bg-orange");
      expect(li.querySelector("[data-dot]")!.className).not.toContain("opacity-60");
      expect(li.querySelector("[data-word]")!.className).toContain("text-orange-text");
    }
    const left = allRows().filter((li) => li.dataset.look === "left");
    expect(left.map((li) => li.querySelector("[data-name]")!.textContent)).toEqual([
      "Savers",
      "Shoppers",
      "Niche experts",
      "From other niches",
    ]);
    for (const li of left) {
      expect(li.querySelector("[data-dot]")!.className).toContain("bg-orange opacity-60");
      expect(li.querySelector("[data-word]")!.className).toContain("text-orange-text");
    }
    for (const li of allRows().filter((row) => row.dataset.look === "watching")) expect(li.innerHTML).not.toContain("orange");
    // Coral stays the line's and the strip's: the panel draws none.
    expect(panel().innerHTML).not.toMatch(/below|coral/);
  });

  it("each group's meter runs as far into the clip as it watched: orange once gone, ink for who stayed", () => {
    mount(early);
    const meter = (name: string) =>
      allRows()
        .find((li) => li.querySelector("[data-name]")!.textContent === name)!
        .querySelector<HTMLElement>('[data-part="watched"] [data-fill]')!;
    // Left by 0:03 of a 29 s clip; by 0:14; to the end.
    expect(meter("Fast scrollers").style.width).toBe("10%");
    expect(meter("Fast scrollers").className).toContain("bg-orange");
    expect(meter("Shoppers").style.width).toBe("48%");
    expect(meter("Commenters").style.width).toBe("100%");
    expect(meter("Commenters").className).not.toContain("orange");
  });

  it("a group only partly gone keeps an ink meter: it stayed to the end with the viewers who stayed", () => {
    setWidth(393);
    const base = modelOf(leak);
    // leak has one group three times: let one of its viewers leave in the first scene, the others stay.
    const group = base.audience.viewers.find((v, _, all) => all.filter((w) => w.group === v.group).length > 1)!.group;
    let first = true;
    const viewers = base.audience.viewers.map((v) => {
      if (v.group !== group) return v;
      const leftScene = first ? 0 : null;
      first = false;
      return { ...v, leftScene };
    });
    const model = { ...base, audience: { ...base.audience, viewers } };
    render(
      <PlayheadProvider clipS={model.clipS} scenes={model.audience.scenes}>
        <AudiencePanel model={model} />
      </PlayheadProvider>,
    );
    const partly = allRows().filter((li) => li.dataset.look === "leaving");
    expect(partly).toHaveLength(1);
    expect(partly[0]!.querySelector("[data-word]")!.textContent).toBe("Some left");
    expect(partly[0]!.querySelector('[data-part="watched"] [data-fill]')!.className).not.toContain("orange");
  });

  it("desktop: only the first section's heading sits at the card's top; the others keep their gap", () => {
    mount(early, "desktop");
    const headings = [...panel().querySelectorAll('[data-result="audience-rows"] h3')].map((h) => h.className);
    expect(headings[0]).toContain("pt-0");
    for (const h of headings.slice(1)) expect(h).toContain("pt-3");
  });

  it("a heavy group's dot is large and a light one's small", () => {
    mount(early);
    const dotOf = (name: string) =>
      allRows().find((li) => li.querySelector("[data-name]")!.textContent === name)!.querySelector("[data-dot]")!;
    expect(dotOf("Savers").getAttribute("data-dot")).toBe("heavy");
    expect(dotOf("Loyal followers").getAttribute("data-dot")).toBe("light");
  });

  it("no percentages and no head counts in a row", () => {
    for (const fixture of [early, leak, holds, ending]) {
      mount(fixture);
      for (const li of allRows()) {
        expect(li.textContent).not.toContain("%");
        const word = li.querySelector("[data-word]");
        if (li.dataset.look === "absent") expect(word).toBeNull();
        else expect(word!.textContent).toMatch(/^(Left by \d+:\d\d|Watching|To the end)$/);
      }
      document.body.innerHTML = "";
    }
  });

  it("leak: the two groups that are not in the run come last, under 'Not in this run', with no meter and no word", () => {
    mount(leak);
    expect(rowsOf("Not in this run")).toEqual([
      ["Sharers", null],
      ["Searchers", null],
    ]);
    expect(allRows().slice(-2).map((li) => li.dataset.look)).toEqual(["absent", "absent"]);
    for (const li of allRows().slice(-2)) expect(li.querySelector('[data-part="watched"]')).toBeNull();
    expect(allRows().some((li) => li.dataset.look === "named")).toBe(false);
  });

  it("ending: everyone has left, no 'Stayed' heading", () => {
    mount(ending);
    expect(rowsOf("Left")).toHaveLength(10);
    expect(screen.queryByRole("heading", { name: "Stayed" })).toBeNull();
  });

  it("the caption", () => {
    mount(early);
    expect(screen.getByText("One simulated viewer per group.")).toBeInTheDocument();
  });
});

describe("AudiencePanel, the playhead", () => {
  it("at rest the centre reads the headline and 'stayed'", () => {
    mount(early);
    expect(centre()).toBe("46%stayed");
  });

  it("at 0:02.5 the centre reads the stored share at the scene's end, and nobody has gone yet", () => {
    mount(early);
    seek(2.5);
    expect(centre()).toBe("71%watching · 0:03");
    expect(rowsOf("Watching")).toHaveLength(4);
    expect(screen.queryByRole("heading", { name: "Stayed" })).toBeNull();
    // Who will leave is still listed under "Left", but still watching.
    expect(rowsOf("Left").slice(0, 2)).toEqual([
      ["Fast scrollers", "Watching"],
      ["Searchers", "Watching"],
    ]);
    expect(allRows().some((li) => li.dataset.look === "named")).toBe(false);
    expect(wedges().some((g) => g.dataset.look === "named")).toBe(false);
    // The legend says what the ring and the rows show now: nobody has gone at 0:02.5.
    expect(legend()).toBe("100%watching0%gone");
  });

  it("at 0:03.5 the two named groups have gone and turn the strong orange", () => {
    const model = mount(early);
    seek(3.5);
    // The legend counts by weight what the ring shows gone.
    const groups = groupsAt(model.audience, model.verdict, 3.5);
    const total = groups.reduce((sum, g) => sum + g.weight, 0);
    const now = Math.round((groups.reduce((sum, g) => sum + g.weight * g.lit, 0) / total) * 100);
    expect(now).toBeLessThan(100);
    expect(legend()).toBe(`${now}%watching${100 - now}%gone`);
    const named = allRows().filter((li) => li.dataset.look === "named");
    expect(named.map((li) => li.querySelector("[data-name]")!.textContent)).toEqual(["Fast scrollers", "Searchers"]);
    expect(wedges().filter((g) => g.dataset.look === "named").map((g) => g.dataset.wedge)).toEqual([
      "tough_crowd",
      "purposeful_viewer",
    ]);
  });
});

describe("AudiencePanel, the ring", () => {
  it("phone: a 326 box (outer radius 158) with its legend under it, one wedge per group, 1,000 viewer dots", () => {
    mount(early);
    const svg = panel().querySelector<SVGSVGElement>("svg[data-ring]")!;
    expect(svg.getAttribute("width")).toBe("326");
    expect(svg.closest('[data-result="ring"]')).not.toBeNull();
    // The legend under the ring: who stayed (ink) and who left (orange), by weight.
    expect(legend()).toBe("46%stayed54%left");
    expect(wedges()).toHaveLength(10);
    expect(wedges().reduce((sum, g) => sum + Number(g.dataset.dots), 0)).toBe(1000);
  });

  it("desktop: a 258 box (outer radius 124)", () => {
    mount(early, "desktop");
    expect(panel().querySelector("svg[data-ring]")!.getAttribute("width")).toBe("258");
    expect(screen.getByText("One simulated viewer per group.")).toBeInTheDocument();
  });

  // Found in review (2026-11-20): `leak` has one group three times, so "one per group" is not true there.
  it("the caption does not claim one viewer per group when a group has several", () => {
    mount(leak);
    expect(screen.queryByText("One simulated viewer per group.")).toBeNull();
    expect(screen.getByText("One to three simulated viewers per group.")).toBeInTheDocument();
  });

  it("early at rest: four wedges full, two the strong orange (the named scene), four orange", () => {
    mount(early);
    const looks = Object.fromEntries(wedges().map((g) => [g.dataset.wedge, g.dataset.look]));
    expect(looks).toEqual({
      high_engager: "full",
      saver: "left",
      lurker: "full",
      sharer: "full",
      tough_crowd: "named",
      purposeful_viewer: "named",
      niche_deep_buyer: "left",
      niche_deep_scout: "left",
      loyalist: "full",
      cross_niche_curiosity: "left",
    });
  });

  it("leak: the two groups that are not in the run are outlines", () => {
    mount(leak);
    expect(wedges().filter((g) => g.dataset.look === "outline").map((g) => g.dataset.wedge)).toEqual([
      "sharer",
      "purposeful_viewer",
    ]);
  });

  it("does not render again while no group's state changes", () => {
    const model = modelOf(early);
    const rows = (t: number) => groupsAt(model.audience, model.verdict, t);
    const plain = ringDots(wedgesOf(rows(model.clipS)), { r1: 74, R: 158 });
    // The ring reads its wedges once per render: count the reads.
    let renders = 0;
    const layout = {
      ...plain,
      get wedges() {
        renders += 1;
        return plain.wedges;
      },
    };
    const view = (t: number) => <AudienceRing layout={layout} looks={wedgeLooks(rows(t), plain)} />;
    const { rerender } = render(view(0.1));
    expect(renders).toBe(1);
    // New arrays every frame, the same states: no render.
    for (const t of [0.4, 0.9, 1.5, 1.99]) rerender(view(t));
    expect(renders).toBe(1);
    // 0:03 passed: two groups have gone.
    rerender(view(3.5));
    expect(renders).toBe(2);
  });
});
