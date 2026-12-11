/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";

import { arcPaths, TenArcs } from "../ten-arcs";

describe("TenArcs", () => {
  it("ten arcs, the first starting just right of 12 o'clock", () => {
    const paths = arcPaths(52, 2.5, 8);
    expect(paths).toHaveLength(10);
    const [x, y] = paths[0]!.slice(1).split(" A")[0]!.split(" ").map(Number);
    expect(x).toBeGreaterThan(26);
    expect(y).toBeLessThan(5);
  });
  it("paints each wedge as told", () => {
    const { container } = render(<TenArcs size={52} stroke={2.5} tone={(i) => ({ color: "red", opacity: i < 3 ? 1 : 0.13 })} />);
    const ops = [...container.querySelectorAll("path")].map((p) => p.style.opacity);
    expect(ops).toEqual(["1", "1", "1", "0.13", "0.13", "0.13", "0.13", "0.13", "0.13", "0.13"]);
  });
});
