/** @vitest-environment happy-dom */
/**
 * /dev/home's states, rendered for real (the real HomeScreen, ThreadField and AudienceSheet on local
 * state). One state, `money`, shows the money in the line under the greeting (Earn, rulings 18 and 24;
 * a line since 2026-12-04); every other state has none. `fetch` (the one way
 * out) is a stand-in that refuses, so a request from any state would fail the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { DevHome, type DevHomeState } from "../dev-home";

const fetchSpy = vi.fn(() => Promise.reject(new Error("/dev/home sends nothing")));

beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  fetchSpy.mockClear();
});

const home = () => screen.getByTestId("home-next");
const greeting = () => within(home()).getByRole("heading", { level: 1 });
const moneyPart = () => home().querySelector<HTMLElement>('[data-part="money"]');
/** The dock: the field, docked at the bottom (owner 2026-12-04). */
const dock = () => home().querySelector<HTMLElement>('[data-part="dock"]')!;

const WITHOUT_THE_ROW: DevHomeState[] = ["empty", "chats", "plain", "picked", "simulate", "noname", "unlimited", "audience"];

describe("/dev/home's states", () => {
  it.each(WITHOUT_THE_ROW)("%s: Home without the money, the real field in the dock", (state) => {
    render(<DevHome state={state} recentOnDesktop={false} earnedCents={0} />);
    expect(moneyPart()).toBeNull();
    expect(screen.queryByRole("link", { name: /^Money made/ })).toBeNull();
    expect(dock().querySelector("[data-testid='thread-field']")).not.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("money: in the line under the greeting, a link to Earn, nothing earned", () => {
    render(<DevHome state="money" recentOnDesktop={false} earnedCents={0} />);
    const link = screen.getByRole("link", { name: "Money made: $0 of $65k" });
    expect(link).toHaveAttribute("href", "/earn");
    expect(moneyPart()).toBe(link);
    // The line after the greeting's row (the picture and the greeting, owner 2026-12-09).
    expect(greeting().closest('[data-part="head"]')!.nextElementSibling!.contains(link)).toBe(true);
    // Otherwise the default state: the skills card (its first step) and the three recent chats.
    expect(screen.getByRole("region", { name: "Skills" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Explore" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Meal prep for busy students" })).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("money with an amount in cents: Earn's own money words (a long one, for the narrow widths)", () => {
    render(<DevHome state="money" recentOnDesktop={false} earnedCents={124050} />);
    const link = screen.getByRole("link", { name: "Money made: $1,240.50 of $65k" });
    expect(within(link).getByText("$1,240.50")).toBeInTheDocument();
  });

  it("money with no amount (enrolled, the number could not be read): Money made and the goal only", () => {
    render(<DevHome state="money" recentOnDesktop={false} earnedCents={null} />);
    const link = screen.getByRole("link", { name: "Money made. Goal $65k" });
    expect(link.textContent).not.toContain("$0");
  });
});
