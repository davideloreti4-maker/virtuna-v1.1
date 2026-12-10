"use client";

import * as React from "react";

import { SearchIcon } from "@/components/library-next/library-icons";
import { PlaceBar } from "@/components/shell/place-bar";
import { PlaceTopBar } from "@/components/shell/place-top-bar";
import { CloseIcon } from "@/components/thread-next/field-icons";
import { type DiscoverTab } from "@/lib/discover-next/discover-view";
import { DISCOVER_STRINGS } from "@/lib/discover-next/discover-words";

import { FilterIcon } from "./discover-icons";
import { DiscoverTabs, discoverTabId } from "./discover-tabs";
import { VideosOutline } from "./videos-panel";

/**
 * Discover's frame (spec 3.1 as amended 2026-12-05; Library's header geometry, `library-screen.tsx`):
 * the heading, the three tabs, the field that searches the selected tab, the line that says what the
 * tab is, and the tab's panel. Presentational: the container (`discover-next.tsx`) holds the view, the
 * field's text and the panels.
 *
 *   phone                                  desktop (beside the sidebar, a 980 column)
 *   Discover                               Discover
 *   Outliers  Collections  Watchlist       Outliers  Collections  Watchlist
 *   ━━━━━━━━─────────────────────────      ━━━━━━━━──────────────────────────────────────────────────
 *   [⌕ Search outliers or a @handle  ≡]    [⌕ Search outliers or a @handle ] ···· [≡ Filter] [Most viewed ⌄]
 *   the line, then the panel               the line, then the panel
 *
 * - The tabs come before the field, so the field reads as the selected tab's: its placeholder says what
 *   it searches there. The tabs control the one panel (`role="tabpanel"`).
 * - The line: on Collections and Watchlist the tab's note, drawn here; on Outliers the panel's count
 *   line carries it ("372 outliers · videos that blew up").
 * - The field: the lens, the text, the cross while there is text, and on a phone, on Outliers, the
 *   filter mark at its end. On a desk the mark is not drawn: Filter beside the order is the one control
 *   (one place for the menu to stand). Escape clears the field and keeps the focus in it.
 * - Loading: the same frame, and the grid's outline (busy, no count).
 * - On a phone, once the header has scrolled away (the field's row is its last part), a run of
 *   scrolling up brings the place's bar (`PlaceBar`: the opener, "Discover" back to the top, Search,
 *   the tabs again; ruling 2026-12-05). Its tabs are a second set with their own ids, controlling the
 *   same panel; its Search hands the focus to this field.
 */

export interface DiscoverScreenProps {
  tab: DiscoverTab;
  onTab(next: DiscoverTab): void;
  query: string;
  onQuery(next: string): void;
  /** The filter mark at the field's end (a phone's; on Videos only). Absent: no mark. */
  onFilter?(opener: HTMLElement): void;
  /** The filter is open (the mark says so). */
  filterOpen?: boolean;
  state: "loading" | "ready";
  /** At the field's right from 768: Filter and the order. */
  tools?: React.ReactNode;
  /** The field, for the container to hand the focus to (after a Clear outside the field). */
  fieldRef?: React.RefObject<HTMLInputElement | null>;
  /** The heading, for the container to hand the focus to (after Try again). */
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
  /** The phone's way into the drawer (the menu's glass button), at the left of its top bar. Not given: no top bar. */
  opener?: React.ReactNode;
  children?: React.ReactNode;
}


/** The heading takes the focus (after Try again) but is not a control: no ring. Inline, because the
 *  app-wide h1 tracking and `:focus-visible` outline are unlayered and beat a utility. */
const HEADING_STYLE: React.CSSProperties = { letterSpacing: "-0.035em", outline: "none" };

export function DiscoverScreen({
  tab,
  onTab,
  query,
  onQuery,
  onFilter,
  filterOpen = false,
  state,
  tools,
  fieldRef,
  headingRef,
  opener,
  children,
}: DiscoverScreenProps): React.JSX.Element {
  const ownField = React.useRef<HTMLInputElement | null>(null);
  const field = fieldRef ?? ownField;
  const idBase = React.useId();
  const panelId = `${idBase}-panel`;
  const fieldRow = React.useRef<HTMLDivElement | null>(null);
  const note = tab === "videos" ? null : DISCOVER_STRINGS.notes[tab];

  const clear = () => {
    onQuery("");
    field.current?.focus();
  };

  return (
    <div data-testid="discover-next" className="flex w-full flex-1 flex-col">
      {/* Phone: the Claude app's top bar (owner 2026-12-10): the menu, the place's name in the middle. */}
      <PlaceTopBar leading={opener} title={DISCOVER_STRINGS.hub.title} titleAs="div" />
      {/* 16 under the top bar's band on a phone: the Claude app's ~26 between its bar's pieces and the page. */}
      <div className="mx-auto flex w-full max-w-[1012px] flex-col px-4 pb-6 max-md:pt-4 md:pb-12">
        {/* Phone: the top bar names the place; the heading stays for the outline and Try again's focus, unseen. */}
        <header className="max-md:sr-only md:flex md:items-center md:gap-3 md:pb-4 md:pt-11">
          <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold leading-[35px] text-foreground" style={HEADING_STYLE}>
            {DISCOVER_STRINGS.hub.title}
          </h1>
        </header>

        <div className="mt-2 md:mt-0">
          <DiscoverTabs tab={tab} onTab={onTab} panelId={panelId} idBase={idBase} />
        </div>

        <div ref={fieldRow} className="mt-3 flex items-center gap-3 md:mt-4">
          {/* One field: the lens, the field, the cross, the mark. A 10 box, as Library's search and the
              buttons beside it (owner 2026-12-04: not a pill). The buttons are flex items, not placed
              absolutely: on touch `.tap-44` sets `position: relative` from unlayered CSS. */}
          <div
            role="search"
            className="flex h-11 min-w-0 flex-1 cursor-text items-center gap-2.5 rounded-xl bg-surface-sunken pl-3.5 pr-1 md:w-[360px] md:flex-none"
            onClick={(e) => {
              if (e.target === e.currentTarget) field.current?.focus();
            }}
          >
            <SearchIcon size={17} aria-hidden className="shrink-0 text-foreground-secondary" />
            <input
              ref={field}
              type="text"
              aria-label={DISCOVER_STRINGS.hub.searchName}
              placeholder={DISCOVER_STRINGS.placeholders[tab]}
              enterKeyHint="search"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={query}
              readOnly={state === "loading"}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape" || query === "") return;
                e.preventDefault();
                clear();
              }}
              // 16 on the phone: iOS zooms the page into a field set smaller. 15 on a desk.
              className="h-full min-w-0 flex-1 bg-transparent text-title text-foreground placeholder:text-foreground-muted md:text-ui"
            />
            {query !== "" && (
              <button
                type="button"
                aria-label={DISCOVER_STRINGS.hub.clearSearch}
                onClick={clear}
                className="tap-44 flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground-secondary transition-colors duration-150 hover:text-foreground"
              >
                <CloseIcon size={16} strokeWidth={2} aria-hidden />
              </button>
            )}
            {onFilter && (
              <button
                type="button"
                aria-label={DISCOVER_STRINGS.hub.filter}
                aria-haspopup="dialog"
                aria-expanded={filterOpen}
                onClick={(e) => {
                  // Safari does not focus a button on a tap: focused here, so the sheet has it to hand back.
                  e.currentTarget.focus();
                  onFilter(e.currentTarget);
                }}
                className="tap-44 flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground-secondary transition-colors duration-150 hover:text-foreground md:hidden"
              >
                <FilterIcon size={19} aria-hidden />
              </button>
            )}
          </div>
          {tools && (
            <div data-part="tools" className="ml-auto hidden items-center gap-2 md:flex">
              {tools}
            </div>
          )}
        </div>

        <div role="tabpanel" id={panelId} aria-labelledby={discoverTabId(idBase, tab)} className="flex flex-col">
          {note && (
            <p data-part="note" className="text-balance pt-3 text-ui text-foreground-secondary md:pt-3.5">
              {note}
            </p>
          )}
          {state === "loading" ? <VideosOutline /> : children}
        </div>
      </div>
      <PlaceBar title={DISCOVER_STRINGS.hub.title} anchor={fieldRow}>
        <DiscoverTabs tab={tab} onTab={onTab} panelId={panelId} idBase={`${idBase}-bar`} />
      </PlaceBar>
    </div>
  );
}
