/** @vitest-environment happy-dom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* The brain's chunk cannot be fetched (offline, or a deploy changed it under the page): its import rejects. */
vi.mock("../platform/panels/brain-canvas", () => {
  throw new Error("ChunkLoadError: Loading chunk brain-canvas failed.");
});

import { BrainPanel } from "../platform/panels/brain";

let near: IntersectionObserverCallback = () => {};
beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: IntersectionObserverCallback) {
        near = cb;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
      root = null;
      rootMargin = "";
      thresholds = [];
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) =>
    kind === "webgl2" ? { getExtension: () => ({ loseContext() {} }) } : null) as never);
  vi.spyOn(console, "error").mockImplementation(() => {}); // React reports the caught error; that is expected here
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the brain when its 3D chunk fails to load", () => {
  it("keeps the still brain and the rest of the panel, and throws nothing past it", async () => {
    const { container } = render(<BrainPanel active={false} reduced={false} />);
    act(() => near([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    /* let the import reject and the panel settle */
    await act(async () => {
      for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 10));
    });
    expect(container.querySelector(".br")).not.toBeNull();
    expect(container.querySelectorAll('.br-fb img[src*="brain-m-light"]')).toHaveLength(2);
    expect(container.querySelector(".br-gl")!.classList.contains("gl")).toBe(false);
    /* the panel gives the 3D brain up (no wrapper left waiting on it) and says why */
    expect(container.querySelector(".br-cv")).toBeNull();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("3D brain"), expect.anything());
    expect(screen.getByText("At 0:07 · the dashed line is at rest")).toBeTruthy();
    expect(screen.getByText("Brain surface: “Brain” by dgallichan, CC BY 4.0.")).toBeTruthy();
  });
});
