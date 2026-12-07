/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Band } from "../band";
import { createBand } from "../band/band-engine";
import { BAND } from "../band/band-script";
import { setPaused } from "../pause";
import { SAMPLE } from "../sample";
import { WORDS } from "../words";

afterEach(() => {
  act(() => setPaused(false));
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const hook = SAMPLE.hooks[0]!;
const groups = (root: ParentNode) => ({
  old: within(root as HTMLElement).getByRole("group", { name: "Everyone else" }),
  us: within(root as HTMLElement).getByRole("group", { name: "With Attila" }),
});
/** the left card's clock, in hours */
const hours = (root: ParentNode) => {
  const text = within(groups(root).old).getByRole("timer", { name: "Hours since posting" }).textContent ?? "";
  const m = /^(\d+) h$/.exec(text.trim());
  expect(m, `clock reads "${text}"`).not.toBeNull();
  return Number(m![1]);
};

describe("band", () => {
  it("renders both sides at their final frame (server markup)", () => {
    render(<Band />);
    const old = screen.getByRole("group", { name: "Everyone else" });
    expect(within(old).getByText("It flopped.")).toBeInTheDocument();
    expect(within(old).queryByText(/\d[\d,]* views/i)).toBeNull(); // no invented figures
    const us = screen.getByRole("group", { name: "With Attila" });
    expect(within(us).getByText("A third leave by 0:03.")).toBeInTheDocument();
    expect(within(us).getByText(SAMPLE.hooks[0]!.text)).toBeInTheDocument();
    /* under the new opening: the app's own slot once a line is simulated, its small gauge and "would stop to watch" */
    const slot = us.querySelector(".bd-slot")!;
    expect(slot.getAttribute("data-g")).toBe("done");
    expect(slot.querySelector(":scope > span:last-child")).toHaveTextContent("would stop to watch");

    expect(us).not.toHaveTextContent(/Tested again|of every 100/);
    /* the gauge is the app's 270° arc from 135°, filled to the score out of 100: no 300° ring */
    expect(slot.querySelector(".ax-g-v")!.getAttribute("stroke-dasharray")).toBe(`${SAMPLE.hooks[0]!.score} 100`);
    expect(slot.querySelector(".ax-g-tr")!.getAttribute("d")).toMatch(/^M[\d.]+ [\d.]+A[\d.]+ [\d.]+ 0 1 1 /);
    expect(us.querySelector("circle, [transform*='rotate(120']")).toBeNull();
    expect(within(us).getByText("Done")).toBeInTheDocument();
    /* (on the page the band waits at its start, the number at 0; the server's markup is its end) */
    cleanup();
    document.body.innerHTML = renderToStaticMarkup(<Band />);
    expect(document.querySelector(".bd-slot")).toHaveTextContent(`${SAMPLE.hooks[0]!.score}would stop to watch`);
  });

  it("finishes Attila before the clock", () => {
    expect(BAND.attilaDone).toBeLessThan(BAND.clockTo);
    expect(BAND.flopAt).toBe(BAND.clockTo);
  });

  /* beyond the brief: what the server sends is the end of the story, with the live band's words round it */
  it("sends the final frame and keeps the live band's words", () => {
    document.body.innerHTML = renderToStaticMarkup(<Band />);
    const band = document.querySelector<HTMLElement>("#why")!;
    expect(within(band).getByRole("heading", { level: 2 })).toHaveTextContent(WORDS.why.title);
    /* the title and the two cards say it: no paragraph between them (the cut to VolumeReel's length, 2026-12-07) */
    expect(band.querySelector(`h2 + p`)).toBeNull();
    expect(within(band).getByText(WORDS.hero.example)).toBeInTheDocument();
    const { old, us } = groups(band);
    expect(hours(band)).toBe(48);
    expect(us).toHaveAttribute("data-done");
    for (const [i, row] of WORDS.why.rows.entries()) {
      const card = i === 0 ? old : us;
      expect(within(card).getByText(row.label)).toBeInTheDocument();
      /* each step's own words (its first paragraph; "Post" is also the pill's word, which is drawn, not read) */
      expect(within(card).getAllByRole("listitem").map((li) => li.querySelector("p")?.textContent)).toEqual([...row.steps]);
    }
    /* the gauge shows the score */
    expect(us.querySelector(".bd-slot .ax-g-n")).toHaveTextContent(String(hook.score));
    /* no pause control before the page runs */
    expect(within(band).queryByRole("button")).toBeNull();
  });
});

describe("the band engine", () => {
  it("plays Attila to done while the clock still runs, holds on pause, jumps to the end, and puts the markup back", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    const { container } = render(<Band />);
    const root = container.querySelector<HTMLElement>("[data-band]")!;
    const before = root.innerHTML;
    const band = createBand(root);
    const { us } = groups(root);
    /* made, it waits at its start */
    expect(us).not.toHaveAttribute("data-done");
    expect(hours(root)).toBe(0);

    band.play();
    vi.advanceTimersByTime(4000);
    expect(us).toHaveAttribute("data-done");
    const h = hours(root);
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThan(48);

    band.pause();
    vi.advanceTimersByTime(2000);
    expect(hours(root)).toBe(h);

    band.finalFrame();
    expect(hours(root)).toBe(48);
    expect(us).toHaveAttribute("data-done");

    band.destroy();
    expect(root.innerHTML).toBe(before);
  });
});

/* The real band, its clock faked (requestAnimationFrame) and what is on screen told by the test (IntersectionObserver):
   the browser boundary. */
describe("the band on the page", () => {
  type Seen = { cb: IntersectionObserverCallback; margin: string };
  const observe = () => {
    const seen: Seen[] = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: IntersectionObserverCallback, o?: IntersectionObserverInit) {
          seen.push({ cb, margin: o?.rootMargin ?? "0px" });
        }
        observe() {}
        unobserve() {}
        disconnect() {}
        takeRecords() {
          return [];
        }
      },
    );
    /* `reached`: the comparison's top is past 65% of the screen; `on`: any of it is on screen */
    return (reached: boolean, on: boolean) =>
      act(() => {
        for (const s of seen) {
          const yes = s.margin === "0px" ? on : reached;
          s.cb([{ isIntersecting: yes } as IntersectionObserverEntry], {} as IntersectionObserver);
        }
      });
  };

  it("waits for the top to pass 65% of the screen, plays once, obeys pause, and drops its control at the end", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    const show = observe();
    const { container } = render(<Band />);
    const root = container.querySelector<HTMLElement>("[data-band]")!;

    /* on screen, but its top not yet past 65%: it holds at its start */
    show(false, true);
    act(() => vi.advanceTimersByTime(2000));
    expect(hours(root)).toBe(0);

    show(true, true);
    act(() => vi.advanceTimersByTime(2000));
    const h1 = hours(root);
    expect(h1).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Pause animation" }));
    act(() => vi.advanceTimersByTime(3000));
    expect(hours(root)).toBe(h1);

    fireEvent.click(screen.getByRole("button", { name: "Play animation" }));
    /* off screen it holds; back on screen it plays on (it started once, so 65% no longer matters) */
    show(false, false);
    act(() => vi.advanceTimersByTime(2000));
    expect(hours(root)).toBe(h1);
    show(false, true);
    act(() => vi.advanceTimersByTime(BAND.end * 1000));
    expect(hours(root)).toBe(48);
    expect(root).toHaveAttribute("data-ended");
    expect(groups(root).us).toHaveAttribute("data-done");
    /* nothing moves any more: the control is gone */
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps its control past the end while it has focus, so focus never drops to the page; drops it once focus leaves", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    const show = observe();
    const { container } = render(
      <>
        <Band />
        <a href="#next">next</a>
      </>,
    );
    const root = container.querySelector<HTMLElement>("[data-band]")!;
    show(true, true);
    const control = screen.getByRole("button", { name: "Pause animation" });
    act(() => control.focus());
    act(() => vi.advanceTimersByTime((BAND.end + 1) * 1000));
    expect(root).toHaveAttribute("data-ended");
    expect(control).toBeInTheDocument();
    expect(control).toHaveFocus();

    const next = screen.getByRole("link", { name: "next" });
    act(() => next.focus());
    expect(screen.queryByRole("button")).toBeNull();
    expect(next).toHaveFocus();
  });

  it("shows the final frame with reduced motion, with no control", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("prefers-reduced-motion"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    }));
    const show = observe();
    const { container } = render(<Band />);
    const root = container.querySelector<HTMLElement>("[data-band]")!;
    show(true, true);
    expect(hours(root)).toBe(48);
    expect(groups(root).us).toHaveAttribute("data-done");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
