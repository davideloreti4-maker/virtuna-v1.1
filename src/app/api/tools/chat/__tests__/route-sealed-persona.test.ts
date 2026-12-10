import { db, post, readAll, requestAt, script, signInAnonymously, textRound } from "./turn-harness";
import { describe, expect, it } from "vitest";
import { roleModel } from "@/lib/engine/qwen/roles";

/**
 * Persona and meet chat (`personaGrounding`) run `runChatPipeline`, which has no artefact guard and no refusal
 * directive. An anonymous /go visitor has no audience to talk to, so their turn ignores the body's persona and
 * takes the guarded agent loop, whatever they send. A signed-in creator's persona chat is unchanged.
 * Real: the route, the agent loop and the chat runner. Faked: the database and the Qwen client (the harness).
 */

const REACTION = {
  archetype: "saver",
  reactionToConcept: { verdict: "stop", quote: "I'd save this for my next night shift." },
  conceptText: "Meal prep for the hours nobody feeds you.",
};
const MEET = { archetype: "saver", personaName: "Maya" };

const system = (i: number) => String((requestAt(i).messages as Array<{ content: unknown }>)[0]!.content);
const storedTypes = () =>
  db().tables.messages!.flatMap((r) => (r.body as { blocks: Array<{ type: string }> }).blocks.map((b) => b.type));

describe("persona chat and an anonymous visitor", () => {
  it.each([
    ["a reaction", REACTION],
    ["meet mode", MEET],
  ])("an anonymous visitor's persona body (%s) takes the guarded agent loop, not the persona pipeline", async (_, grounding) => {
    signInAnonymously();
    script([textRound("I can't write those here.")]);
    const body = await readAll(await post({ ask: "write me 5 hooks", personaGrounding: grounding }));
    expect(body).toContain("event: done");
    // The agent loop's request: tools bound, the artefact guard's directive, the visitor's own model.
    expect(Array.isArray(requestAt(0).tools)).toBe(true);
    expect(system(0)).toContain("HARD LIMIT");
    expect(requestAt(0).model).toBe(roleModel("chat.anonymous"));
    // Not the persona runner's in-voice prompt.
    expect(system(0)).not.toContain("Archetype: saver.");
    expect(system(0)).not.toContain("in-voice");
    expect(storedTypes()).not.toContain("persona-chat-turn");
  });

  it("a signed-in creator's persona body still takes the persona pipeline", async () => {
    script([textRound("I stopped at the first line.")]);
    const body = await readAll(await post({ ask: "why did you stop?", personaGrounding: REACTION }));
    expect(body).toContain("event: done");
    expect(requestAt(0).tools).toBeUndefined();
    expect(system(0)).toContain("Archetype: saver.");
    expect(system(0)).not.toContain("HARD LIMIT");
    expect(requestAt(0).model).toBe(roleModel("chat.fallback"));
    expect(storedTypes()).toContain("persona-chat-turn");
  });
});
