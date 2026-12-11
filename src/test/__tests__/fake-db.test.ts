/**
 * fake-db answers as PostgREST (through supabase-js) does, so a test cannot pass on code the real database would
 * answer differently: writes without `.select()` return no rows, `count` only when asked, and SQL's null rules
 * for eq / neq / in.
 */
import { describe, expect, it } from "vitest";

import { fakeDb } from "../fake-db";

const seed = () => ({
  t: [
    { id: "a", k: "x" },
    { id: "b", k: null },
    { id: "c", k: "y" },
  ],
});

describe("writes return rows only after .select()", () => {
  it("insert: data null without select, the rows with it", async () => {
    const db = fakeDb();
    expect((await db.client.from("t").insert({ k: "x" })).data).toBeNull();
    const withSelect = await db.client.from("t").insert({ k: "y" }).select("*");
    expect(withSelect.data).toEqual([expect.objectContaining({ k: "y" })]);
    expect(db.rows("t")).toHaveLength(2);
  });

  it("upsert: data null without select (insert and merge paths)", async () => {
    const db = fakeDb({ t: [{ id: "a", k: "x" }] });
    expect((await db.client.from("t").upsert({ id: "a", k: "z" }, { onConflict: "id" })).data).toBeNull();
    expect((await db.client.from("t").upsert({ id: "n", k: "w" }, { onConflict: "id" })).data).toBeNull();
    expect(db.rows("t").map((r) => r.k)).toEqual(["z", "w"]);
  });

  it("update: data null without select, the updated rows with it", async () => {
    const db = fakeDb(seed());
    expect((await db.client.from("t").update({ k: "q" }).eq("id", "a")).data).toBeNull();
    expect(db.rows("t")[0]!.k).toBe("q");
    const withSelect = await db.client.from("t").update({ k: "r" }).eq("id", "a").select("*").single();
    expect(withSelect).toMatchObject({ data: { id: "a", k: "r" }, error: null });
  });

  it("delete: data null without select", async () => {
    const db = fakeDb(seed());
    expect((await db.client.from("t").delete().eq("id", "a")).data).toBeNull();
    expect(db.rows("t")).toHaveLength(2);
  });
});

describe("count only when asked", () => {
  it("is null on a plain select", async () => {
    const db = fakeDb(seed());
    const a = await db.client.from("t").select("*");
    expect(a.data).toHaveLength(3);
    expect(a.count).toBeNull();
  });

  it("is the match count with { count: 'exact' }, before limit; head drops data", async () => {
    const db = fakeDb(seed());
    const a = await db.client.from("t").select("*", { count: "exact" }).limit(1);
    expect(a.data).toHaveLength(1);
    expect(a.count).toBe(3);
    const h = await db.client.from("t").select("*", { count: "exact", head: true });
    expect(h).toMatchObject({ data: null, count: 3, error: null });
  });
});

describe("SQL null rules", () => {
  it("eq never matches a null column, and eq(col, null) is refused (use .is)", async () => {
    const db = fakeDb(seed());
    expect((await db.client.from("t").select("*").eq("k", "x")).data).toEqual([{ id: "a", k: "x" }]);
    expect(() => db.client.from("t").select("*").eq("k", null as never)).toThrow(/use \.is\(col, null\)/);
  });

  it("neq drops rows whose column is null (NULL <> x is not true)", async () => {
    const db = fakeDb(seed());
    const ids = ((await db.client.from("t").select("*").neq("k", "x")).data as Array<{ id: string }>).map((r) => r.id);
    expect(ids).toEqual(["c"]);
  });

  it("in never matches a null column, even with null in the list", async () => {
    const db = fakeDb(seed());
    const ids = ((await db.client.from("t").select("*").in("k", ["x", null])).data as Array<{ id: string }>).map((r) => r.id);
    expect(ids).toEqual(["a"]);
  });

  it("is(col, null) still finds the null rows", async () => {
    const db = fakeDb(seed());
    expect((await db.client.from("t").select("*").is("k", null)).data).toEqual([{ id: "b", k: null }]);
  });
});
