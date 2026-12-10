/** @vitest-environment happy-dom */
/**
 * The landing under funnel v3 (spec 2026-12-10): v2's handle-first funnel yields (`useFunnelOn()` is false while
 * `funnel_v3=1`), so every visitor's start button is a plain link to /start (a plan card's to `/start?plan=…`), the
 * hero and the close show their buttons instead of v2's @ field, and each click is counted as `landing_start`.
 * Everything here is the real page and the real funnel buffer; only the page's leaving is stopped.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { __funnelBuffer, __resetFunnel } from "@/lib/analytics/funnel-events";
import { PICKED_PLAN_KEY } from "@/lib/paywall/picked-plan";

import { FloatStart } from "../float-start";
import { __resetHandleField, HandleField } from "../handle-field";
import { AttilaLanding } from "../landing";
import { priceWords, startHref } from "../price-words";
import { StartLink } from "../start-link";
import { WORDS } from "../words";

// happy-dom keeps a cookie set with `max-age=0`: expire it instead.
const EXPIRED = "expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
const words = priceWords();

/** Each click's own word on whether the page kept it: true when nothing called preventDefault before the document saw
 *  it (React's handlers run at its root, under the document), so the browser would have followed the link. */
let followed: boolean[] = [];
const stopLeaving = (e: Event) => {
  followed.push(!e.defaultPrevented);
  e.preventDefault(); // the test does not leave the page
};

beforeEach(() => {
  followed = [];
  document.addEventListener("click", stopLeaving);
});
afterEach(() => {
  cleanup();
  __resetHandleField();
  __resetFunnel();
  vi.restoreAllMocks();
  document.removeEventListener("click", stopLeaving);
  document.cookie = `funnel_v2=; ${EXPIRED}`;
  document.cookie = `funnel_v3=; ${EXPIRED}`;
  localStorage.removeItem(PICKED_PLAN_KEY);
});

/** The `landing_start` counts the funnel buffered, without the clock `track` adds after a `demo_view`. */
const starts = () =>
  __funnelBuffer()
    .filter((e) => e.event === "landing_start")
    .map(({ payload: { sinceViewMs: _clock, ...rest } }) => rest);

describe("landing under v3", () => {
  it("states the words and addresses this test asserts", () => {
    expect(words.headerAction).toBe("Try for $1");
    expect(words.barAction).toBe("Try Attila for $1");
    expect(startHref("pro")).toBe("/start?plan=pro");
  });

  it("the hero's field is a plain button to /start when v3 is on, even with v2's cookie", () => {
    document.cookie = "funnel_v2=1; path=/";
    document.cookie = "funnel_v3=1; path=/";
    const { container } = render(<HandleField variant="ink" where="hero" />);
    const link = screen.getByRole("link", { name: words.headerAction });
    expect(link).toHaveAttribute("href", "/start");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(container.querySelector("form[data-handle-field]")).toBeNull();
    expect(container.querySelector("#start")).toBeNull();
    fireEvent.click(link);
    expect(followed).toEqual([true]);
    expect(starts()).toEqual([{ where: "main" }]);
  });

  it("the close's field is its plain button to /start too", () => {
    document.cookie = "funnel_v2=1; path=/";
    document.cookie = "funnel_v3=1; path=/";
    const { container } = render(<HandleField variant="cream" where="close" />);
    const link = screen.getByRole("link", { name: words.headerAction });
    expect(link).toHaveAttribute("href", "/start");
    expect(container.querySelector("form[data-handle-field]")).toBeNull();
    fireEvent.click(link);
    expect(followed).toEqual([true]);
    expect(starts()).toEqual([{ where: "main" }]);
  });

  it("a plan card keeps its pick in the address, even with v2's cookie", () => {
    document.cookie = "funnel_v2=1; path=/";
    document.cookie = "funnel_v3=1; path=/";
    const pro = words.card.plans.find((p) => p.id === "pro")!;
    render(<StartLink variant="ink" plan="pro" label={pro.action} sub={pro.sub} />);
    // the card's name is its two phrases ("Try Pro for $1 Cancel anytime", start-link.tsx)
    const link = screen.getByRole("link", { name: `${pro.action} ${pro.sub}` });
    expect(link).toHaveAttribute("href", "/start?plan=pro");
    fireEvent.click(link);
    expect(followed).toEqual([true]);
    expect(starts()).toEqual([{ where: "plan", plan: "pro" }]);
  });

  it("the floating button goes to /start, even with v2's cookie", () => {
    document.cookie = "funnel_v2=1; path=/";
    document.cookie = "funnel_v3=1; path=/";
    const { container } = render(<FloatStart />);
    const link = container.querySelector<HTMLAnchorElement>("a[data-float-start]")!;
    expect(link).toHaveAttribute("href", "/start");
    expect(link).toHaveTextContent(words.headerAction);
    fireEvent.click(link);
    expect(followed).toEqual([true]);
    expect(starts()).toEqual([{ where: "float" }]);
  });

  it("the whole page: every start is a link to /start, no @ field anywhere, nothing scrolls, each click counted", () => {
    document.cookie = "funnel_v2=1; path=/";
    document.cookie = "funnel_v3=1; path=/";
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    const { container } = render(<AttilaLanding />);

    expect(container.querySelector("form[data-handle-field]")).toBeNull();
    expect(container.querySelector("#start")).toBeNull();
    expect(container.querySelectorAll('a[href="#start"]')).toHaveLength(0);

    // the hero's and the close's buttons, where v2 put its @ field
    const sectionOf = (heading: HTMLElement) => within(heading.closest("section")!);
    const hero = sectionOf(screen.getByRole("heading", { level: 1 })).getByRole("link", { name: words.headerAction });
    const close = sectionOf(screen.getByRole("heading", { name: new RegExp(`^${WORDS.close.title}`) })).getByRole("link", {
      name: words.headerAction,
    });
    const mains = [hero, close];
    for (const a of mains) expect(a).toHaveAttribute("href", "/start");
    const bar = container.querySelector<HTMLAnchorElement>("[data-top-bar] a")!;
    expect(bar).toHaveAttribute("href", "/start");
    expect(bar).toHaveTextContent(words.barAction);
    const float = container.querySelector<HTMLAnchorElement>("a[data-float-start]")!;
    expect(float).toHaveAttribute("href", "/start");
    const cards = words.card.plans.map((p) => {
      const a = within(container.querySelector<HTMLElement>(`[data-plan-card="${p.id}"]`)!).getByRole("link");
      expect(a, p.id).toHaveAttribute("href", startHref(p.id));
      expect(a, p.id).toHaveTextContent(p.action);
      return a;
    });

    for (const a of [...mains, bar, float, ...cards]) fireEvent.click(a);
    expect(followed).toEqual(Array(2 + 2 + cards.length).fill(true));
    expect(scroll).not.toHaveBeenCalled();
    expect(localStorage.getItem(PICKED_PLAN_KEY)).toBeNull(); // /start keeps the pick, from the address
    expect(starts()).toEqual([
      { where: "main" },
      { where: "main" },
      { where: "bar" },
      { where: "float" },
      ...words.card.plans.map((p) => ({ where: "plan", plan: p.id })),
    ]);
  });
});
