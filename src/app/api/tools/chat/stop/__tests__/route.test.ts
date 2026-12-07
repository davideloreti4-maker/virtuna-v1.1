// src/app/api/tools/chat/stop/__tests__/route.test.ts
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
import { createClient } from "@/lib/supabase/server";
import { __resetStopFlagsForTests, readStopFlag } from "@/lib/threads/stop-flags";
import { POST } from "../route";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const req = (body: unknown) =>
  new Request("http://localhost/api/tools/chat/stop", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
const signedIn = (id: string | null) =>
  (createClient as Mock).mockResolvedValue({ auth: { getUser: async () => ({ data: { user: id ? { id } : null } }) } });

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  // Hermetic: no real Upstash from the shell; the in-process map stands in, as in local dev.
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  __resetStopFlagsForTests();
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/tools/chat/stop", () => {
  it("sets the flag for the signed-in user's turn", async () => {
    signedIn("u1");
    expect((await POST(req({ turnId: TURN }))).status).toBe(204);
    expect(await readStopFlag("u1", TURN)).toBe("set");
  });

  it("refuses a visitor and a malformed turnId", async () => {
    signedIn(null);
    expect((await POST(req({ turnId: TURN }))).status).toBe(401);
    signedIn("u1");
    expect((await POST(req({ turnId: "t1" }))).status).toBe(400);
  });

  it("refuses a null body as a bad request, not a crash", async () => {
    signedIn("u1");
    expect((await POST(req(null))).status).toBe(400);
  });
});
