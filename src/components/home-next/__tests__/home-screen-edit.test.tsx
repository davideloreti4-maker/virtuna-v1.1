/** @vitest-environment happy-dom */
/**
 * home-screen-edit.test.tsx — Home's Edit chip for an account the editor is open to (plan
 * 2026-11-24-editor-screens-a, E3, E11; the cards became chips on 2026-12-04).
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { HomeScreen, type HomeScreenProps } from "../home-screen";

afterEach(cleanup);

const props = (more: Partial<HomeScreenProps> = {}): HomeScreenProps => ({
  greeting: "Good evening, Nia.", credits: null, field: <div />, activeSkill: null,
  onPickSkill: vi.fn(), onClearSkill: vi.fn(), onFill: vi.fn(), onUpload: vi.fn(),
  recent: [], onOpenThread: vi.fn(), recentOnDesktop: false, onMore: vi.fn(), ...more,
});
const chips = () => within(screen.getByRole("list", { name: "Skills" })).getAllByRole("button");

describe("Home's chips", () => {
  it("hold Edit where the editor is open: Simulate, Hooks, Script, Remix, Edit, More", () => {
    const shown = props({ editOpen: true });
    render(<HomeScreen {...shown} />);
    expect(chips().map((chip) => chip.textContent)).toEqual(["Simulate", "Hooks", "Script", "Remix", "Edit", "More"]);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(shown.onPickSkill).toHaveBeenCalledWith("edit");
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(shown.onMore).toHaveBeenCalledTimes(1);
    expect(shown.onPickSkill).toHaveBeenCalledTimes(1);
  });

  it("hold no Edit where it is not; More is still there (no closed door, E11)", () => {
    render(<HomeScreen {...props()} />);
    expect(chips().map((chip) => chip.textContent)).toEqual(["Simulate", "Hooks", "Script", "Remix", "More"]);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });
});
