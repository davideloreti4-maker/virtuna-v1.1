import { callRound, post, readAll, script, textRound } from "./turn-harness";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Route } from "@/lib/tools/router/route-schema";

/**
 * route-chat-card-log.test.ts — the `chat card` log line (Task 17, Part D): at the end of a turn that called emit_card,
 * one line with the turn id, how many emit_card calls it made, how many showed a card, and each failure's class code.
 * Codes only: no error text, no model text, no user text. Real: the route, the loop, the emit_card handler. Faked: the
 * router's model call and the harness's I/O.
 */
vi.mock("@/lib/tools/router/router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tools/router/router")>()),
  routeTurn: vi.fn(),
}));
import { routeTurn } from "@/lib/tools/router/router";

const TURN = "3c9e7a10-1a2b-4c3d-8e4f-5a6b7c8d9e01";
const ASK = "a face or a caption first, which keeps people watching?";
const chatRoute: Route = {
  route: "chat",
  topic: null,
  count: null,
  source: null,
  anchor: null,
  rewrite: false,
  also_answer: false,
  missing: [],
  confidence: 0.95,
};
// Invented cards. The bad one breaks its recipe (no `comparison` slot); its error text names the slot.
const GOOD = {
  recipe: "comparison",
  deliverable: { kind: "claim", text: "Faces hold, text stops" },
  body: [{ kind: "comparison", columns: [{ title: "Face", points: ["Holds"] }, { title: "Text", points: ["Stops"] }] }],
};
const BAD = { recipe: "comparison", deliverable: { kind: "claim", text: "Faces hold" }, body: [{ kind: "note", text: "Try both." }] };
const PROSE = "Faces hold longer, text stops the scroll.";

/** The `chat card` lines this turn logged, as their JSON payloads. */
async function cardLines(rounds: Parameters<typeof script>[0]) {
  const logs = vi.spyOn(console, "log").mockImplementation(() => {});
  script(rounds);
  await readAll(await post({ ask: ASK, turnId: TURN }));
  const lines = logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes(" chat card "));
  logs.mockRestore();
  return lines;
}
const payload = (line: string) => JSON.parse(line.slice(line.indexOf("{"))) as Record<string, unknown>;

beforeEach(() => {
  (routeTurn as Mock).mockReset();
  (routeTurn as Mock).mockResolvedValue({ route: chatRoute, ms: 7 });
  vi.stubEnv("COMPOSED_CARDS", "true");
});

describe("the chat card log", () => {
  it.each(["on", ""])("CHAT_ROUTER=%j: a failed card then a shown one logs one line of counts and codes", async (router) => {
    vi.stubEnv("CHAT_ROUTER", router);
    const lines = await cardLines([callRound("emit_card", { cards: [BAD] }), callRound("emit_card", { cards: [GOOD] }), textRound(PROSE)]);
    expect(lines).toHaveLength(1);
    const p = payload(lines[0]!);
    expect(p).toMatchObject({ turnId: TURN, calls: 2, shown: 1, failures: ["invalid"] });
    // Codes only: nothing the model wrote, nothing the creator typed, no handler error text.
    expect(lines[0]).not.toContain("comparison");
    expect(lines[0]).not.toContain("Faces");
    expect(lines[0]).not.toContain("caption");
    expect(Object.keys(p).filter((k) => !["module", "turnId", "calls", "shown", "failures"].includes(k))).toEqual([]);
  });

  it("an app-recipe card under the router logs its code", async () => {
    vi.stubEnv("CHAT_ROUTER", "on");
    const hookSet = { recipe: "hook-set", deliverable: { kind: "line", text: "I quit sugar." }, body: [{ kind: "note", text: "Fast." }] };
    const lines = await cardLines([callRound("emit_card", { cards: [hookSet] }), textRound(PROSE)]);
    expect(payload(lines[0]!)).toMatchObject({ calls: 1, shown: 0, failures: ["app-recipe"] });
  });

  it("a turn that never called emit_card logs no chat card line", async () => {
    vi.stubEnv("CHAT_ROUTER", "on");
    expect(await cardLines([textRound(PROSE)])).toEqual([]);
  });
});
