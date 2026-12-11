/**
 * GET /api/account-stats — the figures of Home's stats line for the signed-in creator's current account (plan
 * 2026-12-11-home-stats-line, Task A1; `readAccountStats`). Own rows only (session client + RLS).
 *
 *   200 { stats: AccountStats | null }  (null: no connected account, or no snapshot of it yet)
 *   401 { error: "unauthorized" }       · 500 { error: "server_error" }
 *
 * Auth first: a signed-out caller is answered before any table is read. The session user is the only input; the
 * request carries none. Read-only GET: no csrfGuard. Never cached: the figures follow the audience the creator picks.
 */
import { readAccountStats } from "@/lib/current-audience/account-stats";
import { createClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(): Promise<Response> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

    // Never throws: a failed read is null (no line) or a null figure.
    const stats = await readAccountStats(supabase, user.id);
    return Response.json({ stats }, { headers: NO_STORE });
  } catch (err) {
    console.error("[account-stats] failed:", err instanceof Error ? err.message : String(err));
    return Response.json({ error: "server_error" }, { status: 500, headers: NO_STORE });
  }
}
