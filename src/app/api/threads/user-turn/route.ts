/**
 * POST /api/threads/user-turn — persist the creator's question into the open thread.
 *
 * Every generative skill persists its ASSISTANT output (cards / markdown) into the
 * open thread, but only `chat` used to persist the USER's turn. So re-opening an
 * ideas/hooks/script/remix/explore/general thread lost the question that produced
 * the cards — the top "you asked" bubble vanished (issue 3, "the user's message is
 * missing"). This route persists that turn for the non-chat skills, client-driven
 * on send (chat still persists its own turn server-side to keep its refine anchor).
 *
 * The turn is stored exactly like chat's user turn — a `role:"user"` message with a
 * single `markdown` block — so loadMessages round-trips it and the composer restores
 * it as `lastUserTurn` on rehydration (role-aware; never mixed into assistant cards).
 *
 * Security (mirrors the tool routes):
 *   - auth.getUser() 401 before any write; user_id from session only (CR-01).
 *   - csrfGuard 415/403.
 *   - createOpenThreadLazy resolves the SAME thread the skill will append to (the
 *     active-thread pointer cookie), so the user turn and its cards share a thread.
 *   - insertMessage re-validates the block at the write boundary (D-14).
 *
 * The new look names the run a question starts (`skill`: remix, explore, a video test), so a reload
 * mid-run waits on that run (spec 2026-12-07 §3.3b); the run's route then keeps its steps on this row
 * (question-run.ts `recentQuestionRunWriter`). A remix or explore Retry (`retry`) stores no new
 * question: it starts the stored one's run again (plan decision 8).
 */

import { createClient } from "@/lib/supabase/server";
import { createOpenThreadLazy, setThreadTitleIfEmpty } from "@/lib/threads/threads";
import { insertMessage, insertUserTurnUnlessRepeat } from "@/lib/threads/messages";
import { restartQuestionRun } from "@/lib/run-steps/question-run";
import { csrfGuard } from "@/lib/http/csrf-guard";

/** Turn-text cap (chars) — mirrors the tool routes' MAX_MESSAGE_LENGTH. */
const MAX_TURN_LENGTH = 2000;

/**
 * The runs a client-stored question starts (spec 2026-12-07 §3.3b): their routes never hold the
 * question row, so the composer names the run here, and a reload mid-run waits on it, not on "Thinking".
 */
const RUN_SKILLS: ReadonlySet<string> = new Set(["remix", "explore", "test"]);

export async function POST(request: Request): Promise<Response> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const guard = csrfGuard(request);
  if (guard) return guard;

  let body: { text?: unknown; skill?: unknown; retry?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    // Malformed body → validated below.
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (text.length === 0) {
    // Nothing to persist (e.g. Auto-mode empty ask) — a no-op success, not an error.
    return Response.json({ ok: true, persisted: false });
  }
  if (text.length > MAX_TURN_LENGTH) {
    return Response.json({ error: "text too long" }, { status: 400 });
  }

  const openThread = await createOpenThreadLazy(user.id);
  const skill = typeof body.skill === "string" && RUN_SKILLS.has(body.skill) ? body.skill : null;
  const block = { type: "markdown", props: { text } };
  const run = skill ? { skill, startedAt: new Date().toISOString(), steps: [] } : null;
  if (run && body.retry === true) {
    // A Retry of the run this question started: the question is the chat's last message still (the
    // failed run left no answer), so it is that row, its run started again on this server's clock — a
    // new start, no steps, not ended — and the Retry's route finds it and keeps its steps on it. Only
    // when the first store was lost is the question stored now.
    const row = await insertUserTurnUnlessRepeat(openThread.id, block);
    await restartQuestionRun(row, run);
  } else {
    await insertMessage(openThread.id, "user", [block], undefined, run ? { run } : undefined);
  }

  // The creator's own words are the best sidebar label — set it write-once
  // (no-op when the thread is already titled; best-effort by design).
  await setThreadTitleIfEmpty(user.id, openThread.id, text);

  return Response.json({ ok: true, persisted: true, threadId: openThread.id });
}
