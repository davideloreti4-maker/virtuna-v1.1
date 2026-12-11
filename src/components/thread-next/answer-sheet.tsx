"use client";

import { useId, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Dialog as DialogPrimitive } from "radix-ui";

import { PhoneSheetBar } from "@/components/shell/phone-sheet";
import { IconButton } from "@/components/ui/icon-button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { reportSheetOpen } from "@/lib/thread-next/open-sheets";
import type { PanelStore } from "@/lib/thread-next/side-panel";
import { cn } from "@/lib/utils";

import { PROSE, keepHyphens } from "./answer-card";
import { CloseIcon } from "./field-icons";
import { useSidePanel } from "./side-panel";
import { NO_RING } from "./use-focus-hold";

/**
 * The details sheet's shell (thread answers step 2, spec §3 "Where"; drawing P6, `.sheet`, `.grab`,
 * `.ax-sh`): on the phone the Claude app's sheet (the `Sheet` part with `PhoneSheetBar`, as More), a centred dialog 560 wide from
 * 768 up, the same content. Its name and heading are the text it is about, large (the drawing's 19 / 26 at 620, built 18 / 26 as the remix hook).
 * Escape, the scrim and the grab handle close it. On open, focus goes to the heading, not to the first
 * control (for a hook not simulated that is the paid "Simulate": a held Enter on the row would repeat
 * onto it); Tab from there reaches the first control. It is opened from a row, not from a Radix
 * trigger, so it hands focus back itself: to `returnFocus` (the row's button), without scrolling the
 * thread.
 *
 * In a thread on a desk wide enough, the docked side panel instead (owner 2026-12-10: "i want the side
 * panel for desktop too"; spec PR P; `side-panel.tsx`): the same heading and content in the panel beside
 * the thread, its quiet actions (`headingAside`) and Close in the panel's top row. Not modal: the thread
 * scrolls and the field takes a message while it is open. Escape closes it while the focus is in it; a
 * second detail takes its place; it does not make the thread's fold wait (`lib/thread-next/side-panel.ts`,
 * "the fold"). A sheet opened from inside it (`nested`, the Built-on preview) is the dialog, above it;
 * a sheet outside a thread (the audience pages, Home's carousel) is the dialog as before.
 */

/**
 * The heading takes focus when the sheet opens (so the first control, sometimes a paid one, does not),
 * and is not a control: it shows no focus ring (`NO_RING`; seen as a box round the title for a keyboard
 * user, 2026-11-23).
 */
const HEADING = "text-pretty text-subhead font-[620] leading-[26px] tracking-[-0.018em] text-foreground";

/** How long after it opens the sheet takes no click (the double-tap's second tap). */
export const SETTLE_MS = 320;

/**
 * The clock that window is read from. Time is an outside thing: a test that is not about the window
 * replaces `now` (so a click right after opening counts), and the one that is drives it by hand.
 */
export const settleClock = { now: (): number => performance.now() };

/**
 * A sheet opened from inside another one (the detail sheet's "Built on" preview on a phone, final review
 * V1): its scrim above the sheet under it (which it dims, so the two read as two layers, not one sheet
 * continuing) and its content above its scrim. Every other sheet keeps --z-modal-backdrop / --z-modal.
 */
const NESTED_SCRIM = "z-[calc(var(--z-modal)+1)]";
const NESTED_LAYER = "z-[calc(var(--z-modal)+2)]";

/**
 * "Close", for a screen reader on a touch screen: the grab handle is hidden from it, the scrim is not
 * a control, and there is no Escape key. Out of sight until the keyboard reaches it; then a small
 * pill at the sheet's top corner. The desk's dialog; a phone's sheet has its ✕.
 */
const CLOSE =
  "sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:right-4 focus-visible:top-4 focus-visible:z-[1] focus-visible:rounded-lg focus-visible:bg-surface-sunken focus-visible:px-3 focus-visible:py-1.5 focus-visible:text-meta focus-visible:font-[560] focus-visible:text-foreground";

/**
 * The width is read from the store `matchMedia` keeps, so the first client render already knows it:
 * a sheet that mounts open on a desk is the dialog from its first commit, never the bottom sheet first
 * (the shared `useMediaQuery` answers false until after mount). False on the server.
 */
const WIDE = "(min-width: 768px)";

function subscribeWide(onChange: () => void) {
  const list = window.matchMedia(WIDE);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}
const wideNow = () => window.matchMedia(WIDE).matches;
const wideOnServer = () => false;

/**
 * Whether the page is a desk (768 and up), from the store the sheet itself reads: the sheet's answer to
 * "dialog or bottom sheet". False on the server.
 */
function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, wideNow, wideOnServer);
}

export function AnswerSheet({
  open,
  onOpenChange,
  title,
  returnFocus = null,
  headingAside,
  nested = false,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  returnFocus?: HTMLElement | null;
  /** Opened from inside another sheet: it stands a layer above that one (`NESTED_SCRIM`, `NESTED_LAYER`). */
  nested?: boolean;
  /** Quiet actions beside the heading (the detail sheet's Copy and Save, spec 2026-12-07 §2.2), after it
   *  in the tab order. None: the heading as before. */
  headingAside?: React.ReactNode;
  children: React.ReactNode;
}) {
  const wide = useWide();
  const panel = useSidePanel();
  // Docked (owner 2026-12-10, side panel on desktop): in a thread, on a desk whose main area fits the
  // panel, and not opened from inside the panel. Until the panel has measured the main area a sheet in
  // a thread waits (draws nothing), so a sheet that mounts open is never the dialog for a commit first.
  const inPanel = wide && !nested && panel !== null && panel.enabled;
  const docked = inPanel && panel.fits === true && panel.body !== null;
  const measuring = inPanel && (panel.fits === null || panel.body === null);
  // While open, the page knows (`open-sheets.ts`): the thread's fold waits, so the turn this sheet
  // was opened from is not replaced under it. In a layout effect, so it is told in the commit that
  // opens or closes the sheet, before any effect of the composer reads it. Not when docked: the panel
  // can stay open for minutes, so it never holds the fold; it is taken up by the turn's persisted copy
  // instead (`DockedSheet`, `useAdoptDetail`).
  const reports = open && !docked && !measuring;
  useLayoutEffect(() => (reports ? reportSheetOpen() : undefined), [reports]);
  // Set as the sheet unmounts: its cleanup runs before the docked part's (a parent's before its child's),
  // so the panel learns the sheet LEFT while open (its turn replaced: the fold), not that it was closed.
  // Cleared again on mount: React's strict mode (dev) unmounts and remounts every new part once, and a
  // flag left set would take every later close for a leave (found in the browser: the focus fell to the
  // page on Close).
  const leaving = useRef(false);
  useLayoutEffect(() => {
    leaving.current = false;
    return () => {
      leaving.current = true;
    };
  }, []);
  const heading = useRef<HTMLHeadingElement>(null);
  const openedAt = useRef(Number.NEGATIVE_INFINITY);
  const onOpenAutoFocus = (event: Event) => {
    event.preventDefault();
    openedAt.current = settleClock.now();
    heading.current?.focus();
  };
  // The second tap of a double-tap on a row lands where the sheet has just appeared, sometimes on a
  // paid button. A click in the sheet's first moment is not a choice: it is dropped.
  const dropEarlyClick = (event: React.MouseEvent) => {
    if (settleClock.now() - openedAt.current >= SETTLE_MS) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const onCloseAutoFocus = (event: Event) => {
    event.preventDefault();
    returnFocus?.focus({ preventScroll: true });
  };

  const aside = headingAside ? (
    <div data-sheet="heading-aside" className="-mr-1.5 flex shrink-0 items-center gap-0.5">
      {headingAside}
    </div>
  ) : null;
  /** The heading alone, or the heading with its quiet actions at its right. */
  const headingRow = (node: React.ReactNode) =>
    aside ? (
      <div className="flex items-start gap-2">
        {node}
        {aside}
      </div>
    ) : (
      node
    );

  if (measuring) return null;

  if (docked) {
    return (
      <DockedSheet
        body={panel.body!}
        store={panel.store}
        isLeaving={() => leaving.current}
        open={open}
        onOpenChange={onOpenChange}
        title={title}
        returnFocus={returnFocus}
        headingAside={headingAside}
      >
        {children}
      </DockedSheet>
    );
  }

  if (wide) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay
            data-sheet="scrim"
            className={cn(
              "fixed inset-0 z-[var(--z-modal-backdrop)] bg-scrim motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0",
              nested && NESTED_SCRIM,
            )}
          />
          <DialogPrimitive.Content
            data-sheet="dialog"
            aria-describedby={undefined}
            onOpenAutoFocus={onOpenAutoFocus}
            onCloseAutoFocus={onCloseAutoFocus}
            onClickCapture={dropEarlyClick}
            className={cn(
              "fixed left-1/2 top-1/2 z-[var(--z-modal)] max-h-[calc(100dvh-48px)] w-[560px] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-4xl bg-float p-6 text-foreground shadow-[var(--shadow-float)] motion-safe:duration-200 motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=closed]:zoom-out-95 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95",
              nested && NESTED_LAYER,
            )}
          >
            {headingRow(
              <DialogPrimitive.Title ref={heading} tabIndex={-1} style={NO_RING} className={cn(HEADING, PROSE, "px-0.5", aside && "min-w-0 flex-1")}>
                {keepHyphens(title)}
              </DialogPrimitive.Title>,
            )}
            {children}
            <DialogPrimitive.Close className={CLOSE}>Close</DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        data-sheet="sheet"
        showCloseButton={false}
        aria-describedby={undefined}
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
        onClickCapture={dropEarlyClick}
        onHandleDismiss={() => onOpenChange(false)}
        overlayClassName={nested ? NESTED_SCRIM : undefined}
        className={cn(nested && NESTED_LAYER)}
        // The Claude app's sheet (owner 2026-12-10): its bar holds the ✕ alone, the heading (the text the sheet
        // is about, large) leads the content.
        bar={<PhoneSheetBar />}
      >
        {headingRow(
          <SheetTitle ref={heading} tabIndex={-1} style={NO_RING} className={cn(HEADING, PROSE, "px-0.5", aside && "min-w-0 flex-1")}>
            {keepHyphens(title)}
          </SheetTitle>,
        )}
        {children}
      </SheetContent>
    </Sheet>
  );
}

/**
 * The panel's top row (spec PR P rule 4): as tall as the thread's own header (`DesktopThreadHeader`, 68),
 * so the two rows line up across the hairline; the sheet's quiet actions, then Close, at its right.
 */
const PANEL_TOP = "flex h-[68px] shrink-0 items-center justify-end gap-1 pl-6 pr-4";

/** The panel's body: it scrolls on its own, 24 at the sides and the foot; the heading first, as in the dialog. */
const PANEL_BODY = "min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 pt-1";

/**
 * A details sheet docked in the thread's side panel (owner 2026-12-10, side panel on desktop; spec PR P
 * rules 4-6). Drawn into the panel (`body`) through a portal, so it keeps the contexts of the turn that
 * opened it (the thread's test queue, the row's origin for Save). Open, it claims the panel (a second
 * detail takes its place, and this one's caller is told to close it). The heading takes the focus as it
 * opens; Close and Escape (with the focus in the panel) close it, and the focus goes back to the button
 * that opened it when it was in the panel. Unmounted while open (`isLeaving`: the fold), it leaves its key
 * for the turn's next copy to take up (`useAdoptDetail`), and the focus with it.
 */
function DockedSheet({
  body,
  store,
  isLeaving,
  open,
  onOpenChange,
  title,
  returnFocus,
  headingAside,
  children,
}: {
  body: HTMLElement;
  store: PanelStore;
  /** The sheet is unmounting (read in this part's cleanup, which runs after the sheet's own). */
  isLeaving: () => boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  returnFocus: HTMLElement | null;
  headingAside?: React.ReactNode;
  children: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const openedAt = useRef(Number.NEGATIVE_INFINITY);
  // Whether the focus is in the panel, kept as it moves: a close removes the panel's content before this
  // part's cleanup runs, so by then the focus has already fallen to the page.
  const focusIn = useRef(false);
  const latest = useRef({ title, onOpenChange, returnFocus, isLeaving });
  useLayoutEffect(() => {
    latest.current = { title, onOpenChange, returnFocus, isLeaving };
  });

  useLayoutEffect(() => {
    if (!open) return;
    const claim = store.claim({
      get key() {
        return latest.current.title;
      },
      close: () => latest.current.onOpenChange(false),
    });
    openedAt.current = settleClock.now();
    if (claim.focus) heading.current?.focus({ preventScroll: true });
    const node = root.current;
    return () => {
      const active = document.activeElement;
      const fell = active === null || active === document.body;
      const inside = focusIn.current || (!!active && !!node?.contains(active));
      focusIn.current = false;
      // Left (the fold): its content is still in the page here, so "in the panel" is read as it is. The
      // focus having fallen to the page says nothing then: the fold also removes what had it in the thread.
      if (latest.current.isLeaving()) {
        claim.release("left", inside);
        return;
      }
      claim.release("closed", inside);
      // Closed with the focus in the panel (Close, Escape, "Script this one"): back to its opener, without
      // scrolling the thread. Not when another detail took its place (the focus is on that one's heading).
      if (inside || fell) latest.current.returnFocus?.focus({ preventScroll: true });
    };
  }, [open, store]);

  if (!open) return null;

  // The second tap of a double-tap on a row is not a choice (see `AnswerSheet`).
  const dropEarlyClick = (event: React.MouseEvent) => {
    if (settleClock.now() - openedAt.current >= SETTLE_MS) return;
    event.preventDefault();
    event.stopPropagation();
  };

  return createPortal(
    <div
      ref={root}
      role="region"
      aria-labelledby={headingId}
      data-sheet="panel"
      className="flex min-h-0 flex-1 flex-col text-foreground"
      onClickCapture={dropEarlyClick}
      // React's focus events bubble through portals: a layer opened from in here (the Built-on preview, a
      // dialog elsewhere in the page) is not "in the panel".
      onFocus={(e) => {
        if (e.currentTarget.contains(e.target)) focusIn.current = true;
      }}
      onBlur={(e) => {
        const next = e.relatedTarget;
        if (next instanceof Node && !e.currentTarget.contains(next)) focusIn.current = false;
      }}
      onKeyDown={(e) => {
        // Escape closes it while the focus is in it; a layer above it (which handles its own Escape) is not.
        if (e.key !== "Escape" || e.defaultPrevented || !(e.target instanceof Node) || !e.currentTarget.contains(e.target)) return;
        e.preventDefault();
        onOpenChange(false);
      }}
    >
      <div data-sheet="panel-top" className={PANEL_TOP}>
        {headingAside}
        <IconButton surface="quiet" aria-label="Close" onClick={() => onOpenChange(false)} className="h-[34px] w-[34px] text-foreground-muted">
          <CloseIcon aria-hidden />
        </IconButton>
      </div>
      <div data-sheet="panel-body" className={PANEL_BODY}>
        <h2 ref={heading} id={headingId} tabIndex={-1} style={NO_RING} className={cn(HEADING, PROSE, "px-0.5")}>
          {keepHyphens(title)}
        </h2>
        {children}
      </div>
    </div>,
    body,
  );
}
