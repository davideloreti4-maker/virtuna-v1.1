import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Moves a paid anonymous plan to the signed-in account whose verified email paid for it (spec §3: "email
 * already registered" and "lost the in-app session"). The email is the session's, never the request's.
 *   200 { outcome: "moved" | "none" | "target-has-plan" } · 401 · 4xx via csrfGuard · 500
 */
export async function POST(request: Request): Promise<Response> {
  const guard = csrfGuard(request);
  if (guard) return guard;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous || !user.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Untyped: move_paid_anonymous_plan (migration 20261208090000) is not in the generated database types yet.
  const service: SupabaseClient = createServiceClient();
  const { data, error } = await service.rpc("move_paid_anonymous_plan", {
    p_to: user.id,
    p_email: user.email,
  });
  if (error) {
    console.error("[funnel/restore] move failed", error);
    return NextResponse.json({ error: "Could not move the plan." }, { status: 500 });
  }
  return NextResponse.json({ outcome: data });
}
