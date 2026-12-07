/** @vitest-environment happy-dom */
/**
 * The Engagement page on recorded runs: what viewers are likely to do. Real: the state function,
 * the panel and the playhead. Nothing is stood in for. (The "Of 1,000 viewers" card left this tab on
 * 2026-12-07: the score's Watching group says the same.)
 */
import { describe, expect, it, vi } from "vitest";
import { act, screen, within } from "@testing-library/react";

// The flag is a build-time constant; this file is the flag-on build (the page exists only there).
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import early from "@/lib/result/__tests__/fixtures/early.json";
import holds from "@/lib/result/__tests__/fixtures/holds.json";
import type { Intent, VideoModel } from "@/lib/result/types";
import { EngagementPanel } from "../engagement-panel";
import { modelOf, playhead, renderWithPlayhead } from "./hero-harness";

const panel = () => document.querySelector<HTMLElement>('[data-result="engagement"]')!;
const fills = () => Array.from(panel().querySelectorAll<HTMLElement>("[data-fill]")).map((el) => el.style.width);
const intentRows = () => within(screen.getByRole("list", { name: "Most likely first" })).getAllByRole("listitem");
const mount = (model: VideoModel) => renderWithPlayhead(model, <EngagementPanel model={model} />);
const intents = (share: number, comment: number, rewatch: number, save: number): Intent[] => [
  { id: "share", label: "Share", value: share },
  { id: "comment", label: "Comment", value: comment },
  { id: "rewatch", label: "Rewatch", value: rewatch },
  { id: "save", label: "Save", value: save },
];

describe("What viewers are likely to do", () => {
  it("the four actions, the longest bar first, no numbers; the single highest is Most likely", () => {
    mount(modelOf(early));
    expect(screen.getByRole("heading", { name: "What viewers are likely to do" })).toBeInTheDocument();
    const rows = intentRows();
    expect(rows.map((row) => row.textContent)).toEqual(["ShareMost likely", "Comment", "Rewatch", "Save"]);
    // early stores share 47.9, comment 29.6, rewatch 19.4, save 12.5.
    expect(fills()).toEqual(["48%", "30%", "19%", "13%"]);
    const tags = panel().querySelectorAll('[data-part="most-likely"]');
    expect(tags).toHaveLength(1);
    // At the right end of its row, after the bar; an ink tag.
    expect(rows[0]!.lastElementChild).toBe(tags[0]);
    expect(tags[0]!.className).toMatch(/\bbg-action\b/);
    expect(tags[0]!.className).toMatch(/\btext-action-foreground\b/);
    for (const row of rows) {
      const bar = row.querySelector('[data-bar="intent"]')!;
      expect(bar.getAttribute("aria-hidden")).toBe("true");
      expect(bar.textContent).toBe("");
    }
  });

  it("follows the run's own order (holds: Save first, and most likely)", () => {
    mount(modelOf(holds));
    expect(intentRows().map((row) => row.textContent)).toEqual(["SaveMost likely", "Share", "Comment", "Rewatch"]);
  });

  it("the other three rows keep the tag's room empty, so all four tracks are the same length", () => {
    mount(modelOf(early));
    const [top, ...others] = intentRows();
    expect(top!.querySelector('[data-part="most-likely-room"]')).toBeNull();
    const tag = top!.querySelector<HTMLElement>('[data-part="most-likely"]')!;
    for (const row of others) {
      const room = row.querySelector<HTMLElement>('[data-part="most-likely-room"]')!;
      // After the bar, where the tag stands in the top row, with the tag's own box and no words of its own.
      expect(row.lastElementChild).toBe(room);
      expect(room.getAttribute("aria-hidden")).toBe("true");
      expect(room.textContent).toBe("");
      const classes = room.className.split(/\s+/);
      expect(classes).toEqual(expect.arrayContaining([...tag.className.split(/\s+/), "invisible"]));
    }
  });

  it("a tie for the highest names none, and no room is kept", () => {
    mount({ ...modelOf(early), intents: intents(40, 40, 10, 5) });
    expect(panel().querySelector('[data-part="most-likely"]')).toBeNull();
    expect(panel().querySelector('[data-part="most-likely-room"]')).toBeNull();
  });

  it("all zero names none, and each action keeps a visible stub of 4%", () => {
    mount({ ...modelOf(early), intents: intents(0, 0, 0, 0) });
    expect(panel().querySelector('[data-part="most-likely"]')).toBeNull();
    expect(fills()).toEqual(["4%", "4%", "4%", "4%"]);
  });

  it("says so when the run stored no intents, rather than leaving the tab blank", () => {
    mount({ ...modelOf(early), intents: null });
    expect(screen.getByRole("heading", { name: "What viewers are likely to do" })).toBeInTheDocument();
    expect(panel()).toHaveTextContent("This run did not keep them.");
    expect(screen.queryByRole("list")).toBeNull();
  });
});

describe("the page as a whole", () => {
  it("shows no numbers at all: no percent, no index, no verdict", () => {
    mount(modelOf(early));
    const text = [
      panel().textContent ?? "",
      ...Array.from(panel().querySelectorAll("[aria-label]")).map((el) => el.getAttribute("aria-label") ?? ""),
    ].join(" ");
    expect(text).not.toMatch(/\b(low|high|medium|intent)\b/i);
    expect(text).not.toMatch(/\d/);
  });

  it("no coral, at rest or away from it", () => {
    mount(modelOf(early));
    expect(panel().innerHTML).not.toMatch(/below|accent|#[0-9a-f]{3,8}\b|rgba?\(/i);
    act(() => playhead.current.seek(7));
    expect(panel().innerHTML).not.toMatch(/below|accent/i);
  });

  it("one card", () => {
    mount(modelOf(early));
    expect([...panel().children].map((el) => el.getAttribute("data-result"))).toEqual(["intents"]);
  });
});
