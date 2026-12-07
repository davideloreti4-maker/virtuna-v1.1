import { NextResponse } from "next/server";
import { isAuthApiError, isAuthSessionMissingError } from "@supabase/supabase-js";

import { clientIpOf } from "@/lib/funnel-next/client-ip";
import { FactsUnavailableError, loadServerFacts, type ServerFacts } from "@/lib/funnel-next/facts";
import { funnelModeOf, funnelOnInRequest } from "@/lib/funnel-next/switch";
import { createClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET the funnel's server facts.
 *   200 ServerFacts · 401 · 404 while the funnel is off for this browser (FUNNEL_V2 off: nothing new answers) ·
 *   503 { error: "facts_unavailable" } when a read the facts need failed (never a confident "nothing").
 */
export async function GET(request: Request): Promise<Response> {
  if (!funnelOnInRequest(funnelModeOf(process.env.FUNNEL_V2), request.headers.get("cookie"))) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (!user) {
    // No session, or a token the service refused (a 4xx: a stale cookie), is the plain signed-out case; a 5xx, a
    // 429 or no answer is the sign-in service failing (still a 401 here), as `src/app/api/edit/creator.ts` reads it.
    const refused = isAuthApiError(authError) && authError.status < 500 && authError.status !== 429;
    if (authError && !isAuthSessionMissingError(authError) && !refused) console.error("[funnel/state] getUser failed", authError);
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let facts: ServerFacts;
  try {
    facts = await loadServerFacts(supabase, user, clientIpOf(request.headers));
  } catch (e) {
    if (!(e instanceof FactsUnavailableError)) throw e;
    console.error("[funnel/state] facts unavailable, answering 503", e.failed);
    return NextResponse.json({ error: "facts_unavailable" }, { status: 503, headers: NO_STORE });
  }
  return NextResponse.json(facts, { headers: NO_STORE });
}
