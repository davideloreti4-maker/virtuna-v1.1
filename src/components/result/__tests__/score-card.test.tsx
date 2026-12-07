/** @vitest-environment happy-dom */
/**
 * The score, the sentence and the breakdown (owner 2026-12-07: "score leads, tabs explain"). Real
 * component on real runs inside the real playhead: `plays-talking` is the first real production run on
 * engine 3.27.0 (a 12.7 s talking clip), `plays-split` a 9.5 s file, `early` a row from before plays
 * were kept.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import early from "@/lib/result/__tests__/fixtures/early.json";
import split from "@/lib/result/__tests__/fixtures/plays-split.json";
import talking from "@/lib/result/__tests__/fixtures/plays-talking.json";
import { scoreOf } from "@/lib/result/score";
import type { PanelId } from "../panel-switch";
import { ScoreCard } from "../score-card";
import { modelOf, renderWithPlayhead } from "./hero-harness";

function mount(fixture: unknown, props: { onOpen?: (panel: PanelId) => void; bare?: boolean } = {}) {
  const model = modelOf(fixture);
  return { model, c: renderWithPlayhead(model, <ScoreCard model={model} {...props} />).container };
}
/** Each group as drawn: its heading, its link (null when there is none), and its rows. */
const groups = (c: HTMLElement) =>
  [...c.querySelectorAll<HTMLElement>('[data-part="score-group"]')].map((g) => ({
    title: g.querySelector("h3")!.textContent,
    link: g.querySelector('[data-part="open-tab"]')?.textContent ?? null,
    rows: [...g.querySelectorAll<HTMLElement>('[data-part="breakdown-row"]')].map((r) => ({
      name: r.querySelector("dt")!.textContent,
      value: r.querySelector('[data-part="row-value"]')!.textContent,
      fill: r.querySelector<HTMLElement>("[data-fill]")!.style.width,
    })),
  }));

describe("ScoreCard", () => {
  it("leads with the score out of 100, then the page's sentence inside the card", () => {
    const { model, c } = mount(talking);
    const score = scoreOf(model).value;
    expect(c.querySelector('[data-part="score"]')!.textContent).toBe(`${score}/100`);
    const sentence = c.querySelector('[data-part="sentence"]')!;
    expect(sentence.querySelector('[data-result="moment"]')).not.toBeNull();
    expect(sentence).toHaveTextContent(model.verdict.sentence);
  });

  it("groups the six rows: Watching (Hook, Watch time, Finish) and Actions (Shares, Saves, Comments), each bar filled to its number", () => {
    const drawn = groups(mount(talking).c);
    expect(drawn.map((g) => g.title)).toEqual(["Watching", "Actions"]);
    expect(drawn[0]!.rows.map((r) => r.name)).toEqual(["Hook", "Watch time", "Finish"]);
    expect(drawn[1]!.rows.map((r) => r.name)).toEqual(["Shares", "Saves", "Comments"]);
    for (const r of drawn.flatMap((g) => g.rows)) expect(r.fill).toBe(`${r.value}%`);
    expect(drawn[0]!.rows[0]).toMatchObject({ name: "Hook", value: "100" });
    expect(drawn[0]!.rows[2]).toMatchObject({ name: "Finish", value: "73" });
  });

  it("each group opens the tab that explains it: Watching the Audience tab, Actions the Engagement tab", () => {
    const onOpen = vi.fn();
    const { c } = mount(talking, { onOpen });
    expect(groups(c).map((g) => g.link)).toEqual(["Who left", "What they do"]);
    const [who, what] = c.querySelectorAll<HTMLElement>('[data-part="open-tab"]');
    fireEvent.click(who!);
    fireEvent.click(what!);
    expect(onOpen.mock.calls).toEqual([["audience"], ["engagement"]]);
  });

  it("offers no links where the page cannot open a tab", () => {
    expect(groups(mount(talking).c).map((g) => g.link)).toEqual([null, null]);
  });

  it("is its own card on a phone, and bare inside the wide window's first card", () => {
    expect(mount(talking).c.querySelector('[data-result="score-card"]')!.className).toMatch(/rounded/);
    expect(mount(talking, { bare: true }).c.querySelector('[data-result="score-card"]')!.className).toBe("w-full");
  });

  it("says nothing but the score, the sentence and its rows: no ranges", () => {
    const { model, c } = mount(split);
    const text = c.textContent!.replace(model.verdict.sentence, "");
    expect(text).not.toMatch(/simulat|varies|between/i);
  });

  it("draws an old row too", () => {
    const { model, c } = mount(early);
    expect(groups(c).flatMap((g) => g.rows)).toHaveLength(scoreOf(model).rows.length);
  });
});
