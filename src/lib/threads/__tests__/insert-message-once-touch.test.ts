import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createServiceClient } from "@/lib/supabase/service";
import { insertMessageOnce } from "@/lib/threads/messages";
import { turnChoiceBlock } from "@/lib/tools/blocks";
import { fakeMessagesDb, type FakeMessagesDb } from "./fake-messages-db";

const ROW = "3b8f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
let store: FakeMessagesDb;

beforeEach(() => {
  store = fakeMessagesDb();
  store.tables.threads!.push({ id: "t1", user_id: "u1", updated_at: "before" });
  (createServiceClient as Mock).mockReturnValue(store.client);
});

describe("insertMessageOnce touchThread (chat regenerate and edit §5.3)", () => {
  it("a row that is not a new message leaves the chat where it is in the history list", async () => {
    await insertMessageOnce("11111111-1111-4111-8111-111111111111", "t1", "assistant", [turnChoiceBlock(ROW)], undefined, undefined, { touchThread: false });
    expect(store.tables.threads![0]!.updated_at).toBe("before");
    expect(store.tables.messages).toHaveLength(1);
  });

  it("by default a row still moves the chat up", async () => {
    await insertMessageOnce("22222222-2222-4222-8222-222222222222", "t1", "assistant", [{ type: "markdown", props: { text: "hi" } }]);
    expect(store.tables.threads![0]!.updated_at).not.toBe("before");
  });
});
