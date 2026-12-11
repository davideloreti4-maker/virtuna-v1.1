"use client";

import * as React from "react";
import { flushSync } from "react-dom";

import { SearchIcon } from "@/components/library-next/library-icons";
import { DESK_ACTIONS, DESK_HEAD, DESK_LINE, DESK_ON_TABS, DESK_TITLE } from "@/components/shell/desk-list";
import { PlaceBar } from "@/components/shell/place-bar";
import { PlaceTopBar } from "@/components/shell/place-top-bar";
import { CloseIcon } from "@/components/thread-next/field-icons";
import { IconButton } from "@/components/ui/icon-button";
import { type DiscoverTab } from "@/lib/discover-next/discover-view";
import { DISCOVER_STRINGS } from "@/lib/discover-next/discover-words";
import { cn } from "@/lib/utils";

import { FilterIcon } from "./discover-icons";
import { DiscoverTabs, discoverTabId } from "./discover-tabs";
import { useWide } from "./use-wide";
import { VideosOutline } from "./videos-panel";

/**
 * Discover's frame (spec 3.1 as amended 2026-12-05; Library's header geometry, `library-screen.tsx`):
 * the heading, the three tabs, the field that searches the selected tab, the line that says what the
 * tab is, and the tab's panel. Presentational: the container (`discover-next.tsx`) holds the view, the
 * field's text and the panels.
 *
 *   phone                                  desktop (beside the sidebar, a 980 column; Claude desktop's, item 10)
 *   Discover                               Discover
 *   Outliers  Collections  Watchlist       Outliers  Collections  Watchlist ············ ⌕  ≡  Most viewed ⌄
 *   ━━━━━━━━─────────────────────────      ━━━━━━━━
 *   [⌕ Search outliers or a @handle  ≡]    the line, then the panel
 *   the line, then the panel
 *
 * - The tabs come before the field, so the field reads as the selected tab's: its placeholder says what
 *   it searches there. The tabs control the one panel (`role="tabpanel"`).
 * - The line: on Collections and Watchlist the tab's note, drawn here; on Outliers the panel's count
 *   line carries it ("372 outliers · videos that blew up").
 * - The field: the lens, the text, the cross while there is text, and on a phone, on Outliers, the
 *   filter mark at its end.
 *   - On a phone it is always drawn; Escape clears it and keeps the focus in it.
 *   - From 768 (Claude desktop's) it is open while it holds a query or has the focus, and otherwise closed
 *     into the tab line's Search icon. The icon, a query, or a container's focus (`DiscoverFieldHandle`)
 *     opens it in its place. Escape or the cross empties and closes it, the focus back on the icon. The focus leaving
 *     an empty field closes it, and so does a query emptied from outside once the focus has gone; a press on
 *     the field's own lens or padding keeps it. There Filter is a 28 icon beside the order (one place for the
 *     menu to stand).
 * - Loading: the same frame, and the grid's outline (busy, no count).
 * - On a phone, once the header has scrolled away (the field's row is its last part), a run of
 *   scrolling up brings the place's bar (`PlaceBar`: the opener, "Discover" back to the top, Search,
 *   the tabs again; ruling 2026-12-05). Its tabs are a second set with their own ids, controlling the
 *   same panel; its Search hands the focus to this field.
 */

/** The field, as a container hands it the focus (after a Clear outside it). From 768 it opens the field first: closed
 *  there, the field is not drawn, and an input that is not drawn cannot take the focus. */
export interface DiscoverFieldHandle {
  focus(): void;
}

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
  fieldRef?: React.RefObject<DiscoverFieldHandle | null>;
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
  const input = React.useRef<HTMLInputElement | null>(null);
  const searchButton = React.useRef<HTMLButtonElement | null>(null);
  const wide = useWide();
  // From 768 the field is closed until asked for (Claude desktop's search icon on the tab line): open while it holds
  // words or has the focus. `searching` is the focus: set on focus (and first by `openField`, so the field is drawn
  // before it takes the focus), cleared on blur. A phone always draws it.
  const [searching, setSearching] = React.useState(false);
  const open = query !== "" || searching;
  const openField = () => {
    flushSync(() => setSearching(true));
    input.current?.focus();
  };
  React.useImperativeHandle(fieldRef, () => ({ focus: openField }));
  const idBase = React.useId();
  const panelId = `${idBase}-panel`;
  const fieldRow = React.useRef<HTMLDivElement | null>(null);
  const note = tab === "videos" ? null : DISCOVER_STRINGS.notes[tab];

  const clear = () => {
    onQuery("");
    input.current?.focus();
  };
  /** From 768 Escape or the cross empties the field and closes it back into its icon, which takes the focus (drawn
   *  first, `flushSync`: a hidden icon cannot take it). */
  const closeField = () => {
    if (query !== "") onQuery("");
    flushSync(() => setSearching(false));
    searchButton.current?.focus();
  };

  return (
    <div data-testid="discover-next" className="flex w-full flex-1 flex-col">
      {/* Phone: the Claude app's top bar (owner 2026-12-10): the menu, the place's name in the middle. */}
      <PlaceTopBar leading={opener} title={DISCOVER_STRINGS.hub.title} titleAs="div" />
      {/* On a phone the tabs' words 24 under the top bar's buttons, as every page's first line (`shell/band`). */}
      <div className="mx-auto flex w-full max-w-[1012px] flex-col px-4 pb-6 max-md:pt-[7px] md:pb-12">
        {/* Phone: the top bar names the place; the heading stays for the outline and Try again's focus, unseen. From
            768 the title's own line, Claude desktop's (`DESK_TITLE` at `DESK_HEAD`). */}
        <header className={cn("max-md:sr-only md:flex md:items-center md:gap-3", DESK_HEAD)}>
          <h1 ref={headingRef} tabIndex={-1} className={cn("text-3xl font-bold leading-[35px] text-foreground", DESK_TITLE)} style={HEADING_STYLE}>
            {DISCOVER_STRINGS.hub.title}
          </h1>
        </header>

        {/* The tab line (item 10, Claude desktop's): from 768 the tabs at the left and, at its end, the search (its
            icon, or the field once open), Filter and the order. On a phone it draws no box (`DESK_LINE`): the tabs, then
            the field's row, stand in the page's column as before. */}
        <div className={DESK_LINE}>
          <div className="md:shrink-0">
            <DiscoverTabs tab={tab} onTab={onTab} panelId={panelId} idBase={idBase} />
          </div>

          {/* From 768 on the tab line's end, 2 higher (`DESK_ON_TABS`): on the tabs' words, Claude's. */}
          <div ref={fieldRow} className={cn("mt-3 flex items-center gap-3 md:mt-0 md:min-w-0", DESK_ACTIONS, DESK_ON_TABS)}>
            {/* From 768: the field closed into this icon; it opens the field in its place with the focus. */}
            <IconButton
              ref={searchButton}
              surface="quiet"
              size="sm"
              aria-label={DISCOVER_STRINGS.hub.searchName}
              onClick={openField}
              className={cn("max-md:hidden", open && "hidden")}
            >
              <SearchIcon aria-hidden />
            </IconButton>
            {/* One field: the lens, the field, the cross, the mark. A 10 box, as Library's search and the
                buttons beside it (owner 2026-12-04: not a pill). The buttons are flex items, not placed
                absolutely: on touch `.tap-44` sets `position: relative` from unlayered CSS. From 768 drawn only
                while open, 360 wide, giving way on a narrow window. */}
            <div
              role="search"
              className={cn(
                "flex h-11 min-w-0 flex-1 cursor-text items-center gap-2.5 rounded-xl bg-surface-sunken pl-3.5 pr-1 md:w-[360px] md:flex-initial",
                !open && "md:hidden",
              )}
              onClick={(e) => {
                // A press on the box's padding: the input. From 768 a press on the lens too (an open field holding a
                // query, the focus elsewhere), anything but the input and the buttons. A phone's field does as before.
                const target = e.target as Element;
                const box = target === e.currentTarget || (wide && target !== input.current && !target.closest("button"));
                if (box) input.current?.focus();
              }}
              onMouseDown={(e) => {
                // From 768 a press on the field's own lens or padding keeps the focus in the input: else the input
                // blurs to the page before the click lands, and an empty field closes on that blur. The input and
                // the buttons press as usual. A phone's field does as before.
                if (!wide) return;
                const target = e.target as Element;
                if (target === input.current || target.closest("button")) return;
                e.preventDefault();
              }}
              onFocus={() => setSearching(true)}
              onBlur={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                // The focus left: from 768 the field stays open only while it holds words (`open`), so a query emptied
                // later from outside closes it too. A phone draws the field always.
                setSearching(false);
              }}
            >
              <SearchIcon size={17} aria-hidden className="shrink-0 text-foreground-secondary" />
              <input
                ref={input}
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
                  if (e.key !== "Escape") return;
                  if (wide) {
                    e.preventDefault();
                    closeField();
                    return;
                  }
                  if (query === "") return;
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
                  // From 768 the cross clears and closes the field into its icon, as Library's (and as Escape); a
                  // phone's field is always drawn, so there it clears and keeps the focus in the field.
                  onClick={wide ? closeField : clear}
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
              <div data-part="tools" className="hidden items-center gap-2 md:flex">
                {tools}
              </div>
            )}
          </div>
        </div>

        <div role="tabpanel" id={panelId} aria-labelledby={discoverTabId(idBase, tab)} className="flex flex-col">
          {note && (
            <p data-part="note" className="text-balance pt-3 text-ui text-foreground-secondary max-md:hidden md:pt-3.5">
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
