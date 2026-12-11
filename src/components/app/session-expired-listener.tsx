"use client";

import { useEffect, useState } from "react";

import { useWide } from "@/components/discover-next/use-wide";
import {
  DesktopDialog,
  DesktopDialogActions,
  DesktopDialogBody,
  DesktopDialogTitle,
  desktopDialogButton,
} from "@/components/shell/desktop-dialog";
import { PhoneSheetBar } from "@/components/shell/phone-sheet";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription } from "@/components/ui/sheet";
import { SESSION_EXPIRED_EVENT } from "@/lib/auth/session-expired";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

const TITLE = "You\u2019ve been signed out.";
// ⚠️ It does NOT promise the composer still holds what you typed. An earlier draft of this line ended "anything
// you've typed is still here", which the browser walk showed to be false after a send: the composer clears
// optimistically ~150ms in, before any response lands, and the words move into the thread. They are still on
// screen, which is the guarantee not-navigating actually buys — so the sentence claims that and no more. It names
// no run either: a page's read (a result page) is refused the same way (2026-12-04).
const BODY = "Your session ended, so nothing was charged. Sign in again to pick up where you left off.";
const SIGN_IN = "Sign in again";

/**
 * THE ONE LISTENER FOR A DEAD SESSION — mounted once in the (app) providers, beside the wall.
 *
 * Any fetch site that receives a 401 announces it (`reportSession401` → SESSION_EXPIRED_EVENT)
 * and this explains it. The shape is a deliberate copy of `CreditWallListener`, so the two
 * refusals are one pattern rather than two.
 *
 * ⚠️ IT DOES NOT NAVIGATE, AND THAT IS THE ENTIRE POINT.
 *
 * `AuthGuard` (components/app/auth-guard.tsx:42) is the declared single owner of the /login
 * redirect; WR-04 (Sidebar.tsx:757) records that two competing router calls made the landing
 * route non-deterministic. Adding a `router.replace` here would rebuild that bug.
 *
 * It is also what rescues the draft. Composer state is local `useState` with no persistence, so
 * it survives exactly as long as nothing unmounts it — and only a route change unmounts it. The
 * dialog is therefore DISMISSIBLE: a modal the user cannot close puts their unsent text behind
 * glass, visible and uncopyable. Closing it hands them back their own work.
 *
 * The way out is an ordinary anchor, not a client-side `<Link>`. A full document load is the
 * right thing for a dead session: it re-runs the proxy's auth check on the server and discards
 * the React Query cache that was populated while the session was still alive. A soft navigation
 * would carry that stale cache into the signed-out world.
 *
 * No accent. Accent dosage is locked to the live-presence dot, the lit constellation node and the
 * brand mark; a refusal is none of those. The words carry the severity.
 *
 * Drawn as the wall is (`wall-surface.tsx`, owner 2026-12-10: Claude's look per platform): from 768 Claude
 * desktop's small dialog (`DesktopDialog`, the focus on itself, "Not now" beside the way out); on a phone the
 * Claude app's sheet (its ✕ and the title in its bar, the way out full width). With the new look off, the old
 * dialog as it was.
 */
export function SessionExpiredListener() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onExpired = () => setOpen(true);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  if (!open) return null;

  return <SessionExpiredSurface onClose={() => setOpen(false)} />;
}

function SessionExpiredSurface({ onClose }: { onClose(): void }) {
  const wide = useWide();
  const change = (next: boolean) => {
    if (!next) onClose();
  };

  if (!NEW_LOOK_ENABLED) {
    return (
      <Dialog open onOpenChange={change}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{TITLE}</DialogTitle>
            <DialogDescription>{BODY}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="primary" asChild>
              <a href="/login">{SIGN_IN}</a>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  if (wide) {
    return (
      <DesktopDialog open onOpenChange={change}>
        <DesktopDialogTitle>{TITLE}</DesktopDialogTitle>
        <DesktopDialogBody>{BODY}</DesktopDialogBody>
        <DesktopDialogActions>
          <button type="button" className={desktopDialogButton("secondary")} onClick={onClose}>
            Not now
          </button>
          <a href="/login" className={desktopDialogButton("primary")}>
            {SIGN_IN}
          </a>
        </DesktopDialogActions>
      </DesktopDialog>
    );
  }

  return (
    <Sheet open onOpenChange={change}>
      <SheetContent
        side="bottom"
        data-session-expired="sheet"
        showCloseButton={false}
        onHandleDismiss={onClose}
        // The focus starts on the sheet itself, not the bar's ✕, with no ring for it (as the wall).
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        className="focus-visible:outline-none!"
        bar={<PhoneSheetBar title={TITLE} />}
        bodyClassName="[&>:first-child]:mt-0"
      >
        <SheetDescription className="text-ui text-foreground-secondary">{BODY}</SheetDescription>
        <Button variant="primary" size="lg" className="mt-6 w-full" asChild>
          <a href="/login">{SIGN_IN}</a>
        </Button>
      </SheetContent>
    </Sheet>
  );
}
