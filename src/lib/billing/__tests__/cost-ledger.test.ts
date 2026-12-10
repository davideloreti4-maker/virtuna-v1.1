/**
 * The ledger's database is the one I/O boundary here, so it is the only thing replaced: an in-memory
 * writer records inserts and deliveries in order. The scope, the row building and the delivery
 * ordering all run for real.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  _setCostWriterForTest,
  buildCostRow,
  markDelivered,
  recordCost,
  recordQwenUsage,
  supabaseCostWriter,
  type CostLedgerWriter,
  type CostRow,
} from "../cost-ledger";
import { UNATTRIBUTED, metered, noteUsageUser, withUsageAction } from "../usage-context";

function memoryWriter(insertDelayMs = 0) {
  const rows: CostRow[] = [];
  const events: string[] = [];
  const writer: CostLedgerWriter = {
    async insert(row) {
      await new Promise((r) => setTimeout(r, insertDelayMs));
      rows.push(row);
      events.push(`insert:${row.action}`);
    },
    async markDelivered(requestId, action) {
      events.push(`deliver:${action}`);
      for (const r of rows) if (r.request_id === requestId && r.action === action) r.delivered = true;
    },
  };
  return { writer, rows, events };
}

const settle = () => new Promise((r) => setTimeout(r, 40));
const OUTSIDE = { requestId: null, userId: null, action: UNATTRIBUTED, delivered: false };
const call = {
  provider: "qwen" as const,
  model: "qwen4-max",
  inputTokens: 100,
  outputTokens: 10,
  usd: 0.000195,
  estimated: false,
};

afterEach(() => {
  vi.unstubAllEnvs();
  // Back to the shared setup's no-op writer (src/test/setup.ts), never the real database one.
  _setCostWriterForTest({ insert: async () => {}, markDelivered: async () => {} });
});

describe("cost ledger", () => {
  it("builds an unattributed row outside any request", () => {
    vi.stubEnv("VERCEL_ENV", undefined); // off Vercel
    expect(buildCostRow(call, OUTSIDE)).toEqual({
      user_id: null,
      action: "unattributed",
      request_id: null,
      provider: "qwen",
      model: "qwen4-max",
      provider_ref: null,
      input_tokens: 100,
      output_tokens: 10,
      audio_input_tokens: null,
      cached_input_tokens: null,
      usd: 0.000195,
      estimated: false,
      delivered: false,
      env: "local",
    });
  });

  it("tags a row with the Vercel environment that wrote it (dev and prod share one database)", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(buildCostRow(call, OUTSIDE).env).toBe("production");
  });

  it("writes a call's row under the request's user and action", async () => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    await metered(async () => {
      noteUsageUser("u1", "hooks");
      recordCost(call);
    })();
    await settle();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: "u1", action: "hooks", delivered: false });
    expect(rows[0]?.request_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("a delivery waits for pending writes, then marks only that action's rows", async () => {
    const { writer, rows, events } = memoryWriter(15);
    _setCostWriterForTest(writer);
    await metered(async () => {
      noteUsageUser("u1", "chat");
      recordCost(call); // chat
      await withUsageAction("hooks", async () => {
        recordCost(call); // left pending: the delivery below must wait for it
      });
      // Delivered inside its own scope. From the chat scope it would mark chat's rows too (next test).
      await withUsageAction("hooks", () => markDelivered("hooks"));
      recordCost(call); // chat, after the hooks delivery
      await withUsageAction("hooks", async () => {
        recordCost(call); // hooks, after its delivery
      });
    })();
    await settle();
    expect(events.slice(0, 3)).toEqual(["insert:chat", "insert:hooks", "deliver:hooks"]);
    expect(rows.filter((r) => r.action === "hooks").map((r) => r.delivered)).toEqual([true, true]);
    expect(rows.filter((r) => r.action === "chat").map((r) => r.delivered)).toEqual([false, false]);
  });

  it("a delivery also marks the action the request was gated as (gate score, bill remix)", async () => {
    const { writer, rows, events } = memoryWriter(15);
    _setCostWriterForTest(writer);
    await metered(async () => {
      noteUsageUser("u1", "score");
      recordCost(call); // score
      await withUsageAction("remix", async () => {
        recordCost(call); // left pending: the delivery below must wait for it
      });
      await markDelivered("remix");
      recordCost(call); // score, after the delivery
    })();
    await settle();
    expect(events).toEqual(["insert:score", "insert:remix", "deliver:remix", "deliver:score", "insert:score"]);
    expect(rows.map((r) => [r.action, r.delivered])).toEqual([
      ["score", true],
      ["remix", true],
      ["score", true], // stored delivered: written after the delivery, never flipped
    ]);
  });

  it("never throws when the database refuses a write or a delivery", async () => {
    _setCostWriterForTest({
      insert: async () => {
        throw new Error("db down");
      },
      markDelivered: async () => {
        throw new Error("db down");
      },
    });
    await expect(
      metered(async () => {
        noteUsageUser("u1", "read");
        recordCost(call);
        await markDelivered("read");
      })(),
    ).resolves.toBeUndefined();
  });

  it("prices a Qwen call from its reported usage", async () => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    recordQwenUsage("qwen4-max", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    await settle();
    expect(rows[0]).toMatchObject({ action: "unattributed", input_tokens: 10_000, output_tokens: 1_000, estimated: false });
    expect(rows[0]?.usd).toBeCloseTo(0.0195, 6);
  });

  it("writes nothing and throws nothing when there is no service key", async () => {
    const writer = supabaseCostWriter(() => {
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
    });
    await expect(writer.insert(buildCostRow(call, OUTSIDE))).resolves.toBeUndefined();
    await expect(writer.markDelivered("r", "read")).resolves.toBeUndefined();
  });

  it("carries cached input tokens onto the row", () => {
    const row = buildCostRow(
      { provider: "qwen", model: "qwen4-max", inputTokens: 10, outputTokens: 2, cachedInputTokens: 7, usd: 0.001, estimated: false },
      { userId: null, action: "chat", requestId: null, delivered: false },
    );
    expect(row.cached_input_tokens).toBe(7);
  });

  it("writes null cached input tokens when the entry has none (an Apify row)", () => {
    const row = buildCostRow(
      { provider: "apify", model: "actor", usd: 0.1, estimated: false },
      { userId: null, action: "explore_scrape", requestId: null, delivered: false },
    );
    expect(row.cached_input_tokens).toBeNull();
  });
});
