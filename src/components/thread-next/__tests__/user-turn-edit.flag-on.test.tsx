/** @vitest-environment happy-dom */
/** Edit in the bubble (spec 2026-12-07-chat-regenerate-edit §6.4). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { NextUserTurn } from "../user-turn";
import { ThreadTurn } from "@/components/thread/thread-turn";
import { TurnOpsContext, type TurnOps } from "@/lib/thread-next/turn-ops-context";

afterEach(cleanup);

const box = () => screen.getByRole("textbox", { name: "Edit your message" }) as HTMLTextAreaElement;

describe("the edit box", () => {
  it("no pencil without an edit to make", () => {
    render(<NextUserTurn text="best time to post?" />);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("Edit opens the box prefilled and focused; Esc puts the bubble back, sends nothing, and returns focus", async () => {
    const onEdit = vi.fn();
    render(<NextUserTurn text="best time to post?" onEdit={onEdit} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(box().value).toBe("best time to post?");
    expect(document.activeElement).toBe(box());
    // The caret at the end of the words.
    expect(box().selectionStart).toBe(box().value.length);
    expect(box().selectionEnd).toBe(box().value.length);
    expect(box().maxLength).toBe(2000);
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Edit your message" })).toBeNull();
    expect(screen.getByText("best time to post?")).toBeInTheDocument();
    expect(onEdit).not.toHaveBeenCalled();
    // The pencil is back a frame later, and takes the focus.
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit" }));
  });

  it("Enter sends the new words; Shift+Enter is a new line; Cancel sends nothing", () => {
    const onEdit = vi.fn();
    render(<NextUserTurn text="best time to post?" onEdit={onEdit} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(box(), { target: { value: "best time on weekends?" } });
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
    expect(onEdit).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onEdit).toHaveBeenCalledWith("best time on weekends?");
    expect(screen.queryByRole("textbox", { name: "Edit your message" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(box(), { target: { value: "something else" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("an empty box cannot send", () => {
    const onEdit = vi.fn();
    render(<NextUserTurn text="best time to post?" onEdit={onEdit} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(box(), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("a key that belongs to an input method neither closes the box nor sends", () => {
    const onEdit = vi.fn();
    render(<NextUserTurn text="best time to post?" onEdit={onEdit} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(box(), { target: { value: "いつ投稿" } });
    // Esc dismissing a candidate list, and Safari's composition-ending Enter (not composing, key 229).
    fireEvent.keyDown(box(), { key: "Escape", keyCode: 229 });
    fireEvent.keyDown(box(), { key: "Enter", keyCode: 229 });
    fireEvent.keyDown(box(), { key: "Escape", isComposing: true });
    fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
    expect(box().value).toBe("いつ投稿");
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("the pencil takes no room: it sits in an out-of-flow wrapper, and the turn's flow is the same with or without it", () => {
    const inFlowAfterBubble = () => {
      const after: Element[] = [];
      for (let el = screen.getByText("best time to post?").nextElementSibling; el; el = el.nextElementSibling) {
        if (!el.classList.contains("absolute")) after.push(el);
      }
      return after.map((el) => el.outerHTML);
    };
    const { rerender } = render(<NextUserTurn text="best time to post?" />);
    const without = inFlowAfterBubble();
    rerender(<NextUserTurn text="best time to post?" onEdit={vi.fn()} />);
    const pencil = screen.getByRole("button", { name: "Edit" });
    expect(pencil.parentElement).toHaveClass("absolute");
    // At rest the wrapper lets a press through to what lies under it; the button takes its own.
    expect(pencil.parentElement).toHaveClass("pointer-events-none");
    expect(pencil).toHaveClass("pointer-events-auto");
    // Placed against the turn, which is its containing block.
    expect(pencil.parentElement!.parentElement).toHaveClass("relative");
    expect(inFlowAfterBubble()).toEqual(without);
  });

  it("a turn that loses its edit while the box is open shows its bubble when the edit comes back", () => {
    const onEdit = vi.fn();
    const { rerender } = render(<NextUserTurn text="best time to post?" onEdit={onEdit} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(box(), { target: { value: "a stale draft" } });
    rerender(<NextUserTurn text="best time to post?" />);
    expect(screen.queryByRole("textbox", { name: "Edit your message" })).toBeNull();
    rerender(<NextUserTurn text="best time to post?" onEdit={onEdit} />);
    expect(screen.queryByRole("textbox", { name: "Edit your message" })).toBeNull();
    expect(screen.getByText("best time to post?")).toBeInTheDocument();
    // Opened again, it holds the question, not the stale draft.
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(box().value).toBe("best time to post?");
  });
});

describe("Edit on the thread's last turn", () => {
  const ops = (): TurnOps => ({ tryAgain: vi.fn(), edit: vi.fn(), choose: vi.fn(), busy: false });
  const draw = (o: TurnOps, offerOps: boolean) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TurnOpsContext.Provider value={o}>
          <ThreadTurn
            userTurn="hooks for meal prep"
            userMessageId="q1"
            blocks={[{ type: "run-header", props: { skill: "hooks" } }, { type: "markdown", props: { text: "Five hooks." } }]}
            offerOps={offerOps}
            showFollowups={false}
          />
        </TurnOpsContext.Provider>
      </QueryClientProvider>,
    );

  it("new words are an Edit: no pin, one version more", () => {
    const o = ops();
    draw(o, true);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(box(), { target: { value: "hooks for night shifts" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(o.edit).toHaveBeenCalledWith({ userMessageId: "q1", text: "hooks for night shifts", versionCount: 2 });
  });

  it("unchanged words send as Try again, its skill pinned", () => {
    const o = ops();
    draw(o, true);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(o.tryAgain).toHaveBeenCalledWith(expect.objectContaining({ userMessageId: "q1", ask: "hooks for meal prep", skill: "hooks" }));
    expect(o.edit).not.toHaveBeenCalled();
  });

  it("no pencil on an earlier turn", () => {
    draw(ops(), false);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });
});
