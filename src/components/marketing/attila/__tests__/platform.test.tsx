/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Platform } from "../platform/platform";
import { WORDS } from "../words";

afterEach(cleanup);

describe("Platform", () => {
  it("lists the six chapters in order, each a button that selects it", () => {
    render(<Platform />);
    const titles = WORDS.platform.chapters.map((c) => c.title);
    const buttons = screen.getAllByRole("button", { name: new RegExp(titles.map((t) => t.replace(/[.?*+^$()|[\]\\]/g, "\\$&")).join("|")) });
    expect(buttons.map((b) => b.textContent!.split(".")[0] + ".")).toEqual(titles.map((t) => t.split(".")[0] + "."));
    fireEvent.click(buttons[4]!);
    expect(buttons[4]).toHaveAttribute("aria-current", "step");
  });
  it("opens a group's sheet when a group is chosen", () => {
    render(<Platform />);
    fireEvent.click(screen.getAllByRole("button", { name: /Fast scrollers/ })[0]!);
    expect(screen.getAllByText("“Show me the food in the first second or I’m gone.”").length).toBeGreaterThan(0);
  });

  /* beyond the brief: a chapter can never lose its panel, a tap really changes the sheet, nothing plays unseen */
  it("gives every chapter its panel, in the words' order", () => {
    const { container } = render(<Platform />);
    const chapters = [...container.querySelectorAll<HTMLElement>(".pf-ch")];
    expect(chapters.map((c) => c.dataset.chapter)).toEqual(WORDS.platform.chapters.map((c) => c.id));
    for (const c of chapters) expect(c.querySelector(".pf-pn")?.firstElementChild).not.toBeNull();
  });
  it("opens another group with its own words when it is tapped", () => {
    render(<Platform />);
    fireEvent.click(screen.getByRole("button", { name: /^Loyal followers/ }));
    expect(screen.getByText("“I make whatever she posts on Sunday for the whole week.”")).toBeTruthy();
    expect(screen.getByText("Stayed to the end")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Loyal followers/ })).toHaveClass("on");
    expect(screen.getByRole("button", { name: /^Fast scrollers/ })).not.toHaveClass("on");
  });
  it("plays nothing before it is seen", () => {
    const { container } = render(<Platform />);
    expect(container.querySelectorAll("[data-playing]")).toHaveLength(0);
  });
});
