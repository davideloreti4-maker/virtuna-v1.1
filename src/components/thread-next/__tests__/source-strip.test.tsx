/** @vitest-environment happy-dom */
/**
 * SourceStrip — the one proven video a run was built on (spec 2026-12-07 §2.1, §2.4), and the in-app
 * preview it opens (the Home carousel's own, without Remix). Real parts throughout; the one stand-in is
 * the sheet's settle clock (a click right after a sheet opens is dropped by design; not this test's subject).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { settleClock } from "../answer-sheet";
import { sourceStatsOf } from "@/lib/thread-next/run-source";

import { SourceStrip, theirOpening } from "../source-strip";
import { RUN_SOURCE, proof } from "./fixtures/answers";

const realNow = settleClock.now;
beforeEach(() => {
  let t = 0;
  settleClock.now = () => (t += 1000);
});
afterEach(() => {
  settleClock.now = realNow;
  cleanup();
});

const OPENING = "“Stop meal prepping on Sundays. Do this instead.”";

/** The run's video on TikTok. The shared fixture holds a path on this site (no absolute links there). */
const TIKTOK_RUN_SOURCE = { ...RUN_SOURCE, videoUrl: "https://www.tiktok.com/@mealprep.daily/video/7400000000000000001" };

describe("SourceStrip", () => {
  it("the cover (32 by 57, the video's 9:16, radius 6), @handle, the proof line and their opening in quotes; ONE button named 'Built on @handle'", () => {
    render(<SourceStrip proof={RUN_SOURCE} />);
    const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
    expect(strip).toHaveAttribute("aria-haspopup", "dialog");
    expect(strip).toHaveAccessibleDescription(`14× their followers · 2.1M views ${OPENING}`);
    expect(strip.querySelector('[data-part="cover"]')).toHaveClass("h-[57px]", "w-8", "rounded-sm");
    expect(within(strip).getByText("@mealprep.daily")).toHaveClass("font-[560]", "text-foreground");
    expect(within(strip).getByText(OPENING)).toBeInTheDocument();
    expect(strip.querySelector("a, button")).toBeNull();
  });

  // Owner 2026-12-10 (PR A rule 2): one container level. The strip was a grey box inside the card, the cover a
  // third level inside it; now it has no box of its own, and the card draws the hairline under it.
  it("no box of its own: no fill, no padding, no ring; the chevron at its right", () => {
    for (const compact of [false, true]) {
      const { unmount } = render(<SourceStrip proof={RUN_SOURCE} compact={compact} />);
      const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
      expect(strip.className).not.toMatch(/(^|\s)(bg-|p-|px-|py-|shadow-|border)/);
      expect(strip.lastElementChild!.tagName.toLowerCase()).toBe("svg");
      unmount();
    }
  });

  // Owner 2026-12-10 (finding 5): their opening was cut at one line ("Stop meal prepping on Sundays. D…").
  it("their opening whole, up to two lines, on the strip and the compact strip alike; never cut at one", () => {
    for (const compact of [false, true]) {
      const { unmount } = render(<SourceStrip proof={RUN_SOURCE} compact={compact} />);
      const opening = document.querySelector('[data-part="source-opening"]')!;
      expect(opening).toHaveTextContent(OPENING);
      expect(opening).toHaveClass("line-clamp-2");
      expect(opening).not.toHaveClass("truncate");
      unmount();
    }
  });

  it("the remix's borrowed format takes the opening's line when there is no opening to quote", () => {
    render(<SourceStrip proof={{ ...RUN_SOURCE, spokenHook: null }} detail="Cold open, then List" />);
    const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
    expect(strip.querySelector('[data-part="source-detail"]')).toHaveTextContent("Cold open, then List");
    expect(strip).toHaveAccessibleDescription("14× their followers · 2.1M views Cold open, then List");
  });

  it("a tap opens the in-app preview: the opening in quotes, the original in a new tab, no Remix; focus comes back to the strip", async () => {
    render(<SourceStrip proof={TIKTOK_RUN_SOURCE} />);
    const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
    fireEvent.click(strip);
    const dialog = screen.getByRole("dialog", { name: OPENING });
    const original = within(dialog).getByRole("link", { name: /Open on TikTok/ });
    expect(original).toHaveAttribute("href", TIKTOK_RUN_SOURCE.videoUrl);
    expect(original).toHaveAttribute("target", "_blank");
    expect(within(dialog).getByText("14×")).toBeInTheDocument();
    expect(within(dialog).getByText("their followers")).toBeInTheDocument();
    // The run is already its remix: no Remix, and no line about one.
    expect(within(dialog).queryByRole("button", { name: /Remix/ })).toBeNull();
    expect(within(dialog).queryByText(/Nothing runs until you send/)).toBeNull();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(strip);
  });

  it("a path on this site (the shared fixture's address) names no platform: 'Open the original'", () => {
    render(<SourceStrip proof={RUN_SOURCE} />);
    fireEvent.click(screen.getByRole("button", { name: "Built on @mealprep.daily" }));
    const original = within(screen.getByRole("dialog")).getByRole("link", { name: /Open the original/ });
    expect(original).toHaveAttribute("href", RUN_SOURCE.videoUrl);
    expect(within(screen.getByRole("dialog")).queryByRole("link", { name: /Open on/ })).toBeNull();
  });

  it("an Instagram source says so; an unknown site says 'Open the original'", () => {
    const { unmount } = render(<SourceStrip proof={{ ...RUN_SOURCE, videoUrl: "https://www.instagram.com/reel/abc/" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Built on @mealprep.daily" }));
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: /Open on Instagram/ })).toBeInTheDocument();
    unmount();
    render(<SourceStrip proof={{ ...RUN_SOURCE, videoUrl: "https://example.com/v/1" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Built on @mealprep.daily" }));
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: /Open the original/ })).toBeInTheDocument();
  });

  it("compact (the script card): the 32 by 44 cover, '@handle · stats' on one line, the opening under it", () => {
    render(<SourceStrip proof={RUN_SOURCE} compact />);
    const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
    expect(strip.querySelector('[data-part="cover"]')).toHaveClass("h-11", "w-8");
    expect(strip).toHaveTextContent(`@mealprep.daily · 14× their followers · 2.1M views${OPENING}`);
    expect(strip).toHaveAccessibleDescription(`14× their followers · 2.1M views ${OPENING}`);
  });

  // Final review V2: at 390 the handle and the stats shared one truncating line, so the stats were cut
  // mid-word ("14× their follower…") and the views lost. The handle may be cut; the stats never are: when
  // the two do not fit on one line, the stats take a line of their own, whole. (Since 2026-12-10 the full
  // strip lays its first line out the same way.)
  it("compact: the handle truncates, the stats never do (their own element, free to take a line of their own)", () => {
    render(<SourceStrip proof={RUN_SOURCE} compact />);
    const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
    const handle = within(strip).getByText("@mealprep.daily");
    const stats = strip.querySelector<HTMLElement>('[data-part="source-stats"]')!;
    expect(stats.textContent).toBe("14× their followers · 2.1M views");
    expect(handle).toHaveClass("min-w-0", "truncate");
    expect(handle).not.toContainElement(stats);
    // No element between the stats and the strip cuts them or holds them to one line.
    for (let el: HTMLElement | null = stats; el && el !== strip; el = el.parentElement) {
      expect(el).not.toHaveClass("truncate");
      expect(el).not.toHaveClass("whitespace-nowrap");
    }
    // The two sit in one row that wraps: side by side when both fit, the stats under the handle when not.
    const row = handle.parentElement!;
    expect(row).toHaveClass("flex", "flex-wrap");
    expect(row).toContainElement(stats);
    // The opening under them, whole up to two lines (it was cut at one until 2026-12-10).
    expect(strip.querySelector('[data-part="source-opening"]')).toHaveClass("line-clamp-2");
  });

  // Parked from the final review (V2): on the narrowest phones the stats, on a line of their own, still
  // broke inside a part ("2.1M" / "views"). Each part is now whole, and the line breaks only between them.
  it("compact: each part of the stats is whole; the line breaks only between parts, never with a dot at its start", () => {
    render(<SourceStrip proof={RUN_SOURCE} compact />);
    const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
    const stats = strip.querySelector<HTMLElement>('[data-part="source-stats"]')!;
    const parts = [...stats.querySelectorAll<HTMLElement>('[data-part="stats-part"]')];
    // One element a part, each an unbroken inline-block (a line breaks around it, not inside it, while it
    // fits a line), and nothing else holds text.
    expect(parts.map((p) => p.textContent)).toEqual(["14× their followers", " · 2.1M views"]);
    for (const part of parts) expect(part).toHaveClass("relative", "inline-block", "pl-3");
    expect([...stats.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE)).toEqual([]);
    // The one break opportunity: a <wbr> between the parts (no space outside a part to break at).
    expect([...stats.children].map((c) => c.tagName)).toEqual(["SPAN", "WBR", "SPAN"]);
    // A later part carries its " · " in its own 12 left padding; the first part's padding holds none. The
    // parts stand 12 left inside a clip, so the dot of a part that starts a line is cut off.
    expect(parts[0]!.children).toHaveLength(0);
    const dot = parts[1]!.firstElementChild as HTMLElement;
    expect(dot).toHaveClass("absolute", "left-0", "w-3", "text-center");
    expect(dot.textContent).toBe(" · ");
    expect(stats).toHaveClass("-ml-3", "block");
    expect(stats.parentElement).toHaveClass("block", "overflow-hidden");
    // Read once, as written: the description is the whole line, the same as before the split.
    expect(stats.textContent).toBe(sourceStatsOf(RUN_SOURCE));
    expect(strip).toHaveAccessibleDescription(`14× their followers · 2.1M views ${OPENING}`);
    expect(strip.getAttribute("aria-describedby")!.split(" ")[0]).toBe(stats.id);
  });

  it("compact: one part (views only) is one whole part with no dot", () => {
    render(<SourceStrip proof={{ ...RUN_SOURCE, multiplier: 2 }} compact />);
    const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
    const stats = strip.querySelector<HTMLElement>('[data-part="source-stats"]')!;
    expect([...stats.querySelectorAll('[data-part="stats-part"]')].map((p) => p.textContent)).toEqual(["2.1M views"]);
    expect(stats.querySelector("wbr")).toBeNull();
    expect(strip).toHaveAccessibleDescription(`2.1M views ${OPENING}`);
  });

  it("no stats and no opening: the handle alone, nothing described", () => {
    render(<SourceStrip proof={proof({ handle: "@bare.one" })} />);
    const strip = screen.getByRole("button", { name: "Built on @bare.one" });
    expect(strip).not.toHaveAttribute("aria-describedby");
  });

  it("has no axe violations, full and compact", async () => {
    const { container } = render(
      <div>
        <SourceStrip proof={RUN_SOURCE} />
        <SourceStrip proof={RUN_SOURCE} compact />
      </div>,
    );
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("sourceStatsOf", () => {
  it("the multiplier only past the 3x bar, never against the niche", () => {
    expect(sourceStatsOf(RUN_SOURCE)).toBe("14× their followers · 2.1M views");
    expect(sourceStatsOf({ ...RUN_SOURCE, multiplier: 2.4 })).toBe("2.1M views");
    expect(sourceStatsOf({ ...RUN_SOURCE, baselineLabel: "vs the niche" })).toBe("2.1M views");
    expect(sourceStatsOf(proof({ handle: "x" }))).toBeNull();
  });

  it("past 100× it says '100×+', as the preview, Discover and Home say it; exactly 3× shows its number, 2.9× none", () => {
    expect(sourceStatsOf({ ...RUN_SOURCE, multiplier: 2436 })).toBe("100×+ their followers · 2.1M views");
    expect(sourceStatsOf({ ...RUN_SOURCE, multiplier: 100 })).toBe("100×+ their followers · 2.1M views");
    expect(sourceStatsOf({ ...RUN_SOURCE, multiplier: 3 })).toBe("3× their followers · 2.1M views");
    expect(sourceStatsOf({ ...RUN_SOURCE, multiplier: 2.9 })).toBe("2.1M views");
  });

  it("a basis only beside a number: none without a multiplier; a multiplier with no basis stands alone", () => {
    expect(sourceStatsOf({ ...RUN_SOURCE, multiplier: null })).toBe("2.1M views");
    expect(sourceStatsOf({ ...RUN_SOURCE, baselineLabel: null })).toBe("14× · 2.1M views");
  });

  it("a stored 0 views is no count: no '0 views'", () => {
    expect(sourceStatsOf({ ...RUN_SOURCE, views: 0 })).toBe("14× their followers");
    expect(sourceStatsOf({ ...RUN_SOURCE, views: 0, multiplier: null })).toBeNull();
  });

  it("the strip and its preview say the same number for the same video", () => {
    render(<SourceStrip proof={{ ...RUN_SOURCE, multiplier: 2436.2 }} />);
    const strip = screen.getByRole("button", { name: "Built on @mealprep.daily" });
    expect(strip).toHaveAccessibleDescription(`100×+ their followers · 2.1M views ${OPENING}`);
    fireEvent.click(strip);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("100×+")).toBeInTheDocument();
    expect(within(dialog).getByText("their followers")).toBeInTheDocument();
    expect(within(dialog).queryByText(/2436/)).toBeNull();
  });
});

describe("theirOpening", () => {
  it("their own words in quotes; none for none", () => {
    expect(theirOpening(RUN_SOURCE)).toBe(OPENING);
    expect(theirOpening({ ...RUN_SOURCE, spokenHook: null })).toBeNull();
    expect(theirOpening({ ...RUN_SOURCE, spokenHook: "   " })).toBeNull();
  });
});
