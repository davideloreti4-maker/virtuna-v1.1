/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { settleClock } from "@/components/thread-next/answer-sheet";
import { CALIBRATION_PLAN } from "@/lib/audience/calibration-stages";
import type { SheetView } from "@/lib/funnel-v3/first-run-state";
import { FIRST_RUN_WORDS as W } from "@/lib/funnel-v3/first-run-words";

import { BuildSheetView } from "../build-sheet";

let tick = 0;
beforeEach(() => {
  settleClock.now = () => (tick += 1000);
});
afterEach(cleanup);

const LINE = `${W.sheet.background} ${W.sheet.mailWhenReady}`;
const BUILDING: SheetView = {
  title: "Building your audience", stopped: false, lit: 3,
  caption: { name: CALIBRATION_PLAN[1]!, detail: "Step 2 of 3 · 12 videos read" },
  line: LINE, button: { label: "Look around", action: "close" },
};
const FACE = { initial: "S", picture: null };

describe("BuildSheetView", () => {
  it("building: the ring with the face in it, 176 across; the step in words, its count, how long; Look around closes", () => {
    const onAction = vi.fn();
    render(<BuildSheetView open onOpenChange={vi.fn()} sheet={BUILDING} face={FACE} onAction={onAction} />);
    expect(screen.getByRole("heading", { name: "Building your audience" })).toBeTruthy();
    const ring = document.querySelector<HTMLElement>("[data-building-ring]")!;
    expect(ring.getAttribute("data-lit")).toBe("3");
    expect(ring.className).toContain("size-[176px]");
    // The face, not the figure, while it builds.
    expect(ring.textContent).toBe("S");
    expect(screen.getByText(CALIBRATION_PLAN[1]!).className).toContain("font-semibold");
    expect(screen.getByText(CALIBRATION_PLAN[1]!).getAttribute("role")).toBe("status");
    expect(screen.getByText("Step 2 of 3 · 12 videos read")).toBeTruthy();
    expect(screen.getByText(LINE)).toBeTruthy();
    // No checklist, no evidence card.
    expect(document.querySelectorAll("[data-step]")).toHaveLength(0);
    expect(document.querySelector("[data-evidence]")).toBeNull();
    expect(screen.queryByText("12 read")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Look around" }));
    expect(onAction).toHaveBeenCalledWith("close");
  });

  it("ready with the result in: as building, the face in the full ring; 1,000 simulated viewers bold under it, what it was built from; See your first result", () => {
    const onAction = vi.fn();
    render(
      <BuildSheetView
        open
        onOpenChange={vi.fn()}
        sheet={{ title: "Your audience is ready", stopped: false, lit: 10, caption: { name: W.sheet.viewers, detail: "Built from 12 of your videos." }, line: null, button: { label: "See your first result", action: "result" } }}
        face={FACE}
        onAction={onAction}
      />,
    );
    const ring = document.querySelector("[data-building-ring]")!;
    expect(ring.getAttribute("data-lit")).toBe("10");
    // No words in the ring: the face, as while it builds.
    expect(ring.textContent).toBe("S");
    const name = screen.getByText("1,000 simulated viewers");
    expect(name.className).toContain("font-semibold");
    // Said when the sheet turns from building to ready.
    expect(name.getAttribute("role")).toBe("status");
    expect(screen.getByText("Built from 12 of your videos.")).toBeTruthy();
    expect(document.querySelector("[data-sheet-line]")).toBeNull();
    // The result is said once: by the button.
    expect(screen.queryByText(/result is in/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "See your first result" }));
    expect(onAction).toHaveBeenCalledWith("result");
  });

  it("stopped: the short title, the reason under it, no ring and no step; Done closes", () => {
    const onAction = vi.fn();
    render(
      <BuildSheetView
        open
        onOpenChange={vi.fn()}
        sheet={{ title: W.sheet.thinTitle("sierra"), stopped: true, lit: 0, caption: null, line: W.sheet.thinLine, button: { label: W.sheet.done, action: "close" } }}
        face={FACE}
        onAction={onAction}
      />,
    );
    expect(screen.getByRole("heading", { name: "We couldn't read @sierra" })).toBeTruthy();
    expect(screen.getByText("It may be private or have no posts yet.")).toBeTruthy();
    expect(document.querySelector("[data-building-ring]")).toBeNull();
    expect(document.querySelector("[data-sheet-caption]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: W.sheet.done }));
    expect(onAction).toHaveBeenCalledWith("close");
  });
});
