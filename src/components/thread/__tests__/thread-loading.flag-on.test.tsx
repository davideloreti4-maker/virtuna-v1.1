/** @vitest-environment happy-dom */
/**
 * The thread's loading outline under the new look: no name above an answer (owner 2026-12-04), so the
 * outline shows the chat's working mark where the answer will start, never the legacy uppercase
 * "MAVEN" eyebrow and never the word. It is a placeholder, so nothing in it is a heading.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ThreadLoadingSkeleton } from "../thread-loading";

afterEach(() => cleanup());

describe("ThreadLoadingSkeleton, flag on", () => {
  it.each(["chat", "skill"] as const)("%s: the working mark, no name, no legacy caps, no heading", (variant) => {
    render(<ThreadLoadingSkeleton variant={variant} caption="Opening thread…" />);
    const skeleton = screen.getByTestId("thread-loading-skeleton");
    const mark = skeleton.querySelector('[data-part="audience-mark"]');
    expect(mark).not.toBeNull();
    expect(mark).toHaveAttribute("data-state", "working");
    expect(within(skeleton).queryByText("Attila")).toBeNull();
    expect(within(skeleton).queryByRole("heading")).toBeNull();
    expect(within(skeleton).getByTestId("thread-loading-caption")).toHaveTextContent("Opening thread…");
  });
});
