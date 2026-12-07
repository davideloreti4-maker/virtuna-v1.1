/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { setFunnelSink } from "@/lib/analytics/funnel-events";
import { TRIAL } from "@/lib/pricing";
import { HandleStart } from "../handle-start";
import { WORDS } from "../words";

const EXPIRED = "expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
const START = `Try Attila for ${TRIAL.price}`;

/** What the funnel's sink received since the last test: event and payload (the page's clock left out). */
const seen: { event: string; payload: Record<string, unknown> }[] = [];
setFunnelSink(({ event, payload }) => seen.push({ event, payload: Object.fromEntries(Object.entries(payload).filter(([k]) => k !== "sinceViewMs")) }));

afterEach(() => {
  cleanup();
  seen.length = 0;
  vi.restoreAllMocks();
  document.cookie = `sb-x-auth-token=; ${EXPIRED}`;
});

describe("HandleStart (the hero's and the close's action)", () => {
  it("is a GET form to /start with an optional, labelled handle field and the price on its button", () => {
    const { container } = render(<HandleStart variant="ink" where="hero" />);
    const form = container.querySelector("form")!;
    expect(form.getAttribute("action")).toBe("/start");
    expect(form.method).toBe("get");
    const field = screen.getByRole("textbox", { name: WORDS.handle.label });
    expect(field).toHaveAttribute("name", "handle");
    expect(field).not.toBeRequired();
    // a handle is typed as it is: no capitals forced, no autocorrect, no spellcheck underline
    expect(field).toHaveAttribute("autocapitalize", "none");
    expect(field).toHaveAttribute("spellcheck", "false");
    const button = screen.getByRole("button", { name: START });
    expect(button).toHaveAttribute("type", "submit");
    // the floating button hides while this one is on screen (float-start.tsx)
    expect(button).toHaveAttribute("data-start-main");
  });

  it("sends a typed handle with the form, and nothing else", () => {
    const { container } = render(<HandleStart variant="ink" where="hero" />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "nia.preps" } });
    const sent = new FormData(container.querySelector("form")!);
    expect([...sent.entries()]).toEqual([["handle", "nia.preps"]]);
    // a filled field is left to the browser's own submit
    const submit = new Event("submit", { bubbles: true, cancelable: true });
    container.querySelector("form")!.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(false);
    // counted once, with where the form stands and that a handle was typed: never the handle itself
    expect(seen).toEqual([{ event: "landing_start", payload: { where: "hero", handle: true } }]);
    expect(JSON.stringify(seen)).not.toContain("nia.preps");
  });

  it("goes to /start without an empty ?handle= when the field is left empty or blank", () => {
    const assign = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, assign } as Location);
    const { container } = render(<HandleStart variant="cream" where="close" />);
    for (const value of ["", "   "]) {
      fireEvent.change(screen.getByRole("textbox"), { target: { value } });
      const submit = new Event("submit", { bubbles: true, cancelable: true });
      container.querySelector("form")!.dispatchEvent(submit);
      expect(submit.defaultPrevented).toBe(true);
    }
    expect(assign.mock.calls).toEqual([["/start"], ["/start"]]);
    expect(seen).toEqual([
      { event: "landing_start", payload: { where: "close", handle: false } },
      { event: "landing_start", payload: { where: "close", handle: false } },
    ]);
  });

  it("is the plain link to the app for a visitor who is already signed in", () => {
    document.cookie = "sb-x-auth-token=1; path=/";
    const { container } = render(<HandleStart variant="ink" where="hero" />);
    expect(container.querySelector("form")).toBeNull();
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
  });
});
