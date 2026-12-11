/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import {
  DesktopDialog,
  DesktopDialogActions,
  DesktopDialogBody,
  DesktopDialogTitle,
  desktopDialogButton,
} from "../desktop-dialog";

/**
 * Claude desktop's small dialog (measured 2026-12-11): named by its title, described by its body, no ✕, and it opens
 * with the focus on itself, so no button wears a ring until the keyboard moves it.
 */
function Probe({ onOpenChange = vi.fn() }: { onOpenChange?: (open: boolean) => void }) {
  return (
    <DesktopDialog open onOpenChange={onOpenChange}>
      <DesktopDialogTitle>Delete session?</DesktopDialogTitle>
      <DesktopDialogBody>This can&apos;t be undone.</DesktopDialogBody>
      <DesktopDialogActions>
        <button type="button" className={desktopDialogButton("secondary")} onClick={() => onOpenChange(false)}>
          Cancel
        </button>
        <button type="button" className={desktopDialogButton("primary")}>
          Delete
        </button>
      </DesktopDialogActions>
    </DesktopDialog>
  );
}

describe("DesktopDialog", () => {
  it("is a dialog named by its title and described by its body, with no ✕", () => {
    render(<Probe />);
    const dialog = screen.getByRole("dialog", { name: "Delete session?" });
    const describedBy = dialog.getAttribute("aria-describedby");
    expect(describedBy && document.getElementById(describedBy)?.textContent).toBe("This can't be undone.");
    expect(screen.queryByRole("button", { name: /close|✕/i })).toBeNull();
  });

  it("opens with the focus on itself, not on a button", async () => {
    render(<Probe />);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("dialog")));
  });

  it("a caller that takes the focus (a field) keeps it; the dialog's own data attributes and the caller's both land", async () => {
    render(
      <DesktopDialog
        open
        onOpenChange={vi.fn()}
        data-probe="small"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById("probe-field")?.focus();
        }}
      >
        <DesktopDialogTitle>Rename</DesktopDialogTitle>
        <DesktopDialogBody>Name it.</DesktopDialogBody>
        <input id="probe-field" aria-label="Name" />
      </DesktopDialog>,
    );
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus());
    expect(screen.getByRole("dialog")).toHaveAttribute("data-probe", "small");
    expect(screen.getByRole("dialog")).toHaveAttribute("data-desktop-dialog", "dialog");
  });

  it("Escape asks to close", () => {
    const onOpenChange = vi.fn();
    render(<Probe onOpenChange={onOpenChange} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("with no body it is not described by anything", () => {
    render(
      <DesktopDialog open onOpenChange={vi.fn()} describedBy={false}>
        <DesktopDialogTitle>Title only</DesktopDialogTitle>
      </DesktopDialog>,
    );
    expect(screen.getByRole("dialog").getAttribute("aria-describedby")).toBeNull();
  });

  it("buttons are Claude's: 28 tall, radius 8; the primary the action fill, the secondary white 15%", () => {
    expect(desktopDialogButton("primary")).toMatch(/\bh-7\b/);
    expect(desktopDialogButton("primary")).toMatch(/\brounded-lg\b/);
    expect(desktopDialogButton("primary")).toMatch(/\bbg-action\b/);
    expect(desktopDialogButton("secondary")).toMatch(/\bbg-active\b/);
  });
});
