"use client";

import * as React from "react";

import { DESK_TAB, DESK_TABS } from "@/components/shell/desk-list";
import { DISCOVER_TABS, type DiscoverTab } from "@/lib/discover-next/discover-view";
import { DISCOVER_STRINGS } from "@/lib/discover-next/discover-words";
import { cn } from "@/lib/utils";

/**
 * Discover's three places as tabs (spec 2026-12-05): Outliers, Collections, Watchlist, in text on a
 * hairline, the selected one in ink with an ink underline. Not chips: chips filter one list (Library's),
 * and these are three places, each with its own panel.
 *
 * - A `tablist`; each `tab` controls the one `tabpanel` the screen draws under the field (`panelId`).
 * - The keyboard: Left and Right move to the next tab and select it (the switch is instant, nothing is
 *   fetched), wrapping at the ends; Home and End go to the first and the last. Only the selected tab is
 *   in the Tab order.
 * - Every tab is drawn at the same weight, so selecting one never moves the others.
 * - On a phone the hairline runs from screen edge to screen edge, and should a font make the row wider
 *   than the screen, it scrolls sideways rather than wrap.
 * - From 768 they are Claude desktop's text tabs (`DESK_TAB`): every tab in the ink and regular, no hairline
 *   under the row, the current one marked by a 1.5 line under its word.
 */

export interface DiscoverTabsProps {
  tab: DiscoverTab;
  onTab(next: DiscoverTab): void;
  /** The panel the tabs control. */
  panelId: string;
  /** A tab's id is `${idBase}-${tab}`: the panel is labelled by the selected one. */
  idBase: string;
}

/** A tab's id, for the panel's `aria-labelledby`. */
export const discoverTabId = (idBase: string, tab: DiscoverTab): string => `${idBase}-${tab}`;

export function DiscoverTabs({ tab, onTab, panelId, idBase }: DiscoverTabsProps): React.JSX.Element {
  const go = (next: DiscoverTab) => {
    if (next !== tab) onTab(next);
    document.getElementById(discoverTabId(idBase, next))?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const n = DISCOVER_TABS.length;
    const at = DISCOVER_TABS.indexOf(tab);
    const moves: Record<string, number> = { ArrowRight: (at + 1) % n, ArrowLeft: (at + n - 1) % n, Home: 0, End: n - 1 };
    const index = moves[e.key];
    if (index === undefined) return;
    e.preventDefault();
    go(DISCOVER_TABS[index]!);
  };

  return (
    <div
      role="tablist"
      aria-label={DISCOVER_STRINGS.hub.title}
      onKeyDown={onKeyDown}
      className={cn(
        "-mx-4 flex gap-6 overflow-x-auto border-b border-border px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-md:border-b-0",
        "md:mx-0 md:overflow-visible md:px-0",
        DESK_TABS,
      )}
    >
      {DISCOVER_TABS.map((id) => {
        const selected = tab === id;
        return (
          <button
            key={id}
            id={discoverTabId(idBase, id)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => go(id)}
            className={cn(
              "relative h-11 shrink-0 whitespace-nowrap text-ui font-semibold transition-colors duration-150",
              // The underline sits on the hairline, covering it under the selected tab.
              // On a phone there is no line under the tabs to sit on: the underline stands inside the tab, all
              // 2 of it (the tab list scrolls sideways, so anything below its box is cut off).
              "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground after:transition-opacity after:duration-150 max-md:after:bottom-0",
              selected ? "text-foreground after:opacity-100" : "text-foreground-secondary after:opacity-0 hover:text-foreground",
              // From 768 Claude desktop's text tab (item 10): every tab in the ink, regular; the current one's 1.5 line under
              // the word is `DESK_TAB`'s ::before, so the 2 line above (on the row's hairline) steps aside there.
              DESK_TAB,
              "md:after:hidden",
            )}
          >
            {DISCOVER_STRINGS.tabs[id]}
          </button>
        );
      })}
    </div>
  );
}
