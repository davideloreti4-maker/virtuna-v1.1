/**
 * side-panel.ts — the desktop side panel of a thread (owner 2026-12-10: "i want the side panel for desktop
 * too"; spec `.scratch/sp/SPEC.md`, PR P). On a desk wide enough, a thread's details (a pack row's sheet, a
 * script's or a remix's "How to film it") open in a panel docked beside the thread, as the Claude desktop
 * app's: sidebar | thread | panel. This file is its state and its sizes; the panel is drawn by
 * `components/thread-next/side-panel.tsx` and filled by `AnswerSheet`. No React.
 *
 * One detail at a time. The `AnswerSheet` that shows in the panel claims it (`claim`); a second one that
 * claims it takes its place, and the first is told to close (its caller's own `onOpenChange(false)`, so the
 * row that opened it is no longer marked open).
 *
 * THE FOLD (spec rule 6; read `open-sheets.ts` first). A sheet lives in the turn it was opened from. When a
 * run folds into the thread, the live turn makes way for its persisted copy, a new element, so a sheet
 * opened on the live turn unmounts with it. A dialog makes the fold wait for it (`open-sheets.ts`), which
 * is fine for a layer that is closed in seconds; a docked panel stays open for minutes while the creator
 * keeps working in the thread, and a fold that waits for it would hold the thread's history (and every
 * follow-up behind it) for as long. So a docked sheet does not make the fold wait. Instead the panel keeps
 * its place across the swap: the sheet that leaves while open (`release("left")`) leaves its key behind
 * (`orphan`), and the copy of the turn that replaces it takes it up again (`adopt`) as it mounts, opening
 * the same detail (the key is the sheet's title: the hook's line, "How to film it", the same in both
 * copies). The swap is one commit (the composer applies the read and resets the run together), and the
 * new copy's layout effects run after the old one's cleanups in it, so the panel is re-filled before the
 * browser paints: it never closes, and its content is the persisted turn's, live again (a test started
 * there keeps reporting). A key nobody takes up within `ORPHAN_MS` closes the panel (the turn went away
 * for good: a page flip, a version flip, a run that replaced it).
 */

/** The main area's width (the window less the sidebar) from which a thread's details dock (spec rule 2). */
export const PANEL_FIT = 960;
/** The panel's width: half the main area by default, never under 380 nor over 720 (spec rule 3). */
export const PANEL_MIN = 380;
export const PANEL_MAX = 720;
/** The thread column keeps at least this much beside the panel (spec rule 3: "min ~420"). */
export const THREAD_MIN = 420;
/** The creator's own width, kept across visits (the rail's `virtuna:rail-width`, the same way). */
export const PANEL_WIDTH_KEY = "virtuna:panel-width";
/**
 * How long a key left at the fold waits to be taken up. The copy that takes it up mounts in the same commit
 * (see the header), so this only bounds how long an empty frame shows when nothing does.
 */
export const ORPHAN_MS = 100;

/** Whether a main area this wide docks the panel. */
export function panelFits(main: number): boolean {
  return main >= PANEL_FIT;
}

/**
 * The panel's width in a main area `main` wide: the creator's `chosen` width (none: half), clamped to
 * [PANEL_MIN, PANEL_MAX] and to what leaves the thread its THREAD_MIN.
 */
export function panelWidth(main: number, chosen: number | null): number {
  const most = Math.max(PANEL_MIN, Math.min(PANEL_MAX, main - THREAD_MIN));
  const want = chosen ?? main / 2;
  return Math.round(Math.min(most, Math.max(PANEL_MIN, want)));
}

/** The sheet in the panel: its key (its title) and how to close it (its caller's `onOpenChange(false)`). */
export interface PanelOwner {
  readonly key: string;
  close(): void;
}

/** How a sheet leaves the panel: closed (by the creator, its caller, or another detail), or unmounted while open. */
export type PanelLeave = "closed" | "left";

export interface PanelClaim {
  /** Leave the panel. `hadFocus`: the focus was in the panel then (taken up again with the key). */
  release(how: PanelLeave, hadFocus: boolean): void;
  /** The heading should take the focus: a detail opened, or one taken up after the fold that had it. */
  focus: boolean;
}

export interface PanelStore {
  /** Something is in the panel, or a key left at the fold waits to be taken up (the frame stays). */
  shown(): boolean;
  claim(owner: PanelOwner): PanelClaim;
  /** The index in `keys` of the key left at the fold, once (a second caller gets -1); -1 when none. */
  adopt(keys: readonly string[]): number;
  /** Close whatever is in the panel and forget any key left at the fold (a thread switch, a new chat). */
  closeAll(): void;
  subscribe(listener: () => void): () => void;
}

export function createPanelStore(): PanelStore {
  let owner: PanelOwner | null = null;
  let orphan: {
    key: string;
    hadFocus: boolean;
    taken: boolean;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of [...listeners]) listener();
  };
  const forget = () => {
    if (orphan) clearTimeout(orphan.timer);
    orphan = null;
  };

  return {
    shown: () => owner !== null || orphan !== null,
    claim(next) {
      // Taken up after the fold: the focus goes back to the panel only if it was there.
      const focus = orphan && orphan.key === next.key ? orphan.hadFocus : true;
      forget();
      const before = owner;
      owner = next;
      tell();
      // Another detail opened: the one it replaces is closed by its own caller.
      if (before && before !== next) before.close();
      return {
        focus,
        release(how, hadFocus) {
          if (owner !== next) return;
          owner = null;
          if (how === "left") {
            const timer = setTimeout(() => {
              if (orphan?.timer !== timer) return;
              orphan = null;
              tell();
            }, ORPHAN_MS);
            orphan = { key: next.key, hadFocus, taken: false, timer };
          }
          tell();
        },
      };
    },
    adopt(keys) {
      if (!orphan || orphan.taken) return -1;
      const index = keys.indexOf(orphan.key);
      if (index >= 0) orphan.taken = true;
      return index;
    },
    closeAll() {
      const was = owner;
      const hadOrphan = orphan !== null;
      owner = null;
      forget();
      if (was || hadOrphan) tell();
      was?.close();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
