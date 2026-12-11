/** @vitest-environment happy-dom */

/**
 * SessionExpiredListener with the new look on: Claude desktop's small dialog from 768 (`DesktopDialog`), the Claude
 * app's sheet on a phone, as the wall (`wall-surface.tsx`). The flag-off dialog is `session-expired-listener.test.tsx`.
 * Every query goes through `screen` (Radix portals to `document.body`). Stand-in: `matchMedia`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { SessionExpiredListener } from "@/components/app/session-expired-listener";
import { raiseSessionExpired } from "@/lib/auth/session-expired";

function widthIs(view: "phone" | "desk") {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: view === "desk" && /min-width:\s*768px/.test(query),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function raise() {
  act(() => {
    raiseSessionExpired();
  });
}

const TITLE = /signed out/i;

describe.each(["desk", "phone"] as const)("SessionExpiredListener, new look (%s)", (view) => {
  beforeEach(() => widthIs(view));

  it("is a dialog named by its title that says nothing was charged and names no run", () => {
    render(<SessionExpiredListener />);
    expect(screen.queryByRole("dialog")).toBeNull();
    raise();
    const dialog = screen.getByRole("dialog", { name: TITLE });
    expect(dialog.textContent).toMatch(/nothing was charged/i);
    expect(dialog.textContent).not.toMatch(/\brun\b/i);
  });

  it("the way back is a plain link to /login (it never navigates on its own)", () => {
    render(<SessionExpiredListener />);
    raise();
    const link = within(screen.getByRole("dialog")).getByRole("link", { name: /sign in again/i });
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/login");
  });

  it("Escape dismisses it, and a later refusal brings it back", () => {
    render(<SessionExpiredListener />);
    raise();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape", code: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    raise();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("carries no accent", () => {
    render(<SessionExpiredListener />);
    raise();
    const dialog = screen.getByRole("dialog");
    const offenders = [dialog, ...Array.from(dialog.querySelectorAll("*"))]
      .map((el) => el.getAttribute("class") ?? "")
      .filter((cls) => /accent|coral|signal/i.test(cls));
    expect(offenders).toEqual([]);
  });
});

describe("SessionExpiredListener, new look, on a desk", () => {
  beforeEach(() => widthIs("desk"));

  it("is Claude desktop's small dialog: the focus on itself, Not now beside Sign in again, at the right", async () => {
    render(<SessionExpiredListener />);
    raise();
    const dialog = screen.getByRole("dialog", { name: TITLE });
    expect(dialog).toHaveAttribute("data-desktop-dialog", "dialog");
    expect(dialog).toHaveAccessibleDescription(/nothing was charged/i);
    await waitFor(() => expect(document.activeElement).toBe(dialog));
    const notNow = within(dialog).getByRole("button", { name: "Not now" });
    const signIn = within(dialog).getByRole("link", { name: /sign in again/i });
    expect(notNow.compareDocumentPosition(signIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(notNow);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("SessionExpiredListener, new look, on a phone", () => {
  beforeEach(() => widthIs("phone"));

  it("is the Claude app's sheet: the title in its bar, its ✕ dismisses it", () => {
    render(<SessionExpiredListener />);
    raise();
    const dialog = screen.getByRole("dialog", { name: TITLE });
    expect(dialog).toHaveAttribute("data-session-expired", "sheet");
    const bar = dialog.querySelector('[data-slot="sheet-bar"]');
    expect(bar?.contains(screen.getByRole("heading", { name: TITLE }))).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
