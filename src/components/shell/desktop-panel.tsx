"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { CloseIcon } from "@/components/thread-next/field-icons";
import { cn } from "@/lib/utils";

/*
 * Claude desktop's large dialog (Settings, Upgrade), measured on the owner's screenshots 2026-12-11 (project memory
 * claude-desktop-dialogs-measured-2026-12-11): the surface #1f1f1f (`bg-surface` in dark), radius 16 (`rounded-3xl`
 * in the new look), an inset line at white 4%; a bar 44 tall with the title at the left, 20 in, 15 semibold, and a ✕
 * at the right in the title's white, its cross ~12 across and ending ~15 from the edge; a line at white 10% under
 * the bar (`border-border`); the body under it, 20 at the sides, and only the body scrolls. The page dims as under the small dialog (`desktop-dialog.tsx`):
 * black 50% in dark, no blur.
 *
 * It opens with the focus on the body's first control (else on itself), never on the ✕: Radix would pick the ✕,
 * the first control in the order. A caller's `onOpenAutoFocus` that calls `preventDefault` takes over.
 *
 * Desktop only: a caller draws its phone sheet below 768 and this from 768. Its width is the caller's.
 */
const SCRIM = cn(
  "fixed inset-0 z-[var(--z-modal-backdrop)] bg-scrim dark:bg-black/50",
  "motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0",
  "motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0",
);

const SURFACE = cn(
  "fixed left-1/2 top-1/2 z-[var(--z-modal)] flex max-h-[calc(100dvh-48px)] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden",
  "rounded-3xl bg-surface text-foreground focus-visible:outline-none!",
  "shadow-[var(--shadow-float)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04),0_4px_8px_rgba(0,0,0,0.08),0_12px_28px_-2px_rgba(0,0,0,0.24)]",
  "motion-safe:duration-150 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95",
  "motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=closed]:zoom-out-95",
);

/** What can take the focus, for the body's first control. */
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface DesktopPanelProps
  extends Omit<React.ComponentProps<typeof DialogPrimitive.Content>, "title" | "children"> {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The bar's title, which names the dialog. Two lines at most on screen; the dialog is still named by all of it. */
  title: string;
  /** The width in px (Claude's Settings is ~1023; our one-field panels are 440). */
  width?: number;
  /** The ✕ says it cannot close (a request is running); the caller's `onOpenChange` keeps Escape and the scrim out. */
  closeDisabled?: boolean;
  /** Attributes for the scrim (e.g. a caller's `data-*` hook). */
  scrimProps?: Record<`data-${string}`, string>;
  children: React.ReactNode;
}

export function DesktopPanel({
  open,
  onOpenChange,
  title,
  width = 440,
  closeDisabled = false,
  scrimProps,
  className,
  style,
  onOpenAutoFocus,
  children,
  ...content
}: DesktopPanelProps): React.JSX.Element {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay data-desktop-panel="scrim" {...scrimProps} className={SCRIM} />
        <DialogPrimitive.Content
          data-desktop-panel="panel"
          {...content}
          onOpenAutoFocus={(event) => {
            onOpenAutoFocus?.(event);
            if (event.defaultPrevented) return;
            event.preventDefault();
            const panel = event.currentTarget as HTMLElement | null;
            const first = panel?.querySelector<HTMLElement>(`[data-desktop-panel="body"] ${FOCUSABLE}`);
            (first ?? panel)?.focus();
          }}
          style={{ width, ...style }}
          className={cn(SURFACE, className)}
        >
          <div data-desktop-panel="bar" className="flex min-h-11 shrink-0 items-center gap-3 border-b border-border py-[5px] pl-5 pr-1.5">
            <DialogPrimitive.Title className="min-w-0 flex-1 line-clamp-2 break-words text-ui font-[600] text-foreground">
              {title}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              aria-label="Close"
              aria-disabled={closeDisabled || undefined}
              onClick={(event) => {
                if (closeDisabled) event.preventDefault();
              }}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-foreground transition-colors duration-150 hover:bg-hover aria-disabled:pointer-events-none aria-disabled:opacity-40 [&_svg]:size-6"
            >
              <CloseIcon strokeWidth={1.5} aria-hidden />
            </DialogPrimitive.Close>
          </div>
          <div data-desktop-panel="body" className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4 [&>:first-child]:mt-0">
            {children}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
