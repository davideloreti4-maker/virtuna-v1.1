"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";

import type { ToolId } from "@/components/app/home/composer-controls";
import { DiscoverIcon, type ShellIcon } from "@/components/shell/icons";
import {
  BulbIcon,
  ChevronIcon,
  DocIcon,
  LoopIcon,
  PenIcon,
  PersonIcon,
  PulseIcon,
  ScissorsIcon,
} from "@/components/thread-next/field-icons";
import { SKILL_MENU } from "@/components/thread-next/more-sheet";
import { cn } from "@/lib/utils";

/**
 * The skills on Home and in New chat, as one card (`SkillGuide`, owner 2026-12-05: "as a new user I
 * feel a bit lost"): the three stages a video goes through (Find what works · Plan a video · Before you
 * post) as a switch, and the chosen stage's skills as rows that say what each does, so nothing needs a
 * tap to be understood and nothing hides behind More. A row arms its skill and the card becomes that
 * skill: what it does, its starters, and Back (which disarms). The card changes in place, so nothing
 * under it moves while a thumb is on it. It replaced the chip rows of 2026-12-04 (spec
 * `2026-12-04-home-newchat-chat-mark-design.md` §2): on a phone first, then on a desk too.
 *
 * Starters are example asks that fill the field (Hooks, Script, Ideas, Explore), the picker (Simulate,
 * Edit), or the way to proven videos (Remix). Nothing here is paid: a starter fills, focuses or
 * navigates; the creator still sends.
 */

export type HomeSkillId = "test" | "edit" | "hooks" | "script" | "remix" | "idea" | "explore" | "account";

/** The skill a field's armed tool is, as the card knows it, or null (plain chat, or a tool it has no row for). */
export function homeSkillOf(tool: ToolId): HomeSkillId | null {
  switch (tool) {
    case "test":
    case "edit":
    case "hooks":
    case "script":
    case "remix":
    case "idea":
    case "explore":
    case "account":
      return tool;
    default:
      return null;
  }
}

/** Each skill's name, on its row and at the head of its detail. */
const LABEL_BY_SKILL: Record<HomeSkillId, string> = {
  test: "Simulate",
  edit: "Edit",
  hooks: "Hooks",
  script: "Script",
  remix: "Remix",
  idea: "Ideas",
  explore: "Explore",
  account: "My account",
};

/**
 * The stages (owner 2026-12-05), in the order a video is made: find what works, plan it, check it
 * before it goes out. Every skill is in one, so nothing hides behind More.
 */
export const SKILL_STAGES: ReadonlyArray<{ label: string; short: string; skills: readonly HomeSkillId[] }> = [
  { label: "Find what works", short: "Find", skills: ["explore", "remix", "account"] },
  { label: "Plan a video", short: "Plan", skills: ["idea", "hooks", "script"] },
  { label: "Before you post", short: "Post", skills: ["test", "edit"] },
];

const ICON_BY_SKILL: Record<HomeSkillId, ShellIcon> = {
  test: PulseIcon,
  edit: ScissorsIcon,
  hooks: PenIcon,
  script: DocIcon,
  remix: LoopIcon,
  idea: BulbIcon,
  explore: DiscoverIcon,
  account: PersonIcon,
};

/** What each skill does, in one line: the Skills menu's own (`SKILL_MENU`), so the two never differ. */
const PROMISE_BY_SKILL = Object.fromEntries(SKILL_MENU.map((skill) => [skill.id, skill.line])) as Record<HomeSkillId, string>;

/** A starter: text for the field, the video picker, or a page. */
export type SkillStarter =
  | { kind: "fill"; label: string }
  | { kind: "upload"; label: string }
  | { kind: "link"; label: string; href: string };

/**
 * The starters per armed skill. The fills are what goes in the field after the skill (its placeholder
 * asks "What's the video about?", "What do you want ideas about?", "A niche to explore"), so each is
 * a subject, written the way a good ask reads. Edit's chip opens the picker in the tap; its starter
 * opens it again for a creator who closed it. My account has none: it reads the connected account,
 * so there is nothing to type, and its panel says what it does.
 */
export const SKILL_STARTERS: Partial<Record<HomeSkillId, readonly SkillStarter[]>> = {
  explore: [
    { kind: "fill", label: "Budget cooking" },
    { kind: "fill", label: "Home workouts" },
    { kind: "fill", label: "Personal finance for beginners" },
  ],
  idea: [
    { kind: "fill", label: "Cheap meals for students" },
    { kind: "fill", label: "Fitness for busy parents" },
    { kind: "fill", label: "My first year running a small business" },
  ],
  edit: [{ kind: "upload", label: "Choose a raw take to edit" }],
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

export interface SkillGuideProps {
  /** The armed skill, or null for plain chat. */
  active: HomeSkillId | null;
  onPick(id: HomeSkillId): void;
  onClear(): void;
  editOpen?: boolean;
  /** A fill starter: its text into the field. */
  onFill(text: string): void;
  /** An upload starter: the video picker, inside the tap. */
  onUpload(): void;
  className?: string;
}

/** What a skill's detail says after its starters: where else the ask can come from. */
const HINT_BY_SKILL: Partial<Record<HomeSkillId, string>> = {
  hooks: "Or type your own topic below.",
  script: "Or type your own topic below.",
  idea: "Or type your own topic below.",
  explore: "Or type your own niche below.",
  test: "Or paste a TikTok or Instagram link below.",
  remix: "Or paste a TikTok or Instagram link below.",
  account: "It reads your connected account when you send.",
};

/** How the card's content arrives: from the right when a skill opens, from the left on the way back,
 *  a fade when the step changes; nothing on first paint. Motion-safe only. */
type Arrival = "none" | "forward" | "back" | "step";
const ARRIVAL: Record<Arrival, string> = {
  none: "",
  forward: "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-2 motion-safe:duration-200",
  back: "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-left-2 motion-safe:duration-200",
  step: "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150",
};

/**
 * The skills as one card (owner 2026-12-05): the stages as numbered steps (the look's segmented
 * control, as the Skills sheet's platform), the chosen step's skills as rows (as the Skills sheet
 * draws them: the icon, the name, what it does). With a skill armed, however it was armed (a row, the
 * field's Skills menu, "/"), the card is that skill; Back disarms it. The card follows the armed
 * skill's step, so it comes back where that skill lives, whether Back or the field's × cleared it.
 * Focus: a pick is the field's to follow (it moves to its next step: the text, or + for a video), so
 * the card takes none then; Back, which unmounts itself, hands it to the step it shows.
 */
export function SkillGuide({ active, onPick, onClear, editOpen = false, onFill, onUpload, className }: SkillGuideProps) {
  const uid = useId();
  const stages = SKILL_STAGES.map((stage) => ({ ...stage, skills: stage.skills.filter((id) => id !== "edit" || editOpen) }));
  const stageOf = (id: HomeSkillId) => stages.findIndex((stage) => stage.skills.includes(id));
  const [shown, setShown] = useState(() => (active === null ? 0 : Math.max(0, stageOf(active))));
  const [arrival, setArrival] = useState<Arrival>("none");
  // The armed skill as of the last render: when it changes, the card turns (React's "adjusting
  // state when a prop changes", in render, so the new view paints once, already on the right step).
  const [seen, setSeen] = useState(active);
  if (active !== seen) {
    setSeen(active);
    setArrival(active === null ? "back" : "forward");
    const stage = active === null ? -1 : stageOf(active);
    if (stage >= 0) setShown(stage);
  }
  // Back unmounts itself: the focus it had goes to the step the card comes back on. Only after a tap
  // on Back; a skill cleared elsewhere (the field's ×) leaves the focus where it is.
  const backPressed = useRef(false);
  const stepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!backPressed.current || active !== null) return;
    backPressed.current = false;
    stepRef.current?.focus({ preventScroll: true });
  }, [active]);
  const card = cn("w-full overflow-hidden rounded-3xl bg-surface p-2 text-left shadow-[var(--shadow-rest)]", className);

  if (active !== null) {
    const hint = HINT_BY_SKILL[active];
    return (
      <section data-part="skill-guide" data-view="skill" aria-labelledby={`${uid}-name`} className={card}>
        <div className={ARRIVAL[arrival]}>
          <div className="flex items-center gap-1 pr-2">
            <button
              type="button"
              aria-label="All skills"
              data-part="skill-bar"
              onClick={() => {
                backPressed.current = true;
                onClear();
              }}
              className="tap-44 flex size-10 shrink-0 items-center justify-center rounded-xl text-foreground-secondary transition-colors duration-150 hover:bg-hover hover:text-foreground"
            >
              <ChevronIcon size={18} aria-hidden className="-scale-x-100" />
            </button>
            <div className="min-w-0 flex-1 py-1.5">
              <h2 id={`${uid}-name`} className="text-ui font-[640] text-foreground" style={{ letterSpacing: "normal" }}>
                {LABEL_BY_SKILL[active]}
              </h2>
              <p data-part="skill-line" className="text-meta text-foreground-secondary">
                {PROMISE_BY_SKILL[active]}
              </p>
            </div>
          </div>
          <StarterList skill={active} onFill={onFill} onUpload={onUpload} className="mt-1" />
          {hint && (
            <p data-part="skill-line" className="px-3 pb-2 pt-1.5 text-label text-foreground-secondary">
              {hint}
            </p>
          )}
        </div>
      </section>
    );
  }

  const stage = stages[shown]!;
  return (
    <section data-part="skill-guide" data-view="stages" aria-label="Skills" className={card}>
      <div className={arrival === "back" ? ARRIVAL.back : undefined}>
        <div role="group" aria-label="Stage" data-part="skill-bar" className="grid h-10 grid-cols-3 gap-0.5 rounded-lg bg-surface-sunken p-[3px]">
          {/* Numbered and short ("1 Find"), so the order reads at a glance and fits a 360 phone (the
              full names truncated there); the full name is each step's accessible name and its list's. */}
          {stages.map((s, index) => (
            <button
              key={s.label}
              ref={index === shown ? stepRef : undefined}
              type="button"
              aria-label={s.label}
              aria-pressed={index === shown}
              onClick={() => {
                if (index === shown) return;
                setArrival("step");
                setShown(index);
              }}
              className={cn(
                "tap-44 flex min-w-0 items-center justify-center gap-1.5 rounded-md px-1 text-reading font-[560] leading-none transition-colors duration-150",
                index === shown ? "bg-float text-foreground shadow-[var(--shadow-control)]" : "text-foreground-secondary hover:text-foreground",
              )}
            >
              <span aria-hidden className="text-label tabular-nums text-foreground-muted">
                {index + 1}
              </span>
              {s.short}
            </button>
          ))}
        </div>
        <ul key={shown} aria-label={stage.label} className={cn("mt-1 flex flex-col", arrival === "step" && ARRIVAL.step)}>
          {stage.skills.map((id) => (
            <li key={id}>
              <SkillRow id={id} onPick={onPick} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** A skill as the Skills sheet draws it: its icon on a disc, its name, what it does; a tap arms it. A page may draw the
 *  card compact (Home on a short phone, `home-screen.tsx` `COMPACT`): every `skill-line` kept for a screen reader only,
 *  every `skill-row` 44; shorter still, the `skill-bar` (the stage tabs, an armed skill's back button) 32. */
function SkillRow({ id, onPick }: { id: HomeSkillId; onPick(id: HomeSkillId): void }) {
  const uid = useId();
  const Icon = ICON_BY_SKILL[id];
  return (
    <button
      type="button"
      onClick={() => onPick(id)}
      aria-labelledby={`${uid}-name`}
      aria-describedby={`${uid}-line`}
      data-part="skill-row"
      className="flex min-h-[60px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors duration-150 hover:bg-hover active:bg-active"
    >
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-foreground">
        <Icon size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span id={`${uid}-name`} className="block text-ui font-[560] text-foreground">
          {LABEL_BY_SKILL[id]}
        </span>
        <span id={`${uid}-line`} data-part="skill-line" className="block text-meta text-foreground-secondary">
          {PROMISE_BY_SKILL[id]}
        </span>
      </span>
      <ChevronIcon size={16} aria-hidden className="shrink-0 text-foreground-muted" />
    </button>
  );
}

/** A starter's row inside the card: rounded, inset, as the skill rows. */
const STARTER_ROW = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-ui text-foreground transition-colors duration-150 hover:bg-hover active:bg-active";

/** The armed skill's starters: a fill, the video picker, or a page. None: nothing. */
function StarterList({
  skill,
  onFill,
  onUpload,
  className,
}: {
  skill: HomeSkillId;
  onFill(text: string): void;
  onUpload(): void;
  className?: string;
}) {
  const starters = SKILL_STARTERS[skill] ?? [];
  if (starters.length === 0) return null;
  return (
    <ul aria-label="Starters" className={className}>
      {starters.map((starter) => (
        <li key={starter.label}>
          {starter.kind === "link" ? (
            <Link href={starter.href} className={STARTER_ROW}>
              <span className="min-w-0 flex-1 truncate">{starter.label}</span>
              <ChevronIcon size={16} aria-hidden className="shrink-0 text-foreground-muted" />
            </Link>
          ) : (
            <button type="button" className={STARTER_ROW} onClick={() => (starter.kind === "fill" ? onFill(starter.label) : onUpload())}>
              <span className="min-w-0 flex-1 truncate">{starter.label}</span>
              <ChevronIcon size={16} aria-hidden className="shrink-0 text-foreground-muted" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
