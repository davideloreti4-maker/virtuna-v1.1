/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { DesktopPanel } from "../desktop-panel";

/**
 * Claude desktop's large dialog (Settings, Upgrade; measured 2026-12-11): a bar with the title at the left and a ✕ at
 * the right, a line under it, the body under that. The focus starts in the body, not on the ✕.
 */
function Probe({
  onOpenChange = vi.fn(),
  closeDisabled,
  withControl = true,
}: {
  onOpenChange?: (open: boolean) => void;
  closeDisabled?: boolean;
  withControl?: boolean;
}) {
  return (
    <DesktopPanel open onOpenChange={onOpenChange} title="Remix this video" closeDisabled={closeDisabled} data-probe="panel" aria-describedby={undefined}>
      <p>What do you want to make from this?</p>
      {withControl && <button type="button">First</button>}
    </DesktopPanel>
  );
}

describe("DesktopPanel", () => {
  it("is a dialog named by its title; the title and a ✕ sit in its bar, the content in its body", () => {
    render(<Probe />);
    const dialog = screen.getByRole("dialog", { name: "Remix this video" });
    const bar = dialog.querySelector('[data-desktop-panel="bar"]');
    const body = dialog.querySelector('[data-desktop-panel="body"]');
    expect(bar).not.toBeNull();
    expect(body).not.toBeNull();
    expect(bar!.contains(screen.getByRole("heading", { name: "Remix this video" }))).toBe(true);
    expect(bar!.contains(within(dialog).getByRole("button", { name: "Close" }))).toBe(true);
    expect(body!.contains(screen.getByRole("button", { name: "First" }))).toBe(true);
    // The caller's attributes land on the dialog.
    expect(dialog).toHaveAttribute("data-probe", "panel");
  });

  it("opens with the focus on the body's first control, not the ✕", async () => {
    render(<Probe />);
    await waitFor(() => expect(screen.getByRole("button", { name: "First" })).toHaveFocus());
  });

  it("with nothing to focus in the body, the focus goes to the dialog itself", async () => {
    render(<Probe withControl={false} />);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("dialog")));
  });

  it("the ✕ and Escape ask to close", () => {
    const onOpenChange = vi.fn();
    render(<Probe onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    onOpenChange.mockClear();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closeDisabled: the ✕ says so and does not ask to close", () => {
    const onOpenChange = vi.fn();
    render(<Probe onOpenChange={onOpenChange} closeDisabled />);
    const close = screen.getByRole("button", { name: "Close" });
    expect(close).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(close);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("the body scrolls under a fixed bar; the dialog keeps inside the window", () => {
    render(<Probe />);
    const dialog = screen.getByRole("dialog");
    const classes = (el: Element | null) => (el?.getAttribute("class") ?? "").split(/\s+/);
    expect(classes(dialog)).toEqual(expect.arrayContaining(["flex", "flex-col", "overflow-hidden", "max-h-[calc(100dvh-48px)]"]));
    expect(classes(dialog.querySelector('[data-desktop-panel="bar"]'))).toEqual(expect.arrayContaining(["shrink-0", "border-b"]));
    expect(classes(dialog.querySelector('[data-desktop-panel="body"]'))).toEqual(expect.arrayContaining(["min-h-0", "overflow-y-auto"]));
  });
});
