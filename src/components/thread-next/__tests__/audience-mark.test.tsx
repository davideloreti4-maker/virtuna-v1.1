/** @vitest-environment happy-dom */

/**
 * The chat's mark (owner ruling 2026-12-04): seven dots, hidden from screen readers, in ink. Working,
 * each dot lights at its own moment (a crowd, not a spinner); at rest nothing moves. The motion
 * itself and its reduced-motion guard are CSS (`.audience-mark` in globals.css), checked there.
 */

import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render } from "@testing-library/react";

import { AudienceMark } from "../audience-mark";

afterEach(cleanup);

const dots = (svg: Element) => [...svg.querySelectorAll("circle")];

describe("AudienceMark", () => {
  it("is seven dots, hidden from screen readers, never coral", () => {
    const { container } = render(<AudienceMark state="working" />);
    const svg = container.querySelector("svg")!;
    expect(dots(svg)).toHaveLength(7);
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg.getAttribute("class")).not.toMatch(/accent|coral/);
  });

  it("working: in the full ink, each dot lighting at a moment of its own", () => {
    const { container } = render(<AudienceMark state="working" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("data-state", "working");
    expect(svg.getAttribute("class")).toContain("text-foreground");
    const delays = dots(svg).map((dot) => dot.style.animationDelay);
    expect(new Set(delays).size).toBe(7);
  });

  it("rest: muted, and nothing scheduled to move", () => {
    const { container } = render(<AudienceMark state="rest" />);
    const svg = container.querySelector("svg")!;
    expect(svg).toHaveAttribute("data-state", "rest");
    expect(svg.getAttribute("class")).toContain("text-foreground-muted");
    for (const dot of dots(svg)) expect(dot.style.animationDelay).toBe("");
  });

  it("its motion is CSS, on the working state only, and still under reduced motion", () => {
    const css = readFileSync(join(__dirname, "../../../app/globals.css"), "utf8");
    expect(css).toMatch(/\.audience-mark\[data-state="working"\] circle \{[^}]*animation: crowd-light/);
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {\n  [data-thread-landing]"));
    expect(reduced).toMatch(/\.audience-mark\[data-state="working"\] circle \{ animation: none;/);
  });
});
