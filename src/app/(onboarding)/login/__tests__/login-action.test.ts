/**
 * The password sign-in action, run for real. Stood in for: Supabase (the network edge) and the new-look
 * flag (a build-time value). `redirect` is Next's own: it throws NEXT_REDIRECT, read from its digest.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const flag = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/flags/new-look", () => ({
  get NEW_LOOK_ENABLED() {
    return flag.on;
  },
}));

const auth = vi.hoisted(() => ({ signInError: null as { message: string } | null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signInWithPassword: async () => ({ error: auth.signInError }),
      getUser: async () => ({ data: { user: { id: "u-1" } } }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: { onboarding_completed_at: "2026-11-01T00:00:00Z" } }) }),
      }),
    }),
  }),
}));

import { login } from "../actions";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

/** Where `login` sent the visitor (Next's redirect digest: `NEXT_REDIRECT;<type>;<url>;<status>;`). */
async function redirectedTo(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (e) {
    const digest = (e as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT;")) return digest.split(";")[2] ?? "";
    throw e;
  }
  throw new Error("login did not redirect");
}

beforeEach(() => {
  flag.on = true;
  auth.signInError = null;
});

describe("login (password)", () => {
  it("new look: a refused password comes back to the form as its reason, without leaving the page", async () => {
    auth.signInError = { message: "Invalid login credentials" };
    const result = await login(null, form({ email: "nia@example.com", password: "wrong", next: "/library" }));
    expect(result).toEqual({ error: "Invalid email or password. Please try again." });
  });

  it("flag off: a refused password goes back through the address, as before", async () => {
    flag.on = false;
    auth.signInError = { message: "Invalid login credentials" };
    const to = await redirectedTo(() => login(null, form({ email: "nia@example.com", password: "wrong", next: "/library" })));
    expect(to).toBe(`/login?error=${encodeURIComponent("Invalid email or password. Please try again.")}&next=%2Flibrary`);
  });

  it("keeps a same-site next, with its query", async () => {
    const to = await redirectedTo(() => login(null, form({ email: "nia@example.com", password: "right", next: "/library?tab=saved" })));
    expect(to).toBe("/library?tab=saved");
  });

  it.each(["https://elsewhere.example/x", "//elsewhere.example", "/\\elsewhere.example", "/\t/elsewhere.example"])(
    "lands on Home when next points off the site (%j)",
    async (next) => {
      const to = await redirectedTo(() => login(null, form({ email: "nia@example.com", password: "right", next })));
      expect(to).toBe("/home");
    },
  );
});
