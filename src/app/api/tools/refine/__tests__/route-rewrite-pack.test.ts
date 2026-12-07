/**
 * route-rewrite-pack.test.ts — POST /api/tools/refine, read at the model's end: what the writer is
 * actually sent when a creator asks to rewrite one card.
 *
 * The real route, the real hooks and ideas runners and the real bundle assembler. The stand-ins are
 * the edges that cannot run here: the database (the session client, the thread, the stored
 * messages, the credit ledger) and the model client, which records each request it is sent.
 *
 * What these hold:
 *   - the original card rides as the pack to rewrite, for a hook AND for an idea (the idea used to
 *     ride nowhere, so the run wrote four strangers; the hook rode as "the idea these hooks develop");
 *   - a hook refine asks for one hook;
 *   - a thread with no audience pinned refines under the creator's last-used audience;
 *   - the stream reports only the stage that happens;
 *   - the closing note is not asked to report a simulation that never ran.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn() }));
vi.mock("@/lib/threads/messages", () => ({ insertMessage: vi.fn(async () => ({ id: "msg-1" })) }));
vi.mock("@/lib/billing/credit-gate", () => ({
  creditGate: vi.fn(async () => ({ refusal: null, verdict: { tier: "pro" } })),
  billUsage: vi.fn(async () => {}),
}));
vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(),
  QWEN_SEED: 7,
  QWEN_REASONING_MODEL: "qwen3.7-plus",
  QWEN_FAST_MODEL: "qwen3.6-flash",
}));

import { createClient } from "@/lib/supabase/server";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { getQwenClient } from "@/lib/engine/qwen/client";
import { buildRefineAnchor } from "@/lib/tools/refine";
import type { HookCardBlock, IdeaCardBlock } from "@/lib/tools/blocks";
import { POST } from "@/app/api/tools/refine/route";

const USER = { id: "user-1" };

const ORIGINAL_HOOK = {
  hookLine: "I meal prepped for a week on eleven dollars",
  audienceArchetype: "",
  mechanism: "A number that sounds too low to be true.",
  seedHook: "I meal prepped for a week on eleven dollars",
  rank: 2,
  band: "Mixed",
  fraction: "5/10 stop",
  scrollQuote: "",
  model: "sim1-flash",
  channel: "spoken",
} as HookCardBlock["props"];

const ORIGINAL_IDEA = {
  title: "The Two-Hour Study Lie",
  angle: "Short sessions stick better.",
  whyItFits: "It fits what your audience already watches.",
  mechanism: "Turns a habit into a question.",
  seedHook: "I studied two hours a day for a month.",
  needsTake: false,
  topic: "Studying",
  take: "",
  format: null,
  band: "Mixed",
  fraction: "5/10 stop",
  scrollQuote: "",
  model: "sim1-flash",
} as IdeaCardBlock["props"];

/** A calibrated audience row, as the `audiences` table stores it. */
const AUDIENCE_ROW = {
  id: "aud-1",
  user_id: USER.id,
  name: "Skincare Buyers",
  type: "target",
  platform: "tiktok",
  goal_label: "Drive sales",
  goal_intent: "sell",
  mode: "socials",
  success_criterion: null,
  custom_context: [],
  is_general: false,
  is_preset: false,
  source_account_id: null,
  fyp: 0.4,
  niche: 0.4,
  loyalist: 0.15,
  cross_niche: 0.05,
  personas: [],
  profile: { temperature_mix: { cold: 0.2, warm: 0.3, hot: 0.5 }, top_dispositions: ["converter", "skeptic"], follower_tier: null },
  calibration: null,
  creator_persona: null,
  signature: null,
  created_at: "2026-06-19T00:00:00Z",
  updated_at: "2026-06-19T00:00:00Z",
};

/** The session client: each table answers with its one row (or none). */
function sessionClient(tables: Record<string, unknown> = {}) {
  (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: USER } }) },
    from: (table: string) => {
      const row = tables[table] ?? null;
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: row, error: null }),
        single: async () => ({ data: row, error: row ? null : { code: "PGRST116", message: "no rows" } }),
      };
      return query;
    },
  });
}

type Sent = { stream?: boolean; messages: { role: string; content: string }[] };

/** The model client: writes the cards asked for, then streams the closing note. Keeps every request. */
function model() {
  const create = vi.fn(async (params: Sent) => {
    if (params.stream) {
      return {
        [Symbol.asyncIterator]: async function* () {
          yield { choices: [{ delta: { content: "Tighter now: it opens on the number." } }] };
        },
      };
    }
    const item = (i: number) => ({
      hookLine: `Rewritten hook ${i + 1}`,
      title: `Rewritten idea ${i + 1}`,
      angle: `Angle ${i + 1}`,
      mechanism: `Why version ${i + 1} holds attention`,
      seedHook: `Seed ${i + 1}`,
      channel: "spoken",
      needsTake: false,
      topic: "Studying",
      take: "",
      format: null,
      personaStops: 6,
      stopQuote: `Quote ${i + 1}`,
    });
    const items = Array.from({ length: 5 }, (_, i) => item(i));
    return { choices: [{ message: { content: JSON.stringify({ hooks: items, ideas: items.slice(0, 4) }) } }] };
  });
  (getQwenClient as ReturnType<typeof vi.fn>).mockReturnValue({ chat: { completions: { create } } });
  const part = (call: Sent | undefined, role: string) => call?.messages.find((m) => m.role === role)?.content ?? "";
  return {
    /** The writing call: its system prompt and its user message (the bundle). */
    written: () => {
      const call = create.mock.calls.map(([p]) => p).find((p) => !p.stream);
      return { system: part(call, "system"), user: part(call, "user") };
    },
    /** The closing note's own prompt. */
    note: () => part(create.mock.calls.map(([p]) => p).find((p) => p.stream), "user"),
  };
}

async function refine(body: unknown): Promise<string> {
  const res = await POST(
    new Request("http://localhost/api/tools/refine", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
  );
  expect(res.status).toBe(200);
  return res.text();
}

const hookRefine = () => ({
  skill: "hooks",
  instruction: "make hook 2 punchier",
  anchor: buildRefineAnchor(ORIGINAL_HOOK, "make hook 2 punchier"),
  cardRef: 2,
});
const ideaRefine = () => ({
  skill: "idea",
  instruction: "tighten idea 2",
  anchor: buildRefineAnchor(ORIGINAL_IDEA, "tighten idea 2"),
  cardRef: 2,
});

describe("POST /api/tools/refine: what the writer is sent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionClient();
    (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "thread-1", user_id: USER.id, active_audience_id: null });
  });

  it("a hook: the original line is the one hook to rewrite, and one hook is asked for", async () => {
    const sent = model();
    const raw = await refine(hookRefine());

    const { system, user } = sent.written();
    expect(user).toContain("REWRITE these exact hooks");
    expect(user).toContain(`1. ${ORIGINAL_HOOK.hookLine}`);
    expect(user).toContain("make hook 2 punchier");
    // Not as the idea a fresh pack develops.
    expect(user).not.toContain("the chosen idea these hooks develop");
    expect(system).toContain('Return a "hooks" array of exactly 1 ');
    expect(raw).toContain("event: content");
    expect(raw).toContain("Rewritten hook 1");
  });

  it("an idea: the original idea is the one idea to rewrite", async () => {
    const sent = model();
    const raw = await refine(ideaRefine());

    const { user } = sent.written();
    expect(user).toContain("REWRITE these exact ideas");
    expect(user).toContain(`1. ${ORIGINAL_IDEA.title} — ${ORIGINAL_IDEA.angle}`);
    expect(user).toContain("tighten idea 2");
    expect(raw).toContain("event: content");
  });

  it("a thread with no audience pinned refines under the creator's last-used audience", async () => {
    sessionClient({ user_settings: { last_audience_id: AUDIENCE_ROW.id }, audiences: AUDIENCE_ROW });
    const sent = model();
    await refine(hookRefine());

    expect(sent.written().user).toContain("Generate for this audience — Because: your tiktok audience — hot-leaning · converter · skeptic");
  });

  it("reports only the stage that happens: no self-judge, simulation or ranking step", async () => {
    model();
    const raw = await refine(hookRefine());

    const stages = raw
      .split("\n\n")
      .filter((frame) => frame.startsWith("event: stage"))
      .map((frame) => JSON.parse(frame.slice(frame.indexOf("data: ") + 6)) as { name: string; status: string });
    expect(stages).toEqual([
      { name: "Generating", status: "active" },
      { name: "Generating", status: "done" },
    ]);
  });

  const BOTH: [string, () => Record<string, unknown>][] = [
    ["a hook", hookRefine],
    ["an idea", ideaRefine],
  ];
  it.each(BOTH)("the closing note for %s is not asked about a simulation or a score", async (_name, body) => {
    const sent = model();
    await refine(body());

    const note = sent.note();
    expect(note).not.toBe("");
    expect(note).not.toMatch(/simulat/i);
    expect(note).not.toMatch(/\bscore\b/i);
    expect(note).not.toContain("5/10");
    expect(note).not.toContain("6/10");
  });
});
