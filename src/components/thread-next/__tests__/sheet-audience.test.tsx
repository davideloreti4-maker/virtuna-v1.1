/** @vitest-environment happy-dom */
/**
 * SheetAudience — the test's result in the detail sheet (spec 2026-12-07 §2.2; since the 2026-12-10 redesign
 * no label, no hairline, drawn only once there is something to show, and its Test is the sheet's secondary
 * action, `sheet-body.test.tsx`), rendered for real: the model is the result page's own (`textResultOf` on a
 * fixture population), the rings are `AudienceRing`. The one stand-in is matchMedia (reduced motion or not).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { textResultOf } from "@/lib/result/text-result";
import { AnswerSheet } from "../answer-sheet";
import { SheetAudience } from "../sheet-audience";
import { HOOK_1_POPULATION, population, segmentsPopulation } from "./fixtures/answers";

function reducedMotion(reduce: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: reduce && /prefers-reduced-motion/.test(query),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const MODEL = textResultOf(HOOK_1_POPULATION)!;
const block = () => screen.getByRole("region", { name: "Your audience" });
const part = (name: string) => block().querySelector<HTMLElement>(`[data-part="${name}"]`);

describe("SheetAudience — not tested", () => {
  // Owner 2026-12-10 (PR A rule 5): the result block shows only when running, tested or failed; the "Test on
  // your audience" bar it held is the sheet's secondary "Test" now.
  it("draws nothing: no label, no button, no ring; only its live region, in a box that takes no place", () => {
    const { container } = render(<SheetAudience state={{ kind: "empty" }} failed={false} result={null} href={null} />);
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/Your audience/)).toBeNull();
    const box = container.querySelector<HTMLElement>('[data-sheet="audience"]')!;
    expect(box).toHaveClass("contents");
    expect(box).not.toHaveAttribute("tabindex");
    expect(box.textContent).toBe("");
    expect(box.querySelector('[data-part="audience-news"]')).toHaveAttribute("aria-live", "polite");
  });

  it("after a failure: 'Couldn't test', with the id the sheet's Test is described by; no button of its own", () => {
    render(<SheetAudience state={{ kind: "empty" }} failed result={null} href={null} failedId="test-failed" />);
    const failed = within(block()).getByText("Couldn't test");
    expect(failed).toHaveAttribute("id", "test-failed");
    expect(within(block()).queryByRole("button")).toBeNull();
  });

  it("drawn, it carries no label and no hairline: the sheet's blocks are set apart by space alone", () => {
    render(<SheetAudience state={{ kind: "running" }} failed={false} result={null} href={null} />);
    expect(block().querySelector("h3, h2")).toBeNull();
    expect(block().className).not.toMatch(/border/);
  });
});

describe("SheetAudience — running", () => {
  /** The wedges drawn solid now. A solid dot means "would stop" in the done ring, so before a result at most ONE may be. */
  const full = () =>
    [...block().querySelectorAll<SVGGElement>('[data-audience="running-ring"] [data-wedge]')].filter((w) => w.dataset.look === "full").map((w) => w.dataset.wedge);

  it("the ring (ten equal wedges, the done ring's size) and one line 'Testing'; no control, no link", () => {
    reducedMotion(false);
    render(<SheetAudience state={{ kind: "running" }} failed={false} result={null} href="/simulation/hook/t/k" />);
    expect(block().querySelectorAll('[data-audience="running-ring"] [data-wedge]')).toHaveLength(10);
    expect(block().querySelector('[data-audience="running-ring"] svg[data-ring]')).toHaveAttribute("width", "140");
    expect(part("audience-status")).toHaveAttribute("role", "status");
    expect(part("audience-status")).toHaveTextContent(/^Testing$/);
    expect(within(block()).queryByRole("button")).toBeNull();
    expect(within(block()).queryByRole("link")).toBeNull();
  });

  it("while it runs, exactly one wedge is full at any moment, and the light moves on without building up", () => {
    vi.useFakeTimers();
    reducedMotion(false);
    render(<SheetAudience state={{ kind: "running" }} failed={false} result={null} href={null} />);
    const seen = new Set<string>();
    for (let tick = 0; tick < 12; tick++) {
      const now = full();
      expect(now).toHaveLength(1);
      seen.add(now[0]!);
      act(() => {
        vi.advanceTimersByTime(260);
      });
    }
    // It went round: every wedge took its turn, one at a time.
    expect(seen.size).toBe(10);
  });

  it("with reduced motion: no wedge full, ever; every wedge pale", () => {
    vi.useFakeTimers();
    reducedMotion(true);
    render(<SheetAudience state={{ kind: "running" }} failed={false} result={null} href={null} />);
    expect(full()).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(full()).toEqual([]);
    const looks = [...block().querySelectorAll<SVGGElement>('[data-audience="running-ring"] [data-wedge]')].map((w) => w.dataset.look);
    expect(new Set(looks)).toEqual(new Set(["pale"]));
  });

  it("the loading work's step words, when handed over, in place of 'Testing' (the handoff seam)", () => {
    render(<SheetAudience state={{ kind: "running" }} failed={false} result={null} href={null} statusWords="Your viewers are watching" />);
    expect(part("audience-status")).toHaveTextContent(/^Your viewers are watching$/);
  });

  it("waiting its turn: 'Waiting' (step words ignored), and no wedge full while it waits", () => {
    vi.useFakeTimers();
    reducedMotion(false);
    render(<SheetAudience state={{ kind: "waiting" }} failed={false} result={null} href={null} statusWords="ignored while waiting" />);
    expect(part("audience-status")).toHaveTextContent(/^Waiting$/);
    expect(full()).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(full()).toEqual([]);
  });
});

describe("SheetAudience — done", () => {
  it("the number, the ring lit by group, the two that stop most and the one that stops least, Full breakdown", () => {
    render(<SheetAudience state={{ kind: "done", value: MODEL.value }} failed={false} result={MODEL} href="/simulation/hook/t/k" />);
    expect(part("audience-number")).toHaveTextContent(/^30% would stop to watch$/);
    const wedges = [...block().querySelectorAll<SVGGElement>('[data-audience="result-ring"] [data-wedge]')];
    expect(wedges).toHaveLength(10);
    expect(wedges.find((w) => w.dataset.wedge === "saver")!.dataset.look).toBe("full");
    expect(wedges.find((w) => w.dataset.wedge === "loyalist")!.dataset.look).toBe("part");
    expect(block().querySelector('[data-look="coral"], [data-look="named"], [data-look="left"]')).toBeNull();
    expect(within(block()).getByText("Stop most")).toBeInTheDocument();
    expect(within(block()).getByText("Stop least")).toBeInTheDocument();
    expect([...block().querySelectorAll('[data-part="extreme"]')].map((e) => e.textContent)).toEqual([
      "Savers100%",
      "Silent viewers52%",
      "Loyal followers1%",
    ]);
    expect(within(block()).getByRole("link", { name: "Full breakdown" })).toHaveAttribute("href", "/simulation/hook/t/k");
    expect(within(block()).queryByRole("button")).toBeNull();
  });

  it("the one that stops least shows the same percent as one that stops most: 'Stop most' alone, no number twice", () => {
    // Silent viewers 20.4 and Sharers 19.6 both print 20%: the second "Stop most" and the "Stop least" would read alike.
    const tied = textResultOf(segmentsPopulation([["saver", 0.4, 50], ["lurker", 0.3, 20.4], ["sharer", 0.3, 19.6]]))!;
    render(<SheetAudience state={{ kind: "done", value: tied.value }} failed={false} result={tied} href={null} />);
    expect(within(block()).getByText("Stop most")).toBeInTheDocument();
    expect(within(block()).queryByText("Stop least")).toBeNull();
    expect([...block().querySelectorAll('[data-part="extreme"]')].map((e) => e.textContent)).toEqual(["Savers50%", "Silent viewers20%"]);
  });

  // Final review V7: in the desk's centred dialog (560 wide) the list ran ~350 wide, a group's percent far from
  // its name. Capped: on a phone (~190 beside the ring at 390) the cap never binds.
  it("the extremes list is capped at 280 wide, so a percent stays near its group's name on a desk", () => {
    render(<SheetAudience state={{ kind: "done", value: MODEL.value }} failed={false} result={MODEL} href={null} />);
    expect(part("extremes")).toHaveClass("min-w-0", "flex-1", "max-w-[280px]");
  });

  it("its page not known yet: no link (never a dead one)", () => {
    render(<SheetAudience state={{ kind: "done", value: MODEL.value }} failed={false} result={MODEL} href={null} />);
    expect(within(block()).queryByRole("link")).toBeNull();
  });

  it("a number with no known group: the number alone", () => {
    const bare = textResultOf(population(25.8))!;
    render(<SheetAudience state={{ kind: "done", value: bare.value }} failed={false} result={bare} href={null} />);
    expect(part("audience-number")).toHaveTextContent(/^26% would stop to watch$/);
    expect(block().querySelector("[data-ring]")).toBeNull();
    expect(part("extremes")).toBeNull();
  });
});

// Controller amendment E (Task 7a review of Task 6): the sheet is a modal, so the card's live region outside
// it may not be heard. (The focus that follows the sheet's Test is `sheet-body.test.tsx`'s.)
describe("SheetAudience — focus and what it says", () => {
  const news = () => document.querySelector<HTMLElement>('[data-part="audience-news"]')!;
  /** The block's live parts that say the number. */
  const sayingTheNumber = () => [...block().querySelectorAll('[aria-live], [role="status"]')].filter((n) => /would stop/.test(n.textContent ?? ""));

  it("drawn, the block is a place focus can be handed to (the sheet's Test leaving), with no ring", () => {
    let held: HTMLElement | null = null;
    render(
      <SheetAudience
        state={{ kind: "running" }}
        failed={false}
        result={null}
        href={null}
        blockRef={(el) => {
          held = el;
        }}
      />,
    );
    expect(held).toBe(block());
    expect(block()).toHaveAttribute("tabindex", "-1");
    expect(block().style.outline).toMatch(/^none/);
  });

  it("one polite, atomic, unseen live region in every state; silent on its first render, a result already there or not", () => {
    for (const ui of [
      <SheetAudience key="n" state={{ kind: "empty" }} failed={false} result={null} href={null} />,
      <SheetAudience key="e" state={{ kind: "empty" }} failed result={null} href={null} />,
      <SheetAudience key="r" state={{ kind: "running" }} failed={false} result={null} href={null} />,
      <SheetAudience key="d" state={{ kind: "done", value: MODEL.value }} failed={false} result={MODEL} href="/x" />,
    ]) {
      const { unmount } = render(ui);
      expect(news()).toHaveAttribute("aria-live", "polite");
      expect(news()).toHaveAttribute("aria-atomic", "true");
      expect(news()).toHaveClass("sr-only");
      expect(news()).toHaveTextContent(/^$/);
      unmount();
    }
  });

  it("the result lands: the same region, from before the test to its number, says the number once in the block", () => {
    const { rerender } = render(<SheetAudience state={{ kind: "empty" }} failed={false} result={null} href={null} />);
    const region = news();
    rerender(<SheetAudience state={{ kind: "running" }} failed={false} result={null} href={null} />);
    expect(news()).toBe(region);
    expect(region).toHaveTextContent(/^$/);
    rerender(<SheetAudience state={{ kind: "done", value: MODEL.value }} failed={false} result={MODEL} href="/x" />);
    expect(news()).toBe(region);
    expect(region).toHaveTextContent(/^30% would stop to watch$/);
    expect(sayingTheNumber()).toEqual([region]);
  });

  it("the test fails: 'Couldn't test'; asked again, the region clears, so a second failure is said again", () => {
    const { rerender } = render(<SheetAudience state={{ kind: "running" }} failed={false} result={null} href={null} />);
    rerender(<SheetAudience state={{ kind: "empty" }} failed result={null} href={null} />);
    expect(news()).toHaveTextContent(/^Couldn't test$/);
    rerender(<SheetAudience state={{ kind: "waiting" }} failed={false} result={null} href={null} />);
    expect(news()).toHaveTextContent(/^$/);
    // Waiting to running is the queue moving on: nothing to say.
    rerender(<SheetAudience state={{ kind: "running" }} failed={false} result={null} href={null} />);
    expect(news()).toHaveTextContent(/^$/);
    rerender(<SheetAudience state={{ kind: "empty" }} failed result={null} href={null} />);
    expect(news()).toHaveTextContent(/^Couldn't test$/);
  });
});

// Controller amendment E (3): the running ring reads reduced motion on its first render. That is safe only
// because the sheet's content is never drawn on the server: Radix's portal renders nothing until it has
// mounted, so the block's first render is always on the client. This pins it.
it("is never drawn on the server inside the sheet (its first render is always on the client)", () => {
  const html = renderToString(
    <AnswerSheet open onOpenChange={() => {}} title="A hook">
      <SheetAudience state={{ kind: "running" }} failed={false} result={null} href={null} />
    </AnswerSheet>,
  );
  expect(html).not.toContain("running-ring");
  expect(html).not.toContain("Your audience");
});

// One block per render, as a sheet holds one: three regions of one name side by side would trip axe's
// landmark-unique, a page the sheet never draws.
it.each([
  ["not tested", <SheetAudience key="empty" state={{ kind: "empty" }} failed={false} result={null} href={null} />],
  ["failed", <SheetAudience key="failed" state={{ kind: "empty" }} failed result={null} href={null} />],
  ["running", <SheetAudience key="running" state={{ kind: "running" }} failed={false} result={null} href={null} />],
  ["done", <SheetAudience key="done" state={{ kind: "done", value: MODEL.value }} failed={false} result={MODEL} href="/x" />],
])("has no axe violations: %s", async (_, ui) => {
  const { container } = render(ui);
  // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
  expect(await axe(container)).toHaveNoViolations();
});
