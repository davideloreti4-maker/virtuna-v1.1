"use client";

import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import {
  PANEL_MAX,
  PANEL_MIN,
  PANEL_WIDTH_KEY,
  createPanelStore,
  panelFits,
  panelWidth,
  type PanelStore,
} from "@/lib/thread-next/side-panel";
import { cn } from "@/lib/utils";

/**
 * The desktop side panel of a thread (owner 2026-12-10: "i want the side panel for desktop too"; spec
 * `.scratch/sp/SPEC.md`, PR P; state and sizes in `lib/thread-next/side-panel.ts`). As the Claude desktop
 * app: sidebar | thread | panel. The main area becomes a row, the thread column (flex 1) and this panel at
 * its right, on the page's own ground with a 1px hairline between them, no radius, no shadow, no scrim. A
 * thread's details sheet (`AnswerSheet`) draws into it when the main area is 960 wide or more; narrower,
 * and on a phone, the sheet is the dialog or the bottom sheet it was.
 *
 * Two parts, so a page lays itself out: `SidePanelHost` (around the thread: the sheets inside it dock) and
 * `SidePanel` (the panel, the row's last child; it measures the row, which is the main area). The audience
 * rail of the old look (`home-page-layout.tsx`, flag off) was the first version of this: the panel takes its
 * resize handle (drag the hairline, double-click or Home resets, arrows step) and its stored width.
 */

export interface SidePanelValue {
  store: PanelStore;
  /** Inside a thread: its details dock (Home's chat, /dev/answers). Off on Home's start screen. */
  enabled: boolean;
  /** The main area fits the panel (960 and up); null until the panel has measured it. */
  fits: boolean | null;
  /** The panel's inside, where a docked sheet draws; null until the panel has mounted. */
  body: HTMLElement | null;
  /** The main area's width, as the panel measures it. */
  main: number | null;
  setMain(width: number): void;
  setBody(node: HTMLElement | null): void;
}

/** Null outside a thread: a sheet there is the dialog or the bottom sheet, as before. */
export const SidePanelContext = createContext<SidePanelValue | null>(null);

export function useSidePanel(): SidePanelValue | null {
  return useContext(SidePanelContext);
}

/**
 * Around a thread. `closeOn`: values that close the panel when one changes (the thread switch signal: a
 * past thread opened, a new chat), told in the commit that changes it, so the panel closes before the
 * composer wipes the thread. Turning `enabled` off (the thread gives way to Home) closes it too. A page
 * leaving unmounts the host and the panel with it.
 */
export function SidePanelHost({
  enabled,
  closeOn = [],
  children,
}: {
  enabled: boolean;
  closeOn?: readonly unknown[];
  children: React.ReactNode;
}) {
  const [store] = useState(createPanelStore);
  const [main, setMain] = useState<number | null>(null);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const fits = main === null ? null : panelFits(main);

  // The thread switched, or docking went off: whatever is in the panel closes (its caller's own close).
  const closeKey = closeOn.map(String).join("\u0000");
  const lastClose = useRef(closeKey);
  useLayoutEffect(() => {
    if (lastClose.current === closeKey) return;
    lastClose.current = closeKey;
    store.closeAll();
  }, [closeKey, store]);
  useLayoutEffect(() => {
    if (!enabled) store.closeAll();
  }, [enabled, store]);

  const value = useMemo<SidePanelValue>(
    () => ({ store, enabled, fits, body, main, setMain, setBody }),
    [store, enabled, fits, body, main, setMain, setBody],
  );
  return <SidePanelContext.Provider value={value}>{children}</SidePanelContext.Provider>;
}

/**
 * Re-opens, in a part that has just mounted, the detail the panel was showing when the part's earlier copy
 * left (the fold: the live turn gives way to its persisted copy; `lib/thread-next/side-panel.ts`). `keys`
 * are the titles of the sheets the part can open, `onAdopt` opens the one at that index (as a tap on it
 * would, with no button to hand the focus back to). Once, on mount; nothing outside a thread.
 */
export function useAdoptDetail(keys: readonly string[], onAdopt: (index: number) => void): void {
  const store = useContext(SidePanelContext)?.store ?? null;
  const latest = useRef({ keys, onAdopt });
  useLayoutEffect(() => {
    latest.current = { keys, onAdopt };
  });
  useLayoutEffect(() => {
    if (!store) return;
    const index = store.adopt(latest.current.keys);
    if (index >= 0) latest.current.onAdopt(index);
  }, [store]);
}

/** Reads the creator's stored width; none (or storage blocked): null, the panel takes half. */
function storedWidth(): number | null {
  try {
    const value = Number(window.localStorage.getItem(PANEL_WIDTH_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function storeWidth(width: number | null): void {
  try {
    if (width === null) window.localStorage.removeItem(PANEL_WIDTH_KEY);
    else window.localStorage.setItem(PANEL_WIDTH_KEY, String(width));
  } catch {
    // Storage blocked: the width still holds for this visit.
  }
}

/** One arrow press on the handle moves the edge this far (the rail's step). */
const STEP = 16;

/**
 * The panel: the row's last child, at its right. Shut, it is 0 wide (the thread has the row); open, it
 * slides in from the right while the thread column narrows (its width eases over 220 ms, its inside, as
 * wide as it will be, rides its left edge; reduced motion: at once). A drag on the hairline sets the width
 * (no easing then: the edge follows the pointer). Never on a phone, and not while docking is off.
 */
export function SidePanel({ className }: { className?: string }) {
  const panel = useContext(SidePanelContext);
  if (!panel) throw new Error("SidePanel needs a SidePanelHost around it");
  const { store, enabled, fits, main, setMain, setBody } = panel;
  const shown = useSyncExternalStore(store.subscribe, store.shown, () => false);
  const open = enabled && fits === true && shown;

  // The main area is the row this panel stands in. Measured before the first paint, then on every change
  // of the row (the sidebar collapsing or expanding moves <main>'s edge, so a panel that was a dialog can
  // dock) and of the window.
  const aside = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const row = aside.current?.parentElement;
    if (!row) return;
    const measure = () => setMain(Math.round(row.getBoundingClientRect().width));
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(row);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [setMain]);

  // The creator's width. Read once, as the panel mounts: the first render is the same on the server and the
  // client either way, since the width only counts once the main area is measured (after mount).
  const [chosen, setChosen] = useState<number | null>(() => (typeof window === "undefined" ? null : storedWidth()));
  const width = main === null ? PANEL_MIN : panelWidth(main, chosen);

  const drag = useRef<{ x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const choose = (next: number | null) => {
    setChosen(next);
    storeWidth(next);
  };

  return (
    <aside
      ref={aside}
      data-part="side-panel"
      data-open={open ? "" : undefined}
      aria-label="Details"
      // Shut: 0 wide, empty but for its handle, and out of a screen reader's reach. Not `inert`: a docked
      // sheet takes the focus in the commit that opens it, before this panel has re-rendered as open.
      aria-hidden={open ? undefined : true}
      className={cn(
        "relative h-full min-h-0 shrink-0 overflow-hidden max-md:hidden",
        !enabled && "hidden",
        !dragging && "motion-safe:transition-[width] motion-safe:duration-[220ms] motion-safe:ease-[var(--ease-out-quart)]",
        className,
      )}
      style={{ width: open ? width : 0 }}
    >
      <div className="relative flex h-full min-h-0 flex-col border-l border-border bg-background" style={{ width }}>
        {/* The resize handle rides the hairline (the rail's): an 8px grab strip, a line drawn only on hover
            or focus, so the hairline stays the divider. Pointer capture keeps a drag that outruns the strip. */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the panel"
          aria-valuemin={PANEL_MIN}
          aria-valuemax={PANEL_MAX}
          aria-valuenow={width}
          tabIndex={open ? 0 : -1}
          data-part="side-panel-handle"
          className="group absolute inset-y-0 -left-px z-10 w-2 cursor-col-resize select-none outline-none"
          onPointerDown={(e) => {
            e.preventDefault(); // no text selection starts under the drag
            drag.current = { x: e.clientX, width };
            setDragging(true);
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || main === null) return;
            // The panel sits on the right edge: dragging left widens it.
            setChosen(panelWidth(main, d.width + (d.x - e.clientX)));
          }}
          onPointerUp={(e) => {
            if (!drag.current) return;
            drag.current = null;
            setDragging(false);
            storeWidth(width);
            e.currentTarget.releasePointerCapture?.(e.pointerId);
          }}
          onDoubleClick={() => choose(null)}
          onKeyDown={(e) => {
            if (main === null) return;
            const next =
              e.key === "ArrowLeft"
                ? panelWidth(main, width + STEP)
                : e.key === "ArrowRight"
                  ? panelWidth(main, width - STEP)
                  : e.key === "Home"
                    ? null
                    : undefined;
            if (next === undefined) return;
            e.preventDefault();
            choose(next);
          }}
        >
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-px bg-transparent transition-colors group-hover:bg-border-hover group-focus-visible:bg-border-hover"
          />
        </div>
        <div ref={setBody} data-part="side-panel-body" className="flex min-h-0 flex-1 flex-col" />
      </div>
    </aside>
  );
}
