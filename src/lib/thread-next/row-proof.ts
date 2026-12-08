/**
 * row-proof.ts — the line a hook's row shows under its text for the one real video it is built on
 * (thread depth spec §3.3): "@handle · 854K views", or "@handle" without views, and the video's
 * cover when it has one. The views are the source strip's (`sourceFiguresOf`, owner 2026-12-08, D4),
 * the figure the sheet's proof row, the remix card and a composed card's receipts print, so one count
 * never reads two ways; a stored 0 is no count ("@handle", never "0 views"). A row stays the short
 * line: the multiplier is its sheet's. Handles are stored without the "@" (a stray one is not
 * doubled). A receipt with no handle names nothing: no line.
 *
 * Pure: no React.
 */

import type { HookProof } from "@/lib/tools/blocks";

import { sourceFiguresOf } from "./run-source";

export interface RowProof {
  /** The video's cover; null: the words alone. */
  cover: string | null;
  line: string;
}

export function rowProofOf(proof: HookProof | null | undefined): RowProof | null {
  if (!proof) return null;
  const handle = proof.handle.trim().replace(/^@+/, "").trim();
  if (handle.length === 0) return null;
  const { views } = sourceFiguresOf(proof);
  return { cover: proof.coverUrl?.trim() || null, line: views ? `@${handle} · ${views} views` : `@${handle}` };
}
