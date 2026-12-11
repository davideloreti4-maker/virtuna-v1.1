"use client";

import { useWide } from "@/components/discover-next/use-wide";
import { USAGE_METER_LABEL } from "@/components/settings-next/settings-words";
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
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import type { WallUsage } from "@/lib/paywall/wall-words";
import { cn } from "@/lib/utils";

/**
 * The wall drawn (spec 2026-12-11 §2). From 768 Claude desktop's small dialog: the title, the usage, the words, and
 * at the right "Not now" (or "Close") beside the door. On a phone the Claude app's sheet: its ✕ and the title in its
 * bar, the usage in a card, the words, the door full width; the ✕ is the "Not now". With the new look off, the old
 * dialog as it was. Presentational: the dialog (reading-limit-dialog.tsx) owns what the door and the close do.
 */
export interface WallSurfaceProps {
  open: boolean;
  onClose(): void;
  title: string;
  body: string | null;
  usage: WallUsage | null;
  primary: { label: string; onClick(): void } | null;
  dismiss: "Not now" | "Close";
}

/**
 * The usage, as the Claude app's Usage card lays a limit out (its "All models · 18% used", the bar under them, "Resets
 * Mon 4:59 AM" under the bar): stacked, so the bar has the width even in a 400 dialog or on a phone. Ink on the quiet
 * track at any level, never accent: at 100% the words carry the state.
 */
function WallMeter({ usage, phone }: { usage: WallUsage; phone: boolean }) {
  return (
    <div data-part="wall-usage">
      <p className={cn("flex items-baseline justify-between gap-3", phone ? "text-lead" : "text-sm")}>
        <span className="text-foreground">{usage.label}</span>
        <span className="tabular-nums text-foreground-secondary">{usage.used}</span>
      </p>
      <div
        role="meter"
        aria-label={USAGE_METER_LABEL.week}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={usage.percent}
        aria-valuetext={usage.used}
        className={cn("h-1.5 overflow-hidden rounded-full bg-track", phone ? "mt-3" : "mt-2")}
      >
        <div className="h-full rounded-full bg-foreground" style={{ width: `${usage.percent}%` }} />
      </div>
      {usage.when && <p className={cn("text-foreground-secondary", phone ? "mt-3 text-ui" : "mt-2 text-meta")}>{usage.when}</p>}
    </div>
  );
}

export function WallSurface({ open, onClose, title, body, usage, primary, dismiss }: WallSurfaceProps) {
  const wide = useWide();
  const change = (next: boolean) => {
    if (!next) onClose();
  };

  if (!NEW_LOOK_ENABLED) {
    return (
      <Dialog open={open} onOpenChange={change}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {body && <DialogDescription aria-live="polite">{body}</DialogDescription>}
          </DialogHeader>
          {usage && (
            <div className="space-y-1 px-6 text-sm text-foreground-secondary">
              {usage.when && <p>{usage.when}.</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {dismiss}
            </Button>
            {primary && (
              <Button variant="primary" onClick={primary.onClick}>
                {primary.label}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  if (wide) {
    return (
      <DesktopDialog open={open} onOpenChange={change} describedBy={Boolean(body)}>
        <DesktopDialogTitle>{title}</DesktopDialogTitle>
        {usage && (
          <div className="mt-4">
            <WallMeter usage={usage} phone={false} />
          </div>
        )}
        {body && (
          <DesktopDialogBody aria-live="polite" className={usage ? "mt-4" : undefined}>
            {body}
          </DesktopDialogBody>
        )}
        <DesktopDialogActions>
          <button type="button" className={desktopDialogButton("secondary")} onClick={onClose}>
            {dismiss}
          </button>
          {primary && (
            <button type="button" className={desktopDialogButton("primary")} onClick={primary.onClick}>
              {primary.label}
            </button>
          )}
        </DesktopDialogActions>
      </DesktopDialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={change}>
      <SheetContent
        side="bottom"
        data-wall="sheet"
        aria-describedby={undefined}
        showCloseButton={false}
        onHandleDismiss={onClose}
        // The focus starts on the sheet itself, not the bar's ✕, and the sheet draws no ring for it (the app's
        // ring would frame the whole sheet the moment the wall opens).
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        className="focus-visible:outline-none!"
        bar={<PhoneSheetBar title={title} />}
        bodyClassName="[&>:first-child]:mt-0"
      >
        {usage && (
          <div className="rounded-3xl bg-surface px-5 py-[18px]">
            <WallMeter usage={usage} phone />
          </div>
        )}
        {body && (
          <p aria-live="polite" className="mt-4 text-ui text-foreground-secondary">
            {body}
          </p>
        )}
        {primary && (
          <Button variant="primary" size="lg" className="mt-6 w-full" onClick={primary.onClick}>
            {primary.label}
          </Button>
        )}
      </SheetContent>
    </Sheet>
  );
}
