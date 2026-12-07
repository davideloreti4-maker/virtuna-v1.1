/** @vitest-environment happy-dom */
/**
 * Compare (spec 2026-12-05-audience-overview, 3.4) on the real model from the made-up rows. Stand-ins:
 * Next's router, the pushed title, and the width (a phone: the pickers open sheets).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GENERAL_SIDE, compareHref, compareOf, sidesOf } from "@/lib/audience-next/compare-model";
import * as A from "@/lib/audience-next/__tests__/audiences";
import { AUDIENCE_STRINGS, biggestGap, groupsClose, interestLine } from "@/lib/audience-next/audience-words";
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

  it("the headline names how close the groups are when no gap reaches the minimum", () => {
    const close = A.other({ id: A.uuid(7), name: "@close.by" }, { personas: A.readPersonas([0.15, 0.11, 0.105, 0.1, 0.1, 0.095, 0.09, 0.09, 0.09, 0.07]) });
    const sides = sidesOf([MINE, close], [A.account()], MINE.id);
    render(<CompareScreen state={{ kind: "compare", sides, pair: { a: MINE.id, b: close.id }, invite: "new" }} />);
    // 13 vs 15 and 9 vs 7: the largest gap is 2 points.
    expect(screen.getByText("Their groups are within 2 points")).toBeInTheDocument();
  });

  it("the reads come first: In a sentence, What works with them, What falls flat, each side's text or a dash", () => {
    show(MINE.id, GENERAL_SIDE);
    const rows = Array.from(document.querySelectorAll("[data-read-row]")).map((r) => r.getAttribute("data-read-row"));
    expect(rows).toContain("sentence");
    expect(rows.filter((r) => r !== "interests")).toEqual(["sentence", "works", "flat"]);
    const works = document.querySelector('[data-read-row="works"]')!;
    expect(works.textContent).toContain("A strong opening, a clear payoff");
    // The side with no text: a dash to the eye, a word to a screen reader.
    const dash = within(works as HTMLElement).getByText(AUDIENCE_STRINGS.noText);
    expect(dash).toHaveAttribute("aria-hidden", "true");
    const spoken = within(works as HTMLElement).getByText(AUDIENCE_STRINGS.noTextSpoken);
    expect(spoken).toHaveClass("sr-only");
    expect(spoken.parentElement).toBe(dash.parentElement);
  });

  it("the interests row: Both, then Only each side, from the two reads", () => {
    const x = A.own({}, { interests: ["magic", "ai_art"] });
    const y = A.other({}, { interests: ["magic", "travel"] });
    const sides = sidesOf([x, y], [A.account()], x.id);
    render(<CompareScreen state={{ kind: "compare", sides, pair: { a: x.id, b: y.id }, invite: "new" }} />);
    const row = document.querySelector('[data-read-row="interests"]')!;
    const lines = Array.from(row.querySelectorAll("p")).map((p) => p.textContent);
    expect(lines).toEqual([interestLine("Both", ["Magic"]), interestLine("Only @nia.tests", ["AI art"]), interestLine("Only @leo.makes", ["Travel"])]);
    expect(lines).toEqual(["Both: Magic", "Only @nia.tests: AI art", "Only @leo.makes: Travel"]);
    // The head in bold, its colon with it.
    expect(Array.from(row.querySelectorAll("p > span")).map((b) => b.textContent)).toEqual(["Both:", "Only @nia.tests:", "Only @leo.makes:"]);
  });

  it("the pickers sit centred around vs", () => {
    show();
    expect(screen.getByText("vs").parentElement).toHaveClass("justify-center");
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
