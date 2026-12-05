/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
let pathname = "/audience";
let search = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("../guide-build-provider", () => ({
  // The provider is Task 6's, tested there; here the layer reads a build as the provider hands it.
  useGuideBuild: () => build,
}));

import { renderWithClient } from "@/test/render-with-client";
import { useShellStore } from "@/stores/shell-store";
import { GuideLayer } from "../guide-layer";

let guide: Record<string, unknown>;
let posts: unknown[];
let build: Record<string, unknown>;

beforeEach(() => {
  pathname = "/audience";
  search = "";
  push.mockReset();
  posts = [];
  build = { state: null, slow: false, startedAt: null, outcome: "ready", notice: null, request: null, start: () => {}, watch: () => {} };
  guide = { step: 2, dismissed: false, niche: "budget meals", nicheSource: "typed", tiktokHandle: "nia.cooks", platforms: ["tiktok"], goal: null, displayName: null, hasAudience: true, searchWords: "budget meals" };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? "GET") === "POST") {
        posts.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify(guide), { status: 200 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("GuideLayer", () => {
  it("Audience: card 2 names the account; its button raises the step and opens Discover on their words", async () => {
    renderWithClient(<GuideLayer />);
    const card = await screen.findByRole("region", { name: "Getting started · 2 of 4" });
    expect(card.textContent).toContain("built from @nia.cooks");
    fireEvent.click(screen.getByRole("button", { name: "Next: what works in your niche" }));
    expect(posts).toContainEqual({ action: "reach", step: 3 });
    expect(push).toHaveBeenCalledWith("/feed?guide=1");
  });

  it("Discover: arriving raises the step to 3; the card quotes the search", async () => {
    pathname = "/feed";
    search = "q=meal";
    renderWithClient(<GuideLayer />);
    const card = await screen.findByRole("region", { name: "Getting started · 3 of 4" });
    expect(card.textContent).toContain("for “meal”");
    await waitFor(() => expect(posts).toContainEqual({ action: "reach", step: 3 }));
  });

  it("while the build runs elsewhere, the pill shows and opens the building screen", async () => {
    pathname = "/feed";
    build = { ...build, outcome: "running", startedAt: Date.now() };
    renderWithClient(<GuideLayer />);
    fireEvent.click(await screen.findByRole("button", { name: /Building your audience/ }));
    expect(push).toHaveBeenCalledWith("/audience/new?guide=1");
  });

  it("the X dismisses the guide everywhere", async () => {
    renderWithClient(<GuideLayer />);
    fireEvent.click(await screen.findByRole("button", { name: "Close the guide" }));
    expect(posts).toContainEqual({ action: "dismiss" });
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("Home: a guide left mid-way offers to go on where it was left", async () => {
    pathname = "/home";
    guide = { ...guide, step: 3 };
    renderWithClient(<GuideLayer />);
    await screen.findByRole("region", { name: "Getting started · 3 of 4" });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(push).toHaveBeenCalledWith("/feed?guide=1");
    expect(posts).toEqual([]);
  });

  it("Home: its X closes the guide for good, as every card's does", async () => {
    pathname = "/home";
    guide = { ...guide, step: 3 };
    renderWithClient(<GuideLayer />);
    await screen.findByRole("region", { name: "Getting started · 3 of 4" });
    fireEvent.click(screen.getByRole("button", { name: "Close the guide" }));
    expect(posts).toContainEqual({ action: "dismiss" });
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("Home with a chat open: no Continue card over the chat; back on Home itself, it shows", async () => {
    pathname = "/home";
    guide = { ...guide, step: 3 };
    useShellStore.setState({ threadOpen: true });
    try {
      const view = renderWithClient(<GuideLayer />);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      expect(screen.queryByRole("region")).toBeNull();
      act(() => useShellStore.setState({ threadOpen: false }));
      view.rerender(<GuideLayer />);
      expect(await screen.findByRole("region", { name: "Getting started · 3 of 4" })).toBeTruthy();
    } finally {
      useShellStore.setState({ threadOpen: false });
    }
  });

  it("Home: a closed guide shows nothing there again", async () => {
    pathname = "/home";
    guide = { ...guide, step: 3, dismissed: true };
    renderWithClient(<GuideLayer />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("while the build still runs, Audience's and a video's cards say the 1,000 are not there yet", async () => {
    build = { ...build, outcome: "running", startedAt: Date.now(), request: { handle: "nia.cooks", type: "personal", name: "@nia.cooks" } };
    const view = renderWithClient(<GuideLayer />);
    const audience = await screen.findByRole("region", { name: "Getting started · 2 of 4" });
    expect(audience.textContent).toContain("Your 1,000 viewers are still being built.");
    expect(audience.textContent).not.toContain("These are your 1,000 viewers");

    pathname = "/feed/video/v1";
    guide = { ...guide, step: 4 };
    view.rerender(<GuideLayer />);
    const video = await screen.findByRole("region", { name: "Getting started · 4 of 4" });
    expect(video.textContent).toContain("Your 1,000 viewers are still being built. Once they're ready, test it on them.");
  });

  it("/start's arrival for a creator who has an audience (it lands on /audience?guide=1 or /audience/<id>?guide=1) starts the guide at 2", async () => {
    guide = { ...guide, step: 0 };
    search = "guide=1";
    renderWithClient(<GuideLayer />);
    await waitFor(() => expect(posts).toContainEqual({ action: "reach", step: 2 }));
    expect(await screen.findByRole("region", { name: "Getting started · 2 of 4" })).toBeTruthy();
  });

  it("Watch it build puts the card away for this visit; the next screen's card says its sentence aloud, and back on the building screen its card shows again", async () => {
    pathname = "/audience/new";
    search = "guide=1";
    guide = { ...guide, step: 1, hasAudience: false };
    build = { ...build, outcome: "running", startedAt: Date.now(), request: { handle: "nia.cooks", type: "personal", name: "@nia.cooks" } };
    const view = renderWithClient(<GuideLayer />);
    await screen.findByRole("region", { name: "Getting started · 1 of 4" });
    fireEvent.click(screen.getByRole("button", { name: "Watch it build" }));
    expect(screen.queryByRole("region")).toBeNull();

    pathname = "/feed";
    search = "";
    view.rerender(<GuideLayer />);
    const card = await screen.findByRole("region", { name: "Getting started · 3 of 4" });
    // The card stays and its sentence changes from screen to screen: a screen reader hears the new one.
    expect(card.querySelector("[aria-live='polite']")?.textContent).toBe("Videos that beat their creator's average. Open the first one.");

    pathname = "/audience/new";
    search = "guide=1";
    view.rerender(<GuideLayer />);
    expect(await screen.findByRole("region", { name: "Getting started · 1 of 4" })).toBeTruthy();
  });

  describe("the desk's room for the card at the page's foot (--guide-reserve)", () => {
    const reserve = () => document.documentElement.style.getPropertyValue("--guide-reserve");
    beforeEach(() => {
      // happy-dom lays nothing out: the card's stack measures 180px tall.
      const real = HTMLElement.prototype.getBoundingClientRect;
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        return this.hasAttribute("data-guide") ? ({ ...real.call(this), height: 180 } as DOMRect) : real.call(this);
      });
    });
    afterEach(() => {
      vi.restoreAllMocks();
      document.documentElement.style.removeProperty("--guide-reserve");
    });

    it("while a card shows at the foot: its height, its 24px from the edge and a 16px gap; none once it is closed", async () => {
      renderWithClient(<GuideLayer />);
      await screen.findByRole("region", { name: "Getting started · 2 of 4" });
      await waitFor(() => expect(reserve()).toBe("220px"));
      fireEvent.click(screen.getByRole("button", { name: "Close the guide" }));
      await waitFor(() => expect(reserve()).toBe(""));
    });

    it("none for the build pill alone, nor for Home's card (it sits at the top)", async () => {
      pathname = "/feed";
      guide = { ...guide, step: 5 };
      build = { ...build, outcome: "running", startedAt: Date.now() };
      const view = renderWithClient(<GuideLayer />);
      await screen.findByRole("button", { name: /Building your audience/ });
      expect(reserve()).toBe("");
      view.unmount();

      pathname = "/home";
      guide = { ...guide, step: 3 };
      build = { ...build, outcome: "ready" };
      renderWithClient(<GuideLayer />);
      await screen.findByRole("region", { name: "Getting started · 3 of 4" });
      expect(reserve()).toBe("");
    });

    it("gone when the layer goes", async () => {
      const view = renderWithClient(<GuideLayer />);
      await waitFor(() => expect(reserve()).toBe("220px"));
      view.unmount();
      expect(reserve()).toBe("");
    });
  });

  it("no guide (step 0), or done (5): nothing on any screen", async () => {
    guide = { ...guide, step: 5 };
    renderWithClient(<GuideLayer />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByRole("region")).toBeNull();
  });
});
