"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import type { ReactNode } from "react";

import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

/** The app behind the cards, blurred over the whole screen (the sidebar sits outside the page, so a filter on
 *  the page would miss it). Inline: Lightning CSS strips backdrop-filter from classes. */
const SCRIM_STYLE = { backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" } as const;

/** One card over the blurred, inert app: a modal sheet on a phone, a centred card on a desk. It cannot be
 *  dismissed: the card's own buttons move the funnel on. */
export function FunnelOverlay({ card, notice, children }: { card: string; notice?: string | null; children: ReactNode }) {
  return (
    <DialogPrimitive.Root open modal>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-modal-backdrop)] bg-scrim" style={SCRIM_STYLE} />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          data-funnel-card={card}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          className="fixed inset-x-0 bottom-0 z-[var(--z-modal)] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-t-4xl bg-float px-5 pb-[max(28px,env(safe-area-inset-bottom))] pt-6 text-foreground shadow-[var(--shadow-float)] md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[440px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-4xl md:p-6"
        >
          <DialogPrimitive.Title className="sr-only">{FUNNEL_WORDS.dialogTitle}</DialogPrimitive.Title>
          {notice && (
            <p role="status" className="mb-3 text-ui text-foreground-secondary">
              {notice}
            </p>
          )}
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
