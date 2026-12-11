"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { useReturnFocus } from "@/components/thread-next/use-return-focus";
import { DesktopDialog, DesktopDialogTitle } from "@/components/shell/desktop-dialog";
import { DesktopPanel } from "@/components/shell/desktop-panel";
import { PhoneSheetBar } from "@/components/shell/phone-sheet";
import { Sheet, SheetContent } from "@/components/ui/sheet";

import { useWide } from "./use-wide";

/**
 * The shell of Discover's one-field sheets (Remix on a video's page; Follow and a pulled video use it
 * too, and Settings' plans and delete): on a phone the `Sheet` part as the Claude app's sheet (owner
 * 2026-12-10: its grabber, its ✕ and the title in its bar, `PhoneSheetBar`); from 768 a centred Radix
 * dialog. Presentational: what it holds is the caller's.
 *
 * - The width is read from the store `matchMedia` keeps, so a sheet that mounts open on a desk is the
 *   dialog from its first commit (the shared `useMediaQuery` answers false until after mount).
 * - The focus goes to the first control on open (on a phone the content's, not the bar's ✕), or to
 *   `initialFocus`; on close it returns to what opened it (a plain button, not a Radix trigger), and when
 *   that has left the page, to `returnFocus`.
 * - `busy`: Escape, the scrim, the handle and the ✕ do not close it (an answer must have a sheet to land in).
 * - From 768 a hidden Close for a screen reader on a touch screen (no Escape key there; the scrim is not a
 *   control), shown when the keyboard reaches it. A phone's sheet has its ✕.
 * - `desk` (popup polish, owner 2026-12-11: Claude's look on desktop, popups only where Claude has one): what the
 *   sheet is from 768. "dialog" (the default) is the centred dialog above, as Remix and a pulled video still are
 *   (Remix is being reworked: left as it was). "panel" is Claude desktop's large dialog (`DesktopPanel`: the title
 *   and a ✕ in its bar), for a picker like Upgrade's (the plans). "small" is Claude desktop's small dialog
 *   (`DesktopDialog`: the title, the body, buttons at the right, no ✕), for a confirm (delete); the caller lays
 *   its own buttons out from 768.
 */
export interface SheetShellProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  busy?: boolean;
  /** Where the focus goes on close when what opened the sheet has left the page. */
  returnFocus?: () => HTMLElement | null;
  /** What takes the focus on open; else the first control. */
  initialFocus?: () => HTMLElement | null;
  /** What it is from 768: the centred dialog (default), Claude's large dialog, or Claude's small dialog. */
  desk?: "dialog" | "panel" | "small";
  children: React.ReactNode;
}


// Three lines at most (a phone's bar: two): a pulled video's title is its caption, which can run to a paragraph
// and would push the video and its actions out of the sheet. Cut on screen only; the dialog is still named by
// all of it.
const TITLE = "line-clamp-3 break-words text-subhead font-[640] tracking-[-0.018em] text-foreground";

/** What can take the focus, for the phone's first control. */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** "Close", out of sight until the keyboard reaches it. */
const CLOSE =
  "sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:right-4 focus-visible:top-4 focus-visible:z-[1] focus-visible:rounded-full focus-visible:bg-surface-sunken focus-visible:px-3 focus-visible:py-1.5 focus-visible:text-meta focus-visible:font-[560] focus-visible:text-foreground";

export function SheetShell({ open, onOpenChange, title, busy = false, returnFocus, initialFocus, desk = "dialog", children }: SheetShellProps): React.JSX.Element {
  const wide = useWide();
  const { sheetFocus } = useReturnFocus(returnFocus);

  const change = (next: boolean) => {
    if (!next && busy) return;
    onOpenChange(next);
  };
  const focus = {
    onOpenAutoFocus: (event: Event) => {
      sheetFocus.onOpenAutoFocus();
      // A phone's sheet starts with its bar's ✕: the first control is the content's.
      const content = wide ? null : (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>(`[data-slot="sheet-body"] ${FOCUSABLE}`);
      const target = initialFocus?.() ?? content;
      if (!target) return;
      event.preventDefault();
      target.focus();
    },
    onCloseAutoFocus: sheetFocus.onCloseAutoFocus,
  };

  if (wide && desk === "panel") {
    return (
      <DesktopPanel
        open={open}
        onOpenChange={change}
        title={title}
        closeDisabled={busy}
        data-sheet-shell="dialog"
        scrimProps={{ "data-sheet-shell": "scrim" }}
        aria-describedby={undefined}
        {...focus}
      >
        {children}
      </DesktopPanel>
    );
  }

  if (wide && desk === "small") {
    return (
      <DesktopDialog open={open} onOpenChange={change} describedBy={false} data-sheet-shell="dialog" {...focus}>
        <DesktopDialogTitle className="break-words">{title}</DesktopDialogTitle>
        {children}
      </DesktopDialog>
    );
  }

  if (wide) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={change}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            data-sheet-shell="scrim"
            className="fixed inset-0 z-[var(--z-modal-backdrop)] bg-scrim motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0"
          />
          <DialogPrimitive.Content
            data-sheet-shell="dialog"
            aria-describedby={undefined}
            {...focus}
            className="fixed left-1/2 top-1/2 z-[var(--z-modal)] max-h-[calc(100dvh-48px)] w-[440px] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-4xl bg-float p-6 text-foreground shadow-[var(--shadow-float)] motion-safe:duration-200 motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=closed]:zoom-out-95 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95"
          >
            <DialogPrimitive.Title className={TITLE}>{title}</DialogPrimitive.Title>
            {children}
            <DialogPrimitive.Close className={CLOSE}>Close</DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  return (
    <Sheet open={open} onOpenChange={change}>
      <SheetContent
        side="bottom"
        data-sheet-shell="sheet"
        aria-describedby={undefined}
        showCloseButton={false}
        {...focus}
        onHandleDismiss={() => change(false)}
        bar={<PhoneSheetBar title={title} />}
        // The content starts 26 under the bar, whatever its first part's own top margin.
        bodyClassName="[&>:first-child]:mt-0"
      >
        {children}
      </SheetContent>
    </Sheet>
  );
}
