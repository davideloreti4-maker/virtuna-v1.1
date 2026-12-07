/**
 * A stand-in for the `outlier_teardowns` table at the Supabase boundary — the two calls
 * `upsertOutlierTeardown` makes, with the DATABASE's semantics rather than a recorder's:
 *
 *   · `.select(cols).eq(…).eq(…).maybeSingle()` reads the row matching every filter;
 *   · `.upsert(row, { onConflict: "platform,platform_video_id" })` does what ON CONFLICT DO UPDATE
 *     does — an existing row with that key is OVERWRITTEN column by column and keeps its id.
 *
 * The second point is the whole reason this exists. A fake that only records the upsert cannot show
 * a curated row being replaced, because nothing in it is ever replaced.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type TeardownRow = Record<string, unknown> & {
  id: string;
  platform: string;
  platform_video_id: string;
};

/** The one read chain the writer uses: `.select(…).eq(…).eq(…).maybeSingle()`. */
export interface RowLookup {
  eq: (column: string, value: unknown) => RowLookup;
  maybeSingle: () => Promise<{ data: unknown; error: { message: string } | null }>;
}

export function fakeTeardownTable(seed: TeardownRow[] = []) {
  const rows: TeardownRow[] = seed.map((r) => ({ ...r }));
  /** Every row handed to `.upsert`, in order. */
  const upserts: Array<Record<string, unknown>> = [];
  let minted = 0;

  const from = (table: string) => {
    if (table !== "outlier_teardowns") throw new Error(`unexpected table: ${table}`);
    return {
      select: () => {
        const filters: Array<[string, unknown]> = [];
        const query: RowLookup = {
          eq: (column: string, value: unknown) => {
            filters.push([column, value]);
            return query;
          },
          maybeSingle: async () => ({
            data: rows.find((r) => filters.every(([c, v]) => r[c] === v)) ?? null,
            error: null,
          }),
        };
        return query;
      },
      upsert: (row: Record<string, unknown>) => {
        upserts.push(row);
        const at = rows.findIndex(
          (r) => r.platform === row.platform && r.platform_video_id === row.platform_video_id,
        );
        const id = at >= 0 ? rows[at]!.id : `row-${++minted}`;
        const next = { ...(at >= 0 ? rows[at] : {}), ...row, id } as TeardownRow;
        if (at >= 0) rows[at] = next;
        else rows.push(next);
        return { select: () => ({ single: async () => ({ data: { id }, error: null }) }) };
      },
    };
  };

  return { supabase: { from } as unknown as SupabaseClient, rows, upserts };
}
