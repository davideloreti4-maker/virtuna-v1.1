/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
// The provider's edge: its value, as `useFirstRun` hands it to the parts (the provider has its own tests).
const h = vi.hoisted(() => ({ run: null as unknown }));
vi.mock("../first-run-provider", () => ({ useFirstRun: () => h.run }));

import { settleClock } from "@/components/thread-next/answer-sheet";
import { NO_LOCAL } from "@/lib/funnel-v3/first-run-state";
import type { FirstRunBuild, FirstRunData, FirstRunTest } from "@/lib/funnel-v3/first-run-types";
import { FIRST_RUN_WORDS as W } from "@/lib/funnel-v3/first-run-words";
import { V3_WORDS } from "@/lib/funnel-v3/words";

import { AccountScreen } from "@/components/funnel-v3/account-screen";

import { BuildSheet } from "../build-sheet";
import { FirstRunCard } from "../first-run-card";
import { FirstRunFace, FirstRunStatus } from "../first-run-head";
import type { FirstRun } from "../first-run-provider";

let tick = 0;
beforeEach(() => {
  settleClock.now = () => (tick += 1000);
});
afterEach(cleanup);

const TEST: FirstRunTest = { status: "waiting", subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null };
const BUILD: FirstRunBuild = {
  id: "b1", kind: "account", status: "running", step: 0, videosRead: 0, avatarUrl: null, displayName: null, coverUrl: null,
  audienceId: "a1", handle: "sierra", retrying: false,
};
const fr = (over: Partial<FirstRunData> = {}, build: Partial<FirstRunBuild> | null = {}, test: Partial<FirstRunTest> = {}): FirstRunData => ({
  plan: true, goal: "grow", platform: "tiktok", handle: "sierra", noAccount: false,
  build: build === null ? null : { ...BUILD, ...build }, test: { ...TEST, ...test },
  email: { address: "a@b.co", confirmed: false, pending: true }, ...over,
});

function use(read: FirstRunData | null, over: Partial<FirstRun> = {}): FirstRun {
  const run: FirstRun = {
    read, userId: "u1", confirm: null, local: NO_LOCAL, sheetOpen: false,
    openSheet: vi.fn(), closeSheet: vi.fn(), refresh: vi.fn(),
    giveNiche: vi.fn(async () => true), addAccount: vi.fn(async () => true), retryBuild: vi.fn(async () => {}),
    retryTest: vi.fn(), pickVideo: vi.fn(async () => {}), openResult: vi.fn(),
    ...over,
  };
  h.run = run;
  return run;
}

describe("the face and the status line", () => {
  it("the ring lit by the steps done; both open the build sheet; nothing without a read", () => {
    const run = use(fr({}, { step: 1, videosRead: 12 }));
    const { container, rerender } = render(<><FirstRunFace fallback={null} /><FirstRunStatus /></>);
    expect(container.querySelector("[data-first-run-face]")?.getAttribute("data-first-run-face")).toBe("3");
    const ops = [...container.querySelectorAll("[data-arc]")].map((p) => (p as SVGPathElement).style.opacity);
    expect(ops).toEqual(["1", "1", "1", "0.13", "0.13", "0.13", "0.13", "0.13", "0.13", "0.13"]);
    const both = screen.getAllByRole("button", { name: "Building your audience · 12 videos read" });
    expect(both).toHaveLength(2);
    both.forEach((b) => fireEvent.click(b));
    expect(run.openSheet).toHaveBeenCalledTimes(2);
    use(null);
    rerender(<><FirstRunFace fallback={null} /><FirstRunStatus /></>);
    expect(container.innerHTML).toBe("");
  });

  it("ready: every arc lit, the full circle in, the status in ink with its dot", () => {
    use(fr({}, { status: "done", step: 3 }));
    const { container } = render(<><FirstRunFace fallback={null} /><FirstRunStatus /></>);
    expect(container.querySelector("[data-first-run-face]")?.getAttribute("data-first-run-face")).toBe("10");
    expect((container.querySelector("circle")!.parentElement as unknown as SVGElement).style.opacity).toBe("1");
    expect(container.querySelector("[data-first-run-status]")?.getAttribute("data-first-run-status")).toBe("done");
    expect(screen.getAllByText(W.status.ready).length).toBeGreaterThan(0);
  });
});

describe("FirstRunCard", () => {
  it("no account: the niche card; the account step inline and back; an @ given goes to the provider", async () => {
    const run = use(fr({ noAccount: true, handle: null, platform: null }, null));
    render(<FirstRunCard />);
    expect(screen.getByLabelText(W.niche.title)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: W.niche.account }));
    // Part 1's step, compact: the card's label names it; no second h1 on Home.
    expect(screen.getByRole("region", { name: V3_WORDS.account.title })).toBeTruthy();
    expect(document.querySelectorAll("h1, h2")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: V3_WORDS.account.noAccount }));
    expect(screen.getByLabelText(W.niche.title)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: W.niche.account }));
    fireEvent.change(screen.getByLabelText(V3_WORDS.account.fieldLabel), { target: { value: "sierra.cooks" } });
    fireEvent.click(screen.getByRole("button", { name: V3_WORDS.account.continue }));
    expect(run.addAccount).toHaveBeenCalledWith({ handle: "sierra.cooks", platform: "tiktok" });
    // Sent: the card again (still no account in this read: the niche card).
    expect(await screen.findByLabelText(W.niche.title)).toBeTruthy();
  });

  it("thin: Use a different @ opens the account step; failed: Try again builds again", () => {
    use(fr({}, { status: "thin" }));
    render(<FirstRunCard />);
    fireEvent.click(screen.getByRole("button", { name: W.problem.otherHandle }));
    expect(screen.getByRole("region", { name: V3_WORDS.account.title })).toBeTruthy();
    cleanup();
    const run = use(fr({}, { status: "failed" }));
    render(<FirstRunCard />);
    fireEvent.click(screen.getByRole("button", { name: W.problem.tryAgain }));
    expect(run.retryBuild).toHaveBeenCalledTimes(1);
  });

  it("a thin niche (no account): the card leads with other words, and it opens the niche card", () => {
    use(fr({ noAccount: true, handle: null, platform: null }, { kind: "described", handle: null, status: "thin" }));
    const { container } = render(<FirstRunCard />);
    const buttons = container.querySelectorAll("[data-first-run-problem] button");
    expect(Array.from(buttons).map((b) => b.textContent)).toEqual([W.problem.describe, W.problem.otherHandle]);
    fireEvent.click(buttons[0]!);
    expect(screen.getByLabelText(W.niche.title)).toBeTruthy();
  });

  it("building: the first Test waits; the upload row opens the picker and a chosen video goes to the provider", () => {
    const run = use(fr({}, { step: 1 }));
    const { container } = render(<FirstRunCard />);
    expect(screen.getByText(W.card.waits)).toBeTruthy();
    expect(screen.getByText(W.upload.afterLatest)).toBeTruthy();
    const picker = container.querySelector<HTMLInputElement>("[data-first-run-picker]")!;
    const opened = vi.fn();
    picker.addEventListener("click", opened);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(W.upload.title) }));
    expect(opened).toHaveBeenCalledTimes(1);
    const file = new File(["v"], "clip.mp4", { type: "video/mp4" });
    fireEvent.change(picker, { target: { files: [file] } });
    expect(run.pickVideo).toHaveBeenCalledWith(file);
  });

  it("the result: Open opens it; its tiles give way on a short phone (a query on the first-run page)", () => {
    const run = use(fr({}, { status: "done", step: 3 }, { status: "done", subject: "latest", resultId: "r1", headline: "A third leave by 0:03.", completion: 30, views: 604 }));
    const { container } = render(<FirstRunCard />);
    expect(screen.getByText("A third leave by 0:03.")).toBeTruthy();
    expect(container.querySelector("dl")!.className).toContain("[@container_first-run-page_(max-height:644.98px)]:hidden");
    fireEvent.click(screen.getByRole("button", { name: W.card.open }));
    expect(run.openResult).toHaveBeenCalledTimes(1);
  });
});

describe("AccountScreen, part 1's step", () => {
  it("as on /start by default: its h1 and line, filling the screen; compact for a card: neither", () => {
    const { container, rerender } = render(<AccountScreen onDone={vi.fn()} onNoAccount={vi.fn()} />);
    expect(screen.getByRole("heading", { level: 1, name: V3_WORDS.account.title })).toBeTruthy();
    expect(screen.getByText(V3_WORDS.account.line)).toBeTruthy();
    expect(container.querySelector("form")!.className).toContain("flex-1");
    rerender(<AccountScreen compact onDone={vi.fn()} onNoAccount={vi.fn()} />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByText(V3_WORDS.account.line)).toBeNull();
    expect(container.querySelector("form")!.className).not.toContain("flex-1");
    expect(screen.getByRole("button", { name: V3_WORDS.account.continue })).toBeTruthy();
  });
});

describe("BuildSheet", () => {
  it("closed: no sheet; a thin build: the status line as the title and Done only, which closes", () => {
    use(fr({}, { status: "thin" }));
    const { rerender } = render(<BuildSheet />);
    expect(screen.queryByRole("heading")).toBeNull();
    const run = use(fr({}, { status: "thin" }), { sheetOpen: true });
    rerender(<BuildSheet />);
    expect(screen.getByRole("heading", { name: W.status.thin("sierra") })).toBeTruthy();
    expect(document.querySelector("[data-building-ring]")).toBeNull();
    expect(document.querySelector("[data-evidence]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: W.sheet.done }));
    expect(run.closeSheet).toHaveBeenCalledTimes(1);
  });

  it("ready, the result in: the 1,000 in the ring; See your first result opens it", () => {
    const run = use(fr({}, { status: "done", step: 3, videosRead: 12 }, { status: "done", resultId: "r1" }), { sheetOpen: true });
    render(<BuildSheet />);
    expect(screen.getByRole("heading", { name: W.sheet.ready })).toBeTruthy();
    expect(document.querySelector("[data-building-ring]")?.getAttribute("data-lit")).toBe("10");
    expect(screen.getByText(W.sheet.viewers)).toBeTruthy();
    expect(screen.getByText("12 read")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: W.sheet.seeResult }));
    expect(run.openResult).toHaveBeenCalledTimes(1);
  });
});
