/** @vitest-environment happy-dom */
/**
 * One Compare row whose right side lacks the group (spec 2026-12-05-audience-overview, 3.4): a dash and no bar
 * on that side, no larger side (both bars full ink), the row's name says the dash. Nothing is stood in.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CompareRow } from "@/lib/audience-next/compare-model";
import { ARCHETYPES } from "@/lib/engine/wave3/persona-registry";
import { CompareRowView } from "../compare-row";

const ROW: CompareRow = { group: ARCHETYPES[0]!, name: "Commenters", a: 30, b: null, gap: null, aWords: null, bWords: null };

describe("CompareRowView, a group only one side has", () => {
  it("the other side shows a dash and no bar; the row is named with the dash", () => {
    const { container } = render(
      <ul>
        <CompareRowView row={ROW} aName="@nia.tests" bName="@leo.makes" scale={30} open={false} onToggle={() => {}} />
      </ul>,
    );
    const row = screen.getByRole("group", { name: "Commenters: @nia.tests 30%, @leo.makes —" });
    expect(row).toHaveTextContent("—");
    expect(row).toHaveTextContent("30%");
    // One bar only (the side that has the group), at the full scale; the dash side draws none.
    const bars = container.querySelectorAll<HTMLElement>("span[style*='width']");
    expect(bars).toHaveLength(1);
    expect(bars[0]!.style.width).toBe("100%");
    expect(bars[0]!.className).not.toContain("/30"); // not the faint bar: with one side missing, neither is the smaller
  });
});
