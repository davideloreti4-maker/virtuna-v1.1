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

const STATES: DevHomeState[] = ["empty", "chats", "plain", "picked", "simulate", "noname", "unlimited", "audience"];

describe("/dev/home's states", () => {
  it.each(STATES)("%s: Home with no line under the greeting (owner 2026-12-10), the real field in the dock", (state) => {
    render(<DevHome state={state} recentOnDesktop={false} />);
    expect(moneyPart()).toBeNull();
    expect(screen.queryByRole("link", { name: /^Money made/ })).toBeNull();
    expect(screen.queryByText(/earned/)).toBeNull();
    expect(greeting()).toBeInTheDocument();
    expect(dock().querySelector("[data-testid='thread-field']")).not.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
