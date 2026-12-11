"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";

/*
 * Claude desktop's small dialog ("Delete session?"), measured on the owner's screenshots 2026-12-11 (project memory
 * claude-desktop-dialogs-measured-2026-12-11): 400 wide, radius 16, the floating tone (#303030 in dark) with an inset
 * line at white 4%, 24 in; the title 15 semibold, the body 14/20 in the secondary grey 2 under it; the buttons at the
 * right, 24 under the body, 8 apart, 28 tall, radius 8, 10 at their sides. No ✕: Escape, the scrim and the dialog's
 * own button close it. The page dims to black 50% in dark (#191919 to #0c0c0c), with no blur.
 *
 * It opens with the focus on itself, not on a button: Radix would put it on the first button, which the app's ring
 * then drew as a heavy white frame the moment the wall opened. The keyboard reaches the buttons with Tab; a button's
 * ring is 1px at 1px, in its own tone, as Claude's.
 */
const SCRIM = cn(
  "fixed inset-0 z-[var(--z-modal-backdrop)] bg-scrim dark:bg-black/50",
  "motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0",
  "motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0",
);

const SURFACE = cn(
  "fixed left-1/2 top-1/2 z-[var(--z-modal)] w-[400px] max-w-[calc(100vw-32px)] max-h-[calc(100dvh-48px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto",
  // `rounded-3xl` is 16 under the new look (its radius scale, globals.css); the button's `rounded-lg` is 8.
  "rounded-3xl bg-float p-6 text-foreground focus-visible:outline-none!",
  "shadow-[var(--shadow-float)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04),0_4px_8px_rgba(0,0,0,0.08),0_12px_28px_-2px_rgba(0,0,0,0.24)]",
  "motion-safe:duration-150 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95",
  "motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=closed]:zoom-out-95",
);

const BUTTON =
  "inline-flex h-7 items-center justify-center whitespace-nowrap rounded-lg px-2.5 text-sm font-[560] transition-colors duration-150 focus-visible:outline-1! focus-visible:outline-offset-1! disabled:opacity-40";

/**
 * A dialog button's classes: `primary` the action fill (#efefef on #191919 in dark), `secondary` white 15%,
 * `destructive` Claude's delete (its "Delete session?": the red words on a red tint, #e69592 on #4f3534 measured; ours
 * the app's red, `text-error`, on 15% of it).
 */
export function desktopDialogButton(tone: "primary" | "secondary" | "destructive"): string {
  return cn(
    BUTTON,
    tone === "primary"
      ? "bg-action text-action-foreground hover:bg-action/90 focus-visible:outline-action!"
      : tone === "destructive"
        ? "bg-error/15 text-error hover:bg-error/25 focus-visible:outline-error!"
        : "bg-active text-foreground hover:bg-foreground/20 focus-visible:outline-foreground/40!",
  );
}

/**
 * A field in the dialog, as Claude's fields are drawn (Settings' search, measured 2026-12-11): filled at white ~6%,
 * no line, radius 8, 36 tall, 12 in, 14 text, the placeholder in the light grey; a 1px line in the secondary tone
 * while it holds the focus.
 */
export const DESKTOP_DIALOG_FIELD =
  "h-9 w-full rounded-lg bg-foreground/[0.06] px-3 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-none! focus-visible:shadow-[inset_0_0_0_1px_var(--color-foreground-secondary)] read-only:opacity-70 aria-invalid:shadow-[inset_0_0_0_1px_var(--color-error)]";

export interface DesktopDialogProps
  extends Omit<React.ComponentProps<typeof DialogPrimitive.Content>, "children"> {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** False when the dialog has no `DesktopDialogBody`: Radix then needs `aria-describedby` cleared. */
  describedBy?: boolean;
  children: React.ReactNode;
}

export function DesktopDialog({
  open,
  onOpenChange,
  describedBy = true,
  onOpenAutoFocus,
  className,
  children,
  ...content
}: DesktopDialogProps): React.JSX.Element {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay data-desktop-dialog="scrim" className={SCRIM} />
        <DialogPrimitive.Content
          data-desktop-dialog="dialog"
          {...(describedBy ? {} : { "aria-describedby": undefined })}
          {...content}
          onOpenAutoFocus={(event) => {
            // A caller that puts the focus somewhere (a field) calls `preventDefault` and takes over.
            onOpenAutoFocus?.(event);
            if (event.defaultPrevented) return;
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus();
          }}
          className={cn(SURFACE, className)}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** The title: 15 semibold. */
export function DesktopDialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-ui font-[600] text-foreground", className)} {...props} />;
}

/** The body: 14/20 in the secondary grey, 2 under the title. */
export function DesktopDialogBody({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn("mt-0.5 text-sm text-foreground-secondary", className)} {...props} />;
}

/** The buttons: at the right, 24 under the body, 8 apart. */
export function DesktopDialogActions({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mt-6 flex justify-end gap-2", className)} {...props} />;
}
