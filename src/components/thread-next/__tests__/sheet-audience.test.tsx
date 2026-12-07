/** @vitest-environment happy-dom */
/**
 * SheetAudience — "Your audience" in the detail sheet (spec 2026-12-07 §2.2), rendered for real: the model
 * is the result page's own (`textResultOf` on a fixture population), the rings are `AudienceRing`. The one
 * stand-in is matchMedia (reduced motion or not).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { textResultOf } from "@/lib/result/text-result";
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
  it("one full-width secondary button 'Test on your audience', no cost shown; it fires the test", () => {
    const onTest = vi.fn();
    render(<SheetAudience state={{ kind: "empty" }} failed={false} result={null} href={null} onTest={onTest} />);
    const button = within(block()).getByRole("button", { name: "Test on your audience" });
    expect(button).toHaveClass("w-full");
    expect(button).not.toHaveTextContent(/credit/i);
    expect(block().querySelector("[data-ring]")).toBeNull();
    fireEvent.click(button);
    expect(onTest).toHaveBeenCalledTimes(1);
  });

  it("after a failure: 'Couldn't test' above it, read as its description; still enabled", () => {
    render(<SheetAudience state={{ kind: "empty" }} failed result={null} href={null} onTest={() => {}} />);
    const button = within(block()).getByRole("button", { name: "Test on your audience" });
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleDescription("Couldn't test");
  });

  it("no queue: drawn disabled", () => {
    render(<SheetAudience state={{ kind: "empty" }} failed={false} result={null} href={null} />);
    expect(within(block()).getByRole("button", { name: "Test on your audience" })).toBeDisabled();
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

// One block per render, as a sheet holds one: three regions of one name side by side would trip axe's
// landmark-unique, a page the sheet never draws.
it.each([
  ["not tested", <SheetAudience key="empty" state={{ kind: "empty" }} failed result={null} href={null} onTest={() => {}} />],
  ["running", <SheetAudience key="running" state={{ kind: "running" }} failed={false} result={null} href={null} />],
  ["done", <SheetAudience key="done" state={{ kind: "done", value: MODEL.value }} failed={false} result={MODEL} href="/x" />],
])("has no axe violations: %s", async (_, ui) => {
  const { container } = render(ui);
  // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
  expect(await axe(container)).toHaveNoViolations();
});
