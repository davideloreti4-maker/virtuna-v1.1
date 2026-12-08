"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { BlockOrigin } from "@/components/app/home/rehydrate-thread";
import { IconButton } from "@/components/ui/icon-button";
import { useDeleteSavedItem, useSaveItem, useSavedItemByRef } from "@/hooks/queries/use-saved-items";
import { BlockOriginContext, useSaveProvenance } from "@/lib/save-provenance-context";
import type { SavedItemType } from "@/lib/shelf/shelf-repo";

import { BookmarkIcon, CheckIcon, CopyIcon } from "./answer-icons";

/**
 * The round Copy and Save (spec §3): icon buttons, 44 (drawn 40, `.ax-qi`), on the sunken tint. The
 * details sheet drew them until its heading took the quiet pair below; only /dev/gallery draws them
 * now. Save is a new-look button over today's saved-items hooks, with the same identity as
 * `SaveAffordance` (`src/components/thread/save-affordance.tsx:58-101`): the ref is the rendering
 * block's `${messageId}:${index}` (`BlockOriginContext`), the thread is `ThreadIdContext`. Saved: the
 * filled bookmark in ink (never the accent), and "Saved" announced. Copy announces "Copied".
 */

const COPIED_MS = 1600;
const ROUND = "h-11 w-11";

export function CopyButton({ copied, onCopy }: { copied: boolean; onCopy?: () => void }) {
  return (
    <>
      <IconButton surface="card" aria-label="Copy" onClick={onCopy} disabled={!onCopy} className={ROUND}>
        <CopyIcon aria-hidden />
      </IconButton>
      <span role="status" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </>
  );
}

export function SaveButton({ saved, onToggle }: { saved: boolean; onToggle?: () => void }) {
  return (
    <>
      <IconButton surface="card" aria-label="Save" aria-pressed={saved} onClick={onToggle} disabled={!onToggle} className={ROUND}>
        <BookmarkIcon aria-hidden filled={saved} />
      </IconButton>
      <span role="status" className="sr-only">
        {saved ? "Saved" : ""}
      </span>
    </>
  );
}

/**
 * The quiet pair: beside the details sheet's heading (`AnswerSheet`'s `headingAside`) and on a card
 * (the remix, the script, the account read). Small icon buttons with no fill until hovered, as the
 * script header's Copy. Same names and states as the round ones: "Copy" with "Copied" announced (a
 * check for a moment), "Save" pressed when saved (the filled bookmark in ink, never the accent) with
 * "Saved" announced.
 */
const QUIET = "h-8 w-8";

export function QuietCopyButton({ label = "Copy", copied, onCopy }: { label?: string; copied: boolean; onCopy?: () => void }) {
  return (
    <>
      <IconButton surface="quiet" aria-label={label} onClick={onCopy} disabled={!onCopy} className={QUIET}>
        {copied ? <CheckIcon aria-hidden data-part="copied-mark" /> : <CopyIcon aria-hidden />}
      </IconButton>
      <span role="status" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </>
  );
}

export function QuietSaveButton({ saved, onToggle }: { saved: boolean; onToggle?: () => void }) {
  return (
    <>
      <IconButton surface="quiet" aria-label="Save" aria-pressed={saved} onClick={onToggle} disabled={!onToggle} className={QUIET}>
        <BookmarkIcon aria-hidden filled={saved} />
      </IconButton>
      <span role="status" className="sr-only">
        {saved ? "Saved" : ""}
      </span>
    </>
  );
}

/**
 * A card's Save, wired to the saved-items hooks under the block's OWN origin (`origin`: the block's
 * `${messageId}:${index}`; a run's page is its own block, not the run's first). The card takes this as
 * a ready node (`save`), so a card drawn outside the app (a test, a gallery with no providers) needs
 * no query client unless it is given one.
 */
export function CardSave({
  origin,
  itemType,
  title,
  snapshot,
}: {
  /** Left out: the origin the part already sits in (`BlockOriginContext`). */
  origin?: BlockOrigin | null;
  itemType: SavedItemType;
  title: string;
  snapshot: Record<string, unknown>;
}) {
  const inner = <CardSaveInner itemType={itemType} title={title} snapshot={snapshot} />;
  return origin === undefined ? inner : <BlockOriginContext.Provider value={origin}>{inner}</BlockOriginContext.Provider>;
}

function CardSaveInner({ itemType, title, snapshot }: { itemType: SavedItemType; title: string; snapshot: Record<string, unknown> }) {
  const save = useSaveToggle({ itemType, title, snapshot });
  return <QuietSaveButton saved={save.saved} onToggle={save.toggle} />;
}

/**
 * Copies `text` the older way: a hidden field's selection and `execCommand("copy")`. In-app browsers
 * (TikTok's, Instagram's, where creators open links) can refuse the Clipboard API and still allow this.
 * True when the browser says it copied. The focus goes back where it was.
 */
function copyBySelection(text: string): boolean {
  if (typeof document === "undefined" || typeof document.execCommand !== "function") return false;
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.setAttribute("aria-hidden", "true");
  field.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0";
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.body.appendChild(field);
  field.select();
  field.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    // A browser that throws rather than answering false: not copied.
  }
  field.remove();
  focused?.focus();
  return copied;
}

/**
 * Writes `text` to the clipboard; `copied` for 1.6 s after. When the Clipboard API is missing (an
 * insecure page) or refuses (2026-12-04: an embedded browser said "Write permission denied" and Copy
 * did nothing at all), the older way (`copyBySelection`). `failed` when neither copied, until the next
 * try: the caller says so (Earn selects its link), rather than a button that silently does nothing.
 */
export function useCopyText(text: string): { copied: boolean; failed: boolean; copy: () => void } {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = useCallback(() => {
    const done = () => {
      setFailed(false);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_MS);
    };
    const fallback = () => {
      if (copyBySelection(text)) {
        done();
        return;
      }
      setCopied(false);
      setFailed(true);
    };
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      fallback();
      return;
    }
    navigator.clipboard.writeText(text).then(done, fallback);
  }, [text]);
  return { copied, failed, copy };
}

/** `SaveAffordance`'s state, without its look: saved, and the toggle (save, or remove a row we can name; nothing while busy). */
export function useSaveToggle({
  itemType,
  title,
  snapshot,
}: {
  itemType: SavedItemType;
  title: string;
  snapshot: Record<string, unknown>;
}): { saved: boolean; toggle: () => void } {
  const save = useSaveItem();
  const remove = useDeleteSavedItem();
  const { threadId, refId } = useSaveProvenance();
  const { item: savedRow } = useSavedItemByRef(itemType, refId);
  // A block with no identity (a live run) keeps the per-mount flag and cannot be removed.
  const savedThisMount = refId === null && save.isSuccess;
  const saved = savedRow !== undefined || savedThisMount;
  // Until the list's refetch brings the real row, the row shown is the save's optimistic stand-in
  // (`useSaveItem`): it has no row to remove yet, so the toggle waits for it.
  const rowPending = savedRow?.id.startsWith("optimistic-") ?? false;
  const busy = save.isPending || remove.isPending || rowPending;
  const toggle = () => {
    if (busy) return;
    if (savedRow) {
      remove.mutate(savedRow.id);
      return;
    }
    if (savedThisMount) return;
    save.mutate({ item_type: itemType, ref_id: refId, thread_id: threadId, title, snapshot });
  };
  return { saved, toggle };
}
