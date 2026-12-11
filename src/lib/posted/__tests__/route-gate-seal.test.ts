/** After posting's gate (route-gate.ts): an anonymous buyer with a trial passes; an anonymous visitor without one is 404. */
import { describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => h.client }));

import { postedGate } from "../route-gate";

const ANON = { id: "u1", is_anonymous: true };
const as = (subs: Row[]) => {
  h.client = fakeDb({ user_subscriptions: subs }, { auth: { getUser: async () => ({ data: { user: ANON }, error: null }) } }).client;
};
const req = () => new Request("http://localhost/api/posted", { method: "GET" });

describe("postedGate with the plan", () => {
  it("an anonymous buyer with a running trial gets through", async () => {
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    as([{ user_id: "u1", virtuna_tier: "free", trial_started_at: new Date(Date.now() - 60_000).toISOString(), trial_ends_at: soon }]);
    expect(await postedGate(req(), false)).toEqual({ userId: "u1" });
  });

  it("an anonymous visitor without a plan is still 404", async () => {
    as([]);
    const out = await postedGate(req(), false);
    expect("answer" in out && out.answer.status).toBe(404);
  });
});
