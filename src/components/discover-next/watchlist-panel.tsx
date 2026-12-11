"use client";

import * as React from "react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { PlusIcon } from "@/components/shell/icons";
import { LIST_FACE, LIST_FLAT, LIST_NO_LINES, LIST_TRAIL } from "@/components/shell/phone-list";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import type { WatchlistSource } from "@/lib/discover/watchlist-reads";
import { DISCOVER_STRINGS, followFailed, followNotSaved, libraryHolds, readingHandle } from "@/lib/discover-next/discover-words";
import { followInput, rowKeys } from "@/lib/discover-next/watchlist";
import { cn } from "@/lib/utils";

import { WatchlistRow } from "./watchlist-row";

/**
 * The Watchlist chip (spec 3.5; drawing frame 5): the creators followed, as one card of rows, and at
 * its foot the Follow row: the field itself ("Paste a @handle or link") and Follow, in place on a phone
 * and on a desk (no sheet). Presentational: the container holds the rows, narrows them by the search,
 * and follows, pulls and removes.
 *
 * - A search no row holds: "No creator matches that." above the card, which keeps its Follow row.
 * - Nobody followed: "Nobody on your watchlist yet", the Follow row in a card of its own, and quietly
 *   "372 proven videos are in the library", which opens Videos (left out when the library could not be
 *   read).
 * - The watchlist could not be read: its sentence and Try again, nothing else (never "nobody yet").
 * - A row that leaves with the focus on it (a confirmed Remove puts it there) hands the focus to the
 *   row now in its place, else the row before, else the Follow field (as Library's rows hand it on).
 *
 * The Follow row (following is free, so no price is said):
 * - Follow waits (looks and is `aria-disabled`, never `disabled`: the focus must not drop) until the
 *   field holds text; Enter sends, as the press does.
 * - A text that is not a TikTok @handle or link Attila can read is refused under the row (the field
 *   marked and described by it, the focus kept there); nothing is sent.
 * - While Attila reads the account (`followStatus` reading): "Reading @handle" under the row, the field
 *   read-only, Follow waiting. A second submit sends nothing.
 * - A failure is said under the row; the field can be changed and sent again. When the account could
 *   not be read the sentence asks to check the handle; when it was read and the follow itself was
 *   refused, the handle was fine, so it only asks to try again.
 * - Done (`onFollow` answers true): the field empties, and the focus stays in it (a press on Follow
 *   left it on the button), unless it was taken elsewhere meanwhile.
 * - Escape in the field clears its text and its sentence.
 */
export type FollowStatus =
  | { kind: "reading"; handle: string }
  /** `step`: where it failed, reading the account (the default) or following it once read. */
  | { kind: "failed"; handle: string; step?: "read" | "follow" }
  | null;

export interface WatchlistPanelProps {
  state: "ready" | "failed";
  /** The rows to draw, in order, already narrowed by the search. */
  rows: readonly WatchlistSource[];
  /** How many creators are followed, before the search narrows them: 0 is the empty state. */
  total: number;
  /** A search is on: with no row left, the sentence says nothing matched. */
  searching: boolean;
  /** The library's proven videos, for the empty state's quiet button; null when it could not be read. */
  libraryCount: number | null;
  onVideos(): void;
  /** What the Follow row is doing: reading the account, or failed (null: neither). */
  followStatus: FollowStatus;
  /** Follows a handle Attila can read, without its "@"; answers true once followed (the field empties). */
  onFollow(handle: string): Promise<boolean>;
  onPull(source: WatchlistSource): void;
  onRemove(source: WatchlistSource): void;
  onRetry(): void;
}

const S = DISCOVER_STRINGS.watchlist;
const F = DISCOVER_STRINGS.follow;

/** The focus fell to the page: the control that held it is gone. Only then does the panel move it. */
const focusDropped = () => {
  const active = document.activeElement;
  return !active || active === document.body || !active.isConnected;
};

/** The card the rows sit in: 2 / 16 inside on a phone, 4 / 24 on a desk (as Library's). */
/** On a phone no card: Claude's list (`shell/phone-list`). */
const CARD = cn("rounded-3xl bg-surface px-4 py-0.5 shadow-[var(--shadow-rest)] md:px-6 md:py-1", LIST_FLAT);

/** The Follow row: as tall as a creator's (64; 71 on a phone), 8 of room either side, tinted as theirs on a
 *  desk's hover and while its field has the focus. One line, so its parts sit on the middle. */
const FIELD_ROW =
  "-mx-2 flex min-h-[64px] w-[calc(100%+16px)] min-w-0 items-center gap-3 rounded-xl px-2 py-2.5 transition-colors duration-150 [@media(hover:hover)]:hover:bg-hover md:focus-within:bg-hover max-md:min-h-[71px] max-md:gap-4";

/** A sentence under the Follow row, its words under the field's: past the mark (40 on a desk, 12 + 24 on a
 *  phone) and the gap after it, 52 either way. */
const UNDER_ROW = "-mt-1 pb-3 pl-[52px] text-meta";

interface FollowFieldProps {
  status: FollowStatus;
  onFollow(handle: string): Promise<boolean>;
  fieldRef: React.RefObject<HTMLInputElement | null>;
}

/** The Follow row: the plus, the field, and Follow (in the list's card, or the empty state's). */
function FollowField({ status, onFollow, fieldRef }: FollowFieldProps) {
  const [text, setText] = useState("");
  const [refused, setRefused] = useState(false);
  // A failure Escape put away: it is said again only with a new answer.
  const [dismissed, setDismissed] = useState<FollowStatus>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const messageId = useId();
  const reading = status?.kind === "reading";
  const failure = status?.kind === "failed" && status !== dismissed ? status : null;
  const message = refused
    ? F.badInput
    : failure
      ? (failure.step === "follow" ? followNotSaved : followFailed)(failure.handle)
      : null;
  const waiting = reading || text.trim() === "";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (waiting) return;
    const handle = followInput(text);
    if (!handle) {
      setRefused(true);
      fieldRef.current?.focus();
      return;
    }
    setRefused(false);
    if (!(await onFollow(handle))) return;
    setText("");
    // The focus stays in the field (a press on Follow left it on the button), unless it was taken
    // elsewhere meanwhile. Asked of the row, not the form: happy-dom's form fails `contains`.
    if (focusDropped() || rowRef.current?.contains(document.activeElement)) fieldRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Escape" || reading || (text === "" && !message)) return;
    event.preventDefault();
    setText("");
    setRefused(false);
    setDismissed(status);
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <div ref={rowRef} className={FIELD_ROW}>
        {/* The plus and the field are one label: a press on the plus puts the caret in the field. */}
        <label className="flex min-w-0 flex-1 cursor-text items-center gap-3 max-md:gap-4">
          <span
            aria-hidden
            className={cn("flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-foreground-secondary", LIST_FACE)}
          >
            <PlusIcon size={18} />
          </span>
          <input
            ref={fieldRef}
            type="text"
            aria-label={S.followRow}
            placeholder={S.followPlaceholder}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setRefused(false);
            }}
            onKeyDown={onKeyDown}
            readOnly={reading}
            aria-invalid={message ? true : undefined}
            aria-describedby={message ? messageId : undefined}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            // 16 on a phone: iOS zooms the page into a field set smaller. 15 from 768, as the rows' names.
            className="h-10 min-w-0 flex-1 truncate bg-transparent text-title text-foreground placeholder:text-foreground-secondary read-only:text-foreground-secondary md:text-ui"
          />
        </label>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          aria-disabled={waiting || undefined}
          aria-busy={reading || undefined}
          className={cn("tap-44 shrink-0 aria-disabled:cursor-default aria-disabled:opacity-40", LIST_TRAIL)}
        >
          {F.button}
        </Button>
      </div>
      {message && (
        <p id={messageId} role="alert" className={cn(UNDER_ROW, "text-error")}>
          {message}
        </p>
      )}
      {/* On the page from the start, so the reading is announced when it begins. */}
      <p role="status" className={reading ? cn(UNDER_ROW, "text-foreground-secondary") : "sr-only"}>
        {reading ? readingHandle(status.handle) : ""}
      </p>
    </form>
  );
}

export function WatchlistPanel({
  state,
  rows,
  total,
  searching,
  libraryCount,
  onVideos,
  followStatus,
  onFollow,
  onPull,
  onRemove,
  onRetry,
}: WatchlistPanelProps): React.JSX.Element {
  const base = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const followRef = useRef<HTMLInputElement | null>(null);

  // One key per row on screen, unique even where the read repeats one (React needs each once).
  const keys = useMemo(() => rowKeys(rows), [rows]);

  // The row the focus was last in (a row's menu counts as its row: its layer is the row's in React).
  const focusedKey = useRef<string | null>(null);
  const before = useRef(keys);
  useEffect(() => {
    const was = before.current;
    before.current = keys;
    if (!focusDropped()) return;
    const key = focusedKey.current;
    if (key === null) return;
    const had = was.indexOf(key);
    if (had < 0 || keys.includes(key)) return;
    // Each row's control, a link (a creator with a profile) or a button (the menu): both are counted,
    // or a link would shift the count. A selector list returns them in document order.
    const controls = listRef.current
      ? Array.from(listRef.current.querySelectorAll<HTMLElement>(":scope > li[data-row] > a, :scope > li[data-row] > button"))
      : [];
    (controls[had] ?? controls[had - 1] ?? followRef.current)?.focus();
  }, [keys]);

  // The first creator followed: the empty state goes, its Follow row with it, and the rows come. The
  // focus goes to the Follow field (the same control, in its new place), not to the page. (After a
  // failed read, the container hands the focus on itself.)
  const empty = state === "ready" && total === 0;
  const wasEmpty = useRef(empty);
  useEffect(() => {
    const was = wasEmpty.current;
    wasEmpty.current = empty;
    if (was && !empty && focusDropped()) followRef.current?.focus();
  }, [empty]);

  if (state === "failed") {
    return (
      <div role="alert" className="flex flex-col items-center gap-4 px-6 py-16 text-center">
        <p id={`${base}-failed`} className="text-ui text-foreground-secondary">
          {S.failed}
        </p>
        <Chip aria-describedby={`${base}-failed`} onClick={onRetry}>
          {S.tryAgain}
        </Chip>
      </div>
    );
  }

  const follow = <FollowField status={followStatus} onFollow={onFollow} fieldRef={followRef} />;

  if (total === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="px-6 text-title font-[640] tracking-[-0.018em] text-foreground">{S.empty}</p>
        {/* The first follow happens here, in the Follow row (a card of its own on a desk). */}
        <div className={cn(CARD, "w-full text-left md:max-w-md")}>{follow}</div>
        {libraryCount !== null && libraryCount > 0 && (
          <button
            type="button"
            onClick={onVideos}
            className="tap-44 rounded-full px-2 text-ui text-foreground-secondary transition-colors duration-150 hover:text-foreground"
          >
            {libraryHolds(libraryCount)}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 pt-2">
      {rows.length === 0 && searching && (
        <div role="status" className="px-6 pb-2 pt-10 text-center">
          <p className="text-ui text-foreground-secondary">{S.noMatch}</p>
        </div>
      )}
      <div className={CARD}>
        <ul ref={listRef} aria-label={DISCOVER_STRINGS.tabs.watchlist} className={cn("divide-y divide-border", LIST_NO_LINES)}>
          {rows.map((source, i) => {
            const key = keys[i]!;
            return (
              <li key={key} data-row="" onFocus={() => (focusedKey.current = key)}>
                <WatchlistRow source={source} onPull={() => onPull(source)} onRemove={() => onRemove(source)} />
              </li>
            );
          })}
          <li onFocus={() => (focusedKey.current = null)}>{follow}</li>
        </ul>
      </div>
    </div>
  );
}
