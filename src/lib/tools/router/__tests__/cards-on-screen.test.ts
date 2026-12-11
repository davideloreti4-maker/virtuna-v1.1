import { describe, expect, it } from "vitest";
import { cardsOnScreen } from "@/lib/tools/router/cards-on-screen";

const hook = (hookLine: string) => ({ type: "hook-card", props: { hookLine } });
const idea = (title: string) => ({ type: "idea-card", props: { title } });
const md = (text: string) => ({ type: "markdown", props: { text } });

describe("cardsOnScreen", () => {
  it("returns the latest assistant message's cards as c1..cN", () => {
    const msgs = [
      { role: "assistant", blocks: [idea("Old idea")] },
      { role: "user", blocks: [md("hooks please")] },
      { role: "assistant", blocks: [{ type: "run-header", props: {} }, hook("First hook"), hook("Second hook")] },
      { role: "assistant", blocks: [md("Two hooks are up.")] },
    ];
    expect(cardsOnScreen(msgs)).toEqual([
      { id: "c1", line: "First hook", kind: "hook" },
      { id: "c2", line: "Second hook", kind: "hook" },
    ]);
  });
  it("is empty when the thread has no generator cards", () => {
    expect(cardsOnScreen([{ role: "user", blocks: [md("hi")] }])).toEqual([]);
  });
  it("caps at 10 cards and skips a card without a line", () => {
    const blocks = [hook(""), ...Array.from({ length: 12 }, (_, i) => hook(`Hook ${i + 1}`))];
    const out = cardsOnScreen([{ role: "assistant", blocks }]);
    expect(out).toHaveLength(10);
    expect(out[0]).toEqual({ id: "c1", line: "Hook 1", kind: "hook" });
  });
  it("ignores cards on a user row", () => {
    expect(cardsOnScreen([{ role: "user", blocks: [hook("Not ours")] }])).toEqual([]);
  });
});
