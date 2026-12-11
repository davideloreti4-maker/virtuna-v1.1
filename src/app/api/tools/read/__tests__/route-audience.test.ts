/**
 * route-audience.test.ts — the default Read (no `audienceIds`) reads the audience the skills use
 * (AUD-SYNC-01).
 *
 * Before: an unpinned chat read General, while ideas/hooks/script (and the composer pill) used the
 * creator's last-used audience. Now an unpinned chat reads `user_settings.last_audience_id` (else
 * General), the skills' rule (resolveThreadAudience); a pinned chat reads its pin, as before.
 *
 * The route, resolveThreadAudience, resolveUserAudience and getAudience are real. The stand-ins are the
 * I/O edges: the database (the in-memory store as the session client), the open-thread lookup, the
 * message write, billing, and the Flash read (a model call), which records the audiences it is handed.
 */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { MultiAudienceReadBlock } from "@/lib/tools/blocks";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn() }));
vi.mock("@/lib/threads/messages", () => ({ insertMessage: vi.fn(async () => undefined) }));
vi.mock("@/lib/engine/flash/two-audience-read", () => ({ runTwoAudienceRead: vi.fn() }));
vi.mock("@/lib/billing/credit-gate", () => ({
  creditGate: vi.fn(async () => ({ refusal: null, verdict: { tier: "pro" } })),
  billUsage: vi.fn(async () => {}),
}));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));

import { createClient } from "@/lib/supabase/server";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { runTwoAudienceRead } from "@/lib/engine/flash/two-audience-read";
import { POST } from "../route";

const USER = "user-1";

/** A calibrated audience row, as the `audiences` table stores it. */
const audienceRow = (id: string, name: string) => ({
  id,
  user_id: USER,
  name,
  type: "target",
  platform: "tiktok",
  goal_label: "Grow my following",
  goal_intent: "grow",
  mode: "socials",
  success_criterion: null,
  custom_context: [],
  is_general: false,
  is_preset: false,
  source_account_id: null,
  fyp: 0.5,
  niche: 0.3,
  loyalist: 0.15,
  cross_niche: 0.05,
  personas: [],
  profile: null,
  calibration: null,
  creator_persona: null,
  signature: null,
  created_at: "2026-06-01T00:00:00Z",
  updated_at: "2026-06-01T00:00:00Z",
});
const LAST_USED = audienceRow("aud-last", "Skincare Buyers");
const PINNED = audienceRow("aud-pin", "Gym Beginners");

const READ_BLOCK: MultiAudienceReadBlock = {
  type: "multi-audience-read",
  props: {
    audiences: [
      { name: "A", band: "Strong", fraction: "8/10 stop", interpretation: "Lands.", lever: "Keep it.", whoNotFor: "", personas: [] },
    ],
    model: "sim1-flash",
  },
};

let session: FakeMessagesDb;

function chat(activeAudienceId: string | null) {
  (createOpenThreadLazy as Mock).mockResolvedValue({
    id: "thread-1",
    type: "open",
    user_id: USER,
    reading_id: null,
    active_audience_id: activeAudienceId,
  });
}

/** Run the default Read and return the audiences the Flash read was handed. */
async function readAudiences(): Promise<Array<{ id: string; name: string; is_general: boolean }>> {
  const res = await POST(
    new Request("http://localhost/api/tools/read", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ concept: "a calm morning routine" }),
    }),
  );
  expect(res.status).toBe(200);
  expect(runTwoAudienceRead).toHaveBeenCalledTimes(1);
  return (runTwoAudienceRead as Mock).mock.calls[0]![1];
}

beforeEach(() => {
  vi.clearAllMocks();
  session = fakeMessagesDb();
  session.tables.audiences = [LAST_USED, PINNED];
  (createClient as Mock).mockResolvedValue({
    ...session.client,
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: USER } }, error: null })) },
  });
  (runTwoAudienceRead as Mock).mockResolvedValue(READ_BLOCK);
});

describe("POST /api/tools/read — the default Read's audience (AUD-SYNC-01)", () => {
  it("an unpinned chat reads the creator's last-used audience, alone, not General", async () => {
    chat(null);
    session.tables.user_settings = [{ user_id: USER, last_audience_id: LAST_USED.id }];

    const audiences = await readAudiences();

    expect(audiences).toHaveLength(1);
    expect(audiences[0]!.id).toBe("aud-last");
  });

  it("a pinned chat reads its own pin, whatever was picked last", async () => {
    chat(PINNED.id);
    session.tables.user_settings = [{ user_id: USER, last_audience_id: LAST_USED.id }];

    const audiences = await readAudiences();

    expect(audiences.map((a) => a.id)).toEqual(["aud-pin"]);
  });

  it("an unpinned chat with no pick on file reads General", async () => {
    chat(null);

    const audiences = await readAudiences();

    expect(audiences).toHaveLength(1);
    expect(audiences[0]!.is_general).toBe(true);
  });
});
