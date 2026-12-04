/** @vitest-environment happy-dom */
/**
 * The 404, rendered for real. Stood in for: only the new-look flag (a build-time value).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const flag = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/flags/new-look", () => ({
  get NEW_LOOK_ENABLED() {
    return flag.on;
  },
}));

import NotFound, { metadata } from "../not-found";

afterEach(() => {
  cleanup();
  flag.on = true;
});

describe("the 404", () => {
  it("names the product in the tab", () => {
    expect(metadata.title).toBe("Page not found | Attila");
  });

  it("new look: says the page doesn't exist and opens the app", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading", { name: "This page doesn't exist" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Attila" })).toHaveAttribute("href", "/home");
  });

  it("flag off: the old page, leading home", () => {
    flag.on = false;
    render(<NotFound />);
    expect(screen.getByRole("heading", { name: "404" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go home" })).toHaveAttribute("href", "/");
  });
});
