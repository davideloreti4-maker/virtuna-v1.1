/**
 * The overview's, Compare's and `/audience/current`'s server read (spec 2026-12-05-audience-overview, §4). The
 * repository functions are the boundary: stand-ins here (`vi.fn`); the models underneath are the real ones.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { GENERAL_AUDIENCE, PRESET_AUDIENCES } from "@/lib/audience/audience-repo";
import type { Audience } from "@/lib/audience/audience-types";
import type { ConnectedAccount } from "@/lib/connected-accounts/connected-accounts-repo";
import { GENERAL_SIDE, compareHref } from "../compare-model";
import { readCompare, readCurrentHref, readOverview, readRoster, type RosterDeps } from "../read-audience-roster";
import * as A from "./audiences";

const CLIENT = { stand: "in" } as unknown as SupabaseClient;
const USER = "u-1";
const NIA: ConnectedAccount = {
  id: A.uuid(100),
  user_id: USER,
  platform: "tiktok",
  handle: "nia.tests",
  display_name: null,
  avatar_url: null,
  is_primary: true,
  connection_method: "scrape",
  last_synced_at: null,
};
const MINE = A.own();
const LEO = A.other();
const EMPTY = A.described({ id: A.uuid(7), name: "Empty", signature: null, personas: [] });
const SOMEONE_ELSES = A.other({ id: A.uuid(8), user_id: "u-2" });

function depsOf(list: Audience[], over: Partial<RosterDeps> = {}): RosterDeps {
  return {
    listAudiences: vi.fn(async () => [GENERAL_AUDIENCE, ...PRESET_AUDIENCES, ...list]),
    listConnectedAccounts: vi.fn(async () => [NIA]),
    resolveUserAudience: vi.fn(async () => MINE),
    ...over,
  };
}

describe("readRoster", () => {
  it("the creator's own rows only, their accounts, the default", async () => {
    const r = await readRoster(CLIENT, USER, depsOf([MINE, SOMEONE_ELSES]));
    expect(r!.audiences.map((a) => a.id)).toContain(MINE.id);
    expect(r!.audiences.map((a) => a.id)).not.toContain(SOMEONE_ELSES.id);
    expect(r!.accounts).toEqual([{ id: NIA.id, handle: "nia.tests", platform: "tiktok", is_primary: true, picture: null }]);
    expect(r!.defaultId).toBe(MINE.id);
  });
  it("General in use is no default; a failed account or default read degrades", async () => {
    const r = await readRoster(CLIENT, USER, depsOf([MINE], {
      listConnectedAccounts: vi.fn(async () => { throw new Error("down"); }),
      resolveUserAudience: vi.fn(async () => GENERAL_AUDIENCE),
    }));
    expect(r).toMatchObject({ accounts: [], defaultId: null });
  });
  it("a failed audience read is no roster", async () => {
    expect(await readRoster(CLIENT, USER, depsOf([], { listAudiences: vi.fn(async () => { throw new Error("down"); }) }))).toBeNull();
  });
});

describe("readOverview", () => {
  it("the cards", async () => {
    const r = await readOverview(CLIENT, USER, depsOf([MINE, LEO]));
    expect(r.kind === "overview" && r.overview.cards.map((c) => c.id)).toEqual([MINE.id, LEO.id]);
  });
  it("no audience of the creator's own: none", async () => {
    expect(await readOverview(CLIENT, USER, depsOf([]))).toEqual({ kind: "none" });
  });
  it("a failed read: failed", async () => {
    expect(await readOverview(CLIENT, USER, depsOf([], { listAudiences: vi.fn(async () => { throw new Error("down"); }) }))).toEqual({ kind: "failed" });
  });
});

describe("readCompare", () => {
  it("the canonical address: the two sides", async () => {
    const r = await readCompare(CLIENT, USER, { a: MINE.id, b: LEO.id }, depsOf([MINE, LEO]));
    expect(r).toMatchObject({ kind: "compare", pair: { a: MINE.id, b: LEO.id }, invite: "new" });
  });
  it("no parameters, or ones it cannot show: a redirect to the canonical address", async () => {
    expect(await readCompare(CLIENT, USER, {}, depsOf([MINE]))).toEqual({ kind: "redirect", to: compareHref({ a: MINE.id, b: GENERAL_SIDE }) });
    // `A.uuid` ids are digits only, so upper-casing them changes nothing: this one has letters.
    const LETTERED = A.own({ id: "aaaaaaaa-0000-4000-8000-00000000000a" });
    expect(await readCompare(CLIENT, USER, { a: LETTERED.id.toUpperCase(), b: GENERAL_SIDE }, depsOf([LETTERED]))).toEqual({
      kind: "redirect",
      to: compareHref({ a: LETTERED.id, b: GENERAL_SIDE }),
    });
  });
  it("one audience: the invitation asks for another creator", async () => {
    const r = await readCompare(CLIENT, USER, { a: MINE.id, b: GENERAL_SIDE }, depsOf([MINE]));
    expect(r.kind === "compare" && r.invite).toBe("creator");
  });
  it("no audience with groups: back to the overview", async () => {
    expect(await readCompare(CLIENT, USER, {}, depsOf([EMPTY]))).toEqual({ kind: "redirect", to: "/audience" });
  });
  it("a failed read: failed", async () => {
    expect(await readCompare(CLIENT, USER, {}, depsOf([], { listAudiences: vi.fn(async () => { throw new Error("down"); }) }))).toEqual({ kind: "failed" });
  });
});

describe("readCurrentHref", () => {
  it("the page of the audience new chats use", async () => {
    expect(await readCurrentHref(CLIENT, USER, depsOf([MINE, LEO], { resolveUserAudience: vi.fn(async () => LEO) }))).toBe(`/audience/${LEO.id}`);
  });
  it("none of the creator's own, or a failed read: the overview", async () => {
    expect(await readCurrentHref(CLIENT, USER, depsOf([]))).toBe("/audience");
    expect(await readCurrentHref(CLIENT, USER, depsOf([], { listAudiences: vi.fn(async () => { throw new Error("down"); }) }))).toBe("/audience");
  });
});
