/**
 * POST /api/audiences and an audience with no groups.
 *
 * Under the new look an audience is only ever made by a read that found its groups
 * (`/api/audiences/calibrate`), so the route refuses a create that has none: such a row would sit
 * on `/audience` as "No groups yet" for good. Six did, from one test session's abandoned drafts.
 * With the flag off, `/welcome` still saves a draft before it reads the account, so the route
 * keeps accepting it there.
 *
 * The real route, schema and repo run here; only the Supabase client (I/O) and the build-time
 * flag are stand-ins.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

const inserts: Record<string, unknown>[] = [];

function fakeSupabase() {
  return {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
    from: () => ({
      insert(row: Record<string, unknown>) {
        inserts.push(row);
        const saved = {
          id: "aud-1",
          is_general: false,
          is_preset: false,
          fyp: 0.65,
          niche: 0.2,
          loyalist: 0.1,
          cross_niche: 0.05,
          created_at: "2026-12-06T00:00:00Z",
          updated_at: "2026-12-06T00:00:00Z",
          ...row,
        };
        return { select: () => ({ single: async () => ({ data: saved, error: null }) }) };
      },
    }),
  };
}

async function post(newLook: boolean, body: Record<string, unknown>) {
  vi.resetModules();
  vi.doMock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: newLook }));
  vi.doMock("@/lib/supabase/server", () => ({ createClient: async () => fakeSupabase() }));
  const { POST } = await import("../route");
  return POST(
    new Request("http://localhost/api/audiences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

/** What `/welcome`'s connect step sends before the read: no personas yet. */
const DRAFT = { name: "@nia.tests", type: "personal", platform: "tiktok", goal_intent: "grow" };

const persona = (share: number) => ({
  archetype: "lurker",
  repaint: "Watches to the end and rarely reacts.",
  temperature: "cold",
  disposition: "lurker",
  share,
});

afterEach(() => {
  inserts.length = 0;
  vi.doUnmock("@/lib/flags/new-look");
  vi.doUnmock("@/lib/supabase/server");
});

describe("POST /api/audiences under the new look", () => {
  it.each([
    ["no personas", DRAFT],
    ["an empty persona list", { ...DRAFT, personas: [] }],
    ["only personas with a share of 0", { ...DRAFT, personas: [persona(0)] }],
  ])("refuses a create with %s and writes nothing", async (_, body) => {
    const res = await post(true, body);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "audience_has_no_groups" });
    expect(inserts).toHaveLength(0);
  });

  it("saves a create with at least one group", async () => {
    const res = await post(true, { ...DRAFT, personas: [persona(0), persona(0.4)] });

    expect(res.status).toBe(201);
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({ user_id: "user-1", personas: [persona(0), persona(0.4)] });
  });
});

describe("POST /api/audiences with the flag off", () => {
  it("still saves /welcome's draft, which has no personas until the read fills it", async () => {
    const res = await post(false, DRAFT);

    expect(res.status).toBe(201);
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({ user_id: "user-1", name: "@nia.tests" });
  });
});
