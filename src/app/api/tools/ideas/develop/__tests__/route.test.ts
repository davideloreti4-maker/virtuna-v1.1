/**
 * route.test.ts — POST /api/tools/ideas/develop ("Write hooks" from a saved idea or a remix card).
 *
 * The real route, the real hooks runner and the real bundle assembler. The stand-ins are the edges
 * that cannot run here: the database (the session client, the thread, the stored messages, the
 * credit ledger) and the model client, which records the request it is sent.
 *
 * What these hold:
 *   - the run is written for the thread's audience (it used to run as General, whatever was picked);
 *   - a run that comes back with no hooks is not billed and stores no answer, and the caller gets
 *     an error it can show (it used to bill and store a message holding only the run's stamp).
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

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
import { insertMessage } from "@/lib/threads/messages";
import { billUsage } from "@/lib/billing/credit-gate";
import { getQwenClient } from "@/lib/engine/qwen/client";
import { POST } from "@/app/api/tools/ideas/develop/route";

const USER = { id: "user-1" };
const IDEA = "The Two-Hour Study Lie — Short sessions stick better.";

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

type Sent = { messages: { role: string; content: string }[] };

/** The model client: answers with `count` hooks and keeps the request it was sent. */
function modelAnswering(count: number) {
  const create = vi.fn(async (_params: Sent) => ({
    choices: [
      {
        message: {
          content: JSON.stringify({
            hooks: Array.from({ length: count }, (_, i) => ({
              hookLine: `Hook line ${i + 1} about studying in short sessions`,
              mechanism: `Why hook ${i + 1} holds attention`,
              seedHook: `Seed ${i + 1}`,
              channel: "spoken",
              needsTake: false,
              personaStops: 6,
              stopQuote: `Quote ${i + 1}`,
            })),
          }),
        },
      },
    ],
  }));
  (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create } } });
  return { user: () => create.mock.calls[0]![0].messages.find((m) => m.role === "user")!.content };
}

function develop() {
  return POST(
    new Request("http://localhost/api/tools/ideas/develop", {
      method: "POST",
      body: JSON.stringify({ anchor: IDEA, platform: "tiktok" }),
      headers: { "Content-Type": "application/json" },
    }),
  );
}

/** The stored messages, as [role, blocks]. */
const stored = () => (insertMessage as Mock).mock.calls.map(([, role, blocks]) => [role, blocks] as [string, { type: string; props: Record<string, unknown> }[]]);

describe("POST /api/tools/ideas/develop", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionClient();
    (createOpenThreadLazy as Mock).mockResolvedValue({ id: "thread-1", user_id: USER.id, active_audience_id: null });
  });

  it("writes for the thread's audience, and the stored run names it", async () => {
    sessionClient({ audiences: AUDIENCE_ROW });
    (createOpenThreadLazy as Mock).mockResolvedValue({ id: "thread-1", user_id: USER.id, active_audience_id: AUDIENCE_ROW.id });
    const model = modelAnswering(5);

    const res = await develop();

    expect(res.status).toBe(200);
    expect(model.user()).toContain("Generate for this audience — Because: your tiktok audience — hot-leaning · converter · skeptic");
    const answer = stored().find(([role]) => role === "assistant")!;
    expect(answer[1][0]).toEqual({ type: "run-header", props: { skill: "hooks", audienceLabel: "Skincare Buyers", platform: "tiktok" } });
  });

  it("a thread with no audience pinned uses the creator's last-used audience", async () => {
    sessionClient({ user_settings: { last_audience_id: AUDIENCE_ROW.id }, audiences: AUDIENCE_ROW });
    const model = modelAnswering(5);

    await develop();

    expect(model.user()).toContain("Generate for this audience — ");
  });

  it("a run with hooks: stored under its stamp and billed once", async () => {
    modelAnswering(5);

    const res = await develop();

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ threadId: "thread-1", messageId: "msg-1" });
    const answer = stored().find(([role]) => role === "assistant")!;
    expect(answer[1].map((b) => b.type)).toEqual(["run-header", ...Array(5).fill("hook-card")]);
    expect(billUsage).toHaveBeenCalledTimes(1);
  });

  it("a run with no hooks: not billed, no answer stored, and an error the caller can show", async () => {
    modelAnswering(0);

    const res = await develop();

    expect(res.ok).toBe(false);
    const body = (await res.json()) as { error?: string; messageId?: string };
    expect(body.error).toBe("No hooks came back this time. You were not charged, so try again.");
    expect(body.messageId).toBeUndefined();
    expect(billUsage).not.toHaveBeenCalled();
    expect(stored().filter(([role]) => role === "assistant")).toEqual([]);
  });
});
