"use client";

import Link from "next/link";
import * as React from "react";

import { GearSix } from "@phosphor-icons/react";

import { EARN } from "@/components/shell/nav-config";
import { ChevronIcon } from "@/components/thread-next/field-icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * A row that opens something, on Profile's cards: tinted on a desk's hover, 8 wider than the row either side
 * (Audience's group rows', Library's and the Watchlist's tint), so the words stay where they were; a pointer.
 */
export const PRESSABLE = "-mx-2 cursor-pointer rounded-xl px-2 transition-colors duration-150 [@media(hover:hover)]:hover:bg-hover";

/*
 * The settings family on a phone (Profile, Settings, Earn): the Claude iOS app's Settings, measured on the
 * owner's screenshots (2026-12-10). Phone only (`max-md:`); a desk keeps its look until its own pass.
 * - Section label: 15 regular, the light warm grey (#c3c2b7 there; 80% of the ink here), in line with the
 *   cards' words (20 in), 30 under the card above and 14 over its card (cap to edge).
 * - Card: 20 from the screen's sides, rows 20 in, no padding above or below, 16 between cards.
 * - A row: its name 17 regular; what it holds 15 in the light grey under it (a two-line row, 74 tall) or
 *   nothing (one line, 52 tall); a chevron at 50% of the ink (#898781 there).
 * - A row that leads somewhere has the app's leading glyph: 20 at the light grey, 22 in, its words 60 in,
 *   and its hairline starts at its words (a row without a glyph: the card's 20).
 */
export const SECTION_HEADING =
  "mb-2 mt-[18px] text-ui font-[640] text-foreground max-md:mb-[9px] max-md:mt-[25px] max-md:px-5 max-md:font-normal! max-md:text-foreground/80";
/** The drawing's `.card` of rows: 24 radius, 18 at the sides, 4 above and below (a phone: 20, none). */
export const LIST_CARD = "px-[18px] py-1 max-md:px-5 max-md:py-0";
/** A row's name. The phone's regular weight is `!`: globals.css remaps any class holding `font-[640]` to the dark
 *  weight in an unlayered rule, which beats every utility but an important one. */
export const ROW_LABEL = "text-title font-[640] text-foreground max-md:text-lead max-md:font-normal!";
/** What a row holds, under its name. */
export const ROW_VALUE = "text-ui text-foreground-secondary max-md:text-foreground/80";
/** A row's chevron or trailing glyph. */
export const ROW_TRAIL = "shrink-0 text-foreground-muted max-md:text-foreground/50";
/** A closed two-line row's height: 64 at least; a phone's 14 over its name and 13 under its line (74). */
export const TWO_LINE = "min-h-16 py-3.5 max-md:min-h-0 max-md:pb-[13px] max-md:pt-[14px]";
/** A one-line row: 64 at least; a phone's 52. */
export const ONE_LINE = "min-h-16 py-3.5 max-md:min-h-0 max-md:py-[14px]";

/** A row's leading glyph, phone only (a desk's rows have none yet): 20, 2 in from the row's start, 18 to its words. */
export function RowGlyph({ children }: { children: React.ReactNode }) {
  return (
    <span aria-hidden data-part="row-glyph" className="ml-0.5 mr-1.5 flex size-5 shrink-0 items-center justify-center text-foreground/80 md:hidden [&_svg]:size-5">
      {children}
    </span>
  );
}

/**
 * A card's list of rows: a desk's hairlines between the rows, the card's full width; a phone's start where
 * the rows' words do (`glyphs`: 40 in, after the leading glyph; else at the card's 20).
 */
export function RowList({ glyphs = false, children, className }: { glyphs?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <ul className={cn("divide-y divide-border max-md:divide-y-0", className)}>
      {React.Children.toArray(children).map((child, i) => (
        <li key={i} className="relative">
          {i > 0 && <span aria-hidden data-part="row-hairline" className={cn("absolute right-0 top-0 h-px bg-border md:hidden", glyphs ? "left-10" : "left-0")} />}
          {child}
        </li>
      ))}
    </ul>
  );
}

/**
 * The parts every row of Profile shares (plan 2026-11-24-you; drawing `.row`, `.open`, `.btns`): a
 * closed row is one button (its name, what is saved in two lines at most or a quiet "Add", a chevron),
 * at least 64 tall (a phone's: see above); an open row ends in Cancel and Save, 44 tall, the count at the left.
 */
export function RowButton({
  label,
  value,
  onOpen,
  buttonRef,
  glyph,
}: {
  label: string;
  value: string | null;
  onOpen(): void;
  buttonRef?: React.Ref<HTMLButtonElement>;
  glyph?: React.ReactNode;
}) {
  return (
    <button ref={buttonRef} type="button" onClick={onOpen} className={cn("flex w-[calc(100%+16px)] items-center gap-3 text-left", TWO_LINE, PRESSABLE)}>
      {glyph && <RowGlyph>{glyph}</RowGlyph>}
      <span className="min-w-0 flex-1">
        <span className={cn("block", ROW_LABEL)}>{label}</span>
        {/* The leading space keeps the button's name "About you Add", not "About youAdd". */}
        <span className={cn("mt-0.5 line-clamp-2", value ? ROW_VALUE : "text-ui text-foreground-muted")}> {value ?? "Add"}</span>
      </span>
      <ChevronIcon size={18} aria-hidden className={ROW_TRAIL} />
    </button>
  );
}

/** A row of the last card: its name and a chevron, to a page; at least 64 tall (a phone's 52, with its glyph). */
function LinkRow({ href, label, glyph }: { href: string; label: string; glyph: React.ReactNode }) {
  return (
    <Link href={href} className={cn("flex items-center gap-3", ONE_LINE, PRESSABLE)}>
      <RowGlyph>{glyph}</RowGlyph>
      <span className={cn("flex-1", ROW_LABEL)}>{label}</span>
      <ChevronIcon size={18} aria-hidden className={ROW_TRAIL} />
    </Link>
  );
}

/**
 * The page's last card: "Settings", to Settings (appearance, log out), and with `earn` the row "Earn" above
 * it (plan 2026-11-24-earn; its name alone, nothing at the right). The You page and the anonymous
 * visitor's card page both end with it, so on the phone Settings is a row there as well as in the menu.
 * The visitor's card holds Settings alone: without an account there is no link to earn with.
 */
export function SettingsRow({ earn = false }: { earn?: boolean }) {
  const settings = <LinkRow href="/settings" label="Settings" glyph={<GearSix />} />;
  return (
    <Card className={cn("mt-[18px] max-md:mt-4", LIST_CARD)}>
      {earn ? (
        <RowList glyphs>
          <LinkRow href={EARN.href} label={EARN.label} glyph={<EARN.icon />} />
          {settings}
        </RowList>
      ) : (
        settings
      )}
    </Card>
  );
}

/** A failed save or a refused photo or connect: in ink (no colour), announced. */
export function ErrorLine({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="mt-2 px-0.5 text-meta font-[560] text-foreground">
      {children}
    </p>
  );
}

/** The drawing's `.btn`: 44 tall, 20 at the sides, 15 (its corners are the button's own, radius 10). */
export const ROW_BUTTON = "px-5 text-ui";

/**
 * Cancel and Save. `aria-disabled`, never `disabled`, while a save is out or there is nothing to
 * save: a disabled button would drop the focus, and it stays in the tab order saying why it waits.
 */
export function EditorActions({ count, countId, busy, saveDisabled = false, onCancel, onSave }: {
  count?: string;
  countId?: string;
  busy: boolean;
  saveDisabled?: boolean;
  onCancel(): void;
  onSave(): void;
}) {
  const holds = busy || saveDisabled;
  return (
    <div className="mt-3 flex items-center gap-2">
      <span id={countId} className="mr-auto text-meta tabular-nums text-foreground-secondary">
        {count}
      </span>
      <Button type="button" variant="quiet" aria-disabled={busy || undefined} onClick={() => { if (!busy) onCancel(); }} className={ROW_BUTTON}>
        Cancel
      </Button>
      <Button
        type="button"
        variant="primary"
        aria-disabled={holds || undefined}
        aria-busy={busy || undefined}
        onClick={() => { if (!holds) onSave(); }}
        className={cn(ROW_BUTTON, "aria-disabled:opacity-40")}
      >
        Save
      </Button>
    </div>
  );
}

/** Cancel alone, for the rows a tap saves (Niche, Goal). */
export function CancelButton({ busy, onCancel }: { busy: boolean; onCancel(): void }) {
  return (
    <div className="mt-2 flex justify-end">
      <Button type="button" variant="quiet" aria-disabled={busy || undefined} onClick={() => { if (!busy) onCancel(); }} className={ROW_BUTTON}>
        Cancel
      </Button>
    </div>
  );
}

/** Escape anywhere inside an open row cancels it, unless a save is out. */
export function cancelOnEscape(busy: boolean, onCancel: () => void) {
  return (e: React.KeyboardEvent) => {
    // Escape that dismisses a composition candidate (an IME) belongs to the field, not to the row.
    if (e.key !== "Escape" || busy || e.nativeEvent.isComposing) return;
    e.preventDefault();
    onCancel();
  };
}
