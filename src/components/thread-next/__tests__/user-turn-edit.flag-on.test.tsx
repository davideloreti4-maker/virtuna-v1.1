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
