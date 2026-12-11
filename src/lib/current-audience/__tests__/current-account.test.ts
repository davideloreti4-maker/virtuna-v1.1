/**
 * resolveCurrentAccount: which of the creator's connected accounts the app shows. Real: the resolver and
 * `listConnectedAccounts`. Stood in for: the Supabase client (`src/test/fake-db.ts`, an in-memory PostgREST).
 * The stand-in has no row-level security, so another creator's rows sit in the same tables to prove the
 * reads also filter by `user_id` by hand. Ids and handles are made up.
 */
import { describe, expect, it } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";
import { resolveCurrentAccount } from "../current-account";

const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PRIMARY = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";
const THEIRS = "99999999-9999-4999-8999-999999999999";
const PERSONAL = "a0000000-0000-4000-8000-000000000001";
const TARGET = "a0000000-0000-4000-8000-000000000002";

const account = (id: string, over: Row = {}): Row => ({
  id,
  user_id: ME,
  platform: "tiktok",
  handle: `h-${id.slice(0, 4)}`,
  display_name: null,
  avatar_url: null,
  is_primary: false,
  connection_method: "scrape",
  last_synced_at: null,
  created_at: "2026-11-01T10:00:00.000Z",
  ...over,
});

/** The primary (newer) and a second, older account on another platform, plus another creator's. */
const accounts = (): Row[] => [
  account(SECOND, {
    platform: "instagram",
    handle: "nia.cooks",
    display_name: "Nia Cooks",
    avatar_url: "https://proj.supabase.co/storage/v1/object/public/avatars/account/instagram/nia.cooks.jpg",
    created_at: "2026-10-01T10:00:00.000Z",
  }),
  account(PRIMARY, { handle: "nia.tests", is_primary: true, created_at: "2026-11-01T10:00:00.000Z" }),
  account(THEIRS, { user_id: OTHER, handle: "someone.else", is_primary: true }),
];

const audiences = (): Row[] => [
  { id: PERSONAL, user_id: ME, type: "personal", source_account_id: SECOND },
  { id: TARGET, user_id: ME, type: "target", source_account_id: null },
];

const settings = (lastAudienceId: string | null): Row[] => [{ user_id: ME, last_audience_id: lastAudienceId }];

describe("resolveCurrentAccount", () => {
  it("a personal audience on a non-primary account: that account, with its picture and name", async () => {
    const db = fakeDb({ user_settings: settings(PERSONAL), audiences: audiences(), connected_accounts: accounts() });
    expect(await resolveCurrentAccount(db.client, ME)).toEqual({
      id: SECOND,
      platform: "instagram",
      handle: "nia.cooks",
      displayName: "Nia Cooks",
      avatar: "https://proj.supabase.co/storage/v1/object/public/avatars/account/instagram/nia.cooks.jpg",
      isPrimary: false,
      lastSyncedAt: null,
    });
  });

  it("a target audience (no source account): the primary", async () => {
    const db = fakeDb({ user_settings: settings(TARGET), audiences: audiences(), connected_accounts: accounts() });
    expect(await resolveCurrentAccount(db.client, ME)).toMatchObject({ id: PRIMARY, handle: "nia.tests", isPrimary: true });
  });

  it("General (no last audience) or no settings row: the primary, without reading audiences", async () => {
    const general = fakeDb({ user_settings: settings(null), audiences: audiences(), connected_accounts: accounts() });
    expect((await resolveCurrentAccount(general.client, ME))?.id).toBe(PRIMARY);
    expect(general.calls.some((c) => c.table === "audiences")).toBe(false);

    const fresh = fakeDb({ audiences: audiences(), connected_accounts: accounts() });
    expect((await resolveCurrentAccount(fresh.client, ME))?.id).toBe(PRIMARY);
  });

  it("the source account was disconnected (its id is not in the list): the primary", async () => {
    const gone = "33333333-3333-4333-8333-333333333333";
    const db = fakeDb({
      user_settings: settings(PERSONAL),
      audiences: [{ id: PERSONAL, user_id: ME, type: "personal", source_account_id: gone }],
      connected_accounts: accounts(),
    });
    expect((await resolveCurrentAccount(db.client, ME))?.id).toBe(PRIMARY);
  });

  it("no connected account: null", async () => {
    const db = fakeDb({ user_settings: settings(PERSONAL), audiences: audiences(), connected_accounts: [account(THEIRS, { user_id: OTHER })] });
    expect(await resolveCurrentAccount(db.client, ME)).toBeNull();
  });

  it("the user_settings read fails: the primary", async () => {
    const db = fakeDb(
      { user_settings: settings(PERSONAL), audiences: audiences(), connected_accounts: accounts() },
      { failOn: { user_settings: { message: "connection reset by peer" } } },
    );
    expect((await resolveCurrentAccount(db.client, ME))?.id).toBe(PRIMARY);
  });

  it("the audiences read fails: the primary", async () => {
    const db = fakeDb(
      { user_settings: settings(PERSONAL), audiences: audiences(), connected_accounts: accounts() },
      { failOn: { audiences: { message: "connection reset by peer" } } },
    );
    expect((await resolveCurrentAccount(db.client, ME))?.id).toBe(PRIMARY);
  });

  it("the connected_accounts read fails: null", async () => {
    const db = fakeDb(
      { user_settings: settings(PERSONAL), audiences: audiences(), connected_accounts: accounts() },
      { failOn: { connected_accounts: { message: "connection reset by peer" } } },
    );
    expect(await resolveCurrentAccount(db.client, ME)).toBeNull();
  });

  it("no primary flagged: the oldest", async () => {
    const db = fakeDb({
      user_settings: settings(TARGET),
      audiences: audiences(),
      connected_accounts: accounts().map((a) => ({ ...a, is_primary: false })),
    });
    expect((await resolveCurrentAccount(db.client, ME))?.id).toBe(SECOND);
  });

  it("never follows another creator's audience or account", async () => {
    // Their audience under the id the caller stored, pointing at the caller's second account.
    const theirAudience = fakeDb({
      user_settings: settings(PERSONAL),
      audiences: [{ id: PERSONAL, user_id: OTHER, type: "personal", source_account_id: SECOND }],
      connected_accounts: accounts(),
    });
    expect((await resolveCurrentAccount(theirAudience.client, ME))?.id).toBe(PRIMARY);

    // The caller's audience pointing at another creator's account.
    const theirAccount = fakeDb({
      user_settings: settings(PERSONAL),
      audiences: [{ id: PERSONAL, user_id: ME, type: "personal", source_account_id: THEIRS }],
      connected_accounts: accounts(),
    });
    expect((await resolveCurrentAccount(theirAccount.client, ME))?.id).toBe(PRIMARY);

    for (const call of [...theirAudience.calls, ...theirAccount.calls]) expect(call.filters).toContain("eq:user_id");
  });
});
