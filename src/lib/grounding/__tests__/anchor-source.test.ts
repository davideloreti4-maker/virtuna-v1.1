// src/lib/grounding/__tests__/anchor-source.test.ts
import { describe, it, expect } from "vitest";
import { sourceIdForAnchor } from "../anchor-source";

const hookMsg = (line: string, teardownId: string | null) => ({
  role: "assistant",
  blocks: [{ type: "hook-card", props: { hookLine: line, ...(teardownId ? { proof: { handle: "x", teardownId } } : {}) } }],
});
const ideaMsg = (title: string, teardownId: string, angle?: string) => ({
  role: "assistant",
  blocks: [{ type: "idea-card", props: { title, ...(angle ? { angle } : {}), proof: { handle: "x", teardownId } } }],
});

describe("sourceIdForAnchor", () => {
  it("finds the video a hook line was built on", () => {
    expect(sourceIdForAnchor([hookMsg("I spent $40 on meal prep.", "td-1")], "I spent $40 on meal prep.")).toBe("td-1");
  });

  it("matches across case and spacing", () => {
    expect(sourceIdForAnchor([hookMsg("I spent  $40 on Meal prep.", "td-1")], " i spent $40 on meal prep. ")).toBe("td-1");
  });

  it("an idea's title works the same way", () => {
    expect(sourceIdForAnchor([ideaMsg("Cheap meals that last a week", "td-9")], "Cheap meals that last a week")).toBe("td-9");
  });

  // The new look's "Write hooks for idea N" carries `${title} — ${angle}` (thread-turn-next.tsx).
  it("an idea carried with its angle finds it too", () => {
    const msgs = [ideaMsg("Cheap meals that last a week", "td-9", "One shop, seven dinners")];
    expect(sourceIdForAnchor(msgs, "Cheap meals that last a week — One shop, seven dinners")).toBe("td-9");
    expect(sourceIdForAnchor(msgs, "Cheap meals that last a week")).toBe("td-9");
  });

  // The new look's "Script this one" on an idea row carries `seedHook || title` (thread-turn-next.tsx).
  it("an idea carried as its seed hook finds it too", () => {
    const msg = {
      role: "assistant",
      blocks: [
        {
          type: "idea-card",
          props: {
            title: "Cheap meals that last a week",
            angle: "One shop, seven dinners",
            seedHook: "I fed myself for a week on $20.",
            proof: { handle: "x", teardownId: "td-9" },
          },
        },
      ],
    };
    expect(sourceIdForAnchor([msg], "I fed myself for a week on $20.")).toBe("td-9");
    expect(sourceIdForAnchor([msg], " i fed myself  for a week on $20. ")).toBe("td-9");
  });

  it("the newest card with that line wins", () => {
    const msgs = [hookMsg("Same line", "old"), hookMsg("Same line", "new")];
    expect(sourceIdForAnchor(msgs, "Same line")).toBe("new");
  });

  it("no match, no proof, a user turn, or no anchor → null", () => {
    expect(sourceIdForAnchor([hookMsg("Other line", "td-1")], "Mine")).toBeNull();
    expect(sourceIdForAnchor([hookMsg("Mine", null)], "Mine")).toBeNull();
    expect(sourceIdForAnchor([{ ...hookMsg("Mine", "td-1"), role: "user" }], "Mine")).toBeNull();
    expect(sourceIdForAnchor([hookMsg("Mine", "td-1")], undefined)).toBeNull();
  });
});
