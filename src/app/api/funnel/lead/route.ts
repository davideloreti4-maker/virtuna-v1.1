import { csrfGuard } from "@/lib/http/csrf-guard";
import { rateLimitGuard } from "@/lib/http/rate-limit";
import { parseLeadPatch } from "@/lib/funnel-v3/lead-input";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Funnel v3: the caller's answers and email, kept on the server (spec part 1, "funnel_leads"). The session decides
 * whose row it is; only the server writes the table. A signed-in account's own email wins over a typed one.
 *   204 · 400 { error: <the refused key> } · 401 · 403/415 via csrfGuard · 429 via rateLimitGuard · 500
 */
export async function POST(request: Request): Promise<Response> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  const user = data?.user;
  if (error || !user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  // Cookie auth: a cross-origin post would carry the session, and the email written here is mailed.
  const guard = csrfGuard(request);
  if (guard) return guard;

  const limited = await rateLimitGuard(user.id, "funnel-lead");
  if (limited) return limited;

  const parsed = parseLeadPatch(await request.json().catch(() => null));
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

  const now = new Date().toISOString();
  const { email, ...rest } = parsed.patch;
  const ownEmail = !user.is_anonymous && Boolean(user.email);
  const row = { user_id: user.id, ...rest, ...(email && !ownEmail ? { email, email_at: now } : {}), updated_at: now };

  const { error: writeError } = await createServiceClient().from("funnel_leads").upsert(row, { onConflict: "user_id" });
  if (writeError) {
    console.error("[funnel-v3] lead not written", writeError.message);
    return Response.json({ error: "write" }, { status: 500 });
  }
  return new Response(null, { status: 204 });
}
