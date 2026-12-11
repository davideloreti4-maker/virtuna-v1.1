"use client";

import * as React from "react";
import { useId } from "react";

import type { ToolId } from "@/components/app/home/composer-controls";
import { MD_DESKTOP_MENU, MD_DESKTOP_MENU_ITEM_TWO } from "@/components/shell/desktop-menu";
import { DiscoverIcon, type ShellIcon } from "@/components/shell/icons";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

import { BulbIcon, DocIcon, LoopIcon, PenIcon, PersonIcon, PulseIcon } from "./field-icons";
import { MORE_SKILLS } from "./more-sheet";

/**
 * The "/" menu (new look, Home plan 2026-11-23): what typing "/" in the field offers. The
 * seven skills, as Home's cards and More's rows name them, each with its line. No price, no credits
 * (owner 2026-12-09), no heading, no group labels, no command hints. It replaces the legacy skill
 * list under the flag; flag off the legacy list stays.
 *
 * A Radix popover standing on the field's outer element (`anchorRef`): above the docked field in a
 * thread, below the field on Home (`side`). It never takes the focus, so typing goes on in the
 * field and filters the list (`query`, the text after "/"). It lives exactly as long as the text
 * starts with "/": a tap outside does not close it, and Escape and Enter are the composer's. Enter
 * takes the first listed row, which is marked (`data-enter`) and drawn as the highlighted one.
 *
 * The phone and the desktop draw the same markup. From 768 up it is Claude desktop's menu (spec 2026-12-11 popup
 * polish part 2), through the `md:` forms of `shell/desktop-menu.ts` only, so the phone stays as it is: the model
 * picker's two-line rows, the skill's bare 16 icon in the light grey (the phone's disc dissolves), a fixed width so
 * the menu does not jump as the typed query filters it.
 */

export interface SlashSkill { id: ToolId; label: string; line: string; words: readonly string[] }

/** What "/" offers, in order: the four of Home's cards, then More's three. `words` are what a
 *  typed "/query" may start (the legacy commands among them, so "/test" and "/ideas" still land). */
export const SLASH_SKILLS: ReadonlyArray<SlashSkill> = [
  { id: "test", label: "Simulate", line: "See how your audience reacts", words: ["simulate", "test", "video"] },
  { id: "hooks", label: "Hooks", line: "Write scroll-stopping openings", words: ["hooks"] },
  { id: "script", label: "Script", line: "Write a full script, timed", words: ["script"] },
  { id: "remix", label: "Remix", line: "Rebuild a proven video", words: ["remix"] },
  ...MORE_SKILLS.map((skill) => ({ ...skill, words: [skill.id === "idea" ? "ideas" : skill.id] })),
];

/** The skills a typed "/query" matches. "" matches all, in order. Otherwise the names that start
 *  with it come first, then those that only contain it: "/i" means Ideas, not the i in Simulate
 *  (Enter takes the first). */
export function slashMatches(query: string): SlashSkill[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...SLASH_SKILLS];
  const starts = (skill: SlashSkill) => skill.label.toLowerCase().startsWith(q) || skill.words.some((word) => word.startsWith(q));
  const hits = SLASH_SKILLS.filter((skill) => starts(skill) || skill.label.toLowerCase().includes(q));
  return [...hits.filter(starts), ...hits.filter((skill) => !starts(skill))];
}

const ICON_BY_SKILL: Partial<Record<ToolId, ShellIcon>> = {
  test: PulseIcon,
  hooks: PenIcon,
  script: DocIcon,
  remix: LoopIcon,
  idea: BulbIcon,
  explore: DiscoverIcon,
  account: PersonIcon,
};

export interface SlashMenuProps {
  query: string;                                  // the text after "/"
  onSelect(id: ToolId): void;
  /** @deprecated Ignored: the menu shows no price (owner 2026-12-09). Optional so a caller that still
   *  passes it compiles; drop it once none does. */
  priceOf?(id: ToolId): number | null;
  anchorRef: React.RefObject<HTMLElement | null>; // the field's outer element
  side: "top" | "bottom";                         // a thread: top; Home: bottom
}

function SkillRow({
  skill,
  marked,
  onSelect,
}: {
  skill: SlashSkill;
  marked: boolean;
  onSelect(id: ToolId): void;
}) {
  // Named for the skill alone, so "tap Hooks" finds it; its line is the description (More's rows,
  // final review 6).
  const id = useId();
  const Icon = ICON_BY_SKILL[skill.id] ?? BulbIcon;
  return (
    <button
      type="button"
      data-enter={marked ? "true" : undefined}
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-line`}
      // A press keeps the focus in the field's text: typing goes on there once a skill is picked.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onSelect(skill.id)}
      className={cn(
        "group/row flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors duration-150",
        marked ? "bg-surface-sunken" : "hover:bg-surface-sunken",
        // Desktop: the menu's two-line row; the marked row in its highlight (white 7.5%).
        MD_DESKTOP_MENU_ITEM_TWO,
        marked && "md:bg-hover",
      )}
    >
      {/* On the phone the icon sits on a disc. On the highlighted row (and a hovered one) it turns to the menu's
          own fill, so it stays a disc on the sunken fill instead of dissolving into it. On desktop the disc goes:
          the bare 16 icon in the light grey. */}
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full text-foreground transition-colors duration-150",
          marked ? "bg-float" : "bg-surface-sunken group-hover/row:bg-float",
          "md:size-4 md:bg-transparent md:text-foreground/80 md:[&>svg]:size-4",
        )}
      >
        <Icon size={18} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span id={`${id}-name`} className="block text-ui font-[560] text-foreground md:text-sm md:font-normal">{skill.label}</span>
        <span id={`${id}-line`} className="block text-meta text-foreground-secondary">{skill.line}</span>
      </span>
    </button>
  );
}

export function SlashMenu({ query, onSelect, anchorRef, side }: SlashMenuProps): React.JSX.Element {
  const matches = slashMatches(query);
  const keep = (e: Event) => e.preventDefault();
  // A pick unmounts the menu. A row reached with Tab would take the focus with it, so it goes back
  // to the text (after a pointer press it never left).
  const pick = (id: ToolId) => {
    onSelect(id);
    anchorRef.current?.querySelector("textarea")?.focus();
  };
  return (
    <Popover open>
      <PopoverAnchor virtualRef={anchorRef as React.RefObject<HTMLElement>} />
      <PopoverContent
        side={side}
        align="start"
        sideOffset={10}
        collisionPadding={12}
        aria-label="Skills"
        // The field keeps the focus, on open and on close; a tap outside leaves the menu to the text.
        onOpenAutoFocus={keep}
        onCloseAutoFocus={keep}
        onInteractOutside={keep}
        className={cn(
          "z-[var(--z-modal)] max-h-[var(--radix-popover-content-available-height)] w-[360px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-4xl border-0 bg-float p-2 text-foreground shadow-[var(--shadow-float)]!",
          MD_DESKTOP_MENU,
          "md:w-[300px]",
        )}
      >
        {matches.length > 0 ? (
          matches.map((skill, i) => (
            <SkillRow key={skill.id} skill={skill} marked={i === 0} onSelect={pick} />
          ))
        ) : (
          <p className="px-3 py-3 text-meta text-foreground-secondary md:px-2 md:py-1.5">No skill by that name</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
