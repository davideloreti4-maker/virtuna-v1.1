"use client";

import * as React from "react";
import { useRef, useState } from "react";

import { DESK_QUIET } from "@/components/shell/desk-list";
import { DESKTOP_MENU, DESKTOP_MENU_ITEM } from "@/components/shell/desktop-menu";
import { CheckIcon } from "@/components/thread-next/answer-icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DISCOVER_ORDERS, type DiscoverOrder } from "@/lib/discover-next/discover-view";
import { DISCOVER_STRINGS } from "@/lib/discover-next/discover-words";
import { cn } from "@/lib/utils";

import { ChevronDownIcon } from "./discover-icons";

/**
 * The order on a desk (spec 3.2; the desktop drawing's "Most viewed ⌄"): a button with the order in
 * words, and a menu of the three orders, the current one checked. A choice applies at once and closes
 * the menu; the focus goes back to the button. Arrow keys, Home and End move through the choices.
 * (On a phone the order is chosen in the filter's sheet.) Presentational.
 *
 * Drawn as Claude desktop's menu (`shell/desktop-menu.ts`): its surface, hugging its rows; rows of 28 in 14
 * regular, the current one's check at its end.
 */

export interface OrderMenuProps {
  order: DiscoverOrder;
  onOrder(next: DiscoverOrder): void;
}


export function OrderMenu({ order, onOrder }: OrderMenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const itemsRef = useRef<HTMLDivElement>(null);
  const items = () => Array.from(itemsRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []);

  const move = (e: React.KeyboardEvent) => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to =
      e.key === "ArrowDown" ? (at + 1) % all.length
      : e.key === "ArrowUp" ? (at - 1 + all.length) % all.length
      : e.key === "Home" ? 0
      : e.key === "End" ? all.length - 1
      : null;
    if (to === null) return;
    e.preventDefault();
    all[to]?.focus();
  };

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      {/* Claude desktop's quiet control on the tab line (item 10): 28 tall, the order in words, no fill until hovered
          or open. */}
      <PopoverTrigger asChild>
        <button type="button" aria-haspopup="menu" className={DESK_QUIET}>
          {DISCOVER_STRINGS.orders[order]}
          <ChevronDownIcon size={16} aria-hidden className="text-foreground-secondary" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        role="menu"
        aria-label={DISCOVER_STRINGS.filter.order}
        side="bottom"
        align="end"
        sideOffset={8}
        collisionPadding={12}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          items().find((item) => item.getAttribute("aria-checked") === "true")?.focus();
        }}
        onKeyDown={move}
        className={cn("z-[var(--z-modal)] w-max min-w-[160px] p-0", DESKTOP_MENU)}
      >
        <div ref={itemsRef} className="flex flex-col">
          {DISCOVER_ORDERS.map((o) => (
            <button
              key={o}
              type="button"
              role="menuitemradio"
              aria-checked={order === o}
              tabIndex={-1}
              onClick={() => {
                setOpen(false);
                if (o !== order) onOrder(o);
              }}
              className={DESKTOP_MENU_ITEM}
            >
              {DISCOVER_STRINGS.orders[o]}
              {order === o && <CheckIcon data-check="" size={16} aria-hidden className="ml-auto" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
