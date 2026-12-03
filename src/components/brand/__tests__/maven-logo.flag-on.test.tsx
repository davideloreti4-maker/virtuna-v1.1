/** @vitest-environment happy-dom */
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { MavenMark } from "../maven-logo";

/** Every on-curve and control point of the path, in order. */
function points(d: string): Array<[number, number]> {
  const nums = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const out: Array<[number, number]> = [];
  for (let i = 0; i + 1 < nums.length; i += 2) out.push([nums[i]!, nums[i + 1]!]);
  return out;
}

describe("MavenMark, new look", () => {
  const draw = () => {
    const { container } = render(<MavenMark size={20} />);
    const svg = container.querySelector("svg")!;
    return { svg, pts: points(svg.querySelector("path")!.getAttribute("d")!) };
  };

  it("draws in the mark's own box, as wide as the mark (not the legacy 2.5:1 one)", () => {
    const { svg } = draw();
    expect(svg.getAttribute("height")).toBe("20");
    const [, , w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect(Number(svg.getAttribute("width"))).toBeCloseTo((20 * w!) / h!, 1);
    expect(w! / h!).toBeCloseTo(1.15, 2);
  });

  it("is symmetric about the centre line, x = 50", () => {
    const { pts } = draw();
    const has = (x: number, y: number) => pts.some(([px, py]) => Math.abs(px - x) < 0.051 && Math.abs(py - y) < 0.051);
    for (const [x, y] of pts) expect(has(100 - x, y), `mirror of ${x},${y}`).toBe(true);
  });

  it("ends in one sharp point on the centre line, not two", () => {
    const { pts } = draw();
    const lowest = Math.max(...pts.map(([, y]) => y));
    // The path starts and ends on the point, so it is listed twice: count distinct points.
    const atBottom = [...new Set(pts.filter(([, y]) => lowest - y < 2).map((p) => p.join(",")))];
    expect(atBottom).toEqual([`50,${lowest}`]);
  });

  it("fits inside its box", () => {
    const { svg, pts } = draw();
    const [x0, y0, w, h] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThanOrEqual(x0!);
      expect(x).toBeLessThanOrEqual(x0! + w!);
      expect(y).toBeGreaterThanOrEqual(y0!);
      expect(y).toBeLessThanOrEqual(y0! + h!);
    }
  });
});
