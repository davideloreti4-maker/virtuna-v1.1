"use client";

/**
 * useTurnChoice — saves the version of a chat's last turn the creator flipped to (spec
 * 2026-12-07-chat-regenerate-edit §6.5): once flips have stopped for `TURN_CHOICE_SETTLE_MS`, and at once
 * when the chat is left (a new thread id) or the composer unmounts, to the chat it was made in. A failed save
 * is quiet: the next send carries the choice anyway (`chosen`). `cancel` drops a flip still settling, unsent:
 * a Try again or Edit makes its own version current, and a flip saved after its new question would make the
 * older version current on reload.
 */
import { useCallback, useEffect, useRef } from "react";

export const TURN_CHOICE_SETTLE_MS = 600;

export function useTurnChoice(threadId: string | null): {
  save: (chosen: string) => void;
  flush: () => void;
  cancel: () => void;
} {
  const pending = useRef<{ threadId: string; chosen: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
  }, []);

  const flush = useCallback(() => {
    const p = pending.current;
    cancel();
    if (!p) return;
    void fetch(`/api/threads/${encodeURIComponent(p.threadId)}/turn-choice`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chosen: p.chosen }),
      keepalive: true,
    }).catch(() => undefined);
  }, [cancel]);

  const save = useCallback(
    (chosen: string) => {
      if (!threadId) return;
      if (pending.current && pending.current.threadId !== threadId) flush();
      pending.current = { threadId, chosen };
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(flush, TURN_CHOICE_SETTLE_MS);
    },
    [threadId, flush],
  );

  // Leaving the chat (a new id) or unmounting sends what is pending, to the chat it was made in.
  useEffect(() => flush, [threadId, flush]);

  return { save, flush, cancel };
}
