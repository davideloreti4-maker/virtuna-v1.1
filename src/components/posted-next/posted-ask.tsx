"use client";

import * as React from "react";
import { useLayoutEffect, useRef } from "react";

import { DESKTOP_DIALOG_FIELD, desktopDialogButton } from "@/components/shell/desktop-dialog";
import { ChevronIcon } from "@/components/thread-next/field-icons";
import { Card } from "@/components/ui/card";
import { POSTED_STRINGS } from "@/lib/posted/posted-words";
import { cn } from "@/lib/utils";

import { PostedFieldError, PostedLinkInput, usePostedField, type Send } from "./posted-form";

/**
 * The quiet row under a result's first block (spec 2026-11-24-after-posting §3.1; drawing frame 2):
 * "Posted it?" over "Add the link and see what it did.", and a chevron. The whole row is one button,
 * 64 tall. Shown only for a piece with a number and no posted link (the container decides).
 *
 * Pressed, the same card holds the link field (owner 2026-12-11: no popup where Claude has none; Claude opens a
 * field in place): "Posted it?" stays at the top with Cancel at its right, under it the field and Add link, the
 * error line under them. Escape in it, or Cancel, gives the row back (the container puts the focus on it). What the
 * field checks and says is `posted-form.tsx`'s; the request is the container's (`adding.onSend`), so this stays
 * presentational.
 */
export interface PostedAskProps {
  onOpen(): void;
  buttonRef?: React.Ref<HTMLButtonElement>;
  /** The row was pressed: the field it holds now, how it sends and how it goes back. */
  adding?: { busy: boolean; onSend: Send; onCancel(): void } | null;
}

/**
 * The field: Claude's (the desk dialog's: filled, no line, radius 8, 36 tall, 14), on a phone 44 tall, radius 10
 * and 16 (iOS zooms the page into a field set smaller).
 */
const FIELD = cn(DESKTOP_DIALOG_FIELD, "min-w-0 flex-1 max-md:h-11 max-md:rounded-xl max-md:px-3.5 max-md:text-title");

/** Add link: Claude's primary button (the neutral action fill), 36 tall beside the field; on a phone 44, radius 10, 15. */
const ADD = cn(
  desktopDialogButton("primary"),
  "h-9 shrink-0 aria-disabled:opacity-40 max-md:h-11 max-md:rounded-xl max-md:px-4 max-md:text-ui",
);

/** Cancel: quiet words where the chevron stood. Its hit area is 44 on a touch screen (`tap-44`). */
const CANCEL =
  "tap-44 -mr-0.5 text-meta font-[560] text-foreground-secondary transition-colors duration-150 hover:text-foreground aria-disabled:opacity-40";

function AskField({ busy, onSend, onCancel }: NonNullable<PostedAskProps["adding"]>) {
  const fieldRef = useRef<HTMLInputElement>(null);
  const field = usePostedField({ busy, onSend, fieldRef });
  // In the commit of the press, so a phone's keyboard opens with it.
  useLayoutEffect(() => {
    fieldRef.current?.focus();
  }, []);
  const cancel = () => {
    if (!busy) onCancel();
  };
  return (
    <form
      {...field.form}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // The field's Escape, not the page's; while the request runs it waits, as Cancel does.
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }}
    >
      <div className="flex min-h-6 items-center justify-between gap-3">
        <p className="text-ui font-[640] text-foreground">{POSTED_STRINGS.askTitle}</p>
        <button type="button" aria-disabled={busy || undefined} onClick={cancel} className={CANCEL}>
          {POSTED_STRINGS.cancel}
        </button>
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <PostedLinkInput field={field} inputRef={fieldRef} className={FIELD} />
        <button {...field.submit} className={ADD}>
          {POSTED_STRINGS.submit}
        </button>
      </div>
      <PostedFieldError field={field} />
    </form>
  );
}

export function PostedAsk({ onOpen, buttonRef, adding }: PostedAskProps): React.JSX.Element {
  if (adding) {
    return (
      <Card data-posted-ask="adding" className="px-[18px] pb-4 pt-3">
        <AskField {...adding} />
      </Card>
    );
  }
  return (
    <Card data-posted-ask="" className="p-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          // Safari does not focus a button on a tap: focused here, as every other browser leaves it, until
          // the field takes the focus over in the same commit.
          e.currentTarget.focus();
          onOpen();
        }}
        className="flex min-h-16 w-full items-center gap-3 rounded-3xl max-md:rounded-[var(--radius-phone-card)] px-[18px] py-3 text-left transition-colors duration-150 hover:bg-hover"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-ui font-[640] text-foreground">{POSTED_STRINGS.askTitle}</span>
          {/* The leading space keeps the button's name "Posted it? Add the link…", not "Posted it?Add…". */}
          <span className="block text-meta text-foreground-secondary"> {POSTED_STRINGS.askText}</span>
        </span>
        <ChevronIcon size={18} aria-hidden className="shrink-0 text-foreground-muted" />
      </button>
    </Card>
  );
}
