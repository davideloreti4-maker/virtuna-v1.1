/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { FIRST_RUN_WORDS as W } from "@/lib/funnel-v3/first-run-words";

import { FirstTestCard, NicheCard, ProblemCard } from "../first-test-card";

afterEach(cleanup);
const noop = () => {};

describe("FirstTestCard", () => {
  it("pending: the goal, the subject, the line; the play mark until a cover is read", () => {
    const { container } = render(
      <FirstTestCard card={{ kind: "pending", head: "Your first Test · More views", title: "Your latest post", line: W.card.waits, cover: null, running: false, failed: false, picks: false }} upload={null} onOpen={noop} onRetry={noop} onPick={noop} />,
    );
    expect(screen.getByText("Your first Test · More views")).toBeTruthy();
    expect(screen.getByText("Runs when your audience is ready")).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByRole("button", { name: /Test a video you haven't posted/ })).toBeNull();
  });

  it("a video of theirs to add: Choose a video under the words, full width (beside them it wrapped every line on a 390 phone)", () => {
    const onPick = vi.fn();
    render(
      <FirstTestCard card={{ kind: "pending", head: "Your first Test · More views", title: "Your first video", line: W.card.addOne, cover: null, running: false, failed: false, picks: true }} upload={null} onOpen={noop} onRetry={noop} onPick={onPick} />,
    );
    const choose = screen.getByRole("button", { name: "Choose a video" });
    expect(choose.className).toContain("w-full");
    // Not in the words' row: after it.
    const words = screen.getByRole("status");
    expect(words.parentElement!.contains(choose)).toBe(false);
    expect(words.compareDocumentPosition(choose) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(choose);
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it("the upload row, when given: its title and line, a tap picks; busy while a video of theirs plays", () => {
    const onPick = vi.fn();
    const result = { kind: "result" as const, head: "Your first Test · More views", title: "Your latest post", headline: "A third leave by 0:03.", completion: 20, got: null, resultId: "r1" };
    const { rerender } = render(<FirstTestCard card={result} upload={{ line: W.upload.ready, busy: false }} onOpen={noop} onRetry={noop} onPick={onPick} />);
    const row = screen.getByRole("button", { name: /Test a video you haven't posted/ });
    expect(row.textContent).toContain(W.upload.ready);
    fireEvent.click(row);
    expect(onPick).toHaveBeenCalledTimes(1);
    rerender(<FirstTestCard card={result} upload={{ line: W.upload.playing, busy: true }} onOpen={noop} onRetry={noop} onPick={onPick} />);
    expect((screen.getByRole("button", { name: /Test a video you haven't posted/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("the result: the sentence, Attila said, It got, Open", () => {
    const onOpen = vi.fn();
    render(
      <FirstTestCard card={{ kind: "result", head: "Your first Test · More views", title: "Your latest post", headline: "A third leave by 0:03.", completion: 20, got: { number: "604", unit: "views so far" }, resultId: "r1" }} upload={null} onOpen={onOpen} onRetry={noop} onPick={noop} />,
    );
    expect(screen.getByText("A third leave by 0:03.")).toBeTruthy();
    expect(screen.getByText("Attila said")).toBeTruthy();
    expect(screen.getByText("20%")).toBeTruthy();
    expect(screen.getByText("watch to the end")).toBeTruthy();
    expect(screen.getByText("It got")).toBeTruthy();
    expect(screen.getByText("604")).toBeTruthy();
    expect(screen.getByText("views so far")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("no views: no It got tile", () => {
    render(<FirstTestCard card={{ kind: "result", head: "h", title: "Your first video", headline: null, completion: 40, got: null, resultId: "r1" }} upload={null} onOpen={noop} onRetry={noop} onPick={noop} />);
    expect(screen.queryByText("It got")).toBeNull();
  });

  it("failed: Try again; an upload card: Choose a video", () => {
    const onRetry = vi.fn();
    const onPick = vi.fn();
    const { rerender } = render(<FirstTestCard card={{ kind: "pending", head: "h", title: "t", line: W.card.failed, cover: null, running: false, failed: true, picks: false }} upload={null} onOpen={noop} onRetry={onRetry} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    rerender(<FirstTestCard card={{ kind: "pending", head: "h", title: "Your first video", line: W.card.addOne, cover: null, running: false, failed: false, picks: true }} upload={null} onOpen={noop} onRetry={onRetry} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose a video" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledTimes(1);
  });
});

describe("NicheCard", () => {
  it("Build my audience waits for a niche the app takes, and sends it cleaned", async () => {
    const onGive = vi.fn(async () => true);
    render(<NicheCard ready onGive={onGive} onAccount={noop} />);
    const build = screen.getByRole("button", { name: "Build my audience" }) as HTMLButtonElement;
    expect(build.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("What's your niche?"), { target: { value: "  busy   parents who meal-prep " } });
    expect(build.disabled).toBe(false);
    fireEvent.click(build);
    expect(onGive).toHaveBeenCalledWith("busy parents who meal-prep");
  });
  it("before the plan: the button stays dimmed", () => {
    render(<NicheCard ready={false} onGive={vi.fn()} onAccount={noop} />);
    fireEvent.change(screen.getByLabelText("What's your niche?"), { target: { value: "busy parents" } });
    expect((screen.getByRole("button", { name: "Build my audience" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("ProblemCard", () => {
  it("could not read: another @ or a niche; ours: Try again", () => {
    const calls: string[] = [];
    const { rerender } = render(<ProblemCard problem="thin" onOtherHandle={() => calls.push("handle")} onDescribe={() => calls.push("niche")} onRetry={() => calls.push("retry")} />);
    fireEvent.click(screen.getByRole("button", { name: "Use a different @" }));
    fireEvent.click(screen.getByRole("button", { name: "Describe your niche instead" }));
    rerender(<ProblemCard problem="failed" onOtherHandle={noop} onDescribe={noop} onRetry={() => calls.push("retry")} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(calls).toEqual(["handle", "niche", "retry"]);
  });

  it("an account that could not be read leads with another @; a niche that found too little leads with other words, then its account", () => {
    const { container, rerender } = render(<ProblemCard problem="failed" onOtherHandle={noop} onDescribe={noop} onRetry={noop} />);
    const primary = screen.getByRole("button", { name: "Try again" }).className;
    const names = () => Array.from(container.querySelectorAll("button")).map((b) => b.textContent);
    const lead = () => container.querySelector("button")!;

    rerender(<ProblemCard problem="thin" onOtherHandle={noop} onDescribe={noop} onRetry={noop} />);
    expect(names()).toEqual(["Use a different @", "Describe your niche instead"]);
    expect(lead().className).toBe(primary);

    const calls: string[] = [];
    rerender(<ProblemCard problem="thin" described onOtherHandle={() => calls.push("handle")} onDescribe={() => calls.push("niche")} onRetry={noop} />);
    // They never gave an @: not "a different" one, the niche card's own words (the same account step opens).
    expect(names()).toEqual(["Describe your niche instead", "Add your account instead"]);
    expect(lead().className).toBe(primary);
    fireEvent.click(lead());
    fireEvent.click(screen.getByRole("button", { name: "Add your account instead" }));
    expect(calls).toEqual(["niche", "handle"]);
  });
});
