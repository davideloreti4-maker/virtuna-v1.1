"use client";

import type { ThreadSummary } from "@/hooks/queries";
import { DotsIcon } from "@/components/library-next/library-icons";
import { RowMenu } from "@/components/library-next/row-menu";
import { cn } from "@/lib/utils";
import { SHELL_FOCUS } from "./nav-config";

/**
 * One chat in the desktop sidebar, Claude desktop's (measured 2026-12-11): 32 tall, the title alone at 18 from the
 * sidebar's edge, 14 in the ink, cut with an ellipsis; the open chat lit by the active tint. On hover, or while the
 * row holds the keyboard's focus, a small "…" at the row's end (Claude's, 12 from the box's end) opens the chat's
 * menu: Library's `RowMenu` on Claude desktop's menu (Rename, Pin or Unpin, Delete asked once more); while that menu
 * is open the "…" box is tinted. The pinned mark is gone: pinned chats have their own section. On touch (tablets
 * from 768) the open chat's "…" stays shown.
 */
export function ThreadRow({
  thread,
  isActive,
  onOpen,
  onDelete,
  onTogglePin,
  onRename,
}: {
  thread: ThreadSummary;
  isActive: boolean;
  onOpen: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
  onRename: (title: string) => void;
}) {
  const label = thread.title?.trim() || "New chat";
  return (
    <div
      className={cn(
        "group/row relative flex h-8 items-center rounded-lg transition-colors duration-150",
        isActive ? "bg-active" : "hover:bg-hover",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "flex h-full min-w-0 flex-1 items-center rounded-lg pl-[11px] pr-2 text-left text-reading font-[480] text-foreground",
          "group-hover/row:pr-8 group-has-[:focus-visible]/row:pr-8",
          // Clear of the "…" whenever it shows: while its menu is open (modal: the row loses :hover, the focus is in the
          // menu), and on touch for the open chat, whose "…" stays.
          "group-has-[[data-state=open]]/row:pr-8",
          isActive && "pointer-coarse:pr-8",
          SHELL_FOCUS,
        )}
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </button>
      <RowMenu
        title={label}
        renameFrom={thread.title ?? ""}
        pinned={thread.pinned_at != null}
        onRename={onRename}
        onTogglePin={onTogglePin}
        onDelete={onDelete}
        renderTrigger={(ref) => (
          <button
            ref={ref}
            type="button"
            aria-label={`More: ${label}`}
            className={cn(
              "absolute right-1 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-foreground-secondary transition-opacity duration-150 hover:text-foreground",
              SHELL_FOCUS,
              "pointer-events-none opacity-0 group-hover/row:pointer-events-auto group-hover/row:opacity-100",
              // Shown whenever the row holds the keyboard's focus (its title or the "…" itself), not a click's.
              "group-has-[:focus-visible]/row:pointer-events-auto group-has-[:focus-visible]/row:opacity-100",
              // Open, it stays shown and its box takes the hover tint (Claude's: white 7.5% over the lit row); plain
              // hover gives it no fill.
              "data-[state=open]:pointer-events-auto data-[state=open]:opacity-100 data-[state=open]:bg-hover",
              isActive && "pointer-coarse:pointer-events-auto pointer-coarse:opacity-100",
            )}
          >
            <DotsIcon size={16} aria-hidden />
          </button>
        )}
      />
    </div>
  );
}
