/**
 * pin-at-create.test.ts — a new chat is pinned at birth to the audience the creator last picked
 * (owner ruling 2026-12-11: "an old chat keeps its own audience").
 *
 * Before: every new chat was inserted with a NULL pin, so it followed whatever the creator picked later
 * (the unpinned fallback is the last-used audience) and an old chat drifted to the new pick.
 *
 * The thread helpers are real; the database is the in-memory store (the service client is the I/O
 * edge). What these hold:
 *   - createOpenThreadLazy (when it has to create) and createNewThread store `user_settings.last_audience_id`
 *     as the new chat's `active_audience_id`;
 *   - no settings row, or a settings read that fails, is a NULL pin, never a failed create;
 *   - an existing open chat that createOpenThreadLazy hands back is not changed;
 *   - only the caller's own settings row is read (the service client bypasses RLS).
 */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "./fake-messages-db";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));

import { createServiceClient } from "@/lib/supabase/service";
import { createNewThread, createOpenThreadLazy } from "../threads";

const USER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const PICKED = "11111111-1111-1111-1111-111111111111";

let db: FakeMessagesDb;
const threads = () => db.tables.threads!;

beforeEach(() => {
  vi.clearAllMocks();
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
});

describe.each([
  ["createOpenThreadLazy (no open chat yet)", createOpenThreadLazy],
  ["createNewThread", createNewThread],
] as const)("%s: the new chat is pinned to the last-picked audience", (_name, create) => {
  it("last-used X → the chat is stored with active_audience_id X", async () => {
    db.tables.user_settings = [{ user_id: USER, last_audience_id: PICKED }];

    const thread = await create(USER);

    expect(thread.active_audience_id).toBe(PICKED);
    expect(threads()).toHaveLength(1);
    expect(threads()[0]).toMatchObject({ user_id: USER, type: "open", reading_id: null, active_audience_id: PICKED });
  });

  it("no settings row → NULL pin", async () => {
    const thread = await create(USER);

    expect(thread.active_audience_id).toBeNull();
    expect(threads()[0]!.active_audience_id).toBeNull();
  });

  it("a settings row whose pick is General (NULL) → NULL pin", async () => {
    db.tables.user_settings = [{ user_id: USER, last_audience_id: null }];

    const thread = await create(USER);

    expect(thread.active_audience_id).toBeNull();
  });

  it("the settings read fails → the chat is still created, with a NULL pin", async () => {
    db.tables.user_settings = [{ user_id: USER, last_audience_id: PICKED }];
    db.failOn("user_settings", "select");

    const thread = await create(USER);

    expect(threads()).toHaveLength(1);
    expect(thread.active_audience_id).toBeNull();
  });

  it("another user's pick is never read (scoped by user_id)", async () => {
    db.tables.user_settings = [{ user_id: OTHER, last_audience_id: PICKED }];

    const thread = await create(USER);

    expect(thread.active_audience_id).toBeNull();
  });
});

describe("createOpenThreadLazy: an existing open chat is handed back as it is", () => {
  it("its own (NULL) pin is kept, nothing is inserted, though the pick has moved", async () => {
    db.tables.threads = [
      { id: "old-chat", user_id: USER, type: "open", reading_id: null, active_audience_id: null, updated_at: "2026-12-01T00:00:00Z" },
    ];
    db.tables.user_settings = [{ user_id: USER, last_audience_id: PICKED }];

    const thread = await createOpenThreadLazy(USER);

    expect(thread.id).toBe("old-chat");
    expect(thread.active_audience_id).toBeNull();
    expect(threads()).toHaveLength(1);
    expect(threads()[0]!.active_audience_id).toBeNull();
  });
});
