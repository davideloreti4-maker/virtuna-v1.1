"use client";

/**
 * The thread's Try again, Edit and version choice (spec 2026-12-07-chat-regenerate-edit §6.3–§6.5), provided by
 * the composer above the thread. Outside it (a dev page) there is none: no Try again or Edit is drawn, and the
 * arrows browse.
 */
import { createContext, useContext } from "react";

export interface TurnOps {
  /** Re-run the last turn's shown version: its own ask, its skill pinned. `versionCount`: its arrows' n while live. */
  tryAgain: (v: { userMessageId: string; ask: string; skill?: string; versionCount: number }) => void;
  /** Re-run it with new words, no pin. */
  edit: (v: { userMessageId: string; text: string; versionCount: number }) => void;
  /** Show and save another version of the last turn. */
  choose: (userMessageId: string) => void;
  /** A run is live: every turn's arrows are disabled. */
  busy: boolean;
}

export const TurnOpsContext = createContext<TurnOps | null>(null);

export function useTurnOps(): TurnOps | null {
  return useContext(TurnOpsContext);
}
