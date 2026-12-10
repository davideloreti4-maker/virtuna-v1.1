/**
 * fake-db.ts — a small in-memory stand-in for the Supabase client, for tests of server code that reads and writes
 * several tables (the first run's build, read and mails). It keeps the parts of PostgREST that code relies on:
 * filters (eq, neq, is, not-is-null, in, lt, lte, gt, gte; a null column matches none but `is`), order (nulls where
 * Postgres puts them), limit, single / maybeSingle, insert / upsert / update / delete returning rows only after
 * `.select()`, `count` only when `select(..., { count })` asks (with `head`), and errors as values (never thrown). Unique rules and SQL functions are given per test (`uniques`, `rpc`), so a test says which database rule
 * it leans on. Not a database: no RLS, no joins, no column checks. The real rules are proven by the SQL checks in
 * supabase/checks/.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type Row = Record<string, unknown>;
export type DbError = { code?: string; message: string };
type Answer = { data: unknown; error: DbError | null; count?: number | null };

export interface FakeDbOptions {
  /** A unique rule per table: true when `row` may not join `rows` (answered as Postgres's 23505). */
  uniques?: Record<string, (row: Row, rows: Row[]) => boolean>;
  /** SQL functions, by name: given the call's arguments and the live tables; a throw is answered as an error. */
  rpc?: Record<string, (args: Row, tables: Map<string, Row[]>) => unknown>;
  /** `auth` as the test needs it (`getUser`, `admin.getUserById`, `admin.generateLink`). */
  auth?: Record<string, unknown>;
  /** Every call on these tables answers this error. */
  failOn?: Record<string, DbError>;
}

export interface FakeCall {
  table: string;
  op: "select" | "insert" | "upsert" | "update" | "delete";
  values?: unknown;
  filters: string[];
}

export interface FakeDb {
  client: SupabaseClient;
  rows(table: string): Row[];
  calls: FakeCall[];
}

const ISO = /^\d{4}-\d{2}-\d{2}T/;
const comparable = (v: unknown): unknown => (typeof v === "string" && ISO.test(v) ? Date.parse(v) : v);
const less = (a: unknown, b: unknown) => (comparable(a) as number) < (comparable(b) as number);

export function fakeDb(seed: Record<string, Row[]> = {}, opts: FakeDbOptions = {}): FakeDb {
  const tables = new Map<string, Row[]>(Object.entries(seed).map(([t, rs]) => [t, rs.map((r) => ({ ...r }))]));
  const tableOf = (t: string): Row[] => {
    if (!tables.has(t)) tables.set(t, []);
    return tables.get(t)!;
  };
  const calls: FakeCall[] = [];

  function from(table: string) {
    const call: FakeCall = { table, op: "select", filters: [] };
    calls.push(call);
    let payload: Row | Row[] = {};
    let onConflict: string[] = [];
    let head = false;
    let selected = false; // PostgREST returns written rows only when the code asked (`.select()`)
    let counted = false; // and a count only with `select(..., { count })`
    const filters: Array<(r: Row) => boolean> = [];
    const orders: Array<{ column: string; ascending: boolean; nullsFirst: boolean }> = [];
    let limit: number | null = null;
    const filter = (name: string, f: (r: Row) => boolean) => {
      call.filters.push(name);
      filters.push(f);
      return builder;
    };

    const run = (): Answer => {
      const failed = opts.failOn?.[table];
      if (failed) return { data: null, error: failed };
      const rows = tableOf(table);
      if (call.op === "insert" || call.op === "upsert") {
        const out: Row[] = [];
        for (const p of Array.isArray(payload) ? payload : [payload]) {
          if (call.op === "upsert" && onConflict.length) {
            const hit = rows.find((r) => onConflict.every((c) => r[c] === p[c]));
            if (hit) {
              Object.assign(hit, p);
              out.push(hit);
              continue;
            }
          }
          const row: Row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...p };
          if (opts.uniques?.[table]?.(row, rows)) {
            return { data: null, error: { code: "23505", message: `duplicate key value violates unique constraint on ${table}` } };
          }
          rows.push(row);
          out.push(row);
        }
        return { data: selected ? out.map((r) => ({ ...r })) : null, error: null, count: counted ? out.length : null };
      }
      let hit = rows.filter((r) => filters.every((f) => f(r)));
      if (call.op === "update") for (const r of hit) Object.assign(r, payload);
      if (call.op === "delete") for (const r of hit) rows.splice(rows.indexOf(r), 1);
      hit = [...hit].sort((a, b) => {
        for (const o of orders) {
          const av = a[o.column] ?? null;
          const bv = b[o.column] ?? null;
          if (av === bv) continue;
          if (av === null) return o.nullsFirst ? -1 : 1;
          if (bv === null) return o.nullsFirst ? 1 : -1;
          return (less(av, bv) ? -1 : 1) * (o.ascending ? 1 : -1);
        }
        return 0;
      });
      const count = counted ? hit.length : null;
      if (limit !== null) hit = hit.slice(0, limit);
      return { data: head || !selected ? null : hit.map((r) => ({ ...r })), error: null, count };
    };

    const builder = {
      select(_columns?: string, o?: { count?: string; head?: boolean }) {
        selected = true;
        if (o?.count) counted = true;
        if (o?.head) head = true;
        return builder;
      },
      insert(p: Row | Row[]) {
        call.op = "insert";
        call.values = p;
        payload = p;
        return builder;
      },
      upsert(p: Row | Row[], o?: { onConflict?: string }) {
        call.op = "upsert";
        call.values = p;
        payload = p;
        onConflict = o?.onConflict ? o.onConflict.split(",").map((c) => c.trim()) : [];
        return builder;
      },
      update(p: Row) {
        call.op = "update";
        call.values = p;
        payload = p;
        return builder;
      },
      delete() {
        call.op = "delete";
        return builder;
      },
      eq: (c: string, v: unknown) => {
        if (v === null) throw new Error("fake-db: use .is(col, null)"); // eq.null never matches in PostgREST
        return filter(`eq:${c}`, (r) => (r[c] ?? null) === v);
      },
      neq: (c: string, v: unknown) => filter(`neq:${c}`, (r) => r[c] != null && r[c] !== v), // NULL <> x is not true
      is: (c: string, v: null) => filter(`is:${c}`, (r) => (r[c] ?? null) === v),
      not: (c: string, op: string, v: unknown) => {
        if (op !== "is" || v !== null) throw new Error(`fake-db: no not.${op}.${String(v)}`);
        return filter(`not-null:${c}`, (r) => (r[c] ?? null) !== null);
      },
      in: (c: string, vs: readonly unknown[]) => filter(`in:${c}`, (r) => r[c] != null && vs.includes(r[c])),
      lt: (c: string, v: unknown) => filter(`lt:${c}`, (r) => r[c] != null && less(r[c], v)),
      lte: (c: string, v: unknown) => filter(`lte:${c}`, (r) => r[c] != null && !less(v, r[c])),
      gt: (c: string, v: unknown) => filter(`gt:${c}`, (r) => r[c] != null && less(v, r[c])),
      gte: (c: string, v: unknown) => filter(`gte:${c}`, (r) => r[c] != null && !less(r[c], v)),
      order(column: string, o: { ascending?: boolean; nullsFirst?: boolean } = {}) {
        const ascending = o.ascending ?? true;
        orders.push({ column, ascending, nullsFirst: o.nullsFirst ?? !ascending });
        return builder;
      },
      limit(n: number) {
        limit = n;
        return builder;
      },
      async single() {
        const a = run();
        if (a.error || a.data === null) return { data: null, error: a.error };
        const list = a.data as Row[];
        if (list.length !== 1) return { data: null, error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" } };
        return { data: list[0], error: null };
      },
      async maybeSingle() {
        const a = run();
        if (a.error || a.data === null) return { data: null, error: a.error };
        const list = a.data as Row[];
        if (list.length > 1) return { data: null, error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" } };
        return { data: list[0] ?? null, error: null };
      },
      then<T>(ok: (a: Answer) => T, bad?: (e: unknown) => T) {
        return Promise.resolve().then(run).then(ok, bad);
      },
    };
    return builder;
  }

  async function rpc(name: string, args: Row = {}): Promise<Answer> {
    const fn = opts.rpc?.[name];
    if (!fn) return { data: null, error: { message: `function public.${name} does not exist` } };
    try {
      return { data: fn(args, tables), error: null };
    } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
    }
  }

  const auth = {
    getUser: async () => ({ data: { user: null }, error: { message: "Auth session missing!" } }),
    ...opts.auth,
  };
  const storage = {
    from: () => ({
      upload: async () => ({ data: null, error: { message: "fake-db: no storage" } }),
      getPublicUrl: (p: string) => ({ data: { publicUrl: `https://fake.storage/${p}` } }),
    }),
  };
  return { client: { from, rpc, auth, storage } as unknown as SupabaseClient, rows: tableOf, calls };
}
