/** @vitest-environment happy-dom */
/**
 * The overview (spec 2026-12-05-audience-overview, 3.2 and 3.3), on the real model from the made-up rows.
 * Stand-in: Next's router (Try again).
 */
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DESK_PILL, DESK_PILL_QUIET, DESK_TITLE } from "@/components/shell/desk-list";
import { overviewOf } from "@/lib/audience-next/overview-model";
import * as A from "@/lib/audience-next/__tests__/audiences";
import { OverviewScreen } from "../overview-screen";

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/audience" }));

const MINE = A.own();
const LEO = A.other();
const EMPTY = A.described({ id: A.uuid(7), name: "Empty", signature: null, personas: [] });
const ACCOUNTS = [A.account()];
const show = (audiences: Parameters<typeof overviewOf>[0], defaultId: string | null = MINE.id) =>
  render(<OverviewScreen state={{ kind: "overview", overview: overviewOf(audiences, ACCOUNTS, defaultId, new Date("2026-11-25T12:00:00Z")) }} />);

beforeEach(() => router.refresh.mockClear());

describe("OverviewScreen", () => {
  it("the title, Compare, one link per audience to its page", () => {
    show([MINE, LEO]);
    expect(screen.getByRole("heading", { level: 1, name: "Audience" })).toBeInTheDocument();
    // Compare twice: the desk's in the title row, the phone's in the top bar (each hidden at the other width).
    const compares = screen.getAllByRole("link", { name: "Compare" });
    expect(compares).toHaveLength(2);
    for (const link of compares) expect(link).toHaveAttribute("href", "/audience/compare");
    expect(screen.getByRole("link", { name: "@nia.tests" })).toHaveAttribute("href", `/audience/${MINE.id}`);
    expect(screen.getByRole("link", { name: "@leo.makes" })).toHaveAttribute("href", `/audience/${LEO.id}`);
  });

  it("phone: the Claude top bar (menu, the place's name, Compare); the row's heading stays unseen, its actions a desk's", () => {
    show([MINE, LEO]);
    const bar = document.querySelector<HTMLElement>("[data-place-bar]")!;
    expect(bar).toHaveClass("md:hidden");
    expect(within(bar).getByRole("button", { name: "Open menu" })).toBeInTheDocument();
    expect(bar.textContent).toContain("Audience");
    expect(within(bar).getByRole("link", { name: "Compare" })).toHaveAttribute("href", "/audience/compare");
    // The bar's band lets taps through except on its controls: the link takes them itself.
    expect(within(bar).getByRole("link", { name: "Compare" })).toHaveClass("pointer-events-auto");
    const header = document.querySelector("header")!;
    expect(header).toHaveClass("max-md:sr-only");
    expect(within(header).getByRole("link", { name: "Compare" }).parentElement).toHaveClass("max-md:hidden");
    // No picture opener any more: the bar's menu button is the one opener.
    expect(document.querySelectorAll('[data-part="opener"]')).toHaveLength(1);
  });

  it("phone: no audience with groups, the bar has no Compare", () => {
    show([EMPTY], null);
    expect(within(document.querySelector<HTMLElement>("[data-place-bar]")!).queryByRole("link")).toBeNull();
  });

  it("a card says the read: name, age, platform line, the summary, the first interests", () => {
    const mine = A.own({}, { summary: "A made-up crowd that rewards a payoff.", interests: ["visual_effects", "ai_art", "magic", "travel"], scrapedAt: "2026-08-05T09:00:00Z" });
    show([mine], null);
    const card = document.querySelector<HTMLElement>(`[data-audience-card="${mine.id}"]`)!;
    expect(card.textContent).toContain("Read 3 months ago");
    expect(card.textContent).toContain("A made-up crowd that rewards a payoff.");
    expect(card.textContent).toContain("Visual effects · AI art · Magic");
    expect(card.textContent).not.toContain("Travel");
    expect(card.querySelector("svg circle")).toBeNull(); // no mini ring
  });

  it("no summary: the largest groups in words; no groups: No groups yet", () => {
    const leo = A.other({ id: A.uuid(2), name: "@leo.makes" }, { handle: "leo.makes" });
    const empty = A.described({ id: A.uuid(3), name: "Nobody yet" }, { personas: [] });
    show([leo, empty], null);
    expect(document.querySelector(`[data-audience-card="${leo.id}"]`)!.textContent).toMatch(/Mostly [a-z]/);
    expect(document.querySelector(`[data-audience-card="${empty.id}"]`)!.textContent).toContain("No groups yet");
  });

  it("two or more audiences: New audience in the header from md; on a phone, the last card of the grid instead", () => {
    const leo = A.other({ id: A.uuid(2), name: "@leo.makes" }, { handle: "leo.makes" });
    show([A.own(), leo], null);
    const header = document.querySelector("header")!;
    // The header's buttons never wrap; its New audience is a desk's only (on a phone it would push past 320).
    const headerNew = within(header).getByRole("link", { name: "New audience" });
    expect(headerNew.getAttribute("href")).toBe("/audience/new");
    expect(headerNew).toHaveClass("max-md:hidden", "whitespace-nowrap");
    expect(within(header).getByRole("link", { name: "Compare" })).toHaveClass("whitespace-nowrap");
    // On a phone: the New audience invitation closes the grid, drawn below md only.
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    const last = items.at(-1)!;
    expect(last).toHaveClass("md:hidden");
    expect(within(last).getByRole("link")).toHaveAttribute("href", "/audience/new");
    expect(last).toHaveTextContent("New audience");
    expect(last).toHaveTextContent("From an account or a description");
    expect(screen.queryByText("Compare with another creator")).toBeNull();
  });

  it("one audience: the Compare with another creator invitation stays, no header New audience", () => {
    show([A.own()], null);
    expect(screen.getByText("Compare with another creator")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New audience" })).toBeNull();
  });

  it("a card holds no button", () => {
    show([MINE]);
    const card = screen.getByRole("link", { name: "@nia.tests" });
    expect(within(card).queryByRole("button")).toBeNull();
  });

  it("the default's card says it is used for new chats; the others do not", () => {
    show([MINE, LEO], LEO.id);
    expect(screen.getByRole("link", { name: "@leo.makes" })).toHaveTextContent("Used for new chats");
    expect(screen.getByRole("link", { name: "@nia.tests" })).not.toHaveTextContent("Used for new chats");
  });

  it("one audience: the invitation asks for another creator, on the Another creator row", () => {
    show([MINE]);
    const invite = screen.getByRole("link", { name: /Compare with another creator/ });
    expect(invite).toHaveAttribute("href", "/audience/new?door=handle");
    expect(invite).toHaveTextContent("Any public TikTok account");
  });

  it("no audience with groups: no Compare; the card says No groups yet", () => {
    show([EMPTY], null);
    expect(screen.queryByRole("link", { name: "Compare" })).toBeNull();
    expect(screen.getByRole("link", { name: "Empty" })).toHaveTextContent("No groups yet");
  });

  it("a failed read: the alert and Try again", () => {
    render(<OverviewScreen state={{ kind: "failed" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load this page.");
    screen.getByRole("button", { name: "Try again" }).click();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("loading: the outline, busy, said once", () => {
    render(<OverviewScreen state={{ kind: "loading" }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading the overview");
  });
});

describe("OverviewScreen from md: Claude desktop's Projects (item 10)", () => {
  it("the title, and its actions on the title's line: Compare the grey pill, New audience the white one", () => {
    const leo = A.other({ id: A.uuid(2), name: "@leo.makes" }, { handle: "leo.makes" });
    show([A.own(), leo], null);
    const header = document.querySelector("header")!;
    expect(within(header).getByRole("heading", { level: 1, name: "Audience" })).toHaveClass(...DESK_TITLE.split(" "));
    // Its capitals at 63, the first card's top at 140 (the title's line ends at 89); the page's foot wins over DESK_HEAD's.
    expect(header).toHaveClass("md:pt-[57px]", "md:pb-[51px]");
    expect(header).not.toHaveClass("md:pb-[5px]");
    const compare = within(header).getByRole("link", { name: "Compare" });
    expect(compare).toHaveClass(...DESK_PILL_QUIET.split(" "));
    expect(compare).toHaveAttribute("href", "/audience/compare");
    const add = within(header).getByRole("link", { name: "New audience" });
    expect(add).toHaveClass(...DESK_PILL.split(" "), "max-md:hidden");
    expect(compare.parentElement).toHaveClass("md:ml-auto", "md:flex", "max-md:hidden");
    // The pills stay at y 58 to 86 (Claude's) while the title's line starts 1 lower: 1 above its centre.
    expect(compare.parentElement).toHaveClass("md:mb-0.5");
  });

  it("cards from md: 12 corners, no rim, a tint under the pointer; the phone's card as before", () => {
    show([MINE, LEO]);
    const cards = document.querySelectorAll("[data-audience-card]");
    expect(cards.length).toBe(2);
    for (const card of cards) {
      expect(card).toHaveClass("md:rounded-2xl", "md:shadow-none", "md:hover:shadow-none", "md:hover:bg-hover", "bg-surface");
      expect(card).toHaveClass("max-md:rounded-[var(--radius-phone-card)]", "rounded-3xl", "shadow-[var(--shadow-rest)]");
    }
  });

  it("the invitation follows the corners only", () => {
    show([A.own()], null);
    const invite = screen.getByRole("link", { name: /Compare with another creator/ });
    expect(invite).toHaveClass("md:rounded-2xl", "border-dashed");
    expect(invite).not.toHaveClass("md:shadow-none");
  });

  it("loading: the outline's cards take the same corners and no rim", () => {
    const { container } = render(<OverviewScreen state={{ kind: "loading" }} />);
    const outline = container.querySelectorAll("[aria-hidden] .grid > div");
    expect(outline.length).toBe(2);
    for (const box of outline) expect(box).toHaveClass("md:rounded-2xl", "md:shadow-none");
  });
});
