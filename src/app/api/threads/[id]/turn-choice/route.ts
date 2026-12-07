/**
 * POST /api/threads/[id]/turn-choice — the version of a chat's last turn the creator flipped to (spec
 * 2026-12-07-chat-regenerate-edit-design.md §5.2, §6.5). Body `{ chosen: <question row id> }`.
 *
 * The chat is the one in the path, which must be the creator's (not the open-chat pointer: a flip saved as
 * the creator leaves the chat must land in that chat, and the pointer has already moved). `chosen` must be a
 * version of that chat's newest question; already current → nothing is written. The choice is a
 * `turn-choice` row, stored without moving the chat up the history list (a flip is not a new message).
 */
import { createClient } from "@/lib/supabase/server";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { rateLimitGuard } from "@/lib/http/rate-limit";
import { kcStamp } from "@/lib/kc/kc-stamp";
import { insertMessageOnce, loadMessages } from "@/lib/threads/messages";
import { parseTurnId } from "@/lib/threads/turn-ids";
import { resolveVersions } from "@/lib/threads/turn-versions";
import { turnChoiceBlock } from "@/lib/tools/blocks";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const guard = csrfGuard(request);
  if (guard) return guard;

  const limited = await rateLimitGuard(user.id, "turn-choice");
  if (limited) return limited;

  const { id: threadId } = await params;
  let body: { chosen?: unknown } | null = {};
  try {
    body = await request.json();
  } catch {
    // refused below
  }
  // A question row id is a uuid the block schema accepts (the same check as a turn id).
  const chosen = parseTurnId(body?.chosen);
  if (!threadId || !chosen) return Response.json({ error: "chosen is required" }, { status: 400 });

  const { data: thread } = await supabase.from("threads").select("id").eq("id", threadId).eq("user_id", user.id).maybeSingle();
  if (!thread) return Response.json({ error: "Not found" }, { status: 404 });

  const { last } = resolveVersions(await loadMessages(threadId));
  const at = last ? last.members.findIndex((m) => m.userRowId === chosen) : -1;
  if (!last || at < 0) return Response.json({ error: "not a version of the last turn" }, { status: 409 });
  if (at === last.current) return Response.json({ ok: true, written: false });

  await insertMessageOnce(crypto.randomUUID(), threadId, "assistant", [turnChoiceBlock(chosen)], kcStamp().kcGenVersion, {
    touchThread: false,
  });
  return Response.json({ ok: true, written: true });
}
