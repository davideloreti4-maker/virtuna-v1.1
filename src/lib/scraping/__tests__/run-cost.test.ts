/**
 * recordRunCost reads a run's own cost from Apify and writes it to the usage ledger. The Apify API
 * and the database are the I/O boundaries, so a stub run client and an in-memory writer stand in for
 * them; the scope and row building are real.
 */
import type { ApifyClient } from "apify-client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { _setCostWriterForTest, markDelivered, type CostLedgerWriter, type CostRow } from "@/lib/billing/cost-ledger";
import { metered, noteUsageUser } from "@/lib/billing/usage-context";

import { ApifyScrapingProvider } from "../apify-provider";
import { COST_READ_WAIT_MS, recordRunCost, runActor } from "../apify-run";

// The provider builds its own client: hand it the stub the test sets.
const apify = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("apify-client", () => ({
  ApifyClient: class {
    constructor() {
      return apify.client as object;
    }
  },
}));

/** `insertMs`: how long the database takes to store a row. */
function memoryWriter({ insertMs = 0 } = {}) {
  const rows: CostRow[] = [];
  const writer: CostLedgerWriter = {
    async insert(row) {
      if (insertMs) await new Promise((r) => setTimeout(r, insertMs));
      rows.push(row);
    },
    async markDelivered(requestId, action) {
      for (const r of rows) if (r.request_id === requestId && r.action === action) r.delivered = true;
    },
  };
  return { writer, rows };
}

const clientWith = (get: () => Promise<unknown>) => ({ run: () => ({ get }) }) as unknown as ApifyClient;
const settle = () => new Promise((r) => setTimeout(r, 30));

/** A whole run: it starts, every read answers `status` and a cost, and `waitFails` makes the wait throw. */
function runClient({ status, waitFails = false }: { status: string; waitFails?: boolean }) {
  const run = { id: "run9", status, usageTotalUsd: 0.2, defaultDatasetId: "ds9" };
  return {
    actor: () => ({ start: async () => ({ ...run, status: "READY" }) }),
    run: () => ({
      waitForFinish: async () => {
        if (waitFails) throw new Error("socket hang up");
        return run;
      },
      get: async () => run,
      abort: async () => ({ ...run, status: "ABORTED" }),
      getStreamedLog: async () => undefined,
    }),
    dataset: () => ({ listItems: async () => ({ items: [] }) }),
  } as unknown as ApifyClient;
}

afterEach(() => {
  // Back to the shared setup's no-op writer (src/test/setup.ts), not the real database one.
  _setCostWriterForTest({ insert: async () => {}, markDelivered: async () => {} });
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("recordRunCost", () => {
  it("writes the run's usageTotalUsd under the request's user and action", async () => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    await metered(async () => {
      noteUsageUser("u1", "account");
      recordRunCost(clientWith(async () => ({ id: "run1", status: "SUCCEEDED", usageTotalUsd: 0.0123 })), "run1", "apify/x");
    })();
    await settle();
    expect(rows).toEqual([
      expect.objectContaining({
        user_id: "u1",
        action: "account",
        provider: "apify",
        model: "apify/x",
        provider_ref: "run1",
        usd: 0.0123,
        estimated: false,
      }),
    ]);
  });

  it("writes $0, estimated, when the run reports no cost", async () => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    recordRunCost(clientWith(async () => ({ id: "run2", status: "ABORTED" })), "run2", "apify/x");
    await settle();
    expect(rows[0]).toMatchObject({ usd: 0, estimated: true, action: "unattributed" });
  });

  it("writes $0, estimated, logs, and throws nothing when the read fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    expect(() =>
      recordRunCost(
        clientWith(async () => {
          throw new Error("apify down");
        }),
        "run3",
        "apify/x",
      ),
    ).not.toThrow();
    await settle();
    expect(rows[0]).toMatchObject({ usd: 0, estimated: true, provider_ref: "run3" });
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/apify_run_cost_read_failed.*apify down/));
  });

  it("a cost read that never answers: $0, estimated, after COST_READ_WAIT_MS, and the delivery does not hang", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    vi.useFakeTimers();
    let delivered = false;
    const request = metered(async () => {
      noteUsageUser("u1", "account");
      recordRunCost(clientWith(() => new Promise(() => {})), "run5", "apify/x");
      await markDelivered("account");
      delivered = true;
    })();

    await vi.advanceTimersByTimeAsync(COST_READ_WAIT_MS - 1);
    expect(delivered).toBe(false);
    expect(rows).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    await request;
    expect(delivered).toBe(true);
    expect(rows).toEqual([expect.objectContaining({ provider_ref: "run5", usd: 0, estimated: true, delivered: true })]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("apify_run_cost_read_failed"));
  });

  it("a delivery made while the cost is still being read finishes only once the row is stored, delivered", async () => {
    const { writer, rows } = memoryWriter({ insertMs: 10 });
    _setCostWriterForTest(writer);
    const slowGet = () =>
      new Promise((r) => setTimeout(() => r({ id: "run4", status: "SUCCEEDED", usageTotalUsd: 0.05 }), 10));
    await metered(async () => {
      noteUsageUser("u1", "account");
      recordRunCost(clientWith(slowGet), "run4", "apify/x");
      await markDelivered("account");
      expect(rows).toEqual([expect.objectContaining({ provider_ref: "run4", action: "account", delivered: true })]);
    })();
  });
});

describe("every run started is written once, however it ends", () => {
  it.each([
    ["finished", { status: "SUCCEEDED" }],
    ["whose wait failed (aborted)", { status: "RUNNING", waitFails: true }],
  ])("runActor: a run %s", async (_, opts) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    await runActor(runClient(opts), "apify/x", {}, { waitSecs: 1, ctx: "test" }).catch(() => {});
    await settle();
    expect(rows).toEqual([expect.objectContaining({ model: "apify/x", provider_ref: "run9", usd: 0.2 })]);
  });

  it("the progressive pull (calibration)", async () => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    apify.client = runClient({ status: "SUCCEEDED" });
    vi.useFakeTimers();
    const pull = new ApifyScrapingProvider("apify_api_test_token").scrapeProfileBundle("zachking", 12, () => {});
    const ended = pull.catch(() => {}); // an empty dataset: "not found", after the run is over
    await vi.advanceTimersByTimeAsync(3_000);
    await ended;
    vi.useRealTimers();
    await settle();
    expect(rows).toEqual([
      expect.objectContaining({ model: "clockworks/tiktok-profile-scraper", provider_ref: "run9", usd: 0.2 }),
    ]);
  });
});
