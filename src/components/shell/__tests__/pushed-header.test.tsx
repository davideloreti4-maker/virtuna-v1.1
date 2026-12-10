/** @vitest-environment happy-dom */
/**
 * The pushed screen's 44 header (the Claude app's, owner 2026-12-09): Back (or what the header is
 * given in its place) as a round glass button, the title in a glass pill, one trailing action.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PushedHeader } from "../pushed-header";

const columns = () => Array.from(screen.getByRole("banner").children) as HTMLElement[];
const classes = (element: Element) => element.className.split(/\s+/);
const pill = () => document.querySelector<HTMLElement>('[data-part="title-pill"]')!;
const BLUR = "blur(24px) saturate(1.6)";

describe("PushedHeader", () => {
  it("without leading: Back in the first place, a 44 round glass button, and a tap calls onBack", () => {
    const onBack = vi.fn();
    render(<PushedHeader title="Video · 0:29" onBack={onBack} trailing={<button type="button">New chat</button>} />);
    const [first, title, last] = columns();
    expect(first).toBe(screen.getByRole("button", { name: "Back" }));
    expect(classes(first!)).toEqual(expect.arrayContaining(["size-11", "rounded-full", "bg-glass"]));
    expect(first!.style.backdropFilter).toBe(BLUR);
    expect(title).toHaveTextContent("Video · 0:29");
    expect(within(last!).getByRole("button", { name: "New chat" })).toBeInTheDocument();

    fireEvent.click(first!);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("the title sits in a glass pill (fill, rim, blur) that fills the middle, one line, centred (owner 2026-12-10)", () => {
    render(<PushedHeader title="Video · 0:29" onBack={vi.fn()} />);
    expect(classes(screen.getByRole("banner"))).toEqual(expect.arrayContaining(["flex", "h-11"]));
    expect(classes(pill())).toEqual(
      expect.arrayContaining(["h-11", "w-full", "rounded-full", "max-w-full", "bg-glass", "shadow-[var(--shadow-glass)]"]),
    );
    expect(pill().style.backdropFilter).toBe(BLUR);
    const heading = screen.getByRole("heading", { level: 1, name: "Video · 0:29" });
    expect(pill()).toContainElement(heading);
    expect(classes(heading)).toEqual(expect.arrayContaining(["truncate", "text-center", "text-meta", "font-[600]"]));
    // Its middle column takes the room between the two 44 sides and centres the pill in it.
    expect(classes(pill().parentElement!)).toEqual(expect.arrayContaining(["flex-1", "justify-center", "min-w-0"]));
  });

  it("no title (a screen with its own heading): no glass in the middle", () => {
    render(<PushedHeader title="" titleAs="div" onBack={vi.fn()} />);
    expect(classes(pill())).not.toContain("bg-glass");
    expect(pill().style.backdropFilter).toBe("");
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("with leading: the node in Back's place, no Back; title, subtitle and trailing as before", () => {
    const onBack = vi.fn();
    render(
      <PushedHeader
        title="Hooks for the dream headset video"
        subtitle="For @nia.tests"
        onBack={onBack}
        leading={<button type="button">Open menu</button>}
        trailing={<button type="button">New chat</button>}
      />,
    );
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    const [first, middle, last] = columns();
    expect(columns()).toHaveLength(3);
    expect(first).toBe(screen.getByRole("button", { name: "Open menu" }));
    expect(within(middle!).getByRole("heading", { level: 1, name: "Hooks for the dream headset video" })).toBeInTheDocument();
    // The subtitle under the title, inside the same pill.
    expect(pill()).toContainElement(within(middle!).getByText("For @nia.tests"));
    expect(within(last!).getByRole("button", { name: "New chat" })).toBeInTheDocument();
    expect(onBack).not.toHaveBeenCalled();
  });
});
