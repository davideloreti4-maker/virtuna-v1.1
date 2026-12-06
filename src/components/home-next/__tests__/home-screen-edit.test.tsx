/** @vitest-environment happy-dom */
/**
 * home-screen-edit.test.tsx — Home's Edit for an account the editor is open to (plan
 * 2026-11-24-editor-screens-a, E3, E11; a chip from 2026-12-04, a row of the skills card from 2026-12-05).
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { HomeScreen, type HomeScreenProps } from "../home-screen";

afterEach(cleanup);

const props = (more: Partial<HomeScreenProps> = {}): HomeScreenProps => ({
  greeting: "Good evening, Nia.", credits: null, field: <div />, activeSkill: null,
  onPickSkill: vi.fn(), onClearSkill: vi.fn(), onFill: vi.fn(), onUpload: vi.fn(),
  recent: [], onOpenThread: vi.fn(), recentOnDesktop: false, ...more,
});
/** The rows of the card's third step, Before you post. */
const lastStep = () => {
  fireEvent.click(within(screen.getByRole("group", { name: "Stage" })).getByRole("button", { name: "Before you post" }));
  return within(screen.getByRole("list", { name: "Before you post" })).getAllByRole("button");
};

describe("Home's Edit", () => {
  it("is a row of Before you post where the editor is open, and picks Edit", () => {
    const shown = props({ editOpen: true });
    render(<HomeScreen {...shown} />);
    expect(lastStep()).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(shown.onPickSkill).toHaveBeenCalledWith("edit");
  });

  it("is not there where the editor is not (Simulate alone)", () => {
    render(<HomeScreen {...props()} />);
    expect(lastStep()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });
});
