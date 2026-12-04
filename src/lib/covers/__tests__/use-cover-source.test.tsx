// @vitest-environment happy-dom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useCoverSource } from "../use-cover-source";

const BASE = "https://x.supabase.co/storage/v1/object/public";
const STORED = `${BASE}/covers/corpus/tiktok/1.jpg`;
const THUMB = `${BASE}/covers/thumbs/corpus/tiktok/1.webp`;

/** The hook as a card uses it: an <img> while there is an address to try, the tile after. */
function Cover({ src, thumb }: { src: string | null; thumb?: boolean }) {
  const cover = useCoverSource(src, { thumb });
  return cover.src ? <img alt="" data-testid="img" src={cover.src} onError={cover.onError} /> : <span data-testid="tile" />;
}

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
