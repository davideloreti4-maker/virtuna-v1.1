/** @vitest-environment happy-dom */
/**
 * The Engagement page on recorded runs (owner 2026-12-07: the Brain page folds in here): what viewers
 * are likely to do, then attention scene by scene under the brain. Real: the state function, the brain
 * model, the attention read, the panel and the playhead. Stand-in: the WebGL canvas (there is no GL in
 * happy-dom: it records what it is handed, which is what the user would see painted).
 */
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";

// The flag is a build-time constant; this file is the flag-on build (the page exists only there).
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

interface CanvasProps {
  bold: Record<string, number>;
  t: number;
  look?: string;
}
const handed: CanvasProps[] = [];
vi.mock("@/components/audience-lens/CortexCanvas", () => ({
  default: (props: CanvasProps) => {
    handed.push(props);
    return <div data-testid="cortex-stand-in" data-look={props.look} />;
  },
}));

import { predictedBold } from "@/lib/brain/cortex-sim";
import { brainTrackOf } from "@/lib/result/brain-track";
import early from "@/lib/result/__tests__/fixtures/early.json";
import holds from "@/lib/result/__tests__/fixtures/holds.json";
import { attentionOf } from "@/lib/result/scene-attention";
import type { Intent, VideoModel } from "@/lib/result/types";
import { EngagementPanel } from "../engagement-panel";
import { FRAME_BASE, modelOf, playhead, renderWithPlayhead } from "./hero-harness";

const panel = () => document.querySelector<HTMLElement>('[data-result="engagement"]')!;
const intentsCard = () => panel().querySelector<HTMLElement>('[data-result="intents"]')!;
const attention = () => panel().querySelector<HTMLElement>('[data-result="attention"]')!;
const fills = () => Array.from(intentsCard().querySelectorAll<HTMLElement>("[data-fill]")).map((el) => el.style.width);
const intentRows = () => within(screen.getByRole("list", { name: "Most likely first" })).getAllByRole("listitem");
const sceneRows = () => within(screen.getByRole("list", { name: "Scenes, in order" })).getAllByRole("listitem");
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

  it("says so when the run stored no intents, rather than leaving the card blank", () => {
    mount({ ...modelOf(early), intents: null });
    expect(screen.getByRole("heading", { name: "What viewers are likely to do" })).toBeInTheDocument();
    expect(intentsCard()).toHaveTextContent("This run did not keep them.");
    expect(within(intentsCard()).queryByRole("list")).toBeNull();
  });

  it("shows no numbers at all: no percent, no index, no verdict", () => {
    mount(modelOf(early));
    const text = [
      intentsCard().textContent ?? "",
      ...Array.from(intentsCard().querySelectorAll("[aria-label]")).map((el) => el.getAttribute("aria-label") ?? ""),
    ].join(" ");
    expect(text).not.toMatch(/\b(low|high|medium|intent)\b/i);
    expect(text).not.toMatch(/\d/);
  });
});

describe("Attention, scene by scene", () => {
  it("the page is two cards, the actions then attention, and says what the brain is", () => {
    mount(modelOf(early));
    expect([...panel().querySelectorAll("[data-result]")].map((el) => el.getAttribute("data-result"))).toEqual([
      "intents",
      "attention",
      "brain-stage",
    ]);
    expect(screen.getByRole("heading", { name: "Attention, scene by scene" })).toBeInTheDocument();
    expect(panel()).toHaveTextContent("A model of attention, not a scan.");
  });

  it("one row per scene: its word, its times and the model's attention as a bar", () => {
    const model = modelOf(early, { frames: true });
    mount(model);
    const read = attentionOf(model.audience, brainTrackOf(model).drive);
    const rows = sceneRows();
    expect(rows).toHaveLength(model.audience.scenes.length);
    expect(rows.map((row) => row.getAttribute("data-word"))).toEqual(read.scenes.map((s) => s.word));
    // early: everyone watches the first two seconds; a third leave by 0:03; attention drifts, then
    // with under half the audience left it is lost.
    expect(rows.map((row) => row.querySelector('[data-part="word"]')!.textContent)).toEqual([
      "Locked in",
      "Breaks",
      "Drifting",
      "Drifting",
      "Lost them",
      "Lost them",
      "Lost them",
    ]);
    expect(rows[0]!.textContent).toContain("0:00–0:02");
    const bars = rows.map((row) => row.querySelector<HTMLElement>('[data-bar="attention"] [data-fill]')!.style.width);
    expect(bars).toEqual(read.scenes.map((s) => `${s.level}%`));
    expect(rows[2]!.querySelector("img")!.getAttribute("src")).toBe(`${FRAME_BASE}/2.jpg`);
  });

  it("the break carries the share it loses; coral only because it is the scene the sentence names", () => {
    const model = modelOf(early);
    mount(model);
    const tags = attention().querySelectorAll('[data-part="break"]');
    expect(tags).toHaveLength(1);
    expect(tags[0]!.textContent).toBe("29% leave");
    expect(model.verdict.scene).toBe(1);
    expect(tags[0]!.className).toContain("text-below-text");
    // Nothing else on the page is coral.
    tags[0]!.remove();
    expect(panel().innerHTML).not.toMatch(/below|accent|#[0-9a-f]{3,8}\b|rgba?\(/i);
  });

  it("the break's tag is ink when the sentence names another scene", () => {
    const model = modelOf(early);
    mount({ ...model, verdict: { ...model.verdict, scene: null }, moment: null });
    const tag = attention().querySelector('[data-part="break"]')!;
    expect(tag.className).not.toContain("below");
    expect(tag.className).toContain("bg-surface-sunken");
  });

  it("speaks the scene's words when it has them, in quotes; the row's button is named by all it shows", () => {
    mount(modelOf(early, { spoken: { 2: "wait for it" } }));
    const button = within(sceneRows()[2]!).getByRole("button");
    expect(button.getAttribute("aria-label")).toBeNull();
    expect(button.textContent).toContain("“wait for it”");
    expect(button.textContent).toContain("Play from here.");
    expect(within(sceneRows()[1]!).getByRole("button").textContent).toContain("29% leave");
  });

  it("a row plays the video from its scene; while it plays, the scene under the playhead is lit", () => {
    const model = modelOf(early);
    mount(model);
    expect(sceneRows().some((row) => row.querySelector("[aria-current]"))).toBe(false);
    const scene = model.audience.scenes[3]!;
    fireEvent.click(within(sceneRows()[3]!).getByRole("button"));
    expect(playhead.current.t).toBe(scene.t0);
    act(() => playhead.current.seek(scene.t0 + 0.5));
    expect(sceneRows().map((row) => row.querySelector("[aria-current]") !== null)).toEqual(
      model.audience.scenes.map((s) => s.index === 3),
    );
  });

  it("the brain is handed the model's reading at the clip's end at rest, and at the playhead (on quarter seconds) away from it", async () => {
    const model = modelOf(early);
    const drive = brainTrackOf(model).drive;
    handed.length = 0;
    mount(model);
    expect((await screen.findByTestId("cortex-stand-in")).getAttribute("data-look")).toMatch(/^porcelain-/);
    expect(handed.at(-1)!.t).toBe(model.clipS);
    expect(handed.at(-1)!.bold).toEqual(predictedBold(drive, model.clipS));
    act(() => playhead.current.seek(7.4));
    expect(handed.at(-1)!.t).toBe(7.25);
    expect(handed.at(-1)!.bold).toEqual(predictedBold(drive, 7.25));
    expect(attention()).toHaveTextContent("At 0:07");
  });
});
