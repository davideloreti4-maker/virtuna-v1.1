// src/lib/threads/__tests__/turn-ids.test.ts
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "./fake-messages-db";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
import { createServiceClient } from "@/lib/supabase/service";
import { insertMessageOnce } from "../messages";
import { deriveRowId, parseTurnId } from "../turn-ids";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let db: FakeMessagesDb;
beforeEach(() => {
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
});

describe("parseTurnId", () => {
  it("accepts a uuid (any case) and refuses anything else", () => {
    expect(parseTurnId(TURN.toUpperCase())).toBe(TURN);
    for (const bad of ["", "t1", 42, null, undefined, `${TURN}x`]) expect(parseTurnId(bad)).toBeNull();
  });
});

describe("deriveRowId", () => {
  it("is a v5-layout uuid, the same for the same turn and part, different across parts and turns", () => {
    const a = deriveRowId(TURN, "text");
    expect(a).toMatch(UUID);
    expect(deriveRowId(TURN, "text")).toBe(a);
    expect(deriveRowId(TURN, "status")).not.toBe(a);
    expect(deriveRowId("2b8c6d1e-0000-4000-8000-000000000000", "text")).not.toBe(a);
  });
});

describe("insertMessageOnce with a derived id", () => {
  it("writes a part once, whatever the number of attempts", async () => {
    const id = deriveRowId(TURN, "text");
    const block = { type: "markdown", props: { text: "Part of an answer." } };
    expect((await insertMessageOnce(id, "thread-1", "assistant", [block])).inserted).toBe(true);
    expect((await insertMessageOnce(id, "thread-1", "assistant", [block])).inserted).toBe(false);
    expect(db.tables.messages!.filter((r) => r.id === id)).toHaveLength(1);
  });
});
