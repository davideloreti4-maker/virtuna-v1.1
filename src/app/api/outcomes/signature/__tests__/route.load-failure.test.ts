/** @vitest-environment node */

/**
 * POST /api/outcomes/signature — what the creator is told when the post could not be read.
 * Every failure used to say "Couldn't read that post. Check the URL is public…", including a
 * usage cap and a crashed run, where the link is fine.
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
const NOT_ENOUGH_USAGE = () =>
  apiError(
    402,
    "not-enough-usage-to-run-paid-actor",
    "Your remaining usage of $0.307117 this billing cycle isn't enough for this run.",
  );

const POST_URL = "https://www.tiktok.com/@zachking/video/7300000000000000000";

async function errorMessage(postedUrl: string = POST_URL): Promise<string> {
  const res = await POST(
    new Request("http://localhost/api/outcomes/signature", {
      method: "POST",
      body: JSON.stringify({ posted_url: postedUrl }),
      headers: { "Content-Type": "application/json" },
    }),
  );
  expect(res.status).toBe(200);
  const frames = (await res.text()).split("\n\n").filter((f) => f.startsWith("event: error"));
  expect(frames).toHaveLength(1);
  return (JSON.parse(frames[0]!.split("\n").find((l) => l.startsWith("data: "))!.slice(6)) as { message: string })
    .message;
}

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_SECRET_do_not_print");
  fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
  fake.clientError = null;
  fake.items = [];
});

afterEach(() => vi.unstubAllEnvs());

describe("a failure that is ours is not blamed on the link", () => {
  it("the usage cap", async () => {
    fake.clientError = NOT_ENOUGH_USAGE();
    const message = await errorMessage();

    expect(message).not.toMatch(/check the url/i);
    expect(message).toMatch(/on our side/i);
    expect(message).toMatch(/nothing was charged/i);
    expect(message).toMatch(/try again/i);
    expect(message).toMatch(/by hand/i); // the way forward that needs no retry is still offered
    expect(message).not.toMatch(/apify|\[|scrape|track|usage|limit/i);
    expect(message).not.toContain(POST_URL); // never echoes the link
  });

  it.each(["FAILED", "RUNNING"])("a run that ended %s with nothing in it", async (runStatus) => {
    fake.run = { defaultDatasetId: "ds-1", status: runStatus };
    const message = await errorMessage();
    expect(message).not.toMatch(/check the url/i);
    expect(message).toMatch(/on our side/i);
  });
});

describe("a post that is not there is the one case that asks for the link", () => {
  it("a deleted or private post", async () => {
    fake.items = [{ error: "Post not found or private.", errorCode: "NOT_FOUND" }];
    expect(await errorMessage()).toMatch(/check the url is public/i);
  });

  it("a run that SUCCEEDED and returned nothing", async () => {
    expect(await errorMessage()).toMatch(/check the url is public/i);
  });

  it("a link that is not a TikTok post", async () => {
    expect(await errorMessage("https://example.com/not-a-post")).toMatch(/check the url is public/i);
  });
});
