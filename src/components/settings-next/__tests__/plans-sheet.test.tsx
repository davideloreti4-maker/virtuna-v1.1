/** @vitest-environment happy-dom */
/**
 * See plans (spec 2026-11-26-settings-design, section 5; billing spec 2026-11-26-billing-trial-annual 6),
 * through the real screen: the plan card's button opens the sheet, Creator, Creator yearly and Pro as
 * radios (the real `OFFERED_PLANS` and `ANNUAL`; Studio is not sold), and the button that starts the
 * chosen one. `onStartPlan` is the container's seam (it mounts Whop's checkout). Stand-in: `matchMedia`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { SettingsScreen } from "../settings-screen";
import { NO_PLAN, NO_PLAN_TRIAL_USED, press, props, ready, widthIs } from "./fixtures";

beforeEach(() => widthIs("phone"));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const seePlans = () => screen.getByRole("button", { name: "See plans" });
const sheet = () => screen.findByRole("dialog", { name: "Choose a plan" });
const radios = () => within(screen.getByRole("radiogroup", { name: "Choose a plan" })).getAllByRole("radio");
const radio = (name: string) => within(screen.getByRole("radiogroup")).getByRole("radio", { name: new RegExp(`^${name} \\S*\\d`) });
const start = () => screen.getByRole("button", { name: /^Start / });

describe("See plans", () => {
  it("opens a sheet of Creator, Creator yearly and Pro, Creator chosen first; no Studio", async () => {
    render(<SettingsScreen {...props({ plan: ready(NO_PLAN) })} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    press(seePlans());
    expect(await sheet()).toHaveAttribute("data-sheet-shell", "sheet");
    expect(radios().map((r) => r.textContent)).toEqual([
      "Creator 500 credits a month $49",
      "Creator yearly $33 a month, billed yearly $399",
      "Pro 1,500 credits a month $99",
    ]);
    expect(screen.queryByText(/Studio/)).toBeNull();
    expect(radios().map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    await waitFor(() => expect(radio("Creator")).toHaveFocus());
  });

  it("the annual plan not buyable (its Whop id unset): no Creator yearly", async () => {
    render(<SettingsScreen {...props({ plan: ready({ kind: "none", trialAvailable: true, annualAvailable: false }) })} />);
    press(seePlans());
    await sheet();
    expect(radios().map((r) => r.textContent)).toEqual([
      "Creator 500 credits a month $49",
      "Pro 1,500 credits a month $99",
    ]);
    expect(screen.queryByText(/\$399/)).toBeNull();
  });

  it("the trial unused: the button starts the chosen plan for $1 and says what follows", async () => {
    const onStartPlan = vi.fn();
    render(<SettingsScreen {...props({ plan: ready(NO_PLAN), onStartPlan })} />);
    press(seePlans());
    const dialog = within(await sheet());
    expect(start()).toHaveTextContent("Start Creator for $1");
    expect(dialog.getByText("100 credits over 7 days, then $49 a month. Cancel any time on Whop.")).toBeInTheDocument();

    press(radio("Pro"));
    expect(radios().map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "false", "true"]);
    expect(start()).toHaveTextContent("Start Pro for $1");
    expect(dialog.getByText("100 credits over 7 days, then $99 a month. Cancel any time on Whop.")).toBeInTheDocument();

    press(start());
    expect(onStartPlan).toHaveBeenCalledTimes(1);
    expect(onStartPlan).toHaveBeenCalledWith("pro", true, "monthly");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("Creator yearly: $399 a year, billed yearly, never the trial, even while it is unused", async () => {
    const onStartPlan = vi.fn();
    render(<SettingsScreen {...props({ plan: ready(NO_PLAN), onStartPlan })} />);
    press(seePlans());
    const dialog = within(await sheet());
    press(radio("Creator yearly"));
    expect(radios().map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
    expect(start()).toHaveTextContent("Start Creator · $399 a year");
    expect(dialog.getByText("Billed yearly by Whop. Cancel any time.")).toBeInTheDocument();
    press(start());
    expect(onStartPlan).toHaveBeenCalledTimes(1);
    expect(onStartPlan).toHaveBeenCalledWith("starter", false, "annual");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("the trial used: the button says the plan's price, billed by Whop", async () => {
    const onStartPlan = vi.fn();
    render(<SettingsScreen {...props({ plan: ready(NO_PLAN_TRIAL_USED), onStartPlan })} />);
    press(seePlans());
    const dialog = within(await sheet());
    expect(start()).toHaveTextContent("Start Creator · $49 a month");
    expect(dialog.getByText("Billed monthly by Whop. Cancel any time.")).toBeInTheDocument();
    press(radio("Pro"));
    expect(start()).toHaveTextContent("Start Pro · $99 a month");
    press(start());
    expect(onStartPlan).toHaveBeenCalledWith("pro", false, "monthly");
  });

  it("Creator's own id goes to the checkout, never its public name", async () => {
    const onStartPlan = vi.fn();
    render(<SettingsScreen {...props({ plan: ready(NO_PLAN), onStartPlan })} />);
    press(seePlans());
    await sheet();
    press(start());
    expect(onStartPlan).toHaveBeenCalledWith("starter", true, "monthly");
  });

  it("the arrows choose the next plan, as a radio group does; one stop for Tab", async () => {
    render(<SettingsScreen {...props({ plan: ready(NO_PLAN) })} />);
    press(seePlans());
    await sheet();
    expect(radios().map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    fireEvent.keyDown(radio("Creator"), { key: "ArrowDown" });
    expect(radio("Creator yearly")).toHaveAttribute("aria-checked", "true");
    expect(radio("Creator yearly")).toHaveFocus();
    expect(radios().map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    fireEvent.keyDown(radio("Creator yearly"), { key: "ArrowUp" });
    fireEvent.keyDown(radio("Creator"), { key: "ArrowUp" });
    expect(radio("Pro")).toHaveAttribute("aria-checked", "true");
    expect(start()).toHaveTextContent("Start Pro for $1");
  });

  it("closed without a choice: nothing starts, the focus goes back to See plans, and it opens on Creator again", async () => {
    const onStartPlan = vi.fn();
    render(<SettingsScreen {...props({ plan: ready(NO_PLAN), onStartPlan })} />);
    press(seePlans());
    const dialog = await sheet();
    press(radio("Pro"));
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onStartPlan).not.toHaveBeenCalled();
    expect(seePlans()).toHaveFocus();

    press(seePlans());
    await sheet();
    expect(radios().map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
  });

  it("from 768 it is a dialog", async () => {
    widthIs("desk");
    render(<SettingsScreen {...props({ plan: ready(NO_PLAN) })} />);
    press(seePlans());
    expect(await sheet()).toHaveAttribute("data-sheet-shell", "dialog");
  });

  it("has no axe violations", async () => {
    render(<SettingsScreen {...props({ plan: ready(NO_PLAN) })} />);
    press(seePlans());
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(await sheet())).toHaveNoViolations();
  });
});
