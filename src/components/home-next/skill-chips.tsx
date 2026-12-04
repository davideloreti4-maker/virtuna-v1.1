"use client";

import Link from "next/link";

import type { ToolId } from "@/components/app/home/composer-controls";
import type { ShellIcon } from "@/components/shell/icons";
import { ChevronIcon, DocIcon, LoopIcon, MoreIcon, PenIcon, PulseIcon, ScissorsIcon } from "@/components/thread-next/field-icons";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";

/**
 * The skill chips and their starters (owner rulings 2026-12-04, spec
 * `2026-12-04-home-newchat-chat-mark-design.md` §2): the same chips on Home (one row inside the docked
 * field's dock) and in the empty New chat (centred, wrapping). They replaced Home's six skill cards.
 *
 * - A chip arms its skill (`onPick`, as a card did); the armed skill's chip shows pressed, and a tap on
 *   it disarms (`onClear`, back to chat). More opens the More sheet.
 * - The armed skill's starters (`SkillStarters`) show beside the chips: example asks that fill the
 *   field (Hooks, Script), the picker (Simulate), or the way to proven videos (Remix). Nothing here is
 *   paid: a starter fills, focuses or navigates; the creator still sends.
 */

export type HomeSkillId = "test" | "edit" | "hooks" | "script" | "remix";

/** The chip a field's armed tool presses, or null (plain chat, or a skill with no chip: More's). */
export function homeSkillOf(tool: ToolId): HomeSkillId | null {
  switch (tool) {
    case "test":
    case "edit":
    case "hooks":
    case "script":
    case "remix":
      return tool;
    default:
      return null;
  }
}

/** The chips, in order. Edit only where the editor is open to the account. */
export const SKILL_CHIPS: ReadonlyArray<{ id: HomeSkillId; label: string }> = [
  { id: "test", label: "Simulate" },
  { id: "hooks", label: "Hooks" },
  { id: "script", label: "Script" },
  { id: "remix", label: "Remix" },
  { id: "edit", label: "Edit" },
];

const ICON_BY_SKILL: Record<HomeSkillId, ShellIcon> = {
  test: PulseIcon,
  edit: ScissorsIcon,
  hooks: PenIcon,
  script: DocIcon,
  remix: LoopIcon,
};

/** A starter: text for the field, the video picker, or a page. */
export type SkillStarter =
  | { kind: "fill"; label: string }
  | { kind: "upload"; label: string }
  | { kind: "link"; label: string; href: string };

/**
 * The starters per armed skill. The fills are what goes in the field after the skill (its placeholder
 * asks "What's the video about?"), so each is a subject, written the way a good ask reads. Edit has
 * none: its chip opens the picker in the tap.
 */
export const SKILL_STARTERS: Partial<Record<HomeSkillId, readonly SkillStarter[]>> = {
  hooks: [
    { kind: "fill", label: "How I went from 0 to 10K followers in 60 days" },
    { kind: "fill", label: "3 mistakes beginners make at the gym" },
    { kind: "fill", label: "A $5 dinner that tastes like $50" },
  ],
  script: [
    { kind: "fill", label: "A 30-second story about my first paying client" },
    { kind: "fill", label: "Compound interest, explained in under a minute" },
    { kind: "fill", label: "A day in my life, with a first 3 seconds that hold" },
  ],
  test: [{ kind: "upload", label: "Upload a video to simulate" }],
  remix: [{ kind: "link", label: "Browse proven videos in Discover", href: "/feed" }],
};

export interface SkillChipsProps {
  /** The armed skill, or null for plain chat. */
  active: HomeSkillId | null;
  onPick(id: HomeSkillId): void;
  onClear(): void;
  onMore(): void;
  editOpen?: boolean;
  /** "row": one line that scrolls sideways (Home's dock). "wrap": centred lines (New chat). */
  layout: "row" | "wrap";
  className?: string;
}

export function SkillChips({ active, onPick, onClear, onMore, editOpen = false, layout, className }: SkillChipsProps) {
  return (
    <ul
      aria-label="Skills"
      data-part="skill-chips"
      className={cn(
        "flex gap-2",
        layout === "row"
          ? // Sideways on a phone; the 4px pad keeps the chips' shadow from being clipped by the scroller.
            "-mx-4 snap-x overflow-x-auto scroll-px-4 px-4 py-1 [scrollbar-width:none] md:mx-0 md:scroll-px-0 md:px-0"
          : "flex-wrap justify-center",
        className,
      )}
    >
      {SKILL_CHIPS.filter((chip) => chip.id !== "edit" || editOpen).map((chip) => {
        const Icon = ICON_BY_SKILL[chip.id];
        const on = active === chip.id;
        return (
          <li key={chip.id} className="flex shrink-0 snap-start">
            <Chip selected={on} onClick={() => (on ? onClear() : onPick(chip.id))}>
              <Icon size={15} aria-hidden />
              {chip.label}
            </Chip>
          </li>
        );
      })}
      <li className="flex shrink-0 snap-start">
        <Chip aria-haspopup="dialog" onClick={onMore}>
          <MoreIcon size={15} aria-hidden />
          More
        </Chip>
      </li>
    </ul>
  );
}

export interface SkillStartersProps {
  skill: HomeSkillId | null;
  /** A fill starter: its text into the field, and the cursor after it. */
  onFill(text: string): void;
  /** The upload starter: the video picker, opened inside the tap. */
  onUpload(): void;
  className?: string;
}

const ROW = "flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left text-ui text-foreground transition-colors hover:bg-active";

export function SkillStarters({ skill, onFill, onUpload, className }: SkillStartersProps) {
  const starters = skill ? SKILL_STARTERS[skill] : undefined;
  if (!starters || starters.length === 0) return null;
  return (
    <ul
      aria-label="Starters"
      data-part="starters"
      className={cn("w-full divide-y divide-border overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-rest)]", className)}
    >
      {starters.map((starter) => (
        <li key={starter.label}>
          {starter.kind === "link" ? (
            <Link href={starter.href} className={ROW}>
              <span className="min-w-0 flex-1 truncate">{starter.label}</span>
              <ChevronIcon size={16} aria-hidden className="shrink-0 text-foreground-muted" />
            </Link>
          ) : (
            <button
              type="button"
              className={ROW}
              onClick={() => (starter.kind === "fill" ? onFill(starter.label) : onUpload())}
            >
              <span className="min-w-0 flex-1 truncate">{starter.label}</span>
              <ChevronIcon size={16} aria-hidden className="shrink-0 text-foreground-muted" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
