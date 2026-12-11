/**
 * The audience writes that name their user (spec 2026-12-10 part 2: the build runner writes with the service
 * client, which has no session and no RLS). Real: the repository. Stood in for: the database (`fakeDb`), whose
 * `auth.getUser` throws here, so a function that still asked the session would fail.
 */
import { describe, expect, it } from "vitest";

import { fakeDb } from "@/test/fake-db";

import { createAudience, createAudienceAs, listAudiencesOf, updateAudienceAs } from "../audience-repo";

const BUYER = "00000000-0000-4000-8000-0000000000b1";
const OTHER = "00000000-0000-4000-8000-0000000000c1";
const NO_SESSION = { getUser: async () => { throw new Error("the service client has no session"); } };
const INPUT = { name: "@sierra", type: "personal" as const, platform: "tiktok" as const, mode: "socials" as const };

describe("createAudienceAs", () => {
  it("writes the row for the named user and never asks the session", async () => {
    const db = fakeDb({}, { auth: NO_SESSION });
    const made = await createAudienceAs(db.client, BUYER, INPUT);
    expect(made.user_id).toBe(BUYER);
    expect(db.rows("audiences")).toHaveLength(1);
    expect(db.rows("audiences")[0]!.user_id).toBe(BUYER);
  });

  it("refuses an input the schema refuses, before any write", async () => {
    const db = fakeDb({}, { auth: NO_SESSION });
    await expect(createAudienceAs(db.client, BUYER, { ...INPUT, name: "" })).rejects.toThrow(/invalid audience input/);
    expect(db.rows("audiences")).toHaveLength(0);
  });
});

describe("updateAudienceAs", () => {
  it("updates the named user's row", async () => {
    const db = fakeDb({ audiences: [{ id: "a1", user_id: BUYER, ...INPUT }] }, { auth: NO_SESSION });
    await updateAudienceAs(db.client, BUYER, "a1", { name: "@sierra.new" });
    expect(db.rows("audiences")[0]!.name).toBe("@sierra.new");
    expect(db.rows("audiences")[0]!.user_id).toBe(BUYER);
  });

  it("never touches another user's row, even by its id", async () => {
    const db = fakeDb({ audiences: [{ id: "a1", user_id: OTHER, ...INPUT }] }, { auth: NO_SESSION });
    await expect(updateAudienceAs(db.client, BUYER, "a1", { name: "taken" })).rejects.toThrow(/audiences update failed/);
    expect(db.rows("audiences")[0]!.name).toBe("@sierra");
  });
});

describe("listAudiencesOf", () => {
  it("the virtual audiences, then the named user's rows only", async () => {
    const db = fakeDb(
      { audiences: [{ id: "mine", user_id: BUYER, ...INPUT }, { id: "theirs", user_id: OTHER, ...INPUT }] },
      { auth: NO_SESSION },
    );
    const ids = (await listAudiencesOf(db.client, BUYER)).map((a) => a.id);
    expect(ids).toContain("general");
    expect(ids).toContain("mine");
    expect(ids).not.toContain("theirs");
  });
});

describe("createAudience (a user's session)", () => {
  it("still takes the user from the session, never from the input", async () => {
    const db = fakeDb({}, { auth: { getUser: async () => ({ data: { user: { id: BUYER } }, error: null }) } });
    await createAudience(db.client, { ...INPUT, user_id: OTHER } as never);
    expect(db.rows("audiences")[0]!.user_id).toBe(BUYER);
  });
});
