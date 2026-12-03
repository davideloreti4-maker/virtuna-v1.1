import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { GET, POST } from "../route";

const mockCreateClient = createClient as ReturnType<typeof vi.fn>;

interface Write {
  table: string;
  values: Record<string, unknown>;
  filters: Array<[string, string, unknown]>;
}

/** A Supabase stand-in: the reads answer the rows given; every awaited update is recorded. */
function fakeSupabase(opts: {
  userId: string | null;
  profile?: Record<string, unknown> | null;
  audience?: Record<string, unknown> | null;
  profileError?: unknown;
}) {
  const writes: Write[] = [];
  const from = (table: string) => {
    const filters: Array<[string, string, unknown]> = [];
    let values: Record<string, unknown> | null = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {
      select: () => b,
      not: () => b,
      order: () => b,
      limit: () => b,
      eq: (c: string, v: unknown) => (filters.push(["eq", c, v]), b),
      lt: (c: string, v: unknown) => (filters.push(["lt", c, v]), b),
      update: (v: Record<string, unknown>) => ((values = v), b),
      maybeSingle: async () =>
        table === "creator_profiles"
          ? { data: opts.profile ?? null, error: opts.profileError ?? null }
          : { data: opts.audience ?? null, error: null },
      then: (resolve: (v: unknown) => void) => {
        if (values) writes.push({ table, values, filters });
        resolve({ error: null });
      },
    };
    return b;
  };
  return {
    writes,
    client: {
      auth: { getUser: async () => ({ data: { user: opts.userId ? { id: opts.userId } : null }, error: null }) },
      from,
    },
  };
}

const post = (body: unknown) =>
  new Request("http://localhost/api/guide", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost" },
    body: JSON.stringify(body),
  });

describe("GET /api/guide", () => {
  beforeEach(() => mockCreateClient.mockReset());

  it("401 without a session", async () => {
    mockCreateClient.mockResolvedValue(fakeSupabase({ userId: null }).client);
    expect((await GET()).status).toBe(401);
  });

  it("the guide row, the handle without @, and the niche as the search words", async () => {
    const fake = fakeSupabase({
      userId: "u1",
      profile: {
        guide_step: 2,
        guide_dismissed_at: null,
        niche: "budget meals for students",
        niche_source: "typed",
        target_platforms: ["tiktok"],
        primary_goal: "growth",
        display_name: null,
        tiktok_handle: "@NiaCooks",
      },
      audience: { signature: { audience: { interest_tags: ["meal prep"] } } },
    });
    mockCreateClient.mockResolvedValue(fake.client);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      step: 2,
      dismissed: false,
      niche: "budget meals for students",
      nicheSource: "typed",
      tiktokHandle: "niacooks",
      platforms: ["tiktok"],
      goal: "growth",
      displayName: null,
      hasAudience: true,
      searchWords: "budget meals for students",
    });
  });

  it("no niche yet ('let Attila work it out'): the audience's interest tags are the search words", async () => {
    const fake = fakeSupabase({
      userId: "u1",
      profile: { guide_step: 1, guide_dismissed_at: "2026-11-26T10:00:00Z", niche: null, niche_source: "account", tiktok_handle: "nia" },
      audience: { signature: { audience: { interest_tags: ["meal_prep", "budget-cooking", "students", "extra"] } } },
    });
    mockCreateClient.mockResolvedValue(fake.client);
    const body = await (await GET()).json();
    expect(body.dismissed).toBe(true);
    expect(body.searchWords).toBe("meal prep, budget cooking, students");
  });

  it("no profile row: a guide that has not started", async () => {
    mockCreateClient.mockResolvedValue(fakeSupabase({ userId: "u1", profile: null }).client);
    const body = await (await GET()).json();
    expect(body).toMatchObject({ step: 0, dismissed: false, hasAudience: false, searchWords: null });
  });

  it("a failed profile read is a 500, never a guessed guide", async () => {
    mockCreateClient.mockResolvedValue(fakeSupabase({ userId: "u1", profileError: { code: "42703" } }).client);
    expect((await GET()).status).toBe(500);
  });
});

describe("POST /api/guide", () => {
  beforeEach(() => mockCreateClient.mockReset());

  it("reach raises the step only from below (one atomic update)", async () => {
    const fake = fakeSupabase({ userId: "u1" });
    mockCreateClient.mockResolvedValue(fake.client);
    expect((await POST(post({ action: "reach", step: 3 }))).status).toBe(204);
    expect(fake.writes).toEqual([
      { table: "creator_profiles", values: { guide_step: 3 }, filters: [["eq", "user_id", "u1"], ["lt", "guide_step", 3]] },
    ]);
  });

  it("dismiss stamps the time; resume clears it", async () => {
    const fake = fakeSupabase({ userId: "u1" });
    mockCreateClient.mockResolvedValue(fake.client);
    await POST(post({ action: "dismiss" }));
    await POST(post({ action: "resume" }));
    expect(typeof fake.writes[0]!.values.guide_dismissed_at).toBe("string");
    expect(fake.writes[1]!.values).toEqual({ guide_dismissed_at: null });
  });

  it("refuses a step outside 1–5 and an unknown action", async () => {
    mockCreateClient.mockResolvedValue(fakeSupabase({ userId: "u1" }).client);
    expect((await POST(post({ action: "reach", step: 0 }))).status).toBe(400);
    expect((await POST(post({ action: "reach", step: 6 }))).status).toBe(400);
    expect((await POST(post({ action: "jump" }))).status).toBe(400);
  });

  it("refuses another origin (csrfGuard)", async () => {
    mockCreateClient.mockResolvedValue(fakeSupabase({ userId: "u1" }).client);
    const req = new Request("http://localhost/api/guide", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
      body: JSON.stringify({ action: "dismiss" }),
    });
    expect((await POST(req)).status).toBe(403);
  });
});
