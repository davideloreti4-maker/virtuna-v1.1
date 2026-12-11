/**
 * chat-prior-turns.test.ts — the open-chat context anchor.
 *
 * REGRESSION SUITE for the thread that poisoned its own later turns. Once a thread contained the
 * assistant line "Five hooks are on screen.", a later generation ask in that same thread made the
 * model reproduce the sentence and call nothing — zero cards under a UI insisting five existed
 * (confirmed live 2026-08-04, and 0/3 on a replay of the real thread). The cards were filtered out of
 * the anchor, so the sentence was the only precedent the model had and it read as a template.
 *
 * These lock the half that makes the transcript truthful: a turn that ran skills is handed back WITH
 * them. `chat-agent-loop.test.ts` locks the other half — that the loop replays them as tool calls.
 */

import { describe, it, expect, vi } from "vitest";
import { openChatPriorTurns, MAX_PRIOR_TURNS } from "@/lib/threads/chat-prior-turns";
import type { HydratedMessage } from "@/lib/threads/messages";
import { runHeaderBlock } from "@/lib/tools/run-header";
import { MAX_RECORDS } from "@/lib/tools/on-screen";
import {
  runChatAgentStream,
  type StreamChunk,
  type StreamingChatComplete,
} from "@/lib/tools/chat-agent-loop";
import type { SkillTool } from "@/lib/tools/skill-dispatch";

let seq = 0;
function msg(role: HydratedMessage["role"], blocks: Array<{ type: string; props: unknown }>): HydratedMessage {
  seq++;
  return {
    id: `m${seq}`,
    thread_id: "t1",
    role,
    created_at: new Date(seq * 1000).toISOString(),
    blocks: blocks as HydratedMessage["blocks"],
  };
}
const text = (t: string, origin?: string) => ({
  type: "markdown",
  props: origin ? { text: t, origin } : { text: t },
});
const cards = (type: string, n: number) => Array.from({ length: n }, (_, i) => ({ type, props: { i } }));

describe("openChatPriorTurns", () => {
  it("plain chat is unchanged — role + text, no runs attached", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("why do my videos flop?")]),
      msg("assistant", [text("because the first beat has no stakes")]),
    ]);
    expect(turns).toEqual([
      { role: "user", text: "why do my videos flop?" },
      { role: "assistant", text: "because the first beat has no stakes" },
    ]);
  });

  it("THE FIX: a dispatching turn carries the run that produced its cards", () => {
    // The exact live shape: cards in their own assistant row, then the closing line stamped
    // origin:"chat-agent" in the next.
    const turns = openChatPriorTurns([
      msg("user", [text("i launched a budgeting app for students. give me hooks for it")]),
      msg("assistant", cards("hook-card", 5)),
      msg("assistant", [text("Five hooks are on screen.", "chat-agent")]),
    ]);
    expect(turns).toHaveLength(2); // the card row is not a turn of its own
    expect(turns.at(-1)).toEqual({
      role: "assistant",
      text: "Five hooks are on screen.",
      toolRuns: [
        {
          name: "generate_hooks",
          cards: 5,
          topic: "i launched a budgeting app for students. give me hooks for it",
        },
      ],
    });
  });

  it("counts each card and maps every generator to its own tool name", () => {
    const ideas = openChatPriorTurns([
      msg("user", [text("ideas for my app")]),
      msg("assistant", cards("idea-card", 3)),
      msg("assistant", [text("Three ideas are on screen.", "chat-agent")]),
    ]);
    expect(ideas.at(-1)!.toolRuns).toEqual([{ name: "generate_ideas", cards: 3, topic: "ideas for my app" }]);

    const script = openChatPriorTurns([
      msg("user", [text("script the second one")]),
      msg("assistant", cards("script-card", 1)),
      msg("assistant", [text("Script is on screen.", "chat-agent")]),
    ]);
    expect(script.at(-1)!.toolRuns).toEqual([
      { name: "write_script", cards: 1, topic: "script the second one" },
    ]);
  });

  it("keeps two runs in one turn separate and in run order (the per-turn leash allows two)", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("ideas and then hooks")]),
      msg("assistant", cards("idea-card", 3)),
      msg("assistant", cards("hook-card", 5)),
      msg("assistant", [text("Ideas and hooks are on screen.", "chat-agent")]),
    ]);
    expect(turns.at(-1)!.toolRuns).toEqual([
      { name: "generate_ideas", cards: 3, topic: "ideas and then hooks" },
      { name: "generate_hooks", cards: 5, topic: "ideas and then hooks" },
    ]);
  });

  it("a run-header alongside the cards does not become a run of its own", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("hooks please")]),
      msg("assistant", [{ type: "run-header", props: {} }, ...cards("hook-card", 5)]),
      msg("assistant", [text("Five hooks are on screen.", "chat-agent")]),
    ]);
    expect(turns.at(-1)!.toolRuns).toEqual([{ name: "generate_hooks", cards: 5, topic: "hooks please" }]);
  });

  it("an input-request turn is NOT a skill run — origin:'chat-agent' alone never fabricates one", () => {
    // This turn is stamped chat-agent (it produced a UI block) but nothing generative ran. Replaying
    // it as a tool call would teach the model that asking for a link produces cards.
    const turns = openChatPriorTurns([
      msg("user", [text("can you remix this video for me")]),
      msg("assistant", [{ type: "input-request", props: { kind: "link", action: "remix" } }]),
      msg("assistant", [text("Paste the link to the video you want to remix.", "chat-agent")]),
    ]);
    expect(turns.at(-1)).toEqual({ role: "assistant", text: "Paste the link to the video you want to remix." });
  });

  it("a corpus citation is not a skill run either", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("what actually works here?")]),
      msg("assistant", [{ type: "corpus-references", props: { query: "x", warrant: "topical", sources: [] } }]),
      msg("assistant", [text("Three proven examples say the stakes come first.", "chat-agent")]),
    ]);
    expect(turns.at(-1)!.toolRuns).toBeUndefined();
  });

  it("cards never leak forward onto a LATER turn", () => {
    // Attribution is 'the cards just before this text', so a subsequent pure-chat turn must come
    // back clean — otherwise every turn after a hooks run would claim to have run hooks.
    const turns = openChatPriorTurns([
      msg("user", [text("hooks please")]),
      msg("assistant", cards("hook-card", 5)),
      msg("assistant", [text("Five hooks are on screen.", "chat-agent")]),
      msg("user", [text("which is strongest?")]),
      msg("assistant", [text("the second — it names a number")]),
    ]);
    expect(turns.filter((t) => t.toolRuns)).toHaveLength(1);
    expect(turns.at(-1)).toEqual({ role: "assistant", text: "the second — it names a number" });
  });

  // ── The card LINES: the model has to be able to talk about its own output ────────────────────
  //
  // REGRESSION (live 2026-08-04). The replay carried a COUNT and nothing else, which proved a tool
  // ran but left the model blind to what it made. Asked the shipped chip "Which of these hooks is
  // strongest for my audience, and why?" it answered "I don't have the specific hook lines you're
  // referring to in front of me. Paste the 2–3 options you're debating" — about cards the app had
  // just rendered.
  const titled = (type: string, key: string, values: string[]) =>
    values.map((v) => ({ type, props: { [key]: v } }));

  it("carries each card's identifying line, in order", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("hooks for my budgeting app")]),
      msg("assistant", titled("hook-card", "hookLine", ["Everyone lied about 5am", "Your £4 coffee is a £1,400 habit"])),
      msg("assistant", [text("Two hooks are on screen.", "chat-agent")]),
    ]);
    expect(turns.at(-1)!.toolRuns).toEqual([
      {
        name: "generate_hooks",
        cards: 2,
        topic: "hooks for my budgeting app",
        lines: ["Everyone lied about 5am", "Your £4 coffee is a £1,400 habit"],
      },
    ]);
  });

  it("reads the right prop per card type — hookLine for hooks, title for ideas and scripts", () => {
    const ideas = openChatPriorTurns([
      msg("user", [text("ideas")]),
      msg("assistant", titled("idea-card", "title", ["The 5am myth"])),
      msg("assistant", [text("One idea is on screen.", "chat-agent")]),
    ]);
    expect(ideas.at(-1)!.toolRuns![0]!.lines).toEqual(["The 5am myth"]);

    const script = openChatPriorTurns([
      msg("user", [text("script it")]),
      msg("assistant", titled("script-card", "title", ["The 5am myth — script"])),
      msg("assistant", [text("Script is on screen.", "chat-agent")]),
    ]);
    expect(script.at(-1)!.toolRuns![0]!.lines).toEqual(["The 5am myth — script"]);
  });

  it("OMITS lines entirely when none are extractable — never an empty list", () => {
    // A pre-existing thread, or a card shape whose prop differs, must degrade to exactly the tool
    // result this replay always produced. An empty `cards_on_screen` would tell the model the pack
    // has no contents, which is worse than telling it nothing.
    const turns = openChatPriorTurns([
      msg("user", [text("hooks")]),
      msg("assistant", cards("hook-card", 3)), // props `{i}` — no hookLine
      msg("assistant", [text("Three hooks are on screen.", "chat-agent")]),
    ]);
    expect(turns.at(-1)!.toolRuns).toEqual([{ name: "generate_hooks", cards: 3, topic: "hooks" }]);
    expect(turns.at(-1)!.toolRuns![0]).not.toHaveProperty("lines");
  });

  it("caps the line COUNT and each line's LENGTH — a reference, not the whole pack", () => {
    // Every later turn in the thread pays for these tokens, and the cards are on screen anyway.
    const turns = openChatPriorTurns([
      msg("user", [text("lots of hooks")]),
      msg("assistant", titled("hook-card", "hookLine", Array.from({ length: 12 }, (_, i) => `hook ${i} ${"x".repeat(400)}`))),
      msg("assistant", [text("Twelve hooks are on screen.", "chat-agent")]),
    ]);
    const run = turns.at(-1)!.toolRuns![0]!;
    expect(run.cards).toBe(12); // the COUNT is still honest…
    expect(run.lines).toHaveLength(6); // …while the quoted lines are bounded
    for (const l of run.lines!) expect(l.length).toBeLessThanOrEqual(200);
  });

  it("drops a blank or non-string line without leaving a placeholder", () => {
    // "undefined" quoted back at the model reads as a card whose text is literally that.
    const turns = openChatPriorTurns([
      msg("user", [text("hooks")]),
      msg("assistant", [
        { type: "hook-card", props: { hookLine: "a real line" } },
        { type: "hook-card", props: { hookLine: "   " } },
        { type: "hook-card", props: { hookLine: 42 } },
      ]),
      msg("assistant", [text("Three hooks are on screen.", "chat-agent")]),
    ]);
    const run = turns.at(-1)!.toolRuns![0]!;
    expect(run.cards).toBe(3);
    expect(run.lines).toEqual(["a real line"]);
  });

  // ── The composed card's context record ───────────────────────────────────────────────────────
  //
  // The composer's card answers OPEN-ENDED asks, so the follow-up is always ABOUT the card
  // ("make the second one sharper", "why does that format work"). A hole in the anchor here is the
  // same amnesia this module exists to close, on the one card whose entire job is being referred
  // back to. `emit_card` is not a generator, so it records rather than replaying as a tool run.
  it("records a composed card by its recipe and its typed deliverable", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("3 viral formats for young startup founders")]),
      msg("assistant", [
        {
          type: "composed-card",
          props: {
            recipe: "format-set",
            deliverable: { kind: "claim", text: "Film the failure, not the win." },
            body: [{ kind: "note", text: "Under 30 seconds." }],
          },
        },
      ]),
    ]);
    const records = turns.flatMap((t) => t.skillRecords ?? []);
    expect(records).toEqual(['format-set — "Film the failure, not the win."']);
    // It is a RECORD, never a replayed tool run — naming a tool the agent cannot call advertises a
    // door that does not exist.
    expect(turns.filter((t) => t.toolRuns)).toHaveLength(0);
  });

  it("skips a composed card with no readable deliverable rather than recording a placeholder", () => {
    // A thread predating a field must not push `undefined` into the transcript as if it were the
    // creator's work — the same rule the card LINES follow.
    const turns = openChatPriorTurns([
      msg("user", [text("give me something")]),
      msg("assistant", [{ type: "composed-card", props: { recipe: "brief" } }]),
    ]);
    expect(turns.flatMap((t) => t.skillRecords ?? [])).toEqual([]);
  });

  it("caps at MAX_PRIOR_TURNS, keeping the newest", () => {
    const many = Array.from({ length: MAX_PRIOR_TURNS + 6 }, (_, i) =>
      msg(i % 2 === 0 ? "user" : "assistant", [text(`turn ${i}`)]),
    );
    const turns = openChatPriorTurns(many);
    expect(turns).toHaveLength(MAX_PRIOR_TURNS);
    expect(turns.at(-1)!.text).toBe(`turn ${MAX_PRIOR_TURNS + 5}`);
  });
});

/**
 * THE CONTEXT RECORDS — the second half of the 2026-08-04 defect, and until 2026-08-11 the
 * completely untested half.
 *
 * Every non-generator skill (a Test, a Read, an Explore, a Remix, an account read) persists its
 * card into the SAME open thread, and none of them is `markdown` or a generator card. They were
 * skipped entirely: 107 of 982 persisted blocks (11%) invisible, and precisely the blocks holding
 * the creator's actual work. Run a Test, ask "so what should I fix first?", and the co-pilot has
 * never heard of it.
 *
 * `SKILL_BLOCK_RECORD` fixed that and then shipped for a week with NO test asserting a record line
 * is produced at all — found by mutation (replacing the describer call with a constant failed
 * nothing). The same describers now also feed the LIVE tool result, so a silent regression here
 * would blind both seams at once.
 */
describe("openChatPriorTurns — non-generator skill results ride as context records", () => {
  it("a Video Test the creator ran from the pill becomes a record line", () => {
    // A pill run persists ONLY its card — no text row follows — so the record IS the whole turn.
    const turns = openChatPriorTurns([
      msg("assistant", [
        { type: "video-test-card", props: { craftScore: 61, dropLabel: "0:04" } },
      ]),
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0]!.skillRecords?.[0]).toContain("Video Test — craft 61/100");
    expect(turns[0]!.skillRecords?.[0]).toContain("weak beat at 0:04");
  });

  it("an audience Read records the band and the lever, not just that it happened", () => {
    const turns = openChatPriorTurns([
      msg("assistant", [
        {
          type: "multi-audience-read",
          props: {
            audiences: [
              { name: "Gen Z students", band: "Most keep watching", fraction: "6 in 10", lever: "cut the setup" },
            ],
          },
        },
      ]),
      msg("user", [text("so what should i fix first?")]),
    ]);
    // Records belong BEFORE the turn that follows them — they describe work already on screen.
    expect(turns[0]!.skillRecords?.[0]).toBe(
      "Audience Read — Gen Z students: Most keep watching (6 in 10) — lever: cut the setup",
    );
    expect(turns[1]).toMatchObject({ role: "user", text: "so what should i fix first?" });
  });

  it("a record block whose props are malformed is SKIPPED, never emitted as a placeholder", () => {
    // A thread predating a field must not take the anchor down, and must not tell the model a
    // Test exists whose score is literally "undefined".
    const turns = openChatPriorTurns([
      msg("assistant", [{ type: "multi-audience-read", props: { audiences: [] } }]),
      msg("assistant", [text("anything")]),
    ]);
    expect(turns.every((t) => (t.skillRecords ?? []).length === 0)).toBe(true);
  });

  it("a record block is NOT replayed as a tool run — the agent never called it", () => {
    // Naming it as a tool would advertise a door that does not exist.
    const turns = openChatPriorTurns([
      msg("assistant", [{ type: "video-test-card", props: { craftScore: 61 } }]),
    ]);
    expect(turns[0]!.toolRuns).toBeUndefined();
  });
});

/**
 * THE ADDRESS CHANNEL (phase 5, task 1). A remix card is already a recorded block (its hook/band
 * become a `skillRecords` line above), but the record line alone gives the model no way to name
 * WHICH sheet a later "make it punchier" refers to — the revise_remix tool needs `blueprintId` +
 * `variant`, and nothing upstream of this anchor has ever carried them. This is the one seam remix
 * cards reach the model through at all (no live tool-result path, no `role:"tool"` object), so the
 * address rides alongside the record line on the SAME turn.
 */
describe("openChatPriorTurns — remix sheets ride alongside the record line (the address channel)", () => {
  it("a remix card with a blueprintId contributes an address alongside its record line", () => {
    const turns = openChatPriorTurns([
      msg("assistant", [
        {
          type: "remix-card",
          props: { blueprintId: "bp1", blueprintVariant: 2, adaptedHook: "Everyone lied about mornings" },
        },
      ]),
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0]!.skillRecords?.[0]).toContain("Remix — adapted hook");
    expect(turns[0]!.remixSheets).toEqual([
      { blueprintId: "bp1", variant: 2, hook: "Everyone lied about mornings" },
    ]);
  });

  it("a remix card WITHOUT a blueprintId contributes its record line but NO sheet — a normal card, not an error", () => {
    // The run route strips blueprintId/blueprintVariant on a failed blueprint-row write
    // (api/tools/remix/run/route.ts:259-262). That card still renders and still records; it just
    // has no address to revise against.
    const turns = openChatPriorTurns([
      msg("assistant", [
        { type: "remix-card", props: { adaptedHook: "Everyone lied about mornings" } },
      ]),
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0]!.skillRecords?.[0]).toContain("Remix — adapted hook");
    expect(turns[0]!.remixSheets).toBeUndefined();
  });

  it("a blueprintVariant that is not a non-negative integer is treated the same as missing", () => {
    const turns = openChatPriorTurns([
      msg("assistant", [
        { type: "remix-card", props: { blueprintId: "bp1", blueprintVariant: -1, adaptedHook: "x" } },
      ]),
      msg("assistant", [
        { type: "remix-card", props: { blueprintId: "bp2", blueprintVariant: 1.5, adaptedHook: "y" } },
      ]),
    ]);
    expect(turns[0]!.remixSheets).toBeUndefined();
  });

  it("a thread with no remix cards never grows remixSheets — undefined, not an empty array", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("hooks please")]),
      msg("assistant", cards("hook-card", 5)),
      msg("assistant", [text("Five hooks are on screen.", "chat-agent")]),
    ]);
    expect(turns.every((t) => t.remixSheets === undefined)).toBe(true);
  });
});

/**
 * A RUN THE CREATOR STARTED FROM A SKILL BUTTON (2026-11-25). The direct hooks / ideas / script
 * routes store a user row, then ONE assistant row `[run-header, ...cards]`, then the closing line in
 * a second assistant row with NO `origin` stamp, or no closing line at all when the follow-up came
 * back empty or failed. Only a stamped line ever picked the cards up, so these runs never reached
 * the model: asked "which of these would you post first", it asked the creator to paste the options.
 *
 * The chat agent did not make these, so they ride as thread state (`skillRecords`), the channel for
 * work the creator ran themselves, never as a tool call the agent would read as its own.
 */
describe("openChatPriorTurns — cards from a run no chat-agent line announced ride as records", () => {
  const hookCards = (lines: string[]) =>
    lines.map((hookLine, i) => ({
      type: "hook-card",
      props: { hookLine, rank: i + 1, band: "Most keep watching", fraction: "6 in 10" },
    }));
  const ideaCards = (titles: string[]) =>
    titles.map((title) => ({ type: "idea-card", props: { title, topic: "morning routines" } }));
  const header = (skill: string) => runHeaderBlock({ skill, audienceLabel: "Night owls", platform: "tiktok" });
  const THREE = ["Stop buying planners", "Your mornings are fine", "The 9pm rule"];
  const THREE_RECORD = 'hooks, 3 on screen: "Stop buying planners" · "Your mornings are fine" · "The 9pm rule"';

  it("a skill-button hooks run becomes a record turn BEFORE its unstamped closing line", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [header("hooks"), ...hookCards(THREE)]),
      msg("assistant", [text("The 9pm rule names a time, so try that one first.")]),
    ]);
    expect(turns).toEqual([
      { role: "user", text: "Generate hooks" },
      { role: "assistant", text: "", skillRecords: [THREE_RECORD] },
      { role: "assistant", text: "The 9pm rule names a time, so try that one first." },
    ]);
    // The closing line is not the agent's dispatch: no tool call is reconstructed for it.
    expect(turns[2]).not.toHaveProperty("toolRuns");
  });

  it("a run with no closing line (follow-up empty or failed) still reaches the model, as the last turn", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [header("hooks"), ...hookCards(THREE)]),
    ]);
    expect(turns).toEqual([
      { role: "user", text: "Generate hooks" },
      { role: "assistant", text: "", skillRecords: [THREE_RECORD] },
    ]);
  });

  it("a run with no closing line followed by the creator's question: the record comes before the question", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [header("hooks"), ...hookCards(THREE)]),
      msg("user", [text("which of these would you post first?")]),
    ]);
    expect(turns).toEqual([
      { role: "user", text: "Generate hooks" },
      { role: "assistant", text: "", skillRecords: [THREE_RECORD] },
      { role: "user", text: "which of these would you post first?" },
    ]);
  });

  it("names each generator the way the creator knows it: ideas and script", () => {
    const ideas = openChatPriorTurns([
      msg("user", [text("Generate video ideas")]),
      msg("assistant", [header("ideas"), ...ideaCards(["The 5am myth", "Coffee math"])]),
    ]);
    expect(ideas.at(-1)!.skillRecords).toEqual(['ideas, 2 on screen: "The 5am myth" · "Coffee math"']);

    const script = openChatPriorTurns([
      msg("user", [text('Write a script from "The 9pm rule"')]),
      msg("assistant", [
        runHeaderBlock({ skill: "script", platform: "tiktok", hookLine: "The 9pm rule" }),
        { type: "script-card", props: { title: "The 9pm rule script" } },
      ]),
      msg("assistant", [text("Read it out loud once before you film.")]),
    ]);
    expect(script.flatMap((t) => t.skillRecords ?? [])).toEqual(['script, 1 on screen: "The 9pm rule script"']);
    expect(script.filter((t) => t.toolRuns)).toHaveLength(0);
  });

  it("a run with no extractable line is counted, never quoted", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [header("hooks"), ...cards("hook-card", 3)]), // props `{i}`: no hookLine
    ]);
    expect(turns.at(-1)!.skillRecords).toEqual(["hooks, 3 on screen"]);
  });

  it("says how many it quotes when it quotes fewer than are on screen", () => {
    // The same rule the Explore record follows: a line that quoted six of eight while saying only
    // "8" would invite the model to describe two cards it was never shown.
    const eight = Array.from({ length: 8 }, (_, i) => `hook ${i}`);
    const capped = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [header("hooks"), ...hookCards(eight)]),
    ]);
    expect(capped.at(-1)!.skillRecords).toEqual([
      'hooks, 8 on screen, quoting 6: "hook 0" · "hook 1" · "hook 2" · "hook 3" · "hook 4" · "hook 5"',
    ]);

    const partial = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [
        header("hooks"),
        { type: "hook-card", props: { hookLine: "a real line" } },
        { type: "hook-card", props: { hookLine: "   " } },
        { type: "hook-card", props: { hookLine: 42 } },
      ]),
    ]);
    expect(partial.at(-1)!.skillRecords).toEqual(['hooks, 3 on screen, quoting 1: "a real line"']);
  });

  it("keeps the per-card length rule of the replayed lines", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [header("hooks"), ...hookCards([`  ${"x".repeat(400)}  `])]),
    ]);
    expect(turns.at(-1)!.skillRecords).toEqual([`hooks, 1 on screen: "${"x".repeat(200)}"`]);
  });

  it("a card line holding a newline or a tab stays on one line inside its quotes", () => {
    // The record is one "· " line of the app's note; a raw newline would open what reads as a new
    // line of that note, in words the app never wrote.
    const turns = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [header("hooks"), ...hookCards(["Stop buying\nplanners", "The\t9pm  rule"])]),
    ]);
    expect(turns.at(-1)!.skillRecords).toEqual(['hooks, 2 on screen: "Stop buying planners" · "The 9pm rule"']);
  });

  it("an input-request row and an unstamped line give no record and no tool run", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("can you remix this video for me")]),
      msg("assistant", [{ type: "input-request", props: { kind: "link", action: "remix" } }]),
      msg("assistant", [text("Paste the link to the video you want to remix.")]),
    ]);
    expect(turns).toEqual([
      { role: "user", text: "can you remix this video for me" },
      { role: "assistant", text: "Paste the link to the video you want to remix." },
    ]);
  });

  it("cards and a recorded result before the same line share ONE record turn, in stored order", () => {
    // A hooks run whose follow-up came back empty, then a Video Test run from the pill (that route
    // stores only its card), then a closing line.
    const cardsFirst = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [header("hooks"), ...hookCards(["Stop buying planners", "The 9pm rule"])]),
      msg("assistant", [{ type: "video-test-card", props: { craftScore: 61, dropLabel: "0:04" } }]),
      msg("assistant", [text("The test says your second beat drags.")]),
    ]);
    expect(cardsFirst.filter((t) => t.skillRecords)).toHaveLength(1);
    expect(cardsFirst).toEqual([
      { role: "user", text: "Generate hooks" },
      {
        role: "assistant",
        text: "",
        skillRecords: [
          'hooks, 2 on screen: "Stop buying planners" · "The 9pm rule"',
          "Video Test — craft 61/100; weak beat at 0:04",
        ],
      },
      { role: "assistant", text: "The test says your second beat drags." },
    ]);

    // The other order: a pill Test, then a refined hook (the refine route stores one card and no
    // user row), then the refine's note.
    const recordFirst = openChatPriorTurns([
      msg("assistant", [{ type: "video-test-card", props: { craftScore: 61, dropLabel: "0:04" } }]),
      msg("assistant", hookCards(["The 9pm rule, sharper"])),
      msg("assistant", [text("Sharper now: it opens on the time.")]),
    ]);
    expect(recordFirst).toEqual([
      {
        role: "assistant",
        text: "",
        skillRecords: ["Video Test — craft 61/100; weak beat at 0:04", 'hooks, 1 on screen: "The 9pm rule, sharper"'],
      },
      { role: "assistant", text: "Sharper now: it opens on the time." },
    ]);
  });

  it("two runs before one unstamped line give two record lines, in run order", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [header("hooks"), ...hookCards(["Stop buying planners", "The 9pm rule"])]),
      msg("assistant", [header("ideas"), ...ideaCards(["The 5am myth"])]),
      msg("assistant", [text("Both are on screen.")]),
    ]);
    expect(turns.flatMap((t) => t.skillRecords ?? [])).toEqual([
      'hooks, 2 on screen: "Stop buying planners" · "The 9pm rule"',
      'ideas, 1 on screen: "The 5am myth"',
    ]);
    expect(turns.filter((t) => t.toolRuns)).toHaveLength(0);
  });

  it("a stamped line still takes its cards as tool runs and leaves no record behind", () => {
    // The chat agent's own shape, with the run header the chat route now writes too.
    const turns = openChatPriorTurns([
      msg("user", [text("hooks for my sleep app")]),
      msg("assistant", [header("hooks"), ...hookCards(THREE)]),
      msg("assistant", [text("Three hooks are on screen.", "chat-agent")]),
    ]);
    expect(turns).toEqual([
      { role: "user", text: "hooks for my sleep app" },
      {
        role: "assistant",
        text: "Three hooks are on screen.",
        toolRuns: [{ name: "generate_hooks", cards: 3, topic: "hooks for my sleep app", lines: THREE }],
      },
    ]);
  });

  it("a run already announced never comes back as a record on a later turn", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("hooks for my sleep app")]),
      msg("assistant", hookCards(THREE)),
      msg("assistant", [text("Three hooks are on screen.", "chat-agent")]),
      msg("user", [text("which one first?")]),
      msg("assistant", [text("The 9pm rule.")]),
    ]);
    expect(turns.flatMap((t) => t.skillRecords ?? [])).toEqual([]);
  });

  it("MAX_RECORDS still caps one flush", () => {
    const turns = openChatPriorTurns([
      ...Array.from({ length: MAX_RECORDS }, () =>
        msg("assistant", [{ type: "video-test-card", props: { craftScore: 61 } }]),
      ),
      msg("assistant", [header("hooks"), ...hookCards(THREE)]),
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0]!.skillRecords).toHaveLength(MAX_RECORDS);
  });

  it("the cap of MAX_PRIOR_TURNS holds with a record turn at the end, keeping the newest", () => {
    const many = Array.from({ length: MAX_PRIOR_TURNS + 5 }, (_, i) =>
      msg(i % 2 === 0 ? "user" : "assistant", [text(`turn ${i}`)]),
    );
    const turns = openChatPriorTurns([...many, msg("assistant", [header("hooks"), ...hookCards(THREE)])]);
    expect(turns).toHaveLength(MAX_PRIOR_TURNS);
    expect(turns[0]!.text).toBe("turn 6");
    expect(turns.at(-1)).toEqual({ role: "assistant", text: "", skillRecords: [THREE_RECORD] });
  });
});

/**
 * END TO END through the real loop: the rows a skill-button run stores, the turns built here, and
 * the messages the chat model is actually sent. Only the model stream is scripted (it is the network
 * boundary). `generate_hooks` is BOUND, so had the cards gone out as `toolRuns` the loop would have
 * replayed them as a tool call of its own.
 */
describe("a skill-button run, as the chat model receives it", () => {
  it("arrives as the thread-state note quoting the hooks, with no tool call replayed", async () => {
    const priorTurns = openChatPriorTurns([
      msg("user", [text("Generate hooks")]),
      msg("assistant", [
        runHeaderBlock({ skill: "hooks", platform: "tiktok" }),
        { type: "hook-card", props: { hookLine: "Stop buying planners", rank: 1 } },
        { type: "hook-card", props: { hookLine: "The 9pm rule", rank: 2 } },
      ]),
      msg("assistant", [text("The 9pm rule names a time.")]),
    ]);

    const stream = vi.fn(async () =>
      (async function* () {
        yield { choices: [{ delta: { content: "The 9pm rule." } }] } as StreamChunk;
      })(),
    ) as unknown as StreamingChatComplete;
    const hooks: SkillTool = {
      name: "generate_hooks",
      skillKey: "hooks",
      schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
      run: vi.fn(async () => ({ blocks: [], warnings: [] })),
    };

    await runChatAgentStream(
      {
        ask: "which of these would you post first?",
        context: { platform: "tiktok", profileRow: null, audience: null },
        systemPrompt: "sys",
        priorTurns,
        onToken: vi.fn(),
        onBlock: vi.fn(),
      },
      { streamComplete: stream, model: "test-model", seed: 1, skills: [hooks] },
    );

    const { messages } = (stream as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![0] as {
      messages: Array<Record<string, unknown>>;
    };
    const note = messages.find(
      (m) => m.role === "user" && typeof m.content === "string" && m.content.startsWith("[Thread state"),
    );
    expect(note?.content).toContain('· hooks, 2 on screen: "Stop buying planners" · "The 9pm rule"');
    expect(messages.some((m) => m.role === "tool" || "tool_calls" in m)).toBe(false);
    // In thread order: the ask, then the note, then the closing line.
    const order = messages.map((m) => m.content);
    expect(order.indexOf("Generate hooks")).toBeLessThan(order.indexOf(note!.content));
    expect(order.indexOf(note!.content)).toBeLessThan(order.indexOf("The 9pm rule names a time."));
    expect(hooks.run).not.toHaveBeenCalled();
  });
});

/**
 * Part 2 (spec §4): the chat model's question panel travels with the turn that asked it, and the creator's answer
 * (a later user row carrying `answer`) is filled in, so the loop replays the ask_user call and its result. The
 * router's own panels are not replayed: the creator's next message carries what they picked.
 */
describe("openChatPriorTurns — ask-back panels", () => {
  const ASK_ID = "11111111-1111-4111-8111-111111111111";
  const questions = [{ question: "Which platform is this for?", header: "Platform", multi: false,
    options: [{ label: "TikTok", description: "Vertical, sound on." }, { label: "Instagram", description: "Reels." }] }];
  const modelAsk = { type: "ask-user", props: { askId: ASK_ID, origin: "model", questions, toolCallId: "c1" } };
  const answer = (t: string, picks: unknown[]) => ({ type: "markdown", props: { text: t, answer: { askId: ASK_ID, picks } } });

  it("a model panel rides the turn that asked it, with the creator's answer as labels", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("plan my week")]),
      msg("assistant", [modelAsk]),
      msg("assistant", [text("Quick question first.", "chat-agent")]),
      msg("user", [answer("TikTok", [{ q: 0, options: [0] }])]),
    ]);
    expect(turns).toEqual([
      { role: "user", text: "plan my week" },
      { role: "assistant", text: "Quick question first.", askUser: { toolCallId: "c1", questions, answer: [{ question: "Which platform is this for?", picked: ["TikTok"] }] } },
      { role: "user", text: "TikTok" },
    ]);
  });

  it("a panel with no line after it becomes its own turn before the creator's message", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("plan my week")]),
      msg("assistant", [modelAsk]),
      msg("user", [answer("Instagram, and duets", [{ q: 0, options: [1], other: "duets" }])]),
    ]);
    expect(turns[1]).toEqual({
      role: "assistant", text: "",
      askUser: { toolCallId: "c1", questions, answer: [{ question: "Which platform is this for?", picked: ["Instagram"], other: "duets" }] },
    });
    expect(turns[2]).toEqual({ role: "user", text: "Instagram, and duets" });
  });

  it("an unanswered panel followed by a typed message replays with answer null", () => {
    const turns = openChatPriorTurns([
      msg("user", [text("plan my week")]),
      msg("assistant", [modelAsk]),
      msg("assistant", [text("Quick question first.", "chat-agent")]),
      msg("user", [text("never mind, hooks about gyms")]),
    ]);
    expect(turns[1]!.askUser).toEqual({ toolCallId: "c1", questions, answer: null });
  });

  it("a panel at the very end of the thread is still a turn (the route fills in this message's answer)", () => {
    const turns = openChatPriorTurns([msg("user", [text("plan my week")]), msg("assistant", [modelAsk])]);
    expect(turns).toEqual([
      { role: "user", text: "plan my week" },
      { role: "assistant", text: "", askUser: { toolCallId: "c1", questions, answer: null } },
    ]);
  });

  it("an answer that does not fit the panel leaves it unanswered", () => {
    const turns = openChatPriorTurns([
      msg("assistant", [modelAsk]),
      msg("user", [answer("both", [{ q: 0, options: [0, 1] }])]),
    ]);
    expect(turns[0]!.askUser!.answer).toBeNull();
  });

  it("a router panel produces no askUser", () => {
    const routerAsk = {
      type: "ask-user",
      props: {
        askId: ASK_ID, origin: "router",
        questions: [{ question: "Make hooks about “gyms”, or just answer?", header: "Next step", multi: false,
          options: [{ label: "Make hooks", description: "Runs on “gyms”." }, { label: "Just answer", description: "Answer in the chat. Nothing runs." }] }],
        intents: [{ kind: "run", skill: "hooks", topic: "gyms" }, { kind: "chat", ask: "gym hooks?" }],
        other: { kind: "route" },
      },
    };
    const turns = openChatPriorTurns([
      msg("user", [text("gym hooks?")]),
      msg("assistant", [routerAsk]),
      msg("user", [answer("Make hooks", [{ q: 0, options: [0] }])]),
    ]);
    expect(turns).toEqual([
      { role: "user", text: "gym hooks?" },
      { role: "user", text: "Make hooks" },
    ]);
  });
});
