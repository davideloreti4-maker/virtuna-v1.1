/** @vitest-environment happy-dom */
/**
 * RingCard and PaleRing, rendered for real on the dev preview's fixtures: the ring draws the groups' own
 * counts and says its total to a screen reader, a wedge's tap area picks its group, a focused group steps
 * the other nine back and names itself in the centre. The handler is a spy; nothing of ours is stood in for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { DEV_PAGES } from "@/app/(app)/dev/audience/fixtures";

import { PaleRing, RING_SCALE, RingCard, SMALL_NAME_MAX } from "../ring-card";

afterEach(cleanup);

const page = DEV_PAGES.own.page;

function ring(focus: (typeof page.groups)[number]["group"] | null = null, onPick = vi.fn()) {
  const view = render(<RingCard wedges={page.wedges} groups={page.groups} focus={focus} onPick={onPick} />);
  return { ...view, onPick };
}

const wedges = (root: HTMLElement) => Array.from(root.querySelectorAll<SVGGElement>("[data-wedge]"));
const centre = (root: HTMLElement) =>
  Array.from(root.querySelectorAll("[data-ring-centre] text")).map((t) => t.textContent);

describe("RingCard", () => {
  it("draws ten wedges in the groups' order, each with as many dots as its group counts", () => {
    const { container } = ring();
    const drawn = wedges(container);
    expect(drawn.map((w) => w.getAttribute("data-wedge"))).toEqual(page.groups.map((g) => g.group));
    expect(drawn.map((w) => Number(w.getAttribute("data-dots")))).toEqual(page.groups.map((g) => g.count));
    expect(drawn.every((w) => w.getAttribute("data-look") === "full")).toBe(true);
  });

  it("with no group looked at: 1,000 over viewers, nothing stepped back", () => {
    const { container } = ring();
    expect(centre(container)).toEqual(["1,000", "viewers"]);
    expect(container.querySelectorAll("[data-dimmed]")).toHaveLength(0);
  });

  it("says its total to a screen reader, whatever group is looked at", () => {
    const { container } = ring("saver");
    const total = Array.from(container.querySelectorAll(".sr-only")).map((el) => el.textContent);
    expect(total).toEqual(["1,000 viewers"]);
  });

  it("a wedge's tap area picks its group", () => {
    const { container, onPick } = ring();
    const third = page.groups[2]!.group;
    fireEvent.click(container.querySelector(`[data-wedge-area="${third}"]`)!);
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(third);
  });

  it("the tap areas are for a pointer: hidden from assistive technology", () => {
    const { container } = ring();
    const areas = container.querySelectorAll("[data-wedge-area]");
    expect(areas).toHaveLength(10);
    expect(areas[0]!.closest("svg")!.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("[data-ring]")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("a focused group dims the other nine and puts its count and name in the centre", () => {
    const savers = page.groups.find((g) => g.group === "saver")!;
    const { container } = ring("saver");
    const dimmed = wedges(container).filter((w) => w.hasAttribute("data-dimmed"));
    expect(dimmed).toHaveLength(9);
    expect(dimmed.map((w) => w.getAttribute("data-wedge"))).not.toContain("saver");
    expect(centre(container)).toEqual([String(savers.count), "Savers"]);
  });
});

describe("RingCard at RING_SCALE (the audience page's small ring)", () => {
  const small = (focus: (typeof page.groups)[number]["group"] | null = null) =>
    render(<RingCard wedges={page.wedges} groups={page.groups} focus={focus} onPick={vi.fn()} scale={RING_SCALE} />);
  // The small centre is HTML (a name wraps); its lines are the `[data-centre-line]` spans.
  const lines = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>("[data-ring-centre] [data-centre-line]"));
  const smallCentre = (root: HTMLElement) => lines(root).map((l) => l.textContent);
  const sizes = (root: HTMLElement) => lines(root).map((l) => l.style.fontSize.replace("px", ""));

  it("the centre is drawn outside the scaled drawing, at sizes that read: 20 over 12", () => {
    const { container } = small();
    const transformed = Array.from(container.querySelectorAll<HTMLElement>("[style]")).filter((el) => el.style.transform.includes("scale("));
    expect(transformed).toHaveLength(1);
    const middle = container.querySelector("[data-ring-centre]")!;
    expect(transformed[0]!.contains(middle)).toBe(false);
    expect(container.querySelector("[data-ring-scaled]")!.contains(middle)).toBe(true);
    expect(middle.getAttribute("aria-hidden")).toBe("true");
    expect(smallCentre(container)).toEqual(["1,000", "viewers"]);
    expect(sizes(container)).toEqual(["20", "12"]);
    // What a screen reader hears: still the total, once.
    expect(Array.from(container.querySelectorAll(".sr-only")).map((el) => el.textContent)).toEqual(["1,000 viewers"]);
  });

  it("a group looked at: its count over its name, the name at 11", () => {
    const savers = page.groups.find((g) => g.group === "saver")!;
    const { container } = small("saver");
    expect(smallCentre(container)).toEqual([String(savers.count), "Savers"]);
    expect(sizes(container)).toEqual(["20", "11"]);
  });

  it("a name wider than the opening wraps: capped at SMALL_NAME_MAX, balanced, the block centred (measured 2026-12-07)", () => {
    // At 11 px "From other niches" is 94 px and "Loyal followers" 78 against a 79 px opening that narrows below
    // the centre; "Fast scrollers" (69) is the widest that touched no dot on one line.
    expect(SMALL_NAME_MAX).toBe(70);
    const { container } = small("cross_niche_curiosity");
    const [count, name] = lines(container);
    expect(smallCentre(container)).toEqual([String(page.groups.find((g) => g.group === "cross_niche_curiosity")!.count), "From other niches"]);
    expect(name!.style.maxWidth).toBe("70px");
    expect(name!.className).toContain("text-balance");
    expect(count!.style.maxWidth).toBe("");
    // Centred as one block, so a second line lifts the first instead of sinking into the dots.
    const middle = container.querySelector<HTMLElement>("[data-ring-centre]")!;
    expect(middle.className).toMatch(/\binset-0\b/);
    expect(middle.className).toMatch(/\bjustify-center\b/);
  });

  it("full size, the centre is the ring's own: 30 over 13, inside the ring's box", () => {
    const { container } = ring();
    expect(Array.from(container.querySelectorAll("[data-ring-centre] text")).map((t) => t.getAttribute("font-size"))).toEqual(["30", "13"]);
    expect(container.querySelector("[data-ring-scaled]")).toBeNull();
  });
});

describe("PaleRing", () => {
  it("ten equal pale wedges and nothing in the middle", () => {
    const { container } = render(<PaleRing />);
    const drawn = wedges(container);
    expect(drawn).toHaveLength(10);
    expect(drawn.every((w) => w.getAttribute("data-look") === "pale")).toBe(true);
    expect(container.querySelectorAll("text")).toHaveLength(0);
    expect(container.querySelectorAll("[data-wedge-area]")).toHaveLength(0);
  });
});
