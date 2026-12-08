/**
 * A small in-memory PostgREST for the account-metrics reads: the supabase-js chain `getLatestPost` uses
 * (select · eq · not(col, "is", null) · order · limit · maybeSingle), keeping PostgREST's own rules where they
 * decide the answer — a descending order puts nulls FIRST unless told otherwise, and a column the table does not
 * have is an error, never an empty answer. Rows are plain objects; dates are ISO strings.
 */
export type Row = Record<string, unknown>;

/** The live columns (migrations 20260706130000_account_posts, 20260707140000_connected_accounts, 20261126120000_account_media). */
const SCHEMA: Record<string, readonly string[]> = {
  connected_accounts: [
    "id", "user_id", "platform", "handle", "display_name", "avatar_url", "is_primary", "connection_method",
    "created_at", "last_synced_at",
  ],
  account_posts: [
    "id", "account_id", "user_id", "platform", "handle", "post_id", "caption", "posted_at", "views", "likes",
    "comments", "shares", "saves", "hashtags", "is_pinned", "pillar_id", "cover_url", "created_at", "updated_at",
  ],
};

type Answer = { data: Row[] | null; error: { message: string } | null };

export function fakePostgrest(tables: Record<string, Row[]>, opts: { failOn?: string } = {}) {
  const queries: Array<{ table: string; columns: string }> = [];

  function from(table: string) {
    const q = { table, columns: "*" };
    queries.push(q);
    const filters: Array<(r: Row) => boolean> = [];
    const named: string[] = [];
    const orders: Array<{ column: string; ascending: boolean; nullsFirst: boolean }> = [];
    let limit: number | null = null;

    const run = (): Answer => {
      if (opts.failOn === table) return { data: null, error: { message: "connection reset by peer" } };
      const known = SCHEMA[table];
      if (!known) return { data: null, error: { message: `relation "public.${table}" does not exist` } };
      const selected = q.columns === "*" ? [] : q.columns.split(",").map((c) => c.trim());
      const unknown = [...selected, ...named, ...orders.map((o) => o.column)].find((c) => !known.includes(c));
      if (unknown) return { data: null, error: { message: `column ${table}.${unknown} does not exist` } };
      const rows = (tables[table] ?? [])
        .filter((r) => filters.every((f) => f(r)))
        .sort((a, b) => {
          for (const o of orders) {
            const av = a[o.column] == null ? null : String(a[o.column]);
            const bv = b[o.column] == null ? null : String(b[o.column]);
            if (av === bv) continue;
            if (av === null) return o.nullsFirst ? -1 : 1;
            if (bv === null) return o.nullsFirst ? 1 : -1;
            return (av < bv ? -1 : 1) * (o.ascending ? 1 : -1);
          }
          return 0;
        });
      const kept = limit === null ? rows : rows.slice(0, limit);
      return {
        data: kept.map((r) => (selected.length ? Object.fromEntries(selected.map((c) => [c, r[c] ?? null])) : { ...r })),
        error: null,
      };
    };

    const builder = {
      select(columns: string) {
        q.columns = columns;
        return builder;
      },
      eq(column: string, value: unknown) {
        named.push(column);
        filters.push((r) => (r[column] ?? null) === value);
        return builder;
      },
      not(column: string, operator: string, value: unknown) {
        if (operator !== "is" || value !== null) throw new Error(`stand-in: no not.${operator}.${String(value)}`);
        named.push(column);
        filters.push((r) => (r[column] ?? null) !== null);
        return builder;
      },
      order(column: string, o: { ascending?: boolean; nullsFirst?: boolean } = {}) {
        const ascending = o.ascending ?? true;
        // PostgREST / Postgres: ascending puts nulls last, descending puts them FIRST, unless told.
        orders.push({ column, ascending, nullsFirst: o.nullsFirst ?? !ascending });
        return builder;
      },
      limit(n: number) {
        limit = n;
        return builder;
      },
      async maybeSingle(): Promise<{ data: Row | null; error: { message: string } | null }> {
        const answer = run();
        if (answer.error) return { data: null, error: answer.error };
        if (answer.data!.length > 1) return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned" } };
        return { data: answer.data![0] ?? null, error: null };
      },
    };
    return builder;
  }

  return { from, queries };
}
