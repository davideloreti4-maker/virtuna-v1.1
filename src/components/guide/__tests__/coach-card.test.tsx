/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

import { BuildPill } from "../build-pill";
import { CoachCard } from "../coach-card";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("CoachCard", () => {
  it("names itself by its step, says one sentence, and runs its buttons", () => {
    const watch = vi.fn();
    const look = vi.fn();
    render(
      <CoachCard
        step={1}
        total={4}
        title="Getting started"
        body="Attila is building 1,000 viewers from your words. About 2 minutes."
        actions={[
          { label: "Watch it build", onClick: watch },
          { label: "Look around", onClick: look },
        ]}
        onDismiss={() => {}}
      />,
    );
    const region = screen.getByRole("region", { name: "Getting started · 1 of 4" });
    expect(region.textContent).toContain("About 2 minutes.");
    fireEvent.click(screen.getByRole("button", { name: "Watch it build" }));
    fireEvent.click(screen.getByRole("button", { name: "Look around" }));
    expect(watch).toHaveBeenCalledOnce();
    expect(look).toHaveBeenCalledOnce();
  });

  it("can always be closed when it is given a way to", () => {
    const close = vi.fn();
    render(<CoachCard step={3} total={4} title="Getting started" body="x" actions={[]} onDismiss={close} />);
    fireEvent.click(screen.getByRole("button", { name: "Close the guide" }));
    expect(close).toHaveBeenCalledOnce();
  });

  it("no actions: no button row", () => {
    render(<CoachCard step={4} total={4} title="Getting started" body="x" actions={[]} />);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });
});

describe("BuildPill", () => {
  it("counts the seconds since the build started and opens the building screen", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-26T10:00:00Z"));
    const open = vi.fn();
    render(<BuildPill startedAt={Date.now()} onOpen={open} />);
    act(() => vi.advanceTimersByTime(72_000));
    // Its name starts with what it shows, "Viewers 1:12" (a voice user says what they see).
    const pill = screen.getByRole("button", { name: /^Viewers 1:12\. Building your audience/ });
    fireEvent.click(pill);
    expect(open).toHaveBeenCalledOnce();
  });
});
