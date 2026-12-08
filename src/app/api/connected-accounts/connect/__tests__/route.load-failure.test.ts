/** @vitest-environment node */

/**
 * POST /api/connected-accounts/connect — what the creator is told when the account could not be
 * read. Every failure used to return "We couldn't read that account. Check the handle and try
 * again.", including a usage cap and a crashed run, where the handle is fine.
 *
 * The real route and the real ApifyScrapingProvider run; only the Apify client (network) and the
 * Supabase session are faked.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  run: { defaultDatasetId: "ds-1", status: "SUCCEEDED" } as unknown,
  clientError: null as unknown,
  items: [] as unknown[],
}));

vi.mock("apify-client", () => {
  class ApifyClient {
    actor() {
      return {
        start: async () => {
          if (fake.clientError) throw fake.clientError;
          return { id: "run-1", status: "READY" };
        },
      };
    }
    run() {
      return {
        waitForFinish: async () => fake.run,
        abort: async () => ({}),
        get: async () => ({ usageTotalUsd: 0 }), // the cost read
      };
    }
    dataset() {
      return { listItems: async () => ({ items: fake.items }) };
    }
  }
  return { ApifyClient };
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
  }),
}));

import { POST } from "../route";

const apiError = (statusCode: number, type: string, message: string) =>
  Object.assign(new Error(message), { name: "ApifyApiError", statusCode, type });
const HARD_LIMIT = () => apiError(403, "platform-feature-disabled", "Monthly usage hard limit exceeded");

const CHECK_THE_HANDLE = "We couldn't read that account. Check the handle and try again.";

async function connect(platform: string): Promise<{ status: number; error: string }> {
  const res = await POST(
    new Request("http://localhost/api/connected-accounts/connect", {
      method: "POST",
      body: JSON.stringify({ platform, handle: "zachking" }),
      headers: { "Content-Type": "application/json" },
    }),
  );
  return { status: res.status, error: ((await res.json()) as { error: string }).error };
}

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_SECRET_do_not_print");
  fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
  fake.clientError = null;
  fake.items = [];
});

afterEach(() => vi.unstubAllEnvs());

describe("a failure that is ours is not blamed on the handle", () => {
  it.each(["tiktok", "instagram", "youtube"])("the usage cap, connecting a %s account", async (platform) => {
    fake.clientError = HARD_LIMIT();
    const { status, error } = await connect(platform);

    expect(status).toBe(502); // status and shape are unchanged
    expect(error).not.toMatch(/check the handle/i);
    expect(error).toMatch(/on our side/i);
    expect(error).toMatch(/nothing was charged/i);
    expect(error).toMatch(/try again/i);
    expect(error).not.toMatch(/apify|\[|scrape|track|usage|limit/i);
  });

  it.each(["FAILED", "ABORTED", "RUNNING", "TIMED-OUT"])("a run that ended %s", async (runStatus) => {
    fake.run = { defaultDatasetId: "ds-1", status: runStatus };
    const { status, error } = await connect("tiktok");

    expect(status).toBe(502);
    expect(error).not.toMatch(/check the handle/i);
    expect(error).toMatch(/on our side/i);
  });
});

describe("an account that is not there is the one case that asks for the handle", () => {
  it("a run that SUCCEEDED and found nothing", async () => {
    const { status, error } = await connect("tiktok");
    expect(status).toBe(502);
    expect(error).toBe(CHECK_THE_HANDLE);
  });
});
