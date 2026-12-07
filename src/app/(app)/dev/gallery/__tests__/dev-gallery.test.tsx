/** @vitest-environment happy-dom */
/**
 * /dev/gallery mounts every exhibit of every tab: the real thread parts on the fixtures, nothing stood in
 * for them. Each tab is drawn whole, so an exhibit that throws (a fixture that no longer fits its part)
 * fails here, not on the page. Frames are only checked for their address: the screens they load are the
 * dev pages' own tests' business.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";

vi.setConfig({ testTimeout: 30_000 });

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/dev/gallery",
  useSearchParams: () => new URLSearchParams(),
}));

import { renderWithClient } from "@/test/render-with-client";
import { PAGES, TABS, type TabId } from "../catalog";
import { DevGallery } from "../dev-gallery";

// The frames are checked for their address only: happy-dom would otherwise fetch each screen from a server that is not there.
beforeAll(() => {
  (window as unknown as { happyDOM: { settings: { disableIframePageLoading: boolean } } }).happyDOM.settings.disableIframePageLoading = true;
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-theme");
});

const sectionTabs = TABS.filter((t) => t.sections.length > 0);

describe("/dev/gallery", () => {
  it.each(sectionTabs.map((t) => [t.id] as const))("draws every exhibit of %s", (id: TabId) => {
    renderWithClient(<DevGallery initialTab={id} />);
    const tab = TABS.find((t) => t.id === id)!;
    expect(screen.getByRole("tab", { name: tab.label })).toHaveAttribute("aria-selected", "true");
    for (const section of tab.sections) {
      expect(document.getElementById(`s-${section.id}`), section.id).not.toBeNull();
      for (const e of section.exhibits) {
        const node = document.getElementById(`x-${e.id}`);
        expect(node, e.id).not.toBeNull();
        // Its body drew something besides the header.
        expect(node!.children.length, e.id).toBeGreaterThan(1);
        if (e.kind === "frame") expect(node!.querySelector("iframe")?.getAttribute("src")).toBe(e.href);
      }
    }
  });

  it("draws the thread's real turn: the Attila label, the ask, the pack", () => {
    renderWithClient(<DevGallery initialTab="skills" />);
    expect(screen.getAllByRole("heading", { name: "Attila" }).length).toBeGreaterThan(10);
    expect(screen.getAllByText("3 hooks for a video about meal prep for busy students").length).toBeGreaterThan(0);
  });

  it("opens a row's sheet on a press, and not before", () => {
    renderWithClient(<DevGallery initialTab="sheets" />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Open sheet" })[0]!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("Overview's chips go to their tab", () => {
    renderWithClient(<DevGallery initialTab="overview" />);
    // "Ready" is the edit card's, in Skills.
    fireEvent.click(screen.getByRole("button", { name: "Ready" }));
    expect(screen.getByRole("tab", { name: "Skills" })).toHaveAttribute("aria-selected", "true");
    expect(window.location.search).toBe("?tab=skills");
  });

  it("Pages frames the state picked", () => {
    renderWithClient(<DevGallery initialTab="pages" />);
    const library = PAGES.find((g) => g.id === "library")!;
    const loading = screen.getAllByRole("button", { name: "loading" });
    expect(loading.length).toBeGreaterThan(1);
    // The Library row's "loading" (each screen lists its own).
    fireEvent.click(loading[PAGES.filter((g) => g.states.includes("loading")).indexOf(library)]!);
    expect(document.querySelector("iframe")?.getAttribute("src")).toBe("/dev/library?state=loading");
  });

  it("paints the theme picked, and the stored one back on leaving", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    const { unmount } = renderWithClient(<DevGallery initialTab="kit" />);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Light" }));
    });
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(screen.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "true");
    unmount();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });
});
