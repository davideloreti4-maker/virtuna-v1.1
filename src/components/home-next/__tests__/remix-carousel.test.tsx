/** @vitest-environment happy-dom */

/**
 * RemixCarousel — the day's proven videos as a row on Home (owner 2026-11-26), each drawn as Discover
 * draws it (owner 2026-12-05), rendered for real. Its callback is what the composer passes (the Remix
 * handoff), so it is a spy here.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { axe } from "vitest-axe";

import { settleClock } from "@/components/thread-next/answer-sheet";
import type { CardVideo } from "@/lib/discover-next/hub-data";

import { RemixCarousel, type RemixDrop } from "../remix-carousel";

// The preview sheet drops a click in its first 320 ms (a double tap's second tap): these tests are
// not about that window, so every reading of the clock is a second later than the last.
const realSettleNow = settleClock.now;
beforeEach(() => {
  let tick = 0;
  settleClock.now = () => (tick += 1000);
});
afterEach(() => {
  settleClock.now = realSettleNow;
  cleanup();
});

/** Discover's card for a video, as the picks read gives it. */
const card = (over: Partial<CardVideo> & Pick<CardVideo, "id" | "spokenHook">): CardVideo => ({
  coverUrl: "https://cdn.test/cover.jpg",
  handle: null,
  niche: null,
  platform: "tiktok",
  views: 0,
  postedAt: null,
  multiplier: null,
  baselineLabel: null,
  proven: true,
  extreme: false,
  formats: [],
  ...over,
});

const DROPS: RemixDrop[] = [
  {
    contentId: "a",
    videoUrl: "https://www.tiktok.com/@x/video/1",
    card: card({ id: "a", spokenHook: "Stop meal prepping on Sundays", handle: "mealprep.daily", views: 880_000, multiplier: 4.2, baselineLabel: "vs their usual views" }),
  },
  {
    // Measured against its creator's followers, past 100 (a small account), and with no link out.
    contentId: "b",
    videoUrl: null,
    card: card({ id: "b", spokenHook: "The grocery list that fed me for a week", handle: "grocery.week", views: 1_100_000, multiplier: 100, extreme: true, baselineLabel: "vs followers" }),
  },
];

const carousel = () => document.querySelector<HTMLElement>('[data-part="remix-carousel"]');

describe("RemixCarousel", () => {
  it("draws each drop as Discover's card: its score at the top (any basis Discover shows), its line, @handle · views, and Remix", () => {
    render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
    const region = carousel()!;
    expect(within(region).getByRole("heading", { name: "Proven videos to remix" })).toBeInTheDocument();
    const items = within(region).getAllByRole("listitem");
    expect(items).toHaveLength(2);

    // Against the creator's average: "4.2×"; against their followers, past 100: "100×+" (the 12-04
    // card printed neither for a follower-measured video, owner 2026-12-05).
    expect(items.map((item) => item.querySelector('[data-part="badge"]')?.textContent)).toEqual(["4.2×", "100×+"]);

    const first = within(items[0]!);
    // The card is one button named by the line, described by its score and its byline.
    const face = first.getByRole("button", { name: "Stop meal prepping on Sundays" });
    expect(face).toHaveAttribute("aria-haspopup", "dialog");
    expect(face).toHaveAccessibleDescription(/4\.2×.*@mealprep\.daily.*880K/);
    expect(first.getByText("Stop meal prepping on Sundays")).toBeInTheDocument();
    expect(first.getByRole("button", { name: "Remix: Stop meal prepping on Sundays" })).toHaveTextContent("Remix");
  });

  it("a niche-measured video (views only, owner 2026-12-04) shows no score, as on Discover", () => {
    const niche: RemixDrop = { contentId: "n", videoUrl: null, card: card({ id: "n", spokenHook: "A niche one", views: 5_000, multiplier: 40, baselineLabel: "vs niche" }) };
    render(<RemixCarousel drops={[niche]} status="ready" onRemix={vi.fn()} />);
    expect(carousel()!.querySelector('[data-part="badge"]')).toBeNull();
  });

  it("nothing on the row leaves the app: the original is in the preview, not on the card (owner 2026-12-05)", () => {
    render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
    const list = within(carousel()!).getByRole("list");
    expect(within(list).queryAllByRole("link")).toHaveLength(0);
  });

  it("a card is Discover's box: positioned and clipped, so nothing drawn inside it can widen the page", () => {
    // An sr-only part whose containing block was <main> made a 390 phone's page 836 wide (2026-12-05).
    render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Stop meal prepping on Sundays" })).toHaveClass("relative", "overflow-hidden");
  });

  describe("the preview", () => {
    const open = (name: string) => {
      fireEvent.click(screen.getByRole("button", { name }));
      return screen.getByRole("dialog");
    };

    it("a tap on the card opens it, named by the line in quotes: the views, the score and its basis, the creator, the original in a new tab, Remix", () => {
      render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
      const sheet = open("Stop meal prepping on Sundays");
      expect(sheet).toHaveAccessibleName("\u201CStop meal prepping on Sundays\u201D");
      expect(within(sheet).getByText("880K")).toBeInTheDocument();
      expect(within(sheet).getByText("views")).toBeInTheDocument();
      expect(within(sheet).getByText("4.2×")).toBeInTheDocument();
      expect(within(sheet).getByText("their average")).toBeInTheDocument();
      expect(within(sheet).getByText("@mealprep.daily")).toBeInTheDocument();
      const original = within(sheet).getByRole("link", { name: /Open on TikTok/ });
      expect(original).toHaveAttribute("href", "https://www.tiktok.com/@x/video/1");
      expect(original).toHaveAttribute("target", "_blank");
      expect(original).toHaveAttribute("rel", expect.stringContaining("noopener"));
      expect(original).toHaveTextContent("(opens in a new tab)");
      expect(within(sheet).getByRole("button", { name: "Remix this video" })).toBeEnabled();
      // What Remix does, said before it is pressed: nothing runs until the creator sends.
      expect(within(sheet).getByText(/Nothing runs until you send\./)).toBeInTheDocument();
    });

    it("its Remix hands the drop to the caller once and closes the preview; focus goes back to the card", async () => {
      const onRemix = vi.fn();
      render(<RemixCarousel drops={DROPS} status="ready" onRemix={onRemix} />);
      const sheet = open("Stop meal prepping on Sundays");
      fireEvent.click(within(sheet).getByRole("button", { name: "Remix this video" }));
      expect(onRemix).toHaveBeenCalledTimes(1);
      expect(onRemix).toHaveBeenCalledWith(DROPS[0]);
      expect(screen.queryByRole("dialog")).toBeNull();
      // Radix hands focus back on its next tick.
      await waitFor(() => expect(screen.getByRole("button", { name: "Stop meal prepping on Sundays" })).toHaveFocus());
    });

    it("an Instagram pick links out to Instagram, with Instagram's mark", () => {
      const reel = "https://www.instagram.com/reel/DgkqUK1xkF0/";
      render(
        <RemixCarousel
          drops={[{ contentId: "ig-1", videoUrl: reel, card: card({ id: "ig-1", spokenHook: "Stop meal prepping on Sundays", platform: "instagram", handle: "mealprep.daily", views: 880_000 }) }]}
          status="ready"
          onRemix={vi.fn()}
        />,
      );
      const sheet = open("Stop meal prepping on Sundays");
      const original = within(sheet).getByRole("link", { name: /Open on Instagram/ });
      expect(original).toHaveAttribute("href", reel);
      expect(within(sheet).queryByRole("link", { name: /Open on TikTok/ })).toBeNull();
      // The creator's mark is Instagram's, not TikTok's.
      expect(sheet.querySelector('[data-platform-logo="instagram"]')).not.toBeNull();
      expect(sheet.querySelector('[data-platform-logo="tiktok"]')).toBeNull();
    });

    it("a follower-measured drop with no link: its score against their followers, and no TikTok link", () => {
      render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
      const sheet = open("The grocery list that fed me for a week");
      expect(within(sheet).queryByRole("link")).toBeNull();
      expect(within(sheet).getByText("100×+")).toBeInTheDocument();
      expect(within(sheet).getByText("their followers")).toBeInTheDocument();
      expect(within(sheet).getByText("1.1M")).toBeInTheDocument();
    });

    it("while that drop's Remix is in flight, the preview's Remix waits too", () => {
      const onRemix = vi.fn();
      render(<RemixCarousel drops={DROPS} status="ready" onRemix={onRemix} remixingId="a" />);
      const sheet = open("Stop meal prepping on Sundays");
      const remix = within(sheet).getByRole("button", { name: "Opening…" });
      expect(remix).toBeDisabled();
      expect(remix).toHaveAttribute("aria-busy", "true");
    });

    it("Escape closes it without remixing", () => {
      const onRemix = vi.fn();
      render(<RemixCarousel drops={DROPS} status="ready" onRemix={onRemix} />);
      const sheet = open("Stop meal prepping on Sundays");
      fireEvent.keyDown(sheet, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(onRemix).not.toHaveBeenCalled();
    });

    it("names the platform from the card: a TikTok card still says 'Open on TikTok'", () => {
      render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
      const sheet = open("Stop meal prepping on Sundays");
      expect(within(sheet).getByRole("link", { name: /^Open on TikTok/ })).toBeInTheDocument();
    });

    it("has no accessibility violations", async () => {
      render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
      // The sheet itself: the page behind a modal is aria-hidden by Radix, with its focus guards.
      const results = await axe(open("Stop meal prepping on Sundays"));
      // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
      expect(results).toHaveNoViolations();
    });
  });

  it("its head is a section title as Recent's is, with a way to the whole collection in Discover (owner 2026-12-05)", () => {
    render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
    const region = carousel()!;
    expect(region).toHaveAccessibleName("Proven videos to remix");
    expect(within(region).getByRole("heading", { level: 2, name: "Proven videos to remix" })).toHaveClass("text-ui", "text-foreground");
    expect(within(region).getByRole("link", { name: "Discover" })).toHaveAttribute("href", "/feed");
  });

  it("a row that scrolls sideways, one card at a time", () => {
    render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
    const list = within(carousel()!).getByRole("list");
    expect(list).toHaveClass("flex", "overflow-x-auto", "snap-x", "snap-mandatory");
    for (const item of within(list).getAllByRole("listitem")) expect(item).toHaveClass("shrink-0", "snap-start");
  });

  it("Remix hands the drop to the caller", () => {
    const onRemix = vi.fn();
    render(<RemixCarousel drops={DROPS} status="ready" onRemix={onRemix} />);
    fireEvent.click(screen.getByRole("button", { name: "Remix: The grocery list that fed me for a week" }));
    expect(onRemix).toHaveBeenCalledTimes(1);
    expect(onRemix).toHaveBeenCalledWith(DROPS[1]);
  });

  it("while one drop's Remix is in flight, only its button waits", () => {
    const onRemix = vi.fn();
    render(<RemixCarousel drops={DROPS} status="ready" onRemix={onRemix} remixingId="a" />);
    const waiting = screen.getByRole("button", { name: "Remix: Stop meal prepping on Sundays" });
    expect(waiting).toBeDisabled();
    expect(waiting).toHaveAttribute("aria-busy", "true");
    expect(waiting).toHaveTextContent("Opening…");
    const other = screen.getByRole("button", { name: "Remix: The grocery list that fed me for a week" });
    expect(other).toBeEnabled();
    fireEvent.click(waiting);
    expect(onRemix).not.toHaveBeenCalled();
  });

  it("while the drops warm: four ghost cards in the same place, hidden from a screen reader, nothing to press", () => {
    render(<RemixCarousel drops={[]} status="warming" onRemix={vi.fn()} />);
    const region = carousel()!;
    expect(region).toHaveAttribute("aria-busy", "true");
    expect(region.querySelectorAll('[data-part="remix-ghost"]')).toHaveLength(4);
    for (const ghost of region.querySelectorAll('[data-part="remix-ghost"]')) expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(within(region).queryAllByRole("button")).toHaveLength(0);
    // The ghost's Remix is marked as the card's is, so a page that drops the Remix under the cards drops it here too.
    for (const ghost of region.querySelectorAll('[data-part="remix-ghost"]')) expect(ghost.querySelector('[data-part="remix-go"]')).not.toBeNull();
  });

  it("the Remix under each card is marked (`remix-go`): the phone's Home hides it when the cards are small", () => {
    render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
    for (const name of ["Remix: Stop meal prepping on Sundays", "Remix: The grocery list that fed me for a week"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("data-part", "remix-go");
    }
  });

  it("warmed and empty: nothing at all, no space", () => {
    const { container } = render(<RemixCarousel drops={[]} status="ready" onRemix={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  describe("the steps (a mouse has no sideways wheel)", () => {
    /** Gives every element a 720 box with `scrollWidth` of content and a live scrollLeft: no layout here. */
    const layout = (scrollWidth: number) => {
      const props = {
        clientWidth: { configurable: true, get: () => 720 },
        scrollWidth: { configurable: true, get: () => scrollWidth },
      };
      Object.defineProperties(HTMLElement.prototype, props);
      return () => {
        delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
        delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
      };
    };

    it("a row that overflows gets Earlier and More, desktop only; Earlier waits at the start; More pages the row", () => {
      const restore = layout(972);
      try {
        render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
        const steps = carousel()!.querySelector<HTMLElement>('[data-part="remix-steps"]')!;
        expect(steps).toHaveClass("max-md:hidden");
        const earlier = within(steps).getByRole("button", { name: "Earlier videos" });
        const more = within(steps).getByRole("button", { name: "More videos" });
        expect(earlier).toBeDisabled();
        expect(more).toBeEnabled();

        const list = within(carousel()!).getByRole("list");
        const scrollBy = vi.fn();
        list.scrollBy = scrollBy as unknown as typeof list.scrollBy;
        fireEvent.click(more);
        expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ left: 720 * 0.8 }));

        // At the far end: More waits, Earlier goes back.
        list.scrollLeft = 252;
        fireEvent.scroll(list);
        expect(more).toBeDisabled();
        expect(earlier).toBeEnabled();
        fireEvent.click(earlier);
        expect(scrollBy).toHaveBeenLastCalledWith(expect.objectContaining({ left: -720 * 0.8 }));
      } finally {
        restore();
      }
    });

    it("a row that fits, or one still warming, has no steps", () => {
      const restore = layout(720);
      try {
        const { rerender } = render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
        expect(carousel()!.querySelector('[data-part="remix-steps"]')).toBeNull();
        rerender(<RemixCarousel drops={[]} status="warming" onRemix={vi.fn()} />);
        expect(carousel()!.querySelector('[data-part="remix-steps"]')).toBeNull();
      } finally {
        restore();
      }
    });
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<RemixCarousel drops={DROPS} status="ready" onRemix={vi.fn()} />);
    const results = await axe(container);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(results).toHaveNoViolations();
  });
});
