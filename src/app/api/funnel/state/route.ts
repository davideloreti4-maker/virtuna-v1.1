import { NextResponse } from "next/server";

import { clientIpOf } from "@/lib/funnel-next/client-ip";
import { loadServerFacts } from "@/lib/funnel-next/facts";
import { funnelModeOf, funnelOnInRequest } from "@/lib/funnel-next/switch";
import { createClient } from "@/lib/supabase/server";

/** GET the funnel's server facts. 404 while the funnel is off for this browser (FUNNEL_V2 off: nothing new answers). */
export async function GET(request: Request): Promise<Response> {
  if (!funnelOnInRequest(funnelModeOf(process.env.FUNNEL_V2), request.headers.get("cookie"))) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const facts = await loadServerFacts(supabase, user, clientIpOf(request.headers));
  return NextResponse.json(facts, { headers: { "Cache-Control": "no-store" } });
}
