/** @vitest-environment happy-dom */
/**
 * The overview (spec 2026-12-05-audience-overview, 3.2 and 3.3), on the real model from the made-up rows.
 * Stand-in: Next's router (Try again).
 */
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupsOf } from "@/lib/audience-next/audience-model";
import { overviewOf, standoutsOf } from "@/lib/audience-next/overview-model";
import * as A from "@/lib/audience-next/__tests__/audiences";
import { OverviewScreen } from "../overview-screen";

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/audience" }));

const MINE = A.own();
const LEO = A.other();
const EMPTY = A.described({ id: A.uuid(7), name: "Empty", signature: null, personas: [] });
const ACCOUNTS = [A.account()];
const show = (audiences: Parameters<typeof overviewOf>[0], defaultId: string | null = MINE.id) =>
  render(<OverviewScreen state={{ kind: "overview", overview: overviewOf(audiences, ACCOUNTS, defaultId) }} />);

beforeEach(() => router.refresh.mockClear());

describe("OverviewScreen", () => {
  it("the title, Compare, one link per audience to its page, the invitation last", () => {
    show([MINE, LEO]);
    expect(screen.getByRole("heading", { level: 1, name: "Audience" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Compare" })).toHaveAttribute("href", "/audience/compare");
    expect(screen.getByRole("link", { name: "@nia.tests" })).toHaveAttribute("href", `/audience/${MINE.id}`);
    expect(screen.getByRole("link", { name: "@leo.makes" })).toHaveAttribute("href", `/audience/${LEO.id}`);
    const items = screen.getAllByRole("listitem");
    expect(within(items.at(-1)!).getByRole("link")).toHaveAttribute("href", "/audience/new");
    expect(items.at(-1)).toHaveTextContent("New audience");
  });

  it("a card holds no button, and says what stands out or that it is close", () => {
    show([MINE]);
    const card = screen.getByRole("link", { name: "@nia.tests" });
    expect(within(card).queryByRole("button")).toBeNull();
    expect(card.textContent).toMatch(/More |Fewer |Close to general viewers/);
  });

  it("a card pins its standouts from the model: mine first, general viewers' percent second", () => {
    show([MINE]);
    const standouts = standoutsOf(groupsOf(MINE).groups.map(({ group, name, percent }) => ({ group, name, percent })));
    if (standouts.kind !== "gaps") throw new Error(`the made-up audience has no gap: ${standouts.kind}`);
    const text = screen.getByRole("link", { name: "@nia.tests" }).textContent!;
    expect(standouts.more ?? standouts.fewer).not.toBeNull();
    for (const [s, word] of [[standouts.more, "More"], [standouts.fewer, "Fewer"]] as const) {
      if (!s) continue;
      expect(s.mine).not.toBe(s.general);
      expect(text).toContain(`${word} ${s.name}`);
      expect(text).toContain(`${s.mine}% vs ${s.general}%`);
      expect(text).not.toContain(`${s.general}% vs ${s.mine}%`); // a view that swapped mine and general would show this
    }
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
