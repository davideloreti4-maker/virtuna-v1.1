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

const BUILDING: SheetView = {
  title: "Building your audience", stopped: false, ready: false, lit: 3,
  steps: [{ name: CALIBRATION_PLAN[0]!, at: "done" }, { name: CALIBRATION_PLAN[1]!, at: "now" }, { name: CALIBRATION_PLAN[2]!, at: "next" }],
  line: W.sheet.background, button: { label: "Look around", action: "close" }, evidence: { count: 12, covers: [] },
};

describe("BuildSheetView", () => {
  it("building: the ring, the three steps, the background line, the evidence, Look around closes", () => {
    const onAction = vi.fn();
    const { container } = render(<BuildSheetView open onOpenChange={vi.fn()} sheet={BUILDING} face={{ initial: "S", picture: null }} onAction={onAction} />);
    expect(screen.getByRole("heading", { name: "Building your audience" })).toBeTruthy();
    expect(document.querySelector("[data-building-ring]")?.getAttribute("data-lit")).toBe("3");
    expect([...document.querySelectorAll("[data-step]")].map((li) => li.getAttribute("data-step"))).toEqual(["done", "now", "next"]);
    expect(screen.getByText(W.sheet.background)).toBeTruthy();
    expect(screen.getByText("12 read")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Look around" }));
    expect(onAction).toHaveBeenCalledWith("close");
    expect(container).toBeTruthy();
  });

  it("ready with the result in: 1,000 simulated viewers in the ring, See your first result", () => {
    const onAction = vi.fn();
    render(
      <BuildSheetView open onOpenChange={vi.fn()} sheet={{ ...BUILDING, title: "Your audience is ready", ready: true, lit: 10, line: W.sheet.resultIn, button: { label: "See your first result", action: "result" }, evidence: null }} face={{ initial: "S", picture: null }} onAction={onAction} />,
    );
    expect(screen.getByText("1,000")).toBeTruthy();
    expect(screen.getByText("simulated viewers")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "See your first result" }));
    expect(onAction).toHaveBeenCalledWith("result");
  });

  it("stopped: the status line is the title; no ring, no steps, no line under them; Done closes", () => {
    const onAction = vi.fn();
    const thin = W.status.thin("sierra");
    render(
      <BuildSheetView open onOpenChange={vi.fn()} sheet={{ ...BUILDING, title: thin, stopped: true, lit: 0, line: thin, button: { label: W.sheet.done, action: "close" }, evidence: null }} face={{ initial: "S", picture: null }} onAction={onAction} />,
    );
    expect(screen.getByRole("heading", { name: thin })).toBeTruthy();
    expect(screen.getAllByText(thin)).toHaveLength(1);
    expect(document.querySelector("[data-building-ring]")).toBeNull();
    expect(document.querySelectorAll("[data-step]")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: W.sheet.done }));
    expect(onAction).toHaveBeenCalledWith("close");
  });
});
