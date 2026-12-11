/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { WallSurface } from "@/components/app/wall-surface";

/**
 * With the new look off the wall is the old dialog (CLAUDE.md: flag off renders as before), with the new words: the
 * title, the body, the reset as its line, "Not now" and the door.
 */
describe("the wall with the new look off", () => {
  it("is the old dialog: title, body, the reset line, the two buttons", () => {
    const onClose = vi.fn();
    const onClick = vi.fn();
    render(
      <WallSurface
        open
        onClose={onClose}
        title="You've hit this week's limit"
        body="Pro has 5× Creator's usage, $99 a month."
        usage={{ label: "This week", when: "Resets Monday 1:00 AM", used: "100% used", percent: 100 }}
        primary={{ label: "Upgrade to Pro", onClick }}
        dismiss="Not now"
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "You've hit this week's limit" });
    expect(dialog.getAttribute("data-desktop-dialog")).toBeNull();
    expect(screen.getByText("Resets Monday 1:00 AM.")).toBeTruthy();
    expect(screen.queryByRole("meter")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Upgrade to Pro" }));
    expect(onClick).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(onClose).toHaveBeenCalled();
  });
});
