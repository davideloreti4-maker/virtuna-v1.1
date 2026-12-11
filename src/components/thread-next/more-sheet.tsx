"use client";

import * as React from "react";
import { PlatformLogo } from "@/components/brand/platform-logo";
import { useId } from "react";

import { getSkill, type ToolId } from "@/components/app/home/composer-controls";
import { DiscoverIcon, type ShellIcon } from "@/components/shell/icons";
import { PhoneSheetBar, SHEET_LINE, SHEET_NAME, SHEET_ROW, SHEET_ROW_TWO, SheetGlyph, SheetGroup } from "@/components/shell/phone-sheet";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

import { CheckIcon } from "./answer-icons";
import { BulbIcon, CloseIcon, DocIcon, LoopIcon, PenIcon, PersonIcon, PulseIcon, ScissorsIcon } from "./field-icons";
import { useReturnFocus } from "./use-return-focus";

/**
 * The skill menu (was More, spec 2026-11-20 §4.3; since 2026-11-26 the field has no skill pills, so
 * this lists every skill): each with one line, then the profile read. No price, no credits (owner
 * 2026-12-09: "remove credits everywhere"). The audience and the platform lens live in the audience
 * sheet, opened from the field's own audience control.
 *
 * On the phone it is the Claude app's sheet (owner 2026-12-10, measured on its sheets: `PhoneSheetBar`, the
 * skills as one card of its model picker's two-line rows, a check on the one in use, reading a file in its own
 * card; `MorePhoneBody`). From 768 up it is a popover standing on
 * the field's top edge, left-aligned with it, at the sheet's own phone width, so the drawn
 * content keeps its geometry: Radix Popover anchored to the field's outer element through
 * `anchorRef` (the one prop added to the planned interface; without it the sheet is used on
 * every width). Both are Radix layers: Escape and a tap outside close them. A tap on the field's
 * More button is such a tap outside: it closes the popover, and the field does not reopen it.
 */

/** The platform the next run is read for (the run lens). */
export type Lens = "tiktok" | "instagram" | "youtube";

export interface MoreSheetProps {
  open: boolean; onOpenChange(open: boolean): void;
  skills: ReadonlyArray<{ id: ToolId; label: string; line: string }>;  // SKILL_MENU
  /** The skill the next send uses (its row is marked); "chat" or absent: none. */
  selected?: ToolId;
  onSelectSkill(id: ToolId): void;                                      // closes the sheet
  onReadFile(): void;                                                   // the profile read: must click the evidence input synchronously
  /** @deprecated Ignored: the menu shows no price (owner 2026-12-09). Optional so a caller that still
   *  passes it compiles; drop it once none does. */
  readFilePrice?: number | null;
  /** The field's outer element (the same ref the field takes as `anchorRef`): on desktop the
   *  popover stands on it. Added to the planned props; absent, More is the bottom sheet. */
  anchorRef?: React.RefObject<HTMLElement | null>;
}

/** The skills More offers, in the drawn order, with the drawn lines (PROMISE_BY_TOOL in
 *  `v8/skills-panel.tsx`, shortened as the reference shows them).
 *  The account read is named as an action here ("Read my account"; the old look keeps "Your
 *  account"): the new look has a page, You, that lists the creator's accounts. */
export const MORE_SKILLS: ReadonlyArray<{ id: ToolId; label: string; line: string }> = [
  { id: "idea", label: getSkill("idea").label, line: "Get ideas for your audience" },
  { id: "explore", label: getSkill("explore").label, line: "Find outliers in your niche" },
  { id: "account", label: "Read my account", line: "See what works on your account" },
];

/** Every skill the menu lists, in order: the four Home leads with (Edit where the editor is open,
 *  the caller filters it), then the rest. Lines as Home's card and the menu draw them: each starts
 *  with what the creator gets to do, short enough for one line on a 360 phone (owner 2026-12-05). */
export const SKILL_MENU: ReadonlyArray<{ id: ToolId; label: string; line: string }> = [
  { id: "test", label: "Simulate", line: "See how your audience reacts" },
  { id: "edit", label: "Edit", line: "Turn a raw take into a video" },
  { id: "hooks", label: "Hooks", line: "Write scroll-stopping openings" },
  { id: "script", label: "Script", line: "Write a full script, timed" },
  { id: "remix", label: "Remix", line: "Rebuild a proven video" },
  ...MORE_SKILLS,
];

const ICON_BY_SKILL: Partial<Record<ToolId, ShellIcon>> = {
  test: PulseIcon,
  edit: ScissorsIcon,
  hooks: PenIcon,
  script: DocIcon,
  remix: LoopIcon,
  idea: BulbIcon,
  explore: DiscoverIcon,
  account: PersonIcon,
};

/** Named as drawn: where the content ships. */
const LENSES: ReadonlyArray<readonly [Lens, string]> = [
  ["tiktok", "TikTok"],
  ["instagram", "Instagram"],
  ["youtube", "YouTube"],
];

/** The platform for the next run, as a segmented control. More and the audience sheet both show it. */
export function LensControl({ lens, onLensChange }: { lens: Lens; onLensChange(lens: Lens): void }): React.JSX.Element {
  return (
    <div role="group" aria-label="Platform" className="mt-1 grid h-10 grid-cols-3 gap-0.5 rounded-lg bg-surface-sunken p-[3px]">
      {LENSES.map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={lens === id}
          onClick={() => onLensChange(id)}
          className={cn(
            "tap-44 flex items-center justify-center rounded-md text-reading font-[560] leading-none transition-colors duration-150",
            lens === id
              ? "bg-float text-foreground shadow-[var(--shadow-control)]"
              : "text-foreground-secondary hover:text-foreground",
          )}
        >
          <span className="flex items-center gap-1.5">
            <PlatformLogo platform={id} size={14} />
            {label}
          </span>
        </button>
      ))}
    </div>
  );
}

/** A row's leading icon on its sunken disc. */
function IconDisc({ icon: Icon }: { icon: ShellIcon }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-foreground">
      <Icon size={18} aria-hidden />
    </span>
  );
}

function Row({
  icon,
  label,
  line,
  selected = false,
  onClick,
}: {
  icon: ShellIcon;
  label: string;
  line: string;
  selected?: boolean;
  onClick: () => void;
}) {
  // Named for the skill alone, so "tap Ideas" finds it; its line is the description (final review 6).
  const id = useId();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-line`}
      aria-current={selected || undefined}
      className={cn(
        "-mx-1 flex min-h-[60px] w-[calc(100%+8px)] items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors duration-150 hover:bg-hover",
        selected && "bg-active hover:bg-active",
      )}
    >
      <IconDisc icon={icon} />
      <span className="min-w-0 flex-1">
        <span id={`${id}-name`} className="block text-ui font-[560] text-foreground">{label}</span>
        <span id={`${id}-line`} className={cn("block text-meta text-foreground-secondary", selected && LIT_QUIET)}>{line}</span>
      </span>
    </button>
  );
}

/* Dark: the lit row (white 15%) on the sheet's lighter fill leaves secondary text at 3.9:1, under
   the 4.5 floor; on the lit row the quiet words go to full strength instead
   (next-look-contrast.test.ts, "a lit row in a menu"). Light keeps them secondary (it passes). */
const LIT_QUIET = "dark:text-foreground";

function MoreBody({
  title,
  skills,
  onSelectSkill,
  onReadFile,
  selected,
  onOpenChange,
}: MoreSheetProps & { title: React.ReactNode }) {
  const close = () => onOpenChange(false);
  return (
    <>
      <div className="mt-1 flex h-11 items-center justify-between px-1">
        {title}
        <IconButton surface="card" aria-label="Close" onClick={close} className="h-8 w-8 [&_svg]:size-[15px]">
          <CloseIcon strokeWidth={2.6} aria-hidden />
        </IconButton>
      </div>

      <div className="flex flex-col">
        {skills.map((skill) => (
          <Row
            key={skill.id}
            icon={ICON_BY_SKILL[skill.id] ?? BulbIcon}
            label={skill.label}
            line={skill.line}
            selected={skill.id === selected}
            onClick={() => {
              onSelectSkill(skill.id);
              close();
            }}
          />
        ))}
        <Row
          icon={DocIcon}
          label="Read a file"
          line="Reads a person from a screenshot"
          onClick={() => {
            // First, inside the tap: the composer clicks its file input here, and iOS Safari
            // drops a picker opened after the gesture.
            onReadFile();
            close();
          }}
        />
      </div>

    </>
  );
}

/** A skill on the phone's sheet: the Claude app's model picker row (owner 2026-12-10, its sheets measured): two
 *  lines, the skill's glyph leading, a check on the one the next send uses. */
function PhoneRow({ icon: Icon, label, line, selected = false, onClick }: { icon: ShellIcon; label: string; line: string; selected?: boolean; onClick: () => void }) {
  const id = useId();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-line`}
      aria-current={selected || undefined}
      className={cn(SHEET_ROW, SHEET_ROW_TWO)}
    >
      <SheetGlyph>
        <Icon aria-hidden />
      </SheetGlyph>
      <span className="min-w-0 flex-1">
        <span id={`${id}-name`} className={SHEET_NAME}>{label}</span>
        <span id={`${id}-line`} className={SHEET_LINE}>{line}</span>
      </span>
      {selected && <CheckIcon size={18} aria-hidden className="-mr-0.5 shrink-0 text-foreground" />}
    </button>
  );
}

/** The phone's sheet body: the skills in one card, reading a file (an action, not a skill) in its own. */
function MorePhoneBody({ skills, onSelectSkill, onReadFile, selected, onOpenChange }: MoreSheetProps) {
  const close = () => onOpenChange(false);
  return (
    <>
      <SheetGroup glyphs>
        {skills.map((skill) => (
          <PhoneRow
            key={skill.id}
            icon={ICON_BY_SKILL[skill.id] ?? BulbIcon}
            label={skill.label}
            line={skill.line}
            selected={skill.id === selected}
            onClick={() => {
              onSelectSkill(skill.id);
              close();
            }}
          />
        ))}
      </SheetGroup>
      <SheetGroup glyphs>
        <PhoneRow
          icon={DocIcon}
          label="Read a file"
          line="Reads a person from a screenshot"
          onClick={() => {
            // First, inside the tap: the composer clicks its file input here, and iOS Safari
            // drops a picker opened after the gesture.
            onReadFile();
            close();
          }}
        />
      </SheetGroup>
    </>
  );
}

export function MoreSheet(props: MoreSheetProps): React.JSX.Element {
  const { open, onOpenChange, anchorRef } = props;
  const wide = useMediaQuery("(min-width: 768px)");
  const titleId = useId();

  // The menu opens from the field's button, not from a Radix trigger, so on close focus goes back to
  // what had it (`useReturnFocus`), unless something already took focus (the text, after a pick).
  const { sheetFocus, popoverFocus } = useReturnFocus();

  if (wide && anchorRef) {
    return (
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverAnchor virtualRef={anchorRef as React.RefObject<HTMLElement>} />
        <PopoverContent
          side="top"
          align="start"
          sideOffset={10}
          collisionPadding={12}
          aria-labelledby={titleId}
          {...popoverFocus}
          className="z-[var(--z-modal)] max-h-[var(--radix-popover-content-available-height)] w-[393px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl border-0 bg-float p-0 px-4 pb-4 pt-1 text-foreground shadow-[var(--shadow-float)]!"
        >
          <MoreBody
            {...props}
            title={
              <h2 id={titleId} className="text-title font-[640] text-foreground">
                Skills
              </h2>
            }
          />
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
        {...sheetFocus}
        bar={<PhoneSheetBar title="Skills" />}
      >
        <MorePhoneBody {...props} />
      </SheetContent>
    </Sheet>
  );
}
