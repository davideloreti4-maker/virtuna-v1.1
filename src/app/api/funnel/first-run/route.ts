/**
 * GET  /api/funnel/first-run[?paid=1] — Home's first-run read (spec part 2). `paid=1`: this browser came back from
 *      paying, so a lead without a plan yet shows "Starting your trial…". 200 FirstRunRead · 401 · 503 (a read
 *      failed: never a confident "nothing").
 * POST /api/funnel/first-run — { action, … } (first-run-actions.ts). 204 · 202 { buildId } · 400 · 401 · 404 ·
 *      409 · 415 / 403 (csrfGuard) · 429 · 500.
 * The session decides the user; every table is read and written with the service client scoped to that user.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { applyFirstRunAction, parseFirstRunAction } from "@/lib/funnel-v3/first-run-actions";
import { readFirstRun } from "@/lib/funnel-v3/first-run-read";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

const NO_STORE = { "Cache-Control": "no-store" };

async function sessionUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function GET(request: Request): Promise<Response> {
  const user = await sessionUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  const paidReturn = new URL(request.url).searchParams.get("paid") === "1";
  try {
    const read = await readFirstRun(createServiceClient() as unknown as SupabaseClient, user, new Date(), { paidReturn });
    return Response.json(read, { headers: NO_STORE });
  } catch (e) {
    console.error("[funnel/first-run] read failed", e instanceof Error ? e.message : String(e));
    return Response.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}

export async function POST(request: Request): Promise<Response> {
  const guard = csrfGuard(request);
  if (guard) return guard;
  const user = await sessionUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  const action = parseFirstRunAction(await request.json().catch(() => null));
  if (!action) return Response.json({ error: "bad_action" }, { status: 400, headers: NO_STORE });
  try {
    const r = await applyFirstRunAction(createServiceClient() as unknown as SupabaseClient, user.id, action, new Date());
    if (r.status === 204) return new Response(null, { status: 204, headers: NO_STORE });
    return Response.json(r.error ? { error: r.error } : { buildId: r.buildId }, { status: r.status, headers: NO_STORE });
  } catch (e) {
    console.error("[funnel/first-run] action failed", action.action, e instanceof Error ? e.message : String(e));
    return Response.json({ error: "server_error" }, { status: 500, headers: NO_STORE });
  }
}
