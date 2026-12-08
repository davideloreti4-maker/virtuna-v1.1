"use client";

import { useEffect, useState, type ReactNode } from "react";

import { plannedSteps } from "@/lib/run-steps/derive";
import { isSafeEvidenceUrl, type EvidenceItem } from "@/lib/tools/evidence";
import { isPageDomain, stepsSummary, type RunStep, type StepEvidence, type StepStatus } from "@/lib/tools/run-steps";
import { cn } from "@/lib/utils";

import { CheckIcon } from "./answer-icons";
import { ChevronIcon, CloseIcon } from "./field-icons";

/**
 * The run's steps (loading steps spec 2026-12-07 §1; the rail, owner 2026-12-08): the new look's wait,
 * on the OLD platform's rail (`thread/progress-checklist.tsx`, "the ones I was talking about the whole
 * time"), with Claude's fold.
 *
 * - `RunSteps`: one row per step hanging off a hairline rail. A 7 px node per row: a filled grey dot when
 *   done, the coral dot (the one sanctioned live-presence dot, CLAUDE.md "Accent dosage") on the step being
 *   worked on, a hollow ring on a step not reached yet, a quiet cross where a run stopped. The step being
 *   worked on is in the primary ink with the run's clock beside it ("41s", the old Test filmstrip's
 *   "Watching it frame by frame 278s"); done steps recede to the secondary ink; steps not reached yet are
 *   dim (fixed pipelines only, `plannedSteps`). A search's question is a dim line under its words.
 * - THE PROOF (owner 2026-12-08: "the user sees as much of that proof as possible"): under its words each
 *   step shows the real material it touched, as big as the column allows: a strip of 9:16 covers (the
 *   videos the pick compared, an account's posts, a test's frames), a sixth of the column each and at
 *   most 96 wide, with empty outlined slots for the ones still to come (`evidence.slots`); the picked
 *   video as a large cover beside its @handle and its one stat; a profile's picture; the pages a search
 *   read, each with the site's own icon on a light tile (a dark icon stays visible) or its initial.
 * - `StepsLine`: once the answer is in, the list folds to one quiet line ("Built on @handle · 4 steps ›");
 *   open, the line reads "Hide earlier steps ⌄" and the list's last step carries the check (Claude's
 *   finished state). `defaultOpen` starts it open (a stored list holding a failed step).
 *
 * Every string and picture comes off the payload; nothing is computed or counted here.
 */

/** Covers on one row: a sixth of the column each, at most 96 wide (the old Test filmstrip's frames). */
const STRIP_COLUMNS = 6;
const TILE_MAX = 96;
/** At most this many pages on a step. */
const MAX_PAGES = 4;

type RailStatus = StepStatus | "pending";

/** Read before each step's words, so a screen reader hears the checkpoint's state. */
const STATUS_WORD: Readonly<Record<RailStatus, string>> = { active: "Now", done: "Done", failed: "Didn't finish", pending: "Next" };

/** The run's clock, from its start: "41s", then "4m 38s". */
function formatRunClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** The run's clock as it counts, from its start (which survives a reload: the stored run's `startedAt`). */
export function useRunClock(startedAt: number | null | undefined): string | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt == null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);
  return startedAt == null ? null : formatRunClock(now - startedAt);
}

function Node({ status, lead, check }: { status: RailStatus; lead: boolean; check: boolean }) {
  if (check && status === "done") {
    return (
      <span data-part="step-check" className="mt-[3.5px] grid size-3.5 shrink-0 place-items-center rounded-full bg-foreground-muted">
        <CheckIcon size={9} strokeWidth={3} aria-hidden className="text-background" />
      </span>
    );
  }
  if (status === "failed") {
    return <CloseIcon size={11} strokeWidth={2.4} aria-hidden className="mt-[5px] shrink-0 text-foreground-muted" />;
  }
  return (
    <span
      data-part="step-node"
      className={cn(
        "mt-[7px] size-[7px] shrink-0 rounded-full",
        status === "active" && lead && "bg-accent animate-stage-breathe",
        status === "active" && !lead && "shadow-[inset_0_0_0_1px_var(--color-foreground-secondary)] animate-stage-breathe",
        status === "done" && "bg-foreground-muted",
        status === "pending" && "shadow-[inset_0_0_0_1px_var(--color-foreground-muted)]",
      )}
    />
  );
}

/** A picture the run sent (its address can expire): a failure keeps the slot as a plain tile. */
function Picture({ src, className, part }: { src: string | null | undefined; className: string; part: string }) {
  // The address that failed, so a later address is tried again (as `ProofCover`).
  const [failed, setFailed] = useState<string | null>(null);
  const show = !!src && failed !== src;
  return (
    <span data-part={part} className={cn("relative block shrink-0 overflow-hidden bg-surface-sunken", className)}>
      {show && (
        // eslint-disable-next-line @next/next/no-img-element -- an address the run sent (it can expire); next/image has nothing to optimise
        <img
          src={src}
          alt=""
          // A post's cover lives on the platform's host: asked for without saying where from (as the result's tiles).
          referrerPolicy="no-referrer"
          onError={() => setFailed(src)}
          className="reading-reveal block size-full object-cover"
        />
      )}
    </span>
  );
}

/** Frames after every other picture, in their `idx` order; the rest keep the order they came in. */
function byFrameOrder(a: EvidenceItem, b: EvidenceItem): number {
  const af = a.kind === "frame";
  const bf = b.kind === "frame";
  if (af !== bf) return af ? 1 : -1;
  return af ? (a.idx ?? 0) - (b.idx ?? 0) : 0;
}

/**
 * Several pictures as one strip: a sixth of the column each (at most 96), 9:16, every slot the step will
 * fill drawn up front and filled as the pictures land (frames by their `idx`), the rest outlined.
 */
function Strip({ items, slots }: { items: readonly EvidenceItem[]; slots: number }) {
  const total = Math.max(items.length, slots);
  const byIdx = new Map<number, EvidenceItem>();
  items.forEach((item, i) => {
    const at = item.kind === "frame" && item.idx !== undefined && item.idx < total && !byIdx.has(item.idx) ? item.idx : i;
    if (!byIdx.has(at)) byIdx.set(at, item);
  });
  const columns = Math.max(total, STRIP_COLUMNS);
  return (
    <span
      data-part="step-covers"
      aria-hidden="true"
      className="grid gap-1.5"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, ${TILE_MAX}px))` }}
    >
      {Array.from({ length: total }, (_, i) => {
        const item = byIdx.get(i);
        if (!item) return <span key={i} data-part="step-slot" className="block aspect-[9/16] rounded-lg shadow-[inset_0_0_0_1px_var(--color-border)]" />;
        return (
          <Picture
            key={i}
            part="step-cover"
            src={item.image}
            className={item.kind === "profile" ? "aspect-square self-start rounded-full" : "aspect-[9/16] rounded-lg"}
          />
        );
      })}
    </span>
  );
}

/** One video (the picked one, a remix's post) or one account: a large picture beside its @handle and its one stat. */
function Chip({ kind, image, handle, metric, href }: { kind: "video" | "profile"; image?: string | null; handle: string; metric?: string | null; href?: string | null }) {
  const body: ReactNode = (
    <span data-part="step-chip" data-kind={kind} className="flex min-w-0 items-center gap-3">
      <Picture
        part="step-chip-picture"
        src={image}
        className={kind === "profile" ? "size-12 rounded-full" : "h-32 w-[72px] rounded-lg md:h-[171px] md:w-24"}
      />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-ui font-[520] leading-[21px] text-foreground">@{handle}</span>
        {metric ? (
          <span className="truncate text-meta leading-[18px] text-foreground-muted tabular-nums">
            {/* Read as "@handle · stat"; the two lines are the separator on screen. */}
            <span className="sr-only"> · </span>
            {metric}
          </span>
        ) : null}
      </span>
    </span>
  );
  if (!isSafeEvidenceUrl(href)) return body;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="w-fit min-w-0 rounded-lg transition-opacity duration-150 hover:opacity-80">
      {body}
    </a>
  );
}

/**
 * A page a search read: the site's own icon on a light tile (a dark icon on the dark ground drew as a black
 * square, live sample D5), its initial when the icon does not load, and the domain.
 */
function PageChip({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span data-part="step-page" className="inline-flex h-8 min-w-0 items-center gap-2 rounded-lg bg-surface-sunken pl-1.5 pr-2.5 text-meta leading-[18px] text-foreground-secondary">
      <span aria-hidden="true" data-part="step-page-icon" className="grid size-5 shrink-0 place-items-center overflow-hidden rounded-[5px] bg-foreground">
        {failed ? (
          <span className="text-[11px] font-[600] uppercase leading-none text-background">{domain[0]}</span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- the site's own icon (no third-party favicon service: the domains a creator searched stay theirs)
          <img
            src={`https://${domain}/favicon.ico`}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="block size-3.5 object-contain"
          />
        )}
      </span>
      <span className="truncate">{domain}</span>
    </span>
  );
}

function StepEvidenceRow({ evidence }: { evidence: StepEvidence | undefined }) {
  if (!evidence) return null;
  const items = [...(evidence.items ?? [])].sort(byFrameOrder);
  // The parser already refuses a page that is not a public site; a list handed in another way is held to
  // the same rule, since each chip's icon is fetched from its domain.
  const pages = (evidence.pages ?? []).filter(isPageDomain).slice(0, MAX_PAGES);
  const slots = evidence.slots ?? 0;
  const one = items.length === 1 && slots <= 1 && items[0]!.kind !== "frame" && items[0]!.label ? items[0]! : null;
  const parts: ReactNode[] = [];
  if (evidence.source) {
    const s = evidence.source;
    parts.push(<Chip key="source" kind="video" image={s.image} handle={s.handle} metric={s.metric} href={s.href} />);
  }
  if (one) {
    parts.push(<Chip key="one" kind={one.kind === "profile" ? "profile" : "video"} image={one.image} handle={one.label!} metric={one.metric} href={one.href} />);
  } else if (items.length > 0 || slots > 0) {
    parts.push(<Strip key="strip" items={items} slots={slots} />);
  }
  if (pages.length > 0) {
    parts.push(
      <span key="pages" className="flex min-w-0 flex-wrap gap-1.5">
        {pages.map((domain) => (
          <PageChip key={domain} domain={domain} />
        ))}
      </span>,
    );
  }
  if (parts.length === 0) return null;
  return (
    <div data-part="step-evidence" className="mt-2.5 flex min-w-0 flex-col gap-2">
      {parts}
    </div>
  );
}

interface RailRow {
  id: string;
  words: string;
  status: RailStatus;
  evidence?: StepEvidence;
  /** What the row is: a reported step, the run working with no step to say it, or a step not reached yet. */
  part: "run-step" | "run-working" | "run-step-planned";
}

function StepRow({ row, lead, last, check, note }: { row: RailRow; lead: boolean; last: boolean; check: boolean; note: string | null }) {
  const query = row.evidence?.query;
  const words =
    row.status === "active" && lead
      ? "font-[520] text-foreground"
      : row.status === "pending"
        ? "text-foreground-muted"
        : "text-foreground-secondary";
  return (
    // Atomic: the list reads only what changed, so a status flip would be read as "Done" alone; the row is
    // read whole, "Done: <words>".
    <li
      data-part={row.part}
      data-status={row.status}
      data-lead={lead || undefined}
      aria-atomic="true"
      // A working row with no words claims nothing: it is not read (its clock is not a checkpoint).
      aria-hidden={row.part === "run-working" && !row.words ? true : undefined}
      className="flex min-w-0 gap-3"
    >
      <span aria-hidden="true" className="flex w-3.5 shrink-0 flex-col items-center">
        <Node status={row.status} lead={lead} check={check} />
        {!last && <span className={cn("mt-1.5 min-h-3 w-px flex-1", row.status === "done" ? "bg-foreground-muted" : "bg-border")} />}
      </span>
      <div className={cn("flex min-w-0 flex-1 flex-col", !last && "pb-4")}>
        <p className="min-w-0 text-ui leading-[21px]">
          <span className="sr-only">{STATUS_WORD[row.status]}: </span>
          <span data-part="step-words" className={words}>
            {row.words}
          </span>
          {note ? (
            <span data-part="step-note" className="ml-2 whitespace-nowrap text-meta font-[430] text-foreground-muted tabular-nums">
              {note}
            </span>
          ) : null}
        </p>
        {query ? <p data-part="step-query" className="mt-0.5 line-clamp-2 text-meta leading-[18px] text-foreground-muted">{query}</p> : null}
        <StepEvidenceRow evidence={row.evidence} />
      </div>
    </li>
  );
}

export function RunSteps({
  steps,
  note = null,
  live = true,
  plan = null,
  working = null,
  finished = false,
}: {
  steps: readonly RunStep[];
  /** Beside the step being worked on: the run's clock. */
  note?: string | null;
  live?: boolean;
  /** The run's kind: on a fixed pipeline, the steps it has not reached yet, dim after the rest. */
  plan?: string | null;
  /** Nothing on the list works, but the run does: a working row with these words ("Thinking"), or none (""). */
  working?: string | null;
  /** A finished list (reopened after the answer): its last step carries the check. */
  finished?: boolean;
}) {
  const rows: RailRow[] = steps.map((s) => ({ ...s, part: "run-step" }));
  const anyActive = steps.some((s) => s.status === "active");
  if (working !== null && !anyActive && !finished) rows.push({ id: "working", words: working, status: "active", part: "run-working" });
  if (plan && !finished) for (const p of plannedSteps(plan, steps)) rows.push({ ...p, status: "pending", part: "run-step-planned" });
  // The lead: the first row being worked on. Only it wears the coral dot and the clock; a run whose phases
  // race (the account read) shows its other working row quietly (the old rail's rule: one accent, one clock).
  const lead = rows.findIndex((r) => r.status === "active");
  return (
    // `status` is atomic by default, which would re-read every step on each change; only what changed is read.
    <div data-part="run-steps" role={live ? "status" : undefined} aria-live={live ? "polite" : undefined} aria-atomic={live ? false : undefined}>
      <ol className="flex flex-col">
        {rows.map((row, i) => (
          <StepRow
            key={row.id}
            row={row}
            lead={i === lead}
            last={i === rows.length - 1}
            check={finished && i === rows.length - 1}
            note={i === lead ? note : null}
          />
        ))}
      </ol>
    </div>
  );
}

export function StepsLine({ steps, defaultOpen = false }: { steps: readonly RunStep[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const summary = stepsSummary(steps);
  if (!summary) return null;
  return (
    <div data-part="steps-line" className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? undefined : summary}
        onClick={() => setOpen((o) => !o)}
        className="flex w-fit cursor-pointer items-center gap-1 rounded-md text-meta leading-[18px] text-foreground-muted transition-colors duration-150 hover:text-foreground-secondary"
      >
        <span>{open ? "Hide earlier steps" : summary}</span>
        <ChevronIcon size={13} strokeWidth={2.1} aria-hidden className={open ? "shrink-0 rotate-90 transition-transform duration-150" : "shrink-0 transition-transform duration-150"} />
      </button>
      {open && <RunSteps steps={steps} live={false} finished />}
    </div>
  );
}
