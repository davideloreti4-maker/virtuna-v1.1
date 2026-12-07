/**
 * route-audience-bundle.test.ts — the chat's own bundle carries the selected audience.
 *
 * The route resolved the thread's audience and handed it to the generators, but the bundle the
 * chat model itself reads was assembled with no audience at all: a reply in words ignored the
 * audience picked in the field. These read the bundle the route hands to the agent loop.
 *
 * The real route, the real audience resolution and line builders and the real bundle assembler.
 * The stand-ins are the database (the session client, the thread, the stored messages) and the
 * agent loop's model run: it loads its model client with `require()`, which cannot be swapped
 * here, so the loop is stood in for at the route's edge and records the bundle it is handed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn(() => ({})) }));
vi.mock("@/lib/threads/threads", () => ({
  createOpenThreadLazy: vi.fn(),
  getOpenThread: vi.fn(),
  setThreadTitleIfEmpty: vi.fn(async () => false),
}));
vi.mock("@/lib/threads/messages", () => {
  const insertMessage = vi.fn(async (..._args: unknown[]) => ({ id: "msg-1" }));
  return {
    insertMessage,
    // The turn's rows go through the insert-once helper (turn durability); same stub write.
    insertMessageOnce: async (_id: string, threadId: string, role: string, blocks: unknown[], kcGenVersion?: string) => ({
      inserted: true,
      row: await insertMessage(threadId, role, blocks, kcGenVersion),
    }),
    insertUserTurnUnlessRepeat: vi.fn(async () => {}),
    loadMessages: vi.fn(async () => []),
  };
});
vi.mock("@/lib/tools/chat-agent-loop", async (importOriginal) => ({
  sanitizeCards: (await importOriginal<typeof import("@/lib/tools/chat-agent-loop")>()).sanitizeCards,
  runChatAgentStream: vi.fn(),
}));

import { createClient } from "@/lib/supabase/server";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { runChatAgentStream } from "@/lib/tools/chat-agent-loop";
import { assembleBundle } from "@/lib/kc/assembler";
import type { ProfileRow } from "@/lib/kc/profile-role-map";
import { POST } from "@/app/api/tools/chat/route";

const USER = { id: "user-1" };
const ASK = "Why did my last video lose people in the first seconds?";

const PROFILE = {
  niche_primary: "skincare",
  niche_sub: null,
  target_audience: { age_range: "18-25", gender_skew: null, geo: null, language: null },
  primary_goal: null,
  past_wins: null,
  past_flops: null,
  target_platforms: ["tiktok"],
} as unknown as ProfileRow;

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
  creator_persona: {
    content_description: "Short skincare routines filmed at a bathroom mirror",
    context: "Speaks to first-time buyers in a calm, plain voice",
    writing_style_sample: "",
    format_signature: "",
  },
  signature: null,
  created_at: "2026-06-19T00:00:00Z",
  updated_at: "2026-06-19T00:00:00Z",
};

const AUDIENCE_LINE = "Answer for this audience — Because: your tiktok audience — hot-leaning · converter · skeptic";
const CREATOR_STEER =
  "Creator — Short skincare routines filmed at a bathroom mirror. Speaks to first-time buyers in a calm, plain voice";

/** The session client: each table answers with its one row (or none). */
function sessionClient(tables: Record<string, unknown>) {
  (createClient as Mock).mockResolvedValue({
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

/** POST the ask and give back the bundle the route handed to the agent loop. */
async function bundleFor(ask: string): Promise<string> {
  const res = await POST(
    new Request("http://localhost/api/tools/chat", {
      method: "POST",
      body: JSON.stringify({ ask, platform: "tiktok" }),
      headers: { "Content-Type": "application/json" },
    }),
  );
  expect(await res.text()).toContain("event: done");
  expect(runChatAgentStream).toHaveBeenCalledTimes(1);
  return ((runChatAgentStream as Mock).mock.calls[0]![0] as { ask: string }).ask;
}

describe("POST /api/tools/chat: the chat's own bundle and the selected audience", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CHAT_AGENT_DISPATCH = "true";
    (runChatAgentStream as Mock).mockResolvedValue({ text: "Because the first shot is a logo.", skillRuns: [], uiBlocks: [], toolCalls: [] });
  });
  afterEach(() => {
    delete process.env.CHAT_AGENT_DISPATCH;
  });

  it("a calibrated audience: the bundle carries the audience line and the creator steer", async () => {
    sessionClient({ creator_profiles: PROFILE, audiences: AUDIENCE_ROW });
    (createOpenThreadLazy as Mock).mockResolvedValue({ id: "thread-1", user_id: USER.id, active_audience_id: AUDIENCE_ROW.id });

    const bundle = await bundleFor(ASK);

    expect(bundle).toContain(AUDIENCE_LINE);
    expect(bundle).toContain(CREATOR_STEER);
    // The same two lines the generators fold in, in the bundle's fenced overrides section.
    expect(bundle).toBe(
      assembleBundle(
        { ask: ASK, platform: "tiktok", mode: "chat", modeLabel: "copilot", overrides: `${AUDIENCE_LINE}\n${CREATOR_STEER}` },
        PROFILE,
      ),
    );
  });

  it("General (no audience pinned, none last used): the bundle is what it was, byte for byte", async () => {
    sessionClient({ creator_profiles: PROFILE });
    (createOpenThreadLazy as Mock).mockResolvedValue({ id: "thread-1", user_id: USER.id, active_audience_id: null });

    const bundle = await bundleFor(ASK);

    expect(bundle).toBe(assembleBundle({ ask: ASK, platform: "tiktok", mode: "chat", modeLabel: "copilot" }, PROFILE));
    expect(bundle).not.toContain("Per-request overrides");
    expect(bundle).not.toContain("Creator — ");
  });

  it("the locked General audience, pinned on the thread: the same bundle as no audience", async () => {
    sessionClient({ creator_profiles: PROFILE });
    (createOpenThreadLazy as Mock).mockResolvedValue({ id: "thread-1", user_id: USER.id, active_audience_id: "general" });

    const bundle = await bundleFor(ASK);

    expect(bundle).toBe(assembleBundle({ ask: ASK, platform: "tiktok", mode: "chat", modeLabel: "copilot" }, PROFILE));
  });
});
