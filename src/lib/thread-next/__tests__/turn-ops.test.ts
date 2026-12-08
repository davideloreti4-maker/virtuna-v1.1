import { describe, expect, it } from "vitest";
import { TRY_AGAIN_PINS, chooseVersion, isReplaceable, newestVersionOf, shownChoiceOf, tryAgainSkillOf } from "@/lib/thread-next/turn-ops";
import type { RehydrateTurn } from "@/components/app/home/rehydrate-thread";

const md = (text: string) => ({ type: "markdown", props: { text } });
const runHeader = (skill: string) => ({ type: "run-header", props: { skill } });

describe("isReplaceable (§6.2)", () => {
  it("a typed question answered by the chat's own blocks", () => {
    expect(isReplaceable({ userTurn: "best time?", userMessageId: "q1", blocks: [md("Evenings.")] })).toBe(true);
    expect(isReplaceable({ userTurn: "hooks", userMessageId: "q1", blocks: [runHeader("hooks"), { type: "hook-card", props: {} }, md("Five.")] })).toBe(true);
    expect(isReplaceable({ userTurn: "best time?", userMessageId: "q1", blocks: [] })).toBe(true);
    expect(isReplaceable({ userTurn: "best time?", userMessageId: "q1", blocks: [md("part"), { type: "turn-status", props: { status: "stopped" } }] })).toBe(true);
  });

  it("not a video's turn, a link's turn, another door's answer, or a turn with no stored question", () => {
    expect(isReplaceable({ userTurn: "take 3.mp4", userMessageId: "q1", blocks: [] })).toBe(false);
    expect(isReplaceable({ userTurn: "https://www.tiktok.com/@a/video/1", userMessageId: "q1", blocks: [] })).toBe(false);
    expect(isReplaceable({ userTurn: "read my account", userMessageId: "q1", blocks: [{ type: "account-read", props: {} }] })).toBe(false);
    expect(isReplaceable({ userTurn: "remix", userMessageId: "q1", blocks: [{ type: "remix-card", props: {} }] })).toBe(false);
    expect(isReplaceable({ userTurn: "best time?", userMessageId: null, blocks: [md("x")] })).toBe(false);
    expect(isReplaceable({ userTurn: "  ", userMessageId: "q1", blocks: [md("x")] })).toBe(false);
  });
});

describe("tryAgainSkillOf (§5.1 step 5)", () => {
  it("the last run header's skill, when the chat can pin it", () => {
    expect(tryAgainSkillOf([runHeader("ideas"), runHeader("hooks")])).toBe("hooks");
    expect(tryAgainSkillOf([runHeader("script")])).toBe("script");
    expect(tryAgainSkillOf([runHeader("read")])).toBeUndefined();
    expect(tryAgainSkillOf([md("words")])).toBeUndefined();
  });

  // #680 follow-up: one list for the client and the chat route (which imports it), so the two cannot drift.
  it("pins exactly the shared list", () => {
    expect([...TRY_AGAIN_PINS].sort()).toEqual(["hooks", "ideas", "script"]);
    for (const skill of TRY_AGAIN_PINS) expect(tryAgainSkillOf([runHeader(skill)])).toBe(skill);
  });
});

describe("chooseVersion and shownChoiceOf (§6.5)", () => {
  const v = (id: string, answer: string): RehydrateTurn => ({ userTurn: "best time?", userMessageId: id, blocks: [md(answer)] });
  const versions = [v("q1", "Evenings."), v("q2", "Mornings.")];
  const turns: RehydrateTurn[] = [v("q0", "X."), { ...versions[1]!, versions, versionIndex: 1 }];

  it("a flip shows another version of the last turn, keeping the versions", () => {
    const flipped = chooseVersion(turns, "q1");
    expect(flipped[1]).toEqual({ ...versions[0], versions, versionIndex: 0 });
    expect(flipped[0]).toBe(turns[0]);
    expect(chooseVersion(turns, "q2")).toBe(turns);
    expect(chooseVersion(turns, "nope")).toBe(turns);
  });

  it("the shown version of the last turn, whenever it has versions", () => {
    expect(shownChoiceOf(turns)).toBe("q2");
    expect(shownChoiceOf(chooseVersion(turns, "q1"))).toBe("q1");
    expect(shownChoiceOf([v("q0", "X.")])).toBeNull();
    expect(shownChoiceOf([])).toBeNull();
  });

  // #680 follow-up: what a flip names as the newest version the screen held (the route refuses it once a
  // newer one is stored).
  it("the newest version of the last turn, whichever is shown", () => {
    expect(newestVersionOf(turns)).toBe("q2");
    expect(newestVersionOf(chooseVersion(turns, "q1"))).toBe("q2");
    expect(newestVersionOf([v("q0", "X.")])).toBeNull();
    expect(newestVersionOf([])).toBeNull();
  });
});
