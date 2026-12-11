/**
 * route-audience.test.ts — POST /api/tools/remix/run runs for the audience the skills use (AUD-SYNC-01).
 *
 * Before: an unpinned chat ran Remix against General, while ideas/hooks/script (and the composer pill)
 * used the creator's last-used audience. Now the route resolves the audience the skills' way
 * (resolveThreadAudience): the chat's pin, else `user_settings.last_audience_id`, else General.
 *
 * The route, resolveThreadAudience, resolveUserAudience and getAudience are real. The stand-ins are the
 * I/O edges: the database (the in-memory store as the session client), the open-thread lookup, the
 * message writes, billing, and the remix runner (Apify + the models), which records the audience it is
 * handed.
 */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { RemixCardBlock } from "@/lib/tools/blocks";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn(), setThreadTitleIfEmpty: vi.fn(async () => false) }));
vi.mock("@/lib/threads/messages", () => ({ insertMessage: vi.fn(async () => ({ id: "msg-1" })) }));
vi.mock("@/lib/tools/runners/remix-runner", () => ({ runRemixPipeline: vi.fn() }));
vi.mock("@/lib/remix/blueprint-repo", () => ({ insertBlueprint: vi.fn() }));
vi.mock("@/lib/billing/credit-gate", () => ({
  creditGate: vi.fn(async () => ({ refusal: null, verdict: { tier: "pro" } })),
  billUsage: vi.fn(async () => {}),
}));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { runRemixPipeline } from "@/lib/tools/runners/remix-runner";
import { POST } from "@/app/api/tools/remix/run/route";

const USER = "user-1";

/** A calibrated audience row, as the `audiences` table stores it. */
const audienceRow = (id: string, name: string) => ({
  id,
  user_id: USER,
  name,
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
  profile: null,
  calibration: null,
  creator_persona: null,
  signature: null,
  created_at: "2026-06-19T00:00:00Z",
  updated_at: "2026-06-19T00:00:00Z",
});
const LAST_USED = audienceRow("aud-last", "Skincare Buyers");
const PINNED = audienceRow("aud-pin", "Gym Beginners");

const card = (): RemixCardBlock => ({
  type: "remix-card",
  props: {
    adaptedHook: "The real reason beginners quit",
    angle: "Cold open",
    whoItsFor: "Beginner creators",
    formatBorrowed: "open-loop cold open",
    sourceDecode: { hookPattern: "A question", structure: "Open, payoff", theTurn: "The pivot", emotionalBeat: "Competence" },
    band: "Strong",
    fraction: "7/10 stop",
    scrollQuote: "This made me stop.",
    model: "sim1-flash",
  },
});

let session: FakeMessagesDb;

function chat(activeAudienceId: string | null) {
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: "thread-1", user_id: USER, active_audience_id: activeAudienceId });
}

/** Run Remix and return the audience the runner was handed. */
async function remixAudience(): Promise<{ id: string; name: string; is_general: boolean }> {
  const res = await POST(
    new Request("http://localhost/api/tools/remix/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://www.tiktok.com/@maker/video/7300000000000000001" }),
    }),
  );
  expect(res.status).toBe(200);
  await res.text();
  expect(runRemixPipeline).toHaveBeenCalledTimes(1);
  return (runRemixPipeline as Mock).mock.calls[0]![0].audience;
}

beforeEach(() => {
  vi.clearAllMocks();
  session = fakeMessagesDb();
  session.tables.audiences = [LAST_USED, PINNED];
  (createClient as Mock).mockResolvedValue({
    ...session.client,
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: USER } } })) },
  });
  (createServiceClient as Mock).mockReturnValue(fakeMessagesDb().client);
  (runRemixPipeline as Mock).mockResolvedValue({ blocks: [card()], warnings: [], blueprint: null });
});

describe("POST /api/tools/remix/run — the run's audience (AUD-SYNC-01)", () => {
  it("an unpinned chat runs for the creator's last-used audience, not General", async () => {
    chat(null);
    session.tables.user_settings = [{ user_id: USER, last_audience_id: LAST_USED.id }];

    const audience = await remixAudience();

    expect(audience.id).toBe("aud-last");
    expect(audience.name).toBe("Skincare Buyers");
  });

  it("a pinned chat runs for its own pin, whatever was picked last", async () => {
    chat(PINNED.id);
    session.tables.user_settings = [{ user_id: USER, last_audience_id: LAST_USED.id }];

    const audience = await remixAudience();

    expect(audience.id).toBe("aud-pin");
  });

  it("an unpinned chat with no pick on file runs for General", async () => {
    chat(null);

    const audience = await remixAudience();

    expect(audience.is_general).toBe(true);
  });
});
