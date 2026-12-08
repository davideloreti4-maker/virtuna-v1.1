/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { setFunnelSink } from "@/lib/analytics/funnel-events";
import { TRIAL } from "@/lib/pricing";
import { StartLink } from "../start-link";
import { WORDS } from "../words";

/** The page's one action says the price, on every button. */
const START = `Try Attila for ${TRIAL.price}`;

const EXPIRED = "expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";

/** What the funnel's sink received since the last test. */
const seen: { event: string; payload: Record<string, unknown> }[] = [];
setFunnelSink(({ event, payload }) => seen.push({ event, payload: Object.fromEntries(Object.entries(payload).filter(([k]) => k !== "sinceViewMs")) }));

afterEach(() => {
  cleanup();
  seen.length = 0;
  for (const name of ["sb-x-auth-token", "sb-x-auth-token.0", "sb-x-auth-token-code-verifier"]) document.cookie = `${name}=; ${EXPIRED}`;
});

describe("StartLink", () => {
  it("opens the funnel at /start for a visitor", () => {
    render(<StartLink variant="ink" />);
    expect(screen.getByRole("link", { name: START })).toHaveAttribute("href", "/start");
  });

  it("says the same words in the header", () => {
    render(<StartLink variant="header" />);
    expect(screen.getByRole("link", { name: START })).toHaveAttribute("href", "/start");
  });

  it("opens the app for a signed-in visitor", () => {
    document.cookie = "sb-x-auth-token=1; path=/";
    render(<StartLink variant="cream" />);
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
    expect(screen.getByRole("link", { name: WORDS.action.open }).querySelector("b")).toBeNull();
    expect(screen.queryByRole("link", { name: START })).toBeNull();
  });

  it("knows a session kept in chunks (the auth cookie split as .0, .1)", () => {
    document.cookie = "sb-x-auth-token.0=1; path=/";
    render(<StartLink variant="header" />);
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
  });

  it("starts a plan card's plan, in the card's words", () => {
    render(<StartLink variant="cream" plan="pro" label="Try Attila for $1" />);
    expect(screen.getByRole("link", { name: "Try Attila for $1" })).toHaveAttribute("href", "/start?plan=pro");
  });

  it("asks for the year when the card is the annual one", () => {
    render(<StartLink variant="line" plan="starter" annual label="Get the year" />);
    expect(screen.getByRole("link", { name: "Get the year" })).toHaveAttribute("href", "/start?plan=starter&cycle=annual");
  });

  it("opens the app on a plan card too, for a signed-in visitor", () => {
    document.cookie = "sb-x-auth-token=1; path=/";
    render(<StartLink variant="cream" plan="pro" label="Try Attila for $1" />);
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
    expect(screen.queryByRole("link", { name: "Try Attila for $1" })).toBeNull();
  });

  it("counts a visitor's click as landing_start, saying which button and the plan a card names", () => {
    render(<StartLink variant="header" />);
    render(<StartLink variant="float" />);
    render(<StartLink variant="cream" plan="pro" label="Pro" />);
    render(<StartLink variant="line" plan="starter" annual label="Year" />);
    for (const a of screen.getAllByRole("link")) {
      a.addEventListener("click", (e) => e.preventDefault()); // the test does not leave the page
      fireEvent.click(a);
    }
    expect(seen).toEqual([
      { event: "landing_start", payload: { where: "header" } },
      { event: "landing_start", payload: { where: "float" } },
      { event: "landing_start", payload: { where: "plan", plan: "pro" } },
      { event: "landing_start", payload: { where: "plan", plan: "starter", cycle: "annual" } },
    ]);
  });

  it("does not count a signed-in visitor opening the app", () => {
    document.cookie = "sb-x-auth-token=1; path=/";
    render(<StartLink variant="header" />);
    const a = screen.getByRole("link", { name: WORDS.action.open });
    a.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(a);
    expect(seen).toEqual([]);
  });

  it("sets the price apart in its words and ends on an arrow; the header's has no arrow", () => {
    render(<StartLink variant="ink" />);
    const main = screen.getByRole("link", { name: START });
    expect(main.querySelector("b")).toHaveTextContent(TRIAL.price);
    expect(main.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    cleanup();
    render(<StartLink variant="header" />);
    const head = screen.getByRole("link", { name: START });
    expect(head.querySelector("b")).toHaveTextContent(TRIAL.price);
    expect(head.querySelector("svg")).toBeNull();
  });

  it("says a label without the price as it is", () => {
    render(<StartLink variant="line" plan="starter" annual label="Get the year" />);
    expect(screen.getByRole("link", { name: "Get the year" }).querySelector("b")).toBeNull();
  });

  it("is not fooled by the sign-in helper cookie, which exists before anyone is signed in", () => {
    document.cookie = "sb-x-auth-token-code-verifier=1; path=/";
    render(<StartLink variant="ink" />);
    expect(screen.getByRole("link", { name: START })).toHaveAttribute("href", "/start");
  });
});
