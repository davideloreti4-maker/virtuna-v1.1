/** @vitest-environment happy-dom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* WebGL is a browser boundary: the canvas is replaced by a marker that shows what it was handed (or, when `fails`, the
   way a canvas fails while drawing: the mesh does not load, or the GPU refuses a context). */
const canvas = vi.hoisted(() => ({ fails: false }));
vi.mock("@/components/audience-lens/CortexCanvas", () => ({
  default: (p: { t: number; look: string; reducedMotion: boolean; onReady?: () => void }) => {
    if (canvas.fails) throw new Error("Could not load /brain/cortex.glb");
    return <i data-testid="cortex" data-t={p.t} data-look={p.look} data-still={String(p.reducedMotion)} onClick={p.onReady} />;
  },
}));
/* counts when the brain's chunk is fetched. A module loads once per file, so the tests below run in order: two that
   must not load it, then the first that does. */
const loaded = vi.hoisted(() => ({ n: 0 }));
vi.mock("../platform/panels/brain-canvas", async (orig) => {
  loaded.n++;
  return orig();
});

import { BrainPanel } from "../platform/panels/brain";
import { WORDS } from "../words";

/* the observer that says the panel is within a screen */
let near: IntersectionObserverCallback = () => {};
let margin = "";
beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(c: IntersectionObserverCallback, o?: IntersectionObserverInit) {
        near = c;
        margin = o?.rootMargin ?? "";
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
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const comeNear = () => act(() => near([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
const webgl = (on: boolean) =>
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) =>
    on && kind === "webgl2" ? { getExtension: () => ({ loseContext() {} }) } : null) as never);

describe("the brain panel", () => {
  it("shows the still brain, the caption and the surface's credit, and loads no 3D before it is near", () => {
    const { container } = render(<BrainPanel active={false} reduced={false} />);
    expect(container.querySelectorAll('.br-fb img[src*="brain-m-light"]')).toHaveLength(2);
    /* the app's caption stands inside the frame, under the panel's two cards, and again under the frame for a phone */
    expect(container.querySelector(".ax-br + .ax-cap")!.textContent).toBe(WORDS.platform.brainCaption);
    expect(container.querySelector(".br-note b")!.textContent).toBe(WORDS.platform.brainCaption);
    expect(screen.getByText("Brain surface: “Brain” by dgallichan, CC BY 4.0.")).toBeTruthy();
    expect(screen.queryByTestId("cortex")).toBeNull();
    expect(loaded.n).toBe(0);
    expect(margin).toBe("100% 0px");
  });

  it("keeps the still picture when the browser has no WebGL", async () => {
    webgl(false);
    const { container } = render(<BrainPanel active={false} reduced={false} />);
    comeNear();
    await act(async () => {});
    expect(screen.queryByTestId("cortex")).toBeNull();
    expect(loaded.n).toBe(0);
    expect(container.querySelectorAll(".br-fb img")).toHaveLength(2);
    expect(container.querySelector(".br-gl")!.classList.contains("gl")).toBe(false);
  });

  it("mounts the app's 3D brain once it is within a screen, at 0:07 in porcelain, and shows it when it is ready", async () => {
    webgl(true);
    const { container } = render(<BrainPanel active={false} reduced={false} />);
    comeNear();
    const c = await screen.findByTestId("cortex");
    expect(loaded.n).toBe(1);
    expect(c.dataset).toMatchObject({ t: "7", look: "porcelain-dark", still: "true" });
    expect(container.querySelector(".br-gl")!.classList.contains("gl")).toBe(false);
    act(() => c.click()); // onReady
    expect(container.querySelector(".br-gl")!.classList.contains("gl")).toBe(true);
  });

  it("lets the 3D brain move only while its chapter plays", async () => {
    webgl(true);
    const { rerender } = render(<BrainPanel active={false} reduced={false} />);
    comeNear();
    expect((await screen.findByTestId("cortex")).dataset.still).toBe("true");
    rerender(<BrainPanel active reduced={false} />);
    expect(screen.getByTestId("cortex").dataset.still).toBe("false");
    rerender(<BrainPanel active reduced />);
    expect(screen.getByTestId("cortex").dataset.still).toBe("true");
  });

  it("waits for its chapter when the story says how near it is (desktop), and comes when it is near", async () => {
    webgl(true);
    const { rerender } = render(<BrainPanel active={false} reduced={false} near={false} />);
    comeNear(); // within a screen: on desktop that is the whole stage, whichever chapter is active
    await act(async () => {});
    expect(screen.queryByTestId("cortex")).toBeNull();
    rerender(<BrainPanel active={false} reduced={false} near />);
    expect(await screen.findByTestId("cortex")).toBeTruthy();
    /* once made, it stays */
    rerender(<BrainPanel active={false} reduced={false} near={false} />);
    expect(screen.getByTestId("cortex")).toBeTruthy();
  });

  it("lets a first render without the story's word (hydration, before it knows the screen is wide) open no door", async () => {
    webgl(true);
    const { rerender } = render(<BrainPanel active={false} reduced={false} />);
    rerender(<BrainPanel active={false} reduced={false} near={false} />);
    comeNear();
    await act(async () => {
      for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.queryByTestId("cortex")).toBeNull();
  });

  it("keeps the still brain when the 3D brain fails while drawing, and throws nothing past the panel", async () => {
    webgl(true);
    canvas.fails = true;
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container } = render(<BrainPanel active={false} reduced={false} />);
    comeNear();
    await act(async () => {
      for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 10));
    });
    canvas.fails = false;
    expect(container.querySelectorAll('.br-fb img[src*="brain-m-light"]')).toHaveLength(2);
    expect(container.querySelector(".br-gl")!.classList.contains("gl")).toBe(false);
    expect(screen.queryByTestId("cortex")).toBeNull();
    expect(container.querySelector(".br-cv")).toBeNull();
    expect(screen.getByText("At 0:07 · the dashed line is at rest")).toBeTruthy();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("3D brain"), expect.anything());
    err.mockRestore();
  });

  it("brings the still brain back when the 3D brain fails after it was shown", async () => {
    webgl(true);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container, rerender } = render(<BrainPanel active={false} reduced={false} />);
    comeNear();
    const c = await screen.findByTestId("cortex");
    act(() => c.click()); // onReady: the 3D brain is shown, the still hidden
    expect(container.querySelector(".br-gl")!.classList.contains("gl")).toBe(true);
    /* its chapter plays: the canvas draws again, and this time it throws */
    canvas.fails = true;
    rerender(<BrainPanel active reduced={false} />);
    await act(async () => {});
    canvas.fails = false;
    expect(container.querySelector(".br-cv")).toBeNull();
    expect(container.querySelector(".br-gl")!.classList.contains("gl")).toBe(false);
    expect(container.querySelectorAll('.br-fb img[src*="brain-m-light"]')).toHaveLength(2);
    err.mockRestore();
  });
});
