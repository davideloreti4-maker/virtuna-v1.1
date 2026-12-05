/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import * as React from "react";

import { Chip } from "@/components/ui/chip";
import { HIDE_RUN, PlaceBar, REVEAL_RUN } from "../place-bar";

/**
 * The place's bar, rendered for real inside a scrolling <main>. The one stand-in is layout, which
 * the DOM here does not compute: the header's chips row is 100 tall at the page's top, so its bottom
 * on the screen is `100 - scrollTop`, and <main>'s top is the screen's.
 */

function Page({ onSearch }: { onSearch(): void }) {
  const chips = React.useRef<HTMLDivElement>(null);
  const [tab, setTab] = React.useState("videos");
  const tabs = ["videos", "collections", "watchlist"].map((id) => (
    <Chip key={id} selected={tab === id} onClick={() => setTab(id)}>
      {id}
    </Chip>
  ));
  return (
    <main>
      <div ref={chips}>{tabs}</div>
      <PlaceBar title="Discover" anchor={chips} opener={<button type="button">open</button>} onSearch={onSearch}>
        <div role="group" aria-label="Discover">
          {tabs}
        </div>
      </PlaceBar>
    </main>
  );
}

function setup() {
  const onSearch = vi.fn();
  const view = render(<Page onSearch={onSearch} />);
  const main = view.container.querySelector("main")!;
  const anchor = main.firstElementChild as HTMLElement;
  anchor.getBoundingClientRect = () => ({ top: -main.scrollTop, bottom: 100 - main.scrollTop, left: 0, right: 390, width: 390, height: 100, x: 0, y: -main.scrollTop, toJSON() {} }) as DOMRect;
  main.getBoundingClientRect = () => ({ top: 0, bottom: 844, left: 0, right: 390, width: 390, height: 844, x: 0, y: 0, toJSON() {} }) as DOMRect;
  main.scrollTo = vi.fn() as unknown as typeof main.scrollTo;
  const scrollTo = (top: number) =>
    act(() => {
      main.scrollTop = top;
      fireEvent.scroll(main);
    });
  const bar = () => main.querySelector<HTMLElement>('[data-part="place-bar"]');
  const shown = () => {
    const el = bar();
    return Boolean(el) && !el!.inert && el!.getAttribute("aria-hidden") === null;
  };
  return { main, onSearch, scrollTo, bar, shown };
}

describe("PlaceBar", () => {
  it("is not there while the header is on the screen, nor once it has scrolled away going down", () => {
    const { scrollTo, bar, shown } = setup();
    expect(bar()).toBeNull();
    scrollTo(60);
    expect(bar()).toBeNull();
    scrollTo(600);
    expect(bar()).not.toBeNull();
    expect(shown()).toBe(false);
    // Hidden: out of the tab order and not read.
    expect(bar()!.inert).toBe(true);
    expect(screen.queryByRole("button", { name: /back to top/ })).toBeNull();
  });

  it(`comes on a run of ${REVEAL_RUN} up, not on a nudge, and goes on a run of ${HIDE_RUN} down`, () => {
    const { scrollTo, shown } = setup();
    scrollTo(600);
    scrollTo(590);
    expect(shown()).toBe(false);
    scrollTo(600 - REVEAL_RUN);
    expect(shown()).toBe(true);
    expect(screen.getByRole("button", { name: "Discover, back to top" })).toBeInTheDocument();
    expect(screen.getAllByRole("group", { name: "Discover" })).toHaveLength(1);
    scrollTo(600 - REVEAL_RUN + HIDE_RUN - 1);
    expect(shown()).toBe(true);
    scrollTo(600 - REVEAL_RUN + HIDE_RUN);
    expect(shown()).toBe(false);
  });

  it("goes as the header comes back on the screen", () => {
    const { scrollTo, shown } = setup();
    scrollTo(600);
    scrollTo(300);
    expect(shown()).toBe(true);
    scrollTo(90);
    expect(shown()).toBe(false);
  });

  it("its heading takes the page back to its top", () => {
    const { main, scrollTo } = setup();
    scrollTo(600);
    scrollTo(500);
    fireEvent.click(screen.getByRole("button", { name: "Discover, back to top" }));
    expect(main.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
  });

  it("Search puts the page at its top, then hands over to the place's search, in the tap", () => {
    const { main, scrollTo, onSearch } = setup();
    scrollTo(600);
    scrollTo(500);
    onSearch.mockImplementation(() => expect(main.scrollTop).toBe(0));
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it("its chips are the place's: a tap there chooses for the page", () => {
    const { main, scrollTo } = setup();
    scrollTo(600);
    scrollTo(500);
    const bar = main.querySelector<HTMLElement>('[data-part="place-bar"]')!;
    fireEvent.click(bar.querySelector<HTMLElement>('[aria-pressed="false"]')!);
    const header = main.firstElementChild as HTMLElement;
    expect(header.querySelector('[aria-pressed="true"]')).toHaveTextContent("collections");
    expect(bar.querySelector('[aria-pressed="true"]')).toHaveTextContent("collections");
  });
});
