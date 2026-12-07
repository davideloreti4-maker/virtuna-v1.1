/**
 * POST /api/tools/chat/stop — the creator pressed Stop on a chat turn (turn durability spec §4.2).
 * Sets the flag the streaming route reads when the browser disconnects and at each round. The
 * client calls this BEFORE it aborts its fetch, so the flag exists when the disconnect arrives.
 */
import { createClient } from "@/lib/supabase/server";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { rateLimitGuard } from "@/lib/http/rate-limit";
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
  // Each call is an Upstash write; the same per-user budget as the chat sends it stops.
  const limited = await rateLimitGuard(user.id, "chat-stop");
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as { turnId?: unknown } | null;
  const turnId = parseTurnId(body?.turnId);
  if (!turnId) return Response.json({ error: "turnId is required" }, { status: 400 });

  // 204 whether or not the flag was stored: the client aborts next either way. A failed write is
  // logged by setStopFlag, and what happens next depends on the stream route's read. If that read
  // fails too, the turn ends as cut off. If it succeeds, it finds no flag ("unset") and the turn
  // runs on as if the creator had left, not stopped. That residual gap is accepted.
  await setStopFlag(user.id, turnId);
  return new Response(null, { status: 204 });
}
