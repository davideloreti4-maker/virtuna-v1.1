/** @vitest-environment node */

/**
 * POST /api/audiences/calibrate — what the creator is told when the videos could not be loaded.
 *
 * The neighbouring route.test.ts replaces `calibrateFromScrape` wholesale, so it cannot see the
 * defect this file exists for: a monthly usage cap, a crashed run and a genuinely missing account
 * all reached the creator as "Calibration failed. Check the handle and try again." — for a handle
 * that was correct, on a failure that was ours.
 *
 * So this runs the REAL chain — route → calibrateFromScrape → ApifyScrapingProvider — and fakes
 * only the two I/O boundaries it ends at: the Apify client (network) and the Supabase session.
 * The kind has to survive calibration.ts keeping only `err.message`, which is the hop a mocked
 * calibration could never exercise.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  run: { defaultDatasetId: "ds-1", status: "SUCCEEDED" } as unknown,
  clientError: null as unknown,
  items: [] as unknown[],
  started: 0,
}));

vi.mock("apify-client", () => {
  class ApifyClient {
    actor() {
      return {
        // Calibration with a handle uses the progressive pull (`start` + polling)…
        start: async () => {
          fake.started += 1;
          if (fake.clientError) throw fake.clientError;
          return { id: "run-1", defaultDatasetId: "ds-1", status: "RUNNING" };
        },
        // …and the niche search (no handle) uses the blocking `call`.
        call: async () => {
          fake.started += 1;
          if (fake.clientError) throw fake.clientError;
          return fake.run;
        },
      };
    }
    run() {
      return { get: async () => fake.run };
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

/** The two measured shapes of the usage cap (memory: apify-free-plan-hard-limit). */
const HARD_LIMIT = () => apiError(403, "platform-feature-disabled", "Monthly usage hard limit exceeded");
const NOT_ENOUGH_USAGE = () =>
  apiError(
    402,
    "not-enough-usage-to-run-paid-actor",
    "Your remaining usage of $0.307117 this billing cycle isn't enough for this run.",
  );

const PERSONAL = { handle: "zachking", type: "personal", platform: "tiktok", goalIntent: "grow", name: "@zachking" };
const DESCRIBED = {
  type: "target",
  platform: "custom",
  goalIntent: "grow",
  name: "Startup founders",
  description: "early stage startup founders",
};

/** Run the route to the end of its stream and return the one error frame. */
async function errorFrame(body: unknown, advanceMs = 0): Promise<{ message: string; retry: unknown; unreadable?: unknown }> {
  const res = await POST(
    new Request("http://localhost/api/audiences/calibrate", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
  );
  expect(res.status).toBe(200); // the failure is an SSE frame, never a different status
  const text = res.text();
  if (advanceMs) await vi.advanceTimersByTimeAsync(advanceMs);
  const frames = (await text).split("\n\n").filter((f) => f.startsWith("event: error"));
  expect(frames).toHaveLength(1);
  return JSON.parse(frames[0]!.split("\n").find((l) => l.startsWith("data: "))!.slice(6));
}

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_SECRET_do_not_print");
  // The funnel's per-IP gate is its own file's (funnel-gate.test.ts): off here, whatever the shell says.
  vi.stubEnv("FUNNEL_V2", "off");
  fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
  fake.clientError = null;
  fake.items = [];
  fake.started = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("a failure that is ours is not blamed on the handle", () => {
  it.each([
    ["the monthly usage cap (403)", HARD_LIMIT],
    ["the pre-run usage reservation (402)", NOT_ENOUGH_USAGE],
  ])("%s says the usage-cap sentence (spec 2026-12-07 §4)", async (_name, refusal) => {
    fake.clientError = refusal();
    const frame = await errorFrame(PERSONAL);

    expect(fake.started).toBe(1); // the real provider really was asked
    expect(frame.message).toBe("Attila can't read videos right now. Nothing was charged.");
    expect(frame.retry).toBe(true);
    expect(frame).not.toHaveProperty("unreadable"); // the account was never asked about
  });

  it("a run that FAILED", async () => {
    vi.useFakeTimers();
    fake.run = { defaultDatasetId: "ds-1", status: "FAILED" };
    const frame = await errorFrame(PERSONAL, 3_100);

    expect(frame.message).not.toMatch(/check the handle/i);
    expect(frame.message).toMatch(/on our side/i);
    expect(frame.retry).toBe(true);
  });

  it("a run still going when the wait ran out", async () => {
    vi.useFakeTimers();
    fake.run = { defaultDatasetId: "ds-1", status: "RUNNING" };
    const frame = await errorFrame(PERSONAL, 245_000);

    expect(frame.message).not.toMatch(/check the handle/i);
    expect(frame.message).toMatch(/on our side/i);
  });

  it("a niche search with no handle never mentions a handle at all", async () => {
    fake.clientError = HARD_LIMIT();
    const frame = await errorFrame(DESCRIBED);

    expect(frame.message).not.toMatch(/handle/i);
    expect(frame.message).toBe("Attila can't read videos right now. Nothing was charged.");
  });

  it("says it in plain words: no vendor name, no machine tag, no 'scrape'", async () => {
    fake.clientError = HARD_LIMIT();
    const frame = await errorFrame(PERSONAL);
    expect(frame.message).not.toMatch(/apify|\[|scrape|track|usage|limit/i);
  });
});

describe("an account that is not there is the one case that asks for the handle", () => {
  it("a run that SUCCEEDED and found nothing", async () => {
    vi.useFakeTimers();
    fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
    const frame = await errorFrame(PERSONAL, 3_100);

    expect(frame.message).toMatch(/check the handle/i);
    expect(frame.retry).toBe(true);
    expect(frame.unreadable).toBe(true);
  });
});

describe("TikTok, a handle that does not exist, on the same real chain (measured 2026-12-08)", () => {
  // The profile actor's run SUCCEEDS and writes ONE error item for a missing account (run
  // jWa65cznh3Hb6bRYz). Parsed as a profile, it became a ZodError with no kind, and this route
  // answered "That's on our side, not your handle" with no `unreadable`.
  const MISSING = { ...PERSONAL, handle: "attila.nohandle.0812", name: "@attila.nohandle.0812" };
  const NOT_FOUND_ITEM = {
    error: "This profile/hashtag does not exist.",
    errorCode: "NOT_FOUND",
    url: "https://www.tiktok.com/@attila.nohandle.0812",
    input: "attila.nohandle.0812",
  };

  it("asks for the handle and flags the account unreadable, never 'on our side'", async () => {
    vi.useFakeTimers();
    fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
    fake.items = [NOT_FOUND_ITEM];
    const frame = await errorFrame(MISSING, 3_100);

    expect(fake.started).toBe(1); // the real provider really was asked
    expect(frame).toEqual({
      message: "Calibration failed. Check the handle and try again.",
      retry: true,
      unreadable: true,
    });
  });
});

describe("Instagram, on the same real chain (spec 2026-12-07 §4)", () => {
  const INSTAGRAM = { ...PERSONAL, platform: "instagram" };

  it("a private or missing account: names the account and the platform, flagged unreadable", async () => {
    // Both Instagram actors finish and return nothing: the profile read throws `not_found_or_private`.
    fake.items = [];
    const frame = await errorFrame(INSTAGRAM);

    expect(fake.started).toBeGreaterThan(0);
    expect(frame).toEqual({
      message: "We couldn't read @zachking on Instagram. Check the account is public.",
      retry: true,
      unreadable: true,
    });
  });

  it("the usage cap is ours, not the account's: the cap sentence, never unreadable", async () => {
    fake.clientError = HARD_LIMIT();
    const frame = await errorFrame(INSTAGRAM);

    expect(frame).toEqual({ message: "Attila can't read videos right now. Nothing was charged.", retry: true });
  });
});

describe("the funnel reads the failure's kind, not its words (unreadable)", () => {
  it("an account the run found missing or private is unreadable", async () => {
    vi.useFakeTimers();
    fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
    expect((await errorFrame(PERSONAL, 3_100)).unreadable).toBe(true);
  });
  it("a failure that is ours is not", async () => {
    fake.clientError = HARD_LIMIT();
    expect("unreadable" in (await errorFrame(PERSONAL))).toBe(false);
  });
});
