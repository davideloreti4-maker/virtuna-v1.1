/**
 * POST /api/tools/chat/stop — the creator pressed Stop on a chat turn (turn durability spec §4.2).
 * Sets the flag the streaming route reads when the browser disconnects and at each round. The
 * client calls this BEFORE it aborts its fetch, so the flag exists when the disconnect arrives.
 */
import { createClient } from "@/lib/supabase/server";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { parseTurnId } from "@/lib/threads/turn-ids";
import { setStopFlag } from "@/lib/threads/stop-flags";

export async function POST(request: Request): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const guard = csrfGuard(request);
  if (guard) return guard;

  const body = (await request.json().catch(() => ({}))) as { turnId?: unknown };
  const turnId = parseTurnId(body.turnId);
  if (!turnId) return Response.json({ error: "turnId is required" }, { status: 400 });

  // Stored or not, the answer is the same: the client aborts next, and a flag the server cannot read
  // ends the turn as cut off (never as a full answer the creator did not watch).
  await setStopFlag(user.id, turnId);
  return new Response(null, { status: 204 });
}
