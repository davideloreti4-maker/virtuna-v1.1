"use client";

import * as React from "react";
import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { ArrowSquareOut, DownloadSimple, UserMinus } from "@phosphor-icons/react";

import { MENU_ITEM, MENU_ITEM_DESTRUCTIVE, MenuRow, RowMenuLayer } from "@/components/library-next/row-menu-layer";
import { LIST_FACE, LIST_LINE, LIST_NAME, LIST_ROW, LIST_TRAIL } from "@/components/shell/phone-list";
import { useCoverSource } from "@/lib/covers/use-cover-source";
import type { WatchlistSource } from "@/lib/discover/watchlist-reads";
import { creatorHref, creatorPageHandle } from "@/lib/discover-next/discover-view";
import { DISCOVER_STRINGS } from "@/lib/discover-next/discover-words";
import { initialOf, profileHref, pullInput, removalOf, rowCovers, rowLine } from "@/lib/discover-next/watchlist";
import { cn } from "@/lib/utils";

import { RemoveStep } from "./remove-step";

/**
 * One followed creator on the Watchlist chip (spec 3.5; drawing frame 5): the picture (or the initial
 * on a sunken disc), "@handle", the line ("162M followers · 12 proven", or "Couldn't be read"), and at
 * the right up to three covers Attila stores. Presentational: the container sends.
 *
 *   the row (one button)                          its menu (named "@handle")       the question
 *   (J) @jay.makes                  [▯][▯][▯]       Pull their best videos · 5 …     Remove @jay.makes?
 *       162M followers · 12 proven                  Open on TikTok                   Cancel
 *                                                   Remove                           [ Remove ]
 *
 * - A row with a profile is a link to the creator's page (`/competitors/<handle>`), the same face,
 *   named by "@handle" and described by its line; it opens no menu: Pull, Open on TikTok and Remove
 *   are on that page. A row without one (a creator on Instagram or YouTube followed from the Explore
 *   grid), or with one that names no page (`creatorPageHandle`), opens the menu, as below.
 * - The whole row is the button that opens the menu (`RowMenuLayer`'s own trigger, in place of the
 *   three dots): on a phone a small bottom sheet, from 768 a menu standing on the row. A tap focuses
 *   it; every close hands the focus back to it.
 * - Pull and Open on TikTok only for a handle Attila can read; Remove only for a row resting on records
 *   the read could name. A row with nothing to offer is not a button.
 * - Remove clears the creator for good, so it is asked once more (`RemoveStep`), with the focus on
 *   Cancel, and the confirming Remove ignores every press for 500 ms after the question appears (as
 *   You's Disconnect, `account-menu.tsx`): the second press of a double tap lands there, wherever the
 *   rows fall. The button looks the same meanwhile (no `disabled`: the focus must not move).
 * - A closing layer does nothing: it stays on screen and pressable through its exit.
 * - A confirmed Remove puts the focus on the row before `onRemove`: the row leaves at once, and the
 *   list hands the focus on from there.
 */
export interface WatchlistRowProps {
  source: WatchlistSource;
  /** "Pull their best videos": the container arms the pull and opens its page. */
  onPull(): void;
  /** Remove, confirmed. */
  onRemove(): void;
}

type Step = "menu" | "remove";

const S = DISCOVER_STRINGS.watchlist;

/** The row, as a link, a button or a plain line: the picture, the words, the covers. */
/** On a phone, Claude's list row (`shell/phone-list`): 71, the picture beside the name. */
const ROW_BASE = cn("flex min-h-[64px] min-w-0 items-center gap-3 rounded-xl py-2.5 text-left", LIST_ROW);
const ROW = `${ROW_BASE} w-full`;
/** A row that opens something: tinted on a desk's hover and while its menu is open (Audience's group rows'
 *  tint), 8 of room either side; the words stay where they were. */
export const PRESSABLE_ROW = `${ROW_BASE} -mx-2 w-[calc(100%+16px)] px-2 transition-colors duration-150 aria-expanded:bg-hover [@media(hover:hover)]:hover:bg-hover`;

/** A picture that does not load, or none: the initial on a sunken disc. */
function Picture({ src, handle }: { src: string | null; handle: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const shown = src && failed !== src ? src : null;
  return (
    <span
      data-part="picture"
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-sunken text-ui font-[640] text-foreground-secondary",
        LIST_FACE,
      )}
    >
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element -- a stored picture address (it can expire); next/image has nothing to optimise
        <img src={shown} alt="" loading="lazy" decoding="async" onError={() => setFailed(shown)} className="size-full object-cover" />
      ) : (
        initialOf(handle)
      )}
    </span>
  );
}

/** One cover, 36 by 48: its small copy, then the original, then the neutral tile. */
function CoverTile({ src, className }: { src: string; className?: string }) {
  const { src: shown, onError, readEarlyError } = useCoverSource(src, { thumb: true });
  return (
    <span className={cn("relative h-12 w-9 overflow-hidden rounded-md bg-surface-sunken", className)}>
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element -- a stored cover address (it can expire); next/image has nothing to optimise
        <img
          src={shown}
          alt=""
          loading="lazy"
          decoding="async"
          onError={onError}
          ref={readEarlyError}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <span data-part="tile" className="absolute inset-0 bg-surface-sunken" />
      )}
    </span>
  );
}

/** Up to three covers; one that does not load is the neutral tile. */
function Covers({ covers }: { covers: string[] }) {
  if (covers.length === 0) return null;
  return (
    <span data-part="covers" aria-hidden="true" className={cn("flex shrink-0 gap-1", LIST_TRAIL)}>
      {covers.map((src, i) => (
        // The line keeps to one row on a phone (Claude's list, 15 on 20): the third cover waits for 414,
        // the phone the list was measured on ("162M followers · 12 outliers" fits beside two at 390).
        <CoverTile key={src} src={src} className={i === 2 ? "max-[413px]:hidden" : undefined} />
      ))}
    </span>
  );
}

export function WatchlistRow({ source, onPull, onRemove }: WatchlistRowProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("menu");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const lineId = useId();
  // Open as of the last tap, not the last render: two taps can land before a render.
  const live = useRef(false);
  // When the question appeared (`performance.now()`): the confirming Remove waits from there.
  const askedAt = useRef(0);

  const handle = source.handle.trim().replace(/^@+/, "") || source.name;
  const name = `@${handle}`;
  const line = rowLine(source);
  const pull = pullInput(source.handle) !== null;
  const profile = profileHref(source.handle);
  const removable = removalOf(source) !== null;
  // The creator's page, by the handle as the page reads its address: a profile handle with nothing left
  // ("@", blanks), or `compare` (the old comparison's address), names no page, and the row keeps its menu.
  const page = creatorPageHandle(source.profileHandle);

  const face = (
    <>
      <Picture src={source.avatarUrl} handle={handle} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-ui font-[600] tracking-[-0.012em] text-foreground", LIST_NAME)}>{name}</span>
        {line && (
          // Wraps to a second line beside the covers rather than cut a count ("162.3M followers · 2 proven"),
          // and only between its parts: "2 proven" never splits, and the "·" stays at the end of the first line.
          <span id={lineId} className={cn("mt-px block break-words text-meta text-foreground-secondary", LIST_LINE)}>
            {line.split(" · ").map((part, i, parts) =>
              i < parts.length - 1 ? (
                <React.Fragment key={i}>
                  <span className="whitespace-nowrap">{part} ·</span>{" "}
                </React.Fragment>
              ) : (
                <span key={i} className="whitespace-nowrap">
                  {part}
                </span>
              ),
            )}
          </span>
        )}
      </span>
      <Covers covers={rowCovers(source)} />
    </>
  );

  // A creator with a profile has a page: the row opens it, and the menu's actions are there.
  if (page) {
    return (
      <Link
        href={creatorHref(page)}
        prefetch={false}
        aria-label={name}
        aria-describedby={line ? lineId : undefined}
        className={PRESSABLE_ROW}
      >
        {face}
      </Link>
    );
  }

  if (!pull && !removable) return <div className={ROW}>{face}</div>;

  const onOpenChange = (next: boolean) => {
    live.current = next;
    if (next) setStep("menu");
    setOpen(next);
  };
  const close = () => {
    live.current = false;
    setOpen(false);
  };
  const pullNow = () => {
    if (!live.current) return;
    close();
    onPull();
  };
  const askRemove = () => {
    if (!live.current) return;
    flushSync(() => setStep("remove"));
    askedAt.current = performance.now();
    cancelRef.current?.focus();
  };
  const confirmRemove = () => {
    if (!live.current) return;
    live.current = false;
    // The focus on the row first: it leaves at once, and the list hands the focus on from there. Left
    // in the closing layer, it would fall to the page.
    flushSync(() => setOpen(false));
    triggerRef.current?.focus();
    onRemove();
  };

  const rows =
    step === "remove" ? (
      <RemoveStep handle={handle} askedAt={askedAt} cancelRef={cancelRef} onCancel={close} onConfirm={confirmRemove} />
    ) : (
      <>
        {pull && (
          <MenuRow>
            <button ref={firstRef} type="button" onClick={pullNow} className={MENU_ITEM}>
              <DownloadSimple size={18} aria-hidden className="shrink-0 text-foreground-secondary" />
              {S.pull}
            </button>
          </MenuRow>
        )}
        {profile && (
          <MenuRow>
            <a
              href={profile}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${S.openOnTikTok}${DISCOVER_STRINGS.video.newTab}`}
              onClick={close}
              className={MENU_ITEM}
            >
              <ArrowSquareOut size={18} aria-hidden className="shrink-0 text-foreground-secondary" />
              {S.openOnTikTok}
            </a>
          </MenuRow>
        )}
        {removable && (
          <MenuRow>
            <button ref={pull ? undefined : firstRef} type="button" onClick={askRemove} className={cn(MENU_ITEM, MENU_ITEM_DESTRUCTIVE)}>
              <UserMinus size={18} aria-hidden className="shrink-0 text-foreground-secondary" />
              {S.remove}
            </button>
          </MenuRow>
        )}
      </>
    );

  return (
    <RowMenuLayer
      name={name}
      heading={name}
      open={open}
      onOpenChange={onOpenChange}
      onClose={close}
      firstRef={firstRef}
      triggerRef={triggerRef}
      divided={step === "menu"}
      waitsForRow={false}
      renderTrigger={(ref) => (
        <button ref={ref} type="button" aria-label={name} aria-describedby={line ? lineId : undefined} className={PRESSABLE_ROW}>
          {face}
        </button>
      )}
    >
      {rows}
    </RowMenuLayer>
  );
}
