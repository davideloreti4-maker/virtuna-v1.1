/** @vitest-environment happy-dom */
/**
 * Compare (spec 2026-12-05-audience-overview, 3.4) on the real model from the made-up rows. Stand-ins:
 * Next's router, the pushed title, and the width (a phone: the pickers open sheets).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GENERAL_SIDE, compareHref, compareOf, sidesOf } from "@/lib/audience-next/compare-model";
import * as A from "@/lib/audience-next/__tests__/audiences";
import { AUDIENCE_STRINGS, biggestGap, groupsClose } from "@/lib/audience-next/audience-words";
import { CompareScreen } from "../compare-screen";

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/audience/compare" }));
vi.mock("@/components/result/use-pushed-title", () => ({ usePushedTitle: () => {} }));
vi.mock("@/hooks/useMediaQuery", () => ({ useMediaQuery: () => false }));

const MINE = A.own();
const LEO = A.other();
const SIDES = sidesOf([MINE, LEO], [A.account()], MINE.id);
const show = (a = MINE.id, b = LEO.id) => render(<CompareScreen state={{ kind: "compare", sides: SIDES, pair: { a, b }, invite: "new" }} />);

beforeEach(() => {
  router.replace.mockClear();
  router.push.mockClear();
});

describe("CompareScreen", () => {
  it("two pickers, the headline, a row per group, a way to each page", () => {
    show();
    expect(screen.getByRole("button", { name: "Compare, left: @nia.tests" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compare, right: @leo.makes" })).toBeInTheDocument();
    expect(screen.getByText(/^Biggest gap: |^No gap between them$|^Their groups are within /)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    expect(screen.getByRole("link", { name: "Open @nia.tests" })).toHaveAttribute("href", `/audience/${MINE.id}`);
    expect(screen.getByRole("link", { name: "Open @leo.makes" })).toHaveAttribute("href", `/audience/${LEO.id}`);
  });

  it("the headline is the honest one for the real comparison with viewers in general", () => {
    show(MINE.id, GENERAL_SIDE);
    const c = compareOf(SIDES.find((s) => s.id === MINE.id)!, SIDES.find((s) => s.id === GENERAL_SIDE)!);
    const words = c.biggest ? biggestGap(c.biggest.name, c.biggest.a!, c.biggest.b!) : c.spread === 0 ? AUDIENCE_STRINGS.noGap : groupsClose(c.spread);
    expect(screen.getByText(words)).toBeInTheDocument();
  });

  it("viewers in general have no page to open", () => {
    show(MINE.id, GENERAL_SIDE);
    expect(screen.queryByRole("link", { name: /Open Viewers in general/ })).toBeNull();
  });

  it("a row is named with both percents, and opens each side's words in place", () => {
    show();
    const row = screen.getAllByRole("button", { name: /: @nia\.tests \d+%, @leo\.makes \d+%$/ })[0]!;
    expect(row).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    const words = document.getElementById(row.getAttribute("aria-controls")!)!;
    expect(words).toBeVisible();
    expect(words).toHaveTextContent("@nia.tests");
  });

  it("one row open at a time", () => {
    show();
    const [first, second] = screen.getAllByRole("button", { name: /: @nia\.tests \d+%, @leo\.makes \d+%$/ });
    fireEvent.click(first!);
    fireEvent.click(second!);
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(second).toHaveAttribute("aria-expanded", "true");
  });

  it("picking the other side's audience swaps the two, replacing the address", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Compare, left: @nia.tests" }));
    const sheet = screen.getByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "@leo.makes" }));
    expect(router.replace).toHaveBeenCalledWith(compareHref({ a: LEO.id, b: MINE.id }));
  });

  it("the picker lists viewers in general and the invitation", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Compare, right: @leo.makes" }));
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("button", { name: "Viewers in general" })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: "New audience" }));
    expect(router.push).toHaveBeenCalledWith("/audience/new");
  });

  it("a failed read: the alert and Try again", () => {
    render(<CompareScreen state={{ kind: "failed" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load this page.");
  });
});
