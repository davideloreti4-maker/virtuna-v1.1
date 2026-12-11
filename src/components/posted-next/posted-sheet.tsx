"use client";

import * as React from "react";
import { useRef, useSyncExternalStore } from "react";

import { useReturnFocus } from "@/components/thread-next/use-return-focus";
import { Button } from "@/components/ui/button";
import {
  DESKTOP_DIALOG_FIELD,
  DesktopDialog,
  DesktopDialogActions,
  DesktopDialogBody,
  DesktopDialogTitle,
  desktopDialogButton,
} from "@/components/shell/desktop-dialog";
import { PhoneSheetBar, SHEET_LEAD } from "@/components/shell/phone-sheet";
import { Sheet, SheetContent, SheetDescription } from "@/components/ui/sheet";
import type { PostedPiece } from "@/hooks/queries/use-posted";
import { POSTED_STRINGS } from "@/lib/posted/posted-words";
import { cn } from "@/lib/utils";

import { PostedFieldError, PostedLinkInput, usePostedField, usePostedSend, type Send } from "./posted-form";

/**
 * "Posted it?" in a sheet (spec 2026-11-24-after-posting §3.1; drawing frame 2), opened from a Library row's menu
 * (as Claude opens Rename from its "…" menu): one field, "TikTok link", and "Add link". On a phone the Claude app's
 * sheet (`Sheet` + `PhoneSheetBar`), from 768 Claude desktop's small dialog (`DesktopDialog`: the title, what to
 * paste, the field, Cancel and Add link at the right, no ✕). The result page adds a link in its own card instead
 * (`posted-ask.tsx`, owner 2026-12-11: no popup where Claude has none).
 *
 * - The field takes the focus on open. What the field checks, sends and says is `posted-form.tsx`'s.
 * - While the request runs Escape, the scrim, the handle and the desk's Cancel do not close it (an answer must
 *   have a sheet to land in).
 * - Added: it closes, and the focus returns to what opened it; if that has left, to `returnFocus`. The piece then
 *   says "Reading the post".
 */
export interface PostedSheetProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  piece: PostedPiece;
  /** Where the focus goes on close when what opened the sheet has left the page. */
  returnFocus?: () => HTMLElement | null;
}

/**
 * The width is read from the store `matchMedia` keeps, so a sheet that mounts open on a desk is the
 * dialog from its first commit (the shared `useMediaQuery` answers false until after mount). False on
 * the server.
 */
const WIDE = "(min-width: 768px)";
function subscribeWide(onChange: () => void) {
  const list = window.matchMedia(WIDE);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}
const wideNow = () => window.matchMedia(WIDE).matches;
const wideOnServer = () => false;

interface FormProps {
  fieldRef: React.RefObject<HTMLInputElement | null>;
  busy: boolean;
  onSend: Send;
}

/** The phone's form: the field, then Add link full width. Mounted with the open sheet, so each opening starts empty. */
function SheetForm({ fieldRef, busy, onSend }: FormProps) {
  const field = usePostedField({ busy, onSend, fieldRef });
  return (
    <form {...field.form} className="mt-4">
      <PostedLinkInput
        field={field}
        inputRef={fieldRef}
        // 16 on the phone: iOS zooms the page into a field set smaller. 15 from 768.
        className="h-12 w-full rounded-full bg-surface-sunken px-4 text-title text-foreground placeholder:text-foreground-muted md:h-11 md:text-ui"
      />
      <PostedFieldError field={field} />
      <Button {...field.submit} variant="primary" size="lg" className="mt-3 w-full aria-disabled:opacity-40">
        {POSTED_STRINGS.submit}
      </Button>
    </form>
  );
}

/** The desk's form, as Claude's Rename dialog: the field, then Cancel and Add link at the right. */
function DialogForm({ fieldRef, busy, onSend, onCancel }: FormProps & { onCancel(): void }) {
  const field = usePostedField({ busy, onSend, fieldRef });
  return (
    <form {...field.form} className="mt-4">
      <PostedLinkInput field={field} inputRef={fieldRef} className={DESKTOP_DIALOG_FIELD} />
      <PostedFieldError field={field} />
      <DesktopDialogActions data-posted-actions="">
        <button
          type="button"
          aria-disabled={busy || undefined}
          onClick={onCancel}
          className={cn(desktopDialogButton("secondary"), "aria-disabled:opacity-40")}
        >
          {POSTED_STRINGS.cancel}
        </button>
        <button {...field.submit} className={cn(desktopDialogButton("primary"), "aria-disabled:opacity-40")}>
          {POSTED_STRINGS.submit}
        </button>
      </DesktopDialogActions>
    </form>
  );
}

export function PostedSheet({ open, onOpenChange, piece, returnFocus }: PostedSheetProps): React.JSX.Element {
  const wide = useSyncExternalStore(subscribeWide, wideNow, wideOnServer);
  const { busy, isSending, send } = usePostedSend(piece, () => onOpenChange(false));
  const fieldRef = useRef<HTMLInputElement>(null);
  // Opened from a plain button, not a Radix trigger: the focus is handed back by hand.
  const { sheetFocus } = useReturnFocus(returnFocus);

  const change = (next: boolean) => {
    if (!next && isSending()) return;
    onOpenChange(next);
  };
  const focus = {
    onOpenAutoFocus: (event: Event) => {
      sheetFocus.onOpenAutoFocus();
      event.preventDefault();
      fieldRef.current?.focus();
    },
    onCloseAutoFocus: sheetFocus.onCloseAutoFocus,
  };

  if (wide) {
    return (
      <DesktopDialog open={open} onOpenChange={change} data-posted-sheet="dialog" {...focus}>
        <DesktopDialogTitle>{POSTED_STRINGS.sheetTitle}</DesktopDialogTitle>
        <DesktopDialogBody>{POSTED_STRINGS.sheetText}</DesktopDialogBody>
        <DialogForm fieldRef={fieldRef} busy={busy} onSend={send} onCancel={() => change(false)} />
      </DesktopDialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={change}>
      <SheetContent
        side="bottom"
        data-posted-sheet="sheet"
        showCloseButton={false}
        {...focus}
        onHandleDismiss={() => change(false)}
        // The Claude app's sheet (owner 2026-12-10): the title in its bar, what to paste under it, the form.
        bar={<PhoneSheetBar title={POSTED_STRINGS.sheetTitle} />}
      >
        <SheetDescription className={SHEET_LEAD}>{POSTED_STRINGS.sheetText}</SheetDescription>
        <SheetForm fieldRef={fieldRef} busy={busy} onSend={send} />
      </SheetContent>
    </Sheet>
  );
}
