/** @vitest-environment happy-dom */

/**
 * AskPanel — the ask-back panel (Part 2), rendered for real inside the two contexts a thread gives it: the
 * thread's answers (`AskAnswersContext`, which panel is open, which are answered) and the composer's send
 * (`FollowupContext`). The send is the I/O boundary: a spy stands in for the composer's `sendChatFollowup`.
 * Fixture text is invented.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { FollowupContext, type FollowupHandler } from "@/lib/followup-context";
import { AskAnswersContext, type AskAnswers } from "@/lib/thread-next/ask-answers";
import type { AskUserBlock } from "@/lib/tools/blocks";
import { AskPanel } from "../ask-panel";
import { MessageBlocks } from "@/components/thread/message-blocks";

afterEach(cleanup);

const ASK_ID = "44444444-4444-4444-8444-444444444444";

const ONE: AskUserBlock = {
  type: "ask-user",
  props: {
    askId: ASK_ID,
    origin: "model",
    questions: [
      {
        question: "Which platform are these for?",
        header: "Platform",
        options: [
          { label: "TikTok", description: "Short and fast, sound on." },
          { label: "Instagram", description: "Reels, a cover that reads small." },
          { label: "Both", description: "One cut that works on each." },
        ],
        multi: false,
      },
    ],
  },
};

const THREE: AskUserBlock = {
  type: "ask-user",
  props: {
    askId: ASK_ID,
    origin: "model",
    questions: [
      ONE.props.questions[0]!,
      {
        question: "Which lengths do you want?",
        header: "Length",
        options: [
          { label: "Short", description: "Under 20 seconds." },
          { label: "Medium", description: "20 to 45 seconds." },
          { label: "Long", description: "Over 45 seconds." },
        ],
        multi: true,
      },
      {
        question: "What tone fits you?",
        header: "Tone",
        options: [
          { label: "Calm", description: "Slow and clear." },
          { label: "Loud", description: "Big energy." },
        ],
        multi: false,
      },
    ],
  },
};

function draw(block: AskUserBlock, answers: Partial<AskAnswers> = {}, sendImpl?: FollowupHandler) {
  const send = vi.fn<FollowupHandler>(sendImpl);
  const value: AskAnswers = { answered: new Map(), openAskId: block.props.askId, ...answers };
  render(
    <FollowupContext.Provider value={send}>
      <AskAnswersContext.Provider value={value}>
        <AskPanel block={block} />
      </AskAnswersContext.Provider>
    </FollowupContext.Provider>,
  );
  return send;
}

const panel = () => document.querySelector<HTMLElement>('[data-part="ask-panel"]')!;
const option = (name: string) => screen.getByRole("button", { name });
const submit = () => screen.getByRole("button", { name: "Submit" });

describe("AskPanel, open", () => {
  it("one question: its header, the question as the group's name, each option and Other", () => {
    draw(ONE);
    const group = screen.getByRole("group", { name: "Which platform are these for?" });
    expect(within(group).getAllByRole("button").map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "false", "false"]);
    expect(option("TikTok")).toBeTruthy();
    expect(option("Instagram").getAttribute("aria-describedby")).toBeTruthy();
    expect(option("Other")).toBeTruthy();
    expect(panel().textContent).toContain("Platform");
    expect(panel().textContent).toContain("Reels, a cover that reads small.");
    expect((submit() as HTMLButtonElement).disabled).toBe(true);
  });

  it("option 2 then Submit sends its label as the visible text, the picks as the answer", () => {
    const send = draw(ONE);
    fireEvent.click(option("Instagram"));
    expect(option("Instagram").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(submit());
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("Instagram", undefined, { answer: { askId: ASK_ID, picks: [{ q: 0, options: [1] }] } });
    // It shows as answered at once, before the thread reloads.
    expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
    expect(panel().textContent).toContain("Platform: Instagram");
  });

  it("the keys: 1 picks option 1, Enter submits", () => {
    const send = draw(ONE);
    fireEvent.keyDown(panel(), { key: "1" });
    expect(option("TikTok").getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(panel(), { key: "Enter" });
    expect(send).toHaveBeenCalledWith("TikTok", undefined, { answer: { askId: ASK_ID, picks: [{ q: 0, options: [0] }] } });
  });

  it("Enter does nothing until every question has an answer", () => {
    const send = draw(ONE);
    fireEvent.keyDown(panel(), { key: "Enter" });
    expect(send).not.toHaveBeenCalled();
  });

  it("Other opens a field in place; its text is sent as typed", () => {
    const send = draw(ONE);
    fireEvent.click(option("Other"));
    const field = screen.getByRole("textbox", { name: "Other answer" });
    // Digits typed into the field are text, not picks.
    fireEvent.keyDown(field, { key: "2" });
    expect(option("Instagram").getAttribute("aria-pressed")).toBe("false");
    fireEvent.change(field, { target: { value: "YouTube" } });
    fireEvent.click(submit());
    expect(send).toHaveBeenCalledWith("YouTube", undefined, { answer: { askId: ASK_ID, picks: [{ q: 0, options: [], other: "YouTube" }] } });
  });

  it("three questions: a chip per question, single choice moves on, multi toggles, one line per question is sent", () => {
    const send = draw(THREE);
    const chips = () => screen.getAllByRole("button", { name: /^\d / });
    expect(chips().map((c) => c.textContent)).toEqual(["1 Platform", "2 Length", "3 Tone"]);
    expect(chips()[0]!.getAttribute("aria-current")).toBe("step");
    fireEvent.click(option("Instagram"));
    // Moved on to the second question.
    expect(screen.getByRole("group", { name: "Which lengths do you want?" })).toBeTruthy();
    expect(chips()[1]!.getAttribute("aria-current")).toBe("step");
    fireEvent.click(option("Short"));
    fireEvent.click(option("Long"));
    expect(option("Short").getAttribute("aria-pressed")).toBe("true");
    expect(option("Long").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(option("Long"));
    expect(option("Long").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(option("Medium"));
    // A multi question does not move on by itself: Next does.
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("group", { name: "What tone fits you?" })).toBeTruthy();
    fireEvent.click(option("Calm"));
    fireEvent.click(submit());
    expect(send).toHaveBeenCalledWith("Platform: Instagram\nLength: Short, Medium\nTone: Calm", undefined, {
      answer: {
        askId: ASK_ID,
        picks: [
          { q: 0, options: [1] },
          { q: 1, options: [0, 1] },
          { q: 2, options: [0] },
        ],
      },
    });
  });

  it("a header chip goes back to its question, its pick kept", () => {
    draw(THREE);
    fireEvent.click(option("TikTok"));
    fireEvent.click(screen.getByRole("button", { name: "1 Platform" }));
    expect(option("TikTok").getAttribute("aria-pressed")).toBe("true");
  });

  it("Skip hides the options and says Skipped; nothing is sent", () => {
    const send = draw(ONE);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.queryByRole("button", { name: "TikTok" })).toBeNull();
    expect(panel().textContent).toContain("Skipped");
    expect(send).not.toHaveBeenCalled();
  });

  it("Escape skips", () => {
    draw(ONE);
    fireEvent.keyDown(panel(), { key: "Escape" });
    expect(screen.queryByRole("button", { name: "TikTok" })).toBeNull();
  });

  it("tells the thread the answer was sent, so every copy of the panel shows it answered", () => {
    const markSent = vi.fn();
    draw(ONE, { markSent });
    fireEvent.click(option("Both"));
    fireEvent.click(submit());
    expect(markSent).toHaveBeenCalledWith(ASK_ID, { text: "Both", picks: [{ q: 0, options: [2] }] });
  });
});

describe("AskPanel, fix round 1", () => {
  it("never takes focus from the thread field: typing 1 then Enter there sends no answer", () => {
    const field = document.createElement("textarea");
    document.body.appendChild(field);
    field.focus();
    try {
      const send = draw(ONE);
      expect(document.activeElement).toBe(field);
      // The creator types where the cursor is.
      fireEvent.keyDown(document.activeElement!, { key: "1" });
      fireEvent.keyDown(document.activeElement!, { key: "Enter" });
      expect(send).not.toHaveBeenCalled();
      expect(option("TikTok").getAttribute("aria-pressed")).toBe("false");
    } finally {
      field.remove();
    }
  });

  it("takes focus as it opens only when nothing has it", () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    draw(ONE);
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Which platform are these for?" }));
  });

  it("Escape in the Other field closes the field only: the panel and its other picks stay", () => {
    draw(THREE);
    fireEvent.click(option("Instagram"));
    fireEvent.click(option("Short"));
    fireEvent.click(option("Other"));
    const field = screen.getByRole("textbox", { name: "Other answer" });
    fireEvent.change(field, { target: { value: "about a minute" } });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Other answer" })).toBeNull();
    expect(panel().dataset.state).toBe("open");
    expect(option("Short").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "1 Platform" }));
    expect(option("Instagram").getAttribute("aria-pressed")).toBe("true");
  });

  it("a send the meter refuses leaves the panel answerable again", async () => {
    const unmarkSent = vi.fn();
    const send = draw(ONE, { markSent: vi.fn(), unmarkSent }, () => Promise.resolve("refused" as const));
    fireEvent.click(option("Instagram"));
    fireEvent.click(submit());
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => {});
    expect(unmarkSent).toHaveBeenCalledWith(ASK_ID);
    expect(panel().dataset.state).toBe("open");
    // And it can be sent again.
    fireEvent.click(option("Instagram"));
    fireEvent.click(submit());
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("a send that went through keeps the panel answered", async () => {
    draw(ONE, {}, () => Promise.resolve(undefined));
    fireEvent.click(option("Instagram"));
    fireEvent.click(submit());
    await act(async () => {});
    expect(panel().dataset.state).toBe("answered");
  });
});

describe("AskPanel, not open", () => {
  it("answered: one quiet line, `<header>: <answer>`, and no buttons", () => {
    draw(ONE, { openAskId: null, answered: new Map([[ASK_ID, { text: "Instagram", picks: [{ q: 0, options: [1] }] }]]) });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(panel().textContent).toBe("Platform: Instagram");
  });

  it("answered with three questions: a line per question", () => {
    draw(THREE, {
      openAskId: null,
      answered: new Map([[ASK_ID, { text: "x", picks: [{ q: 0, options: [0] }, { q: 1, options: [2], other: "a minute" }, { q: 2, options: [1] }] }]]),
    });
    expect([...panel().querySelectorAll("p")].map((p) => p.textContent)).toEqual(["Platform: TikTok", "Length: Long, a minute", "Tone: Loud"]);
  });

  it("a newer message came instead: the question in one line, Not answered", () => {
    draw(ONE, { openAskId: null });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(panel().textContent).toContain("Which platform are these for?");
    expect(panel().textContent).toContain("Not answered");
  });
});

describe("the old look", () => {
  it("MessageBlocks draws the same panel for an ask-user block", () => {
    const send = vi.fn<FollowupHandler>();
    render(
      <FollowupContext.Provider value={send}>
        <AskAnswersContext.Provider value={{ answered: new Map(), openAskId: ASK_ID }}>
          <MessageBlocks body={[ONE]} />
        </AskAnswersContext.Provider>
      </FollowupContext.Provider>,
    );
    expect(panel().dataset.state).toBe("open");
    fireEvent.click(option("TikTok"));
    fireEvent.click(submit());
    expect(send).toHaveBeenCalledWith("TikTok", undefined, { answer: { askId: ASK_ID, picks: [{ q: 0, options: [0] }] } });
  });
});
