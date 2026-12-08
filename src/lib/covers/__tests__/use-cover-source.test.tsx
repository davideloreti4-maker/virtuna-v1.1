// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { RowCover } from "@/components/thread-next/pack-answer";

import { useCoverSource } from "../use-cover-source";

const BASE = "https://x.supabase.co/storage/v1/object/public";
const STORED = `${BASE}/covers/corpus/tiktok/1.jpg`;
const THUMB = `${BASE}/covers/thumbs/corpus/tiktok/1.webp`;

/** The hook as a card uses it: an <img> while there is an address to try, the tile after. */
function Cover({ src, thumb }: { src: string | null; thumb?: boolean }) {
  const { src: shown, onError, readEarlyError } = useCoverSource(src, { thumb });
  return shown ? <img alt="" data-testid="img" src={shown} onError={onError} ref={readEarlyError} /> : <span data-testid="tile" />;
}

/** An <img>'s load state as the browser reports it: `complete`, `naturalWidth`, and the address it tried. */
type LoadState = { complete: boolean; naturalWidth: number; currentSrc?: string };
function setLoadState(img: HTMLImageElement, state: LoadState) {
  Object.defineProperty(img, "complete", { configurable: true, get: () => state.complete });
  Object.defineProperty(img, "naturalWidth", { configurable: true, get: () => state.naturalWidth });
  if (state.currentSrc !== undefined) Object.defineProperty(img, "currentSrc", { configurable: true, get: () => state.currentSrc });
}

/**
 * What a page does: the server's markup first, the browser's load of its <img> settled while React is
 * not yet listening (the state set here), then React hydrates that markup. A real hydration, no stand-in.
 */
function hydrateAfterLoad(ui: ReactElement, state: LoadState) {
  const container = document.createElement("div");
  container.innerHTML = renderToString(ui);
  document.body.appendChild(container);
  const img = container.querySelector("img")!;
  setLoadState(img, state);
  const view = render(ui, { container, hydrate: true });
  return { ...view, img };
}

afterEach(cleanup);

describe("useCoverSource", () => {
  it("a card asks for the small copy first, then the original, then shows the tile", () => {
    render(<Cover src={STORED} thumb />);
    expect(screen.getByTestId("img")).toHaveAttribute("src", THUMB);
    act(() => fireEvent.error(screen.getByTestId("img")));
    expect(screen.getByTestId("img")).toHaveAttribute("src", STORED);
    act(() => fireEvent.error(screen.getByTestId("img")));
    expect(screen.getByTestId("tile")).toBeInTheDocument();
  });

  it("without thumb (a page's own large cover): the original, then the tile", () => {
    render(<Cover src={STORED} />);
    expect(screen.getByTestId("img")).toHaveAttribute("src", STORED);
    act(() => fireEvent.error(screen.getByTestId("img")));
    expect(screen.getByTestId("tile")).toBeInTheDocument();
  });

  it("an address with no small copy (a platform's own) is tried once, as it is", () => {
    const cdn = "https://p16-sign.tiktokcdn-us.com/obj/a.jpeg?x-expires=1";
    render(<Cover src={cdn} thumb />);
    expect(screen.getByTestId("img")).toHaveAttribute("src", cdn);
    act(() => fireEvent.error(screen.getByTestId("img")));
    expect(screen.getByTestId("tile")).toBeInTheDocument();
  });

  it("a new address starts over at its small copy", () => {
    const { rerender } = render(<Cover src={STORED} thumb />);
    act(() => fireEvent.error(screen.getByTestId("img")));
    act(() => fireEvent.error(screen.getByTestId("img")));
    rerender(<Cover src={`${BASE}/covers/corpus/tiktok/2.jpg`} thumb />);
    expect(screen.getByTestId("img")).toHaveAttribute("src", `${BASE}/covers/thumbs/corpus/tiktok/2.webp`);
  });

  it("no address: the tile", () => {
    render(<Cover src={null} thumb />);
    expect(screen.getByTestId("tile")).toBeInTheDocument();
  });
});

// Parked from the final review: a server-drawn <img> that fails before hydration fires its error while
// React is not listening, and React does not replay it. Mounted complete and 0 wide, it failed: read as
// its onError, so the card moves on down its chain instead of drawing the broken-picture glyph.
describe("useCoverSource — an <img> that failed before the page woke up", () => {
  it("the small copy failed before hydration: the original, as its onError would", () => {
    hydrateAfterLoad(<Cover src={STORED} thumb />, { complete: true, naturalWidth: 0 });
    expect(screen.getByTestId("img")).toHaveAttribute("src", STORED);
  });

  it("the original failed before hydration (no small copy asked): the tile", () => {
    hydrateAfterLoad(<Cover src={STORED} />, { complete: true, naturalWidth: 0 });
    expect(screen.getByTestId("tile")).toBeInTheDocument();
  });

  it("loaded before hydration (it has a width): it stays", () => {
    hydrateAfterLoad(<Cover src={STORED} thumb />, { complete: true, naturalWidth: 120 });
    expect(screen.getByTestId("img")).toHaveAttribute("src", THUMB);
  });

  it("still loading at hydration: it stays, and its own error, now heard, moves it on once", () => {
    const { img } = hydrateAfterLoad(<Cover src={STORED} thumb />, { complete: false, naturalWidth: 0 });
    expect(screen.getByTestId("img")).toHaveAttribute("src", THUMB);
    act(() => fireEvent.error(img));
    expect(screen.getByTestId("img")).toHaveAttribute("src", STORED);
  });

  it("a lazy picture not yet asked for (complete, 0 wide, no address tried) is not a failure", () => {
    hydrateAfterLoad(<Cover src={STORED} thumb />, { complete: true, naturalWidth: 0, currentSrc: "" });
    expect(screen.getByTestId("img")).toHaveAttribute("src", THUMB);
  });

  it("read once per <img>: StrictMode attaches a ref twice on a client mount, and the original is still tried", () => {
    // Every <img> reports a broken load from the start, so each attach would read one.
    const proto = HTMLImageElement.prototype;
    const before = (["complete", "naturalWidth"] as const).map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)] as const);
    Object.defineProperty(proto, "complete", { configurable: true, get: () => true });
    Object.defineProperty(proto, "naturalWidth", { configurable: true, get: () => 0 });
    try {
      render(
        <StrictMode>
          <Cover src={STORED} thumb />
        </StrictMode>,
      );
      expect(screen.getByTestId("img")).toHaveAttribute("src", STORED);
    } finally {
      for (const [k, d] of before) {
        if (d) Object.defineProperty(proto, k, d);
        else delete (proto as unknown as Record<string, unknown>)[k];
      }
    }
  });

  it("not read again when the same <img> takes a new cover: the new cover starts at its small copy", () => {
    const { img, rerender } = hydrateAfterLoad(<Cover src={STORED} thumb />, { complete: true, naturalWidth: 120 });
    // The moment the new address is set, the browser still reports the old request; were it broken, a
    // second read would skip the new cover's small copy.
    setLoadState(img, { complete: true, naturalWidth: 0 });
    rerender(<Cover src={`${BASE}/covers/corpus/tiktok/2.jpg`} thumb />);
    expect(screen.getByTestId("img")).toBe(img);
    expect(img).toHaveAttribute("src", `${BASE}/covers/thumbs/corpus/tiktok/2.webp`);
  });

  it("a card's cover is wired to it: a pack row's cover that failed before hydration falls back to the original", () => {
    const { container } = hydrateAfterLoad(<RowCover src={STORED} />, { complete: true, naturalWidth: 0 });
    expect(container.querySelector("img")).toHaveAttribute("src", STORED);
  });
});
