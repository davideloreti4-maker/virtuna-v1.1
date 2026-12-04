/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TRIAL } from "@/lib/pricing";
import { StartLink } from "../start-link";
import { WORDS } from "../words";

const EXPIRED = "expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";

afterEach(() => {
  cleanup();
  for (const name of ["sb-x-auth-token", "sb-x-auth-token.0", "sb-x-auth-token-code-verifier"]) document.cookie = `${name}=; ${EXPIRED}`;
});

describe("StartLink", () => {
  it("opens the funnel at /start for a visitor", () => {
    render(<StartLink variant="ink" />);
    expect(screen.getByRole("link", { name: WORDS.action.start })).toHaveAttribute("href", "/start");
  });

  it("asks for the trial price in the header", () => {
    render(<StartLink variant="header" />);
    expect(screen.getByRole("link", { name: `Start for ${TRIAL.price}` })).toHaveAttribute("href", "/start");
  });

  it("opens the app for a signed-in visitor", () => {
    document.cookie = "sb-x-auth-token=1; path=/";
    render(<StartLink variant="cream" />);
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
    expect(screen.queryByRole("link", { name: WORDS.action.start })).toBeNull();
  });

  it("knows a session kept in chunks (the auth cookie split as .0, .1)", () => {
    document.cookie = "sb-x-auth-token.0=1; path=/";
    render(<StartLink variant="header" />);
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
  });

  it("starts a plan card's plan, in the card's words", () => {
    render(<StartLink variant="cream" plan="pro" label="Start for $1" />);
    expect(screen.getByRole("link", { name: "Start for $1" })).toHaveAttribute("href", "/start?plan=pro");
  });

  it("asks for the year when the card is the annual one", () => {
    render(<StartLink variant="line" plan="starter" annual label="Get the year" />);
    expect(screen.getByRole("link", { name: "Get the year" })).toHaveAttribute("href", "/start?plan=starter&cycle=annual");
  });

  it("opens the app on a plan card too, for a signed-in visitor", () => {
    document.cookie = "sb-x-auth-token=1; path=/";
    render(<StartLink variant="cream" plan="pro" label="Start for $1" />);
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
    expect(screen.queryByRole("link", { name: "Start for $1" })).toBeNull();
  });

  it("is not fooled by the sign-in helper cookie, which exists before anyone is signed in", () => {
    document.cookie = "sb-x-auth-token-code-verifier=1; path=/";
    render(<StartLink variant="ink" />);
    expect(screen.getByRole("link", { name: WORDS.action.start })).toHaveAttribute("href", "/start");
  });
});
