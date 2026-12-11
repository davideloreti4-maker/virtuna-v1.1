"use client";

import * as React from "react";
import { PlatformLogo, platformIdOf } from "@/components/brand/platform-logo";
import { useId } from "react";

import { DESKTOP_MENU, DESKTOP_MENU_ITEM_TWO, DESKTOP_MENU_LINE, DESKTOP_MENU_SEPARATOR } from "@/components/shell/desktop-menu";
import { PlusIcon } from "@/components/shell/icons";
import { PhoneSheetBar, SHEET_CHEVRON, SHEET_LINE, SHEET_NAME, SHEET_ROW, SHEET_ROW_TWO, SHEET_SECTION, SheetGroup } from "@/components/shell/phone-sheet";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import type { Audience } from "@/lib/audience/audience-types";
import { audienceChoices, type AudienceChoice } from "@/lib/thread-next/audience-choices";
import { cn } from "@/lib/utils";

import { CheckIcon } from "./answer-icons";
import { ChevronIcon } from "./field-icons";
import { LensControl, type Lens } from "./more-sheet";
import { useReturnFocus } from "./use-return-focus";

/**
 * The audience sheet (spec 2026-11-23 §4): who the next run is for, and the platform it is read
 * for. It replaces the old picker under the new look, opened from the field's audience control on
 * Home and from the "Audience" row of the thread's More sheet.
 *
 * On the phone it is the Claude app's sheet, laid out as its model picker (owner 2026-12-10, measured:
 * `AudiencePhoneBody`). From 768 up, when the caller hands it an element to stand on
 * (`anchorRef`), it is a popover on that element: above it in a thread, below it on Home
 * (`side`), where the field sits near the top of the page. Both are Radix layers: Escape and a tap
 * outside close them. It opens from plain buttons, so it hands focus back itself
 * (`useReturnFocus`); when what opened it has left the page (More's row), focus goes to the
 * field's text.
 *
 * Kept simple, as the Claude app's model picker (owner 2026-12-09: "make audience really simple,
 * same Claude style … and something to add"): the audiences as a plain list (the name, what it is
 * modeled on, a check on the one in use) with no rules between them, then one clear add row.
 */

export interface AudienceSheetProps {
  open: boolean; onOpenChange(open: boolean): void;
  audiences: Audience[]; selectedId: string | null;
  onSelect(audience: Audience): void;          // the caller closes the sheet
  onNewAudience(): void;
  lens: Lens; onLensChange(lens: Lens): void;
  note?: string | null;                        // the quiet line under the platform control
  anchorRef?: React.RefObject<HTMLElement | null>;   // from 768: the popover stands on this element
  side?: "top" | "bottom";                     // default "top" (a thread); Home passes "bottom"
}

/** An audience on the desktop menu: the model picker's two-line row (`DESKTOP_MENU_ITEM_TWO`), the name over what
 *  it is modeled on, a check on the one in use. */
function ChoiceRow({ choice, onSelect }: { choice: AudienceChoice; onSelect(audience: Audience): void }) {
  // Named for the audience alone, so "tap @nia" finds it; what it is modeled on is the description.
  const id = useId();
  return (
    <button
      type="button"
      aria-pressed={choice.selected}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-line`}
      onClick={() => onSelect(choice.audience)}
      className={DESKTOP_MENU_ITEM_TWO}
    >
      <span className="min-w-0 flex-1">
        <span id={`${id}-name`} className="block truncate">{choice.audience.name}</span>
        <span id={`${id}-line`} className={cn(DESKTOP_MENU_LINE, "flex items-center gap-1.5")}>
          {choice.audience.source_account_id && platformIdOf(choice.audience.platform) && (
            <PlatformLogo platform={platformIdOf(choice.audience.platform)!} size={13} />
          )}
          <span className="min-w-0 truncate">{choice.line}</span>
        </span>
      </span>
      {choice.selected && <CheckIcon size={16} aria-hidden />}
    </button>
  );
}

/** The add row, after the list and a separator: a 16 "+" and the words. Its line says what adding means (the
 *  accessible description). */
function NewAudienceRow({ onClick }: { onClick: () => void }) {
  const id = useId();
  return (
    <button
      type="button"
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-line`}
      onClick={onClick}
      className={DESKTOP_MENU_ITEM_TWO}
    >
      <PlusIcon size={16} aria-hidden />
      <span className="min-w-0 flex-1">
        <span id={`${id}-name`} className="block">New audience</span>
        <span id={`${id}-line`} className={DESKTOP_MENU_LINE}>Connect an account or describe one</span>
      </span>
    </button>
  );
}

/** The desktop popover's body, as Claude desktop's menu (spec 2026-12-11 popup polish part 2): the audiences, the
 *  add row, then the platform control (a control, kept as it is) under its label. No title and no ✕ (Claude's menus
 *  have neither): the layer is named "Audience" for a screen reader, and Escape or a press outside closes it. */
function AudienceBody({
  audiences,
  selectedId,
  onSelect,
  onNewAudience,
  lens,
  onLensChange,
  note,
}: AudienceSheetProps) {
  const choices = audienceChoices(audiences, selectedId);
  return (
    <>
      <div>
        {choices.map((choice) => (
          <ChoiceRow key={choice.audience.id} choice={choice} onSelect={onSelect} />
        ))}
        <div aria-hidden className={DESKTOP_MENU_SEPARATOR} />
        <NewAudienceRow onClick={onNewAudience} />
      </div>

      <div aria-hidden className={DESKTOP_MENU_SEPARATOR} />
      {/* A heading one level under the sheet's title (the phone sheet's title is h2; this popover shows none and
          is named by its label). Not
          "Platform": every row above already names one (where it was modelled), so that read as
          a filter on the list. This is the platform the next run is tested for ("Testing for": Test for
          Simulate, owner 2026-12-08, D5). */}
      <h3 className="px-2 pb-1 pt-1.5 text-meta font-[560] text-foreground-secondary">Testing for</h3>
      <div className="px-0.5 pb-1">
        <LensControl lens={lens} onLensChange={onLensChange} />
      </div>
      {note && <p className="px-2 pb-1.5 text-meta text-foreground-secondary">{note}</p>}
    </>
  );
}

/** An audience on the phone's sheet: the Claude app's model picker row (owner 2026-12-10, its sheets measured):
 *  the name, what it is modeled on under it, a check on the one in use. */
function PhoneChoiceRow({ choice, onSelect }: { choice: AudienceChoice; onSelect(audience: Audience): void }) {
  const id = useId();
  const platform = choice.audience.source_account_id ? platformIdOf(choice.audience.platform) : null;
  return (
    <button
      type="button"
      aria-pressed={choice.selected}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-line`}
      onClick={() => onSelect(choice.audience)}
      className={cn(SHEET_ROW, SHEET_ROW_TWO)}
    >
      <span className="min-w-0 flex-1">
        <span id={`${id}-name`} className={cn(SHEET_NAME, "truncate")}>{choice.audience.name}</span>
        <span id={`${id}-line`} className={cn(SHEET_LINE, "flex items-center gap-1.5")}>
          {platform && <PlatformLogo platform={platform} size={13} />}
          <span className="min-w-0 truncate">{choice.line}</span>
        </span>
      </span>
      {choice.selected && <CheckIcon size={18} aria-hidden className="-mr-0.5 shrink-0 text-foreground" />}
    </button>
  );
}

/** The phone's sheet body: the audiences in one card, the add row in its own (the app's "More models"), then
 *  the platform the next run is tested for. */
function AudiencePhoneBody({ audiences, selectedId, onSelect, onNewAudience, lens, onLensChange, note }: AudienceSheetProps) {
  const choices = audienceChoices(audiences, selectedId);
  const id = useId();
  return (
    <>
      <SheetGroup>
        {choices.map((choice) => (
          <PhoneChoiceRow key={choice.audience.id} choice={choice} onSelect={onSelect} />
        ))}
      </SheetGroup>
      <SheetGroup>
        <button
          type="button"
          aria-labelledby={`${id}-name`}
          aria-describedby={`${id}-line`}
          onClick={onNewAudience}
          className={cn(SHEET_ROW, SHEET_ROW_TWO)}
        >
          <span className="min-w-0 flex-1">
            <span id={`${id}-name`} className={SHEET_NAME}>New audience</span>
            <span id={`${id}-line`} className={SHEET_LINE}>Connect an account or describe one</span>
          </span>
          <ChevronIcon size={18} aria-hidden className={SHEET_CHEVRON} />
        </button>
      </SheetGroup>
      {/* "Testing for", one level under the sheet's title (see `AudienceBody`). */}
      <h3 className={SHEET_SECTION}>Testing for</h3>
      <LensControl lens={lens} onLensChange={onLensChange} />
      {note && <p className="mt-2 px-5 text-meta text-foreground/80">{note}</p>}
    </>
  );
}

export function AudienceSheet(props: AudienceSheetProps): React.JSX.Element {
  const { open, onOpenChange, anchorRef, side } = props;
  const wide = useMediaQuery("(min-width: 768px)");
  const focus = useReturnFocus(() => anchorRef?.current?.querySelector("textarea") ?? null);

  if (wide && anchorRef) {
    return (
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverAnchor virtualRef={anchorRef as React.RefObject<HTMLElement>} />
        <PopoverContent
          side={side ?? "top"}
          align="start"
          sideOffset={10}
          collisionPadding={12}
          aria-label="Audience"
          {...focus.popoverFocus}
          // The menu's surface. A width of its own (Claude's model picker's): an audience's name can run
          // long and truncates, and the platform control fills it.
          className={cn(
            "z-[var(--z-modal)] max-h-[var(--radix-popover-content-available-height)] w-[300px] max-w-[calc(100vw-24px)] overflow-y-auto p-0",
            DESKTOP_MENU,
          )}
        >
          <AudienceBody {...props} />
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        {...focus.sheetFocus}
        // The phone's sheet scrolls its content under the bar: a creator with many audiences can outgrow the screen.
        bar={<PhoneSheetBar title="Audience" />}
      >
        <AudiencePhoneBody {...props} />
      </SheetContent>
    </Sheet>
  );
}
