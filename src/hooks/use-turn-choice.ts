"use client";

/**
 * useTurnChoice — saves the version of a chat's last turn the creator flipped to (spec
 * 2026-12-07-chat-regenerate-edit §6.5): once flips have stopped for `TURN_CHOICE_SETTLE_MS`, and at once
 * when the chat is left (a new thread id), the composer unmounts or the page goes away (`pagehide`, hidden), to
 * the chat it was made in; `flush` sends it at once (the composer calls it before every send). A failed save
 * is quiet: the next send carries the choice anyway (`chosen`). `cancel` drops a flip still settling, unsent:
 * a Try again or Edit makes its own version current, and a flip saved after its new question would make the
 * older version current on reload.
 *
 * Each flip names the newest version the screen held when it was made (`newest`): the route refuses it once a
 * newer version is stored (a Try again pressed while the flip was in flight, or one from another tab).
 */
import { useCallback, useEffect, useRef } from "react";

export const TURN_CHOICE_SETTLE_MS = 600;

export function useTurnChoice(threadId: string | null): {
  save: (chosen: string, newest: string) => void;
  flush: () => void;
  cancel: () => void;
} {
  const pending = useRef<{ threadId: string; chosen: string; newest: string } | null>(null);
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
      body: JSON.stringify({ chosen: p.chosen, newest: p.newest }),
      keepalive: true,
    }).catch(() => undefined);
  }, [cancel]);

  const save = useCallback(
    (chosen: string, newest: string) => {
      if (!threadId) return;
      if (pending.current && pending.current.threadId !== threadId) flush();
      pending.current = { threadId, chosen, newest };
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(flush, TURN_CHOICE_SETTLE_MS);
    },
    [threadId, flush],
  );

  // Leaving the chat (a new id) or unmounting sends what is pending, to the chat it was made in.
  useEffect(() => flush, [threadId, flush]);

  // So does the page going away (a tab closed, the app put in the background): the 600 ms may never pass.
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [flush]);

  return { save, flush, cancel };
}
