/** @vitest-environment happy-dom */
/**
 * TikTok Studio's numbers on the result (owner 2026-12-07): watch time on the Audience tab, likes and
 * new followers per 1,000 views on Engagement. Real components on real runs inside the real playhead:
 * `plays-cohorts` is the paid engine 3.29.0 test run of a 12 s talking clip (each viewer a cohort of
 * 100), `plays-talking` the same clip's 3.27.0 production run, from before cohorts.
 */
import { describe, expect, it } from "vitest";
import cohorts from "@/lib/result/__tests__/fixtures/plays-cohorts.json";
import talking from "@/lib/result/__tests__/fixtures/plays-talking.json";
import { AudiencePanel } from "../audience-panel";
import { EngagementPanel } from "../engagement-panel";
import { ActionCountsCard, WatchTimeCard } from "../watch-numbers";
import { modelOf, renderWithPlayhead } from "./hero-harness";

/** Each tile as drawn: its label, its value and its note. */
const tiles = (c: HTMLElement, card: string) =>
  [...c.querySelectorAll<HTMLElement>(`[data-result="${card}"] [data-part="watch-number"]`)].map((tile) =>
    [...tile.children].map((part) => part.textContent),
  );

describe("WatchTimeCard", () => {
  it("shows average watch time, watched full video, total play time per 1,000 views and when most stopped", () => {
    const model = modelOf(cohorts);
    const { container } = renderWithPlayhead(model, <WatchTimeCard model={model} />);
    expect(container.querySelector('[data-result="watch-time"] h2')!.textContent).toBe("Watch time");
    expect(tiles(container, "watch-time")).toEqual([
      ["Avg. watch time", "7.4s", "of 0:12"],
      ["Watched full video", "46%"],
      ["Total play time", "2h 3m", "per 1,000 views"],
      ["Most stopped at", "0:01"],
    ]);
  });

  it("reads the same numbers off a run from before cohorts", () => {
    const model = modelOf(talking);
    const { container } = renderWithPlayhead(model, <WatchTimeCard model={model} />);
    // Its line: 100% through 0:03, 73% from 0:05 (one heavy viewer per scene).
    expect(tiles(container, "watch-time")[1]).toEqual(["Watched full video", "73%"]);
    expect(tiles(container, "watch-time")[3]).toEqual(["Most stopped at", "0:05"]);
  });

  it("opens the Audience tab", () => {
    const model = modelOf(cohorts);
    const { container } = renderWithPlayhead(model, <AudiencePanel model={model} />);
    const panel = container.firstElementChild!;
    expect(panel.firstElementChild!.getAttribute("data-result")).toBe("watch-time");
    expect(container.querySelector('[data-result="audience-caption"]')!.textContent).toBe(
      "Each simulated viewer stands for 100 people like them.",
    );
  });
});

describe("ActionCountsCard", () => {
  it("shows likes and new followers per 1,000 views, and nothing else (owner 2026-12-07)", () => {
    const model = modelOf(cohorts);
    const { container } = renderWithPlayhead(model, <ActionCountsCard model={model} />);
    expect(container.querySelector('[data-result="action-counts"] h2')!.textContent).toBe("Per 1,000 views");
    expect(tiles(container, "action-counts")).toEqual([
      ["Likes", "63"],
      ["New followers", "7"],
    ]);
  });

  it("is not drawn for a run from before cohorts", () => {
    const model = modelOf(talking);
    const { container } = renderWithPlayhead(model, <EngagementPanel model={model} />);
    expect(container.querySelector('[data-result="action-counts"]')).toBeNull();
  });

  it("opens the Engagement tab, above what viewers are likely to do", () => {
    const model = modelOf(cohorts);
    const { container } = renderWithPlayhead(model, <EngagementPanel model={model} />);
    const cards = [...container.querySelector('[data-result="engagement"]')!.children].map((c) => c.getAttribute("data-result"));
    expect(cards.slice(0, 2)).toEqual(["action-counts", "intents"]);
  });
});
