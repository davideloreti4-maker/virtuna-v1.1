"use client";

import { useState, type ReactNode } from "react";

import { isSafeEvidenceUrl, type EvidenceItem } from "@/lib/tools/evidence";
import { isPageDomain, stepsSummary, type RunStep, type StepEvidence, type StepStatus } from "@/lib/tools/run-steps";
import { cn } from "@/lib/utils";

import { CheckIcon } from "./answer-icons";
import { AudienceMark } from "./audience-mark";
import { ChevronIcon, CloseIcon } from "./field-icons";

/**
 * The run's steps (loading steps spec 2026-12-07 §1): the new look's wait, as on Claude and
 * Perplexity — the checkpoints a run has reported, in order, each staying once reached, each with the
 * real material it touched. No result card, outline or skeleton is drawn while a run works (owner
 * 2026-12-07); this list is the wait.
 *
 * - `RunSteps`: one line per step: the chat's working mark while it works (owner 2026-12-04 made it
 *   the mark of a working run), a check when done, a quiet cross when it did not finish; its words as a
 *   checkpoint subheadline (the working one in the primary ink, the rest in the secondary); a search's
 *   question after a colon, as the live line says it (step-words.ts, decision 23); and under them, at
 *   the old rail's size (owner 2026-12-07): a row of covers (several videos, pictures only), a chip (one
 *   video: cover, @handle, its one stat, a link to the original; one profile: a round avatar), or the
 *   pages a search read, by domain, each with the site's own icon. "about N s" on the working step
 *   only. A polite live region while the run works; a list reopened after the answer is not one.
 * - `StepsLine`: once the answer is in, the list folds to one quiet line ("Built on @handle · 4 steps",
 *   "Searched the web · 3 steps") and a chevron; a tap opens the list in place. `defaultOpen` starts it
 *   open (a stored list holding a failed step: the cross shows where the run stopped).
 *
 * Monochrome by rule (CLAUDE.md "Accent dosage"): ink and muted ink only. Every string and picture comes
 * off the payload; nothing is computed or counted here. Geometry: decision 26 of the plan.
 */

/** At most this many pictures on a step: a wall of thumbnails stops saying anything. */
const MAX_PICTURES = 5;
/** At most this many pages on a step. */
const MAX_PAGES = 4;

/** Read before each step's words, so a screen reader hears the checkpoint's state. */
const STATUS_WORD: Readonly<Record<StepStatus, string>> = { active: "Now", done: "Done", failed: "Didn't finish" };

function StepIcon({ status }: { status: StepStatus }) {
  // 14 on the words' 21 line: 3.5 down.
  if (status === "active") return <AudienceMark state="working" className="mt-[3.5px]" />;
  if (status === "done") return <CheckIcon size={14} strokeWidth={2.2} aria-hidden className="mt-[3.5px] shrink-0 text-foreground-muted" />;
  return <CloseIcon size={14} strokeWidth={2.2} aria-hidden className="mt-[3.5px] shrink-0 text-foreground-muted" />;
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
          className="block size-full object-cover"
        />
      )}
    </span>
  );
}

/** Several videos (or accounts): pictures only, 28 × 50 covers (a profile 28 round), 4 apart. */
function Covers({ items }: { items: readonly EvidenceItem[] }) {
  return (
    <span data-part="step-covers" aria-hidden="true" className="flex flex-wrap gap-1">
      {items.slice(0, MAX_PICTURES).map((item, i) => (
        <Picture
          key={i}
          part="step-cover"
          src={item.image}
          className={item.kind === "profile" ? "size-7 rounded-full" : "h-[50px] w-[28px] rounded-xs"}
        />
      ))}
    </span>
  );
}

/** One video or one account: its picture beside its @handle and its one stat; a link when safe. */
function Chip({ kind, image, handle, metric, href }: { kind: "video" | "profile"; image?: string | null; handle: string; metric?: string | null; href?: string | null }) {
  const body: ReactNode = (
    <span data-part="step-chip" data-kind={kind} className="flex min-w-0 items-center gap-2.5">
      <Picture
        part="step-chip-picture"
        src={image}
        className={kind === "profile" ? "size-7 rounded-full" : "h-16 w-9 rounded-sm"}
      />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-meta font-[520] leading-[18px] text-foreground">@{handle}</span>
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
    <a href={href} target="_blank" rel="noopener noreferrer" className="w-fit min-w-0 rounded-md transition-opacity duration-150 hover:opacity-80">
      {body}
    </a>
  );
}

function PageChip({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span data-part="step-page" className="inline-flex h-[18px] min-w-0 items-center gap-1.5 rounded-sm bg-surface-sunken px-1.5 text-meta leading-[18px] text-foreground-secondary">
      <span aria-hidden="true" className="block size-3 shrink-0 overflow-hidden rounded-xs bg-surface">
        {!failed && (
          // eslint-disable-next-line @next/next/no-img-element -- the site's own icon (no third-party favicon service: the domains a creator searched stay theirs)
          <img
            src={`https://${domain}/favicon.ico`}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="block size-full object-cover"
          />
        )}
      </span>
      <span className="truncate">{domain}</span>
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

function StepEvidenceRow({ evidence }: { evidence: StepEvidence | undefined }) {
  if (!evidence) return null;
  // Frames on a step are the account read's recent post covers (buildFrameEvidence), drawn in their order;
  // the video test's keyframes never reach a step.
  const items = [...(evidence.items ?? [])].sort(byFrameOrder);
  // The parser already refuses a page that is not a public site; a list handed in another way is held to
  // the same rule, since each chip's icon is fetched from its domain.
  const pages = (evidence.pages ?? []).filter(isPageDomain).slice(0, MAX_PAGES);
  const one = items.length === 1 && items[0]!.kind !== "frame" && items[0]!.label ? items[0]! : null;
  const parts: ReactNode[] = [];
  if (evidence.source) {
    const s = evidence.source;
    parts.push(<Chip key="source" kind="video" image={s.image} handle={s.handle} metric={s.metric} href={s.href} />);
  }
  if (one) {
    parts.push(<Chip key="one" kind={one.kind === "profile" ? "profile" : "video"} image={one.image} handle={one.label!} metric={one.metric} href={one.href} />);
  } else if (items.length > 0) {
    parts.push(<Covers key="covers" items={items} />);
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
    <div data-part="step-evidence" className="flex min-w-0 flex-col gap-2">
      {parts}
    </div>
  );
}

function StepRow({ step, note }: { step: RunStep; note: string | null }) {
  const query = step.evidence?.query;
  return (
    // Atomic: the list reads only what changed, so a status flip would be read as "Done" alone; the row is
    // read whole, "Done: <words>".
    <li data-part="run-step" data-status={step.status} aria-atomic="true" className="flex min-w-0 items-start gap-2.5">
      <StepIcon status={step.status} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <p className="min-w-0 text-ui leading-[21px] text-foreground-secondary">
            <span className="sr-only">{STATUS_WORD[step.status]}: </span>
            <span data-part="step-words" className={step.status === "active" ? "font-[520] text-foreground" : undefined}>
              {step.words}
            </span>
            {query ? <span className="text-foreground-muted">: {query}</span> : null}
          </p>
          {note ? (
            <span data-part="step-note" className="shrink-0 whitespace-nowrap text-meta font-[430] leading-[21px] text-foreground-muted tabular-nums">
              {note}
            </span>
          ) : null}
        </div>
        <StepEvidenceRow evidence={step.evidence} />
      </div>
    </li>
  );
}

export function RunSteps({ steps, note = null, live = true }: { steps: readonly RunStep[]; note?: string | null; live?: boolean }) {
  // The note sits on the step being worked on: the latest active one.
  let noteAt = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i]!.status === "active") {
      noteAt = i;
      break;
    }
  }
  return (
    // `status` is atomic by default, which would re-read every step on each change; only what changed is read.
    <div data-part="run-steps" role={live ? "status" : undefined} aria-live={live ? "polite" : undefined} aria-atomic={live ? false : undefined}>
      <ol className="flex flex-col gap-2.5">
        {steps.map((step, i) => (
          <StepRow key={step.id} step={step} note={i === noteAt ? note : null} />
        ))}
      </ol>
    </div>
  );
}

/**
 * Under a live list with no step working (final review A2: the judge's revise call after "Wrote …", a
 * chat after its lookup before its next words, a dispatched run between its writing and its cards): the
 * chat's working mark in a step's icon column, and the usual note at the right. No words: it is not a
 * step and claims nothing. Hidden from readers (the note is not a checkpoint); outside the list.
 */
export function RunWorking({ note = null }: { note?: string | null }) {
  return (
    <div data-part="run-working" aria-hidden="true" className="flex min-w-0 items-start gap-2.5">
      <AudienceMark state="working" className="mt-[3.5px]" />
      <div className="flex min-h-[21px] min-w-0 flex-1 items-start justify-end">
        {note ? (
          <span data-part="working-note" className="shrink-0 whitespace-nowrap text-meta font-[430] leading-[21px] text-foreground-muted tabular-nums">
            {note}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function StepsLine({ steps, defaultOpen = false }: { steps: readonly RunStep[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const summary = stepsSummary(steps);
  if (!summary) return null;
  return (
    <div data-part="steps-line" className="flex flex-col gap-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-fit cursor-pointer items-center gap-1 rounded-md text-meta leading-[18px] text-foreground-muted transition-colors duration-150 hover:text-foreground-secondary"
      >
        <span>{summary}</span>
        <ChevronIcon size={13} strokeWidth={2.1} aria-hidden className={open ? "shrink-0 rotate-90 transition-transform duration-150" : "shrink-0 transition-transform duration-150"} />
      </button>
      {open && <RunSteps steps={steps} live={false} />}
    </div>
  );
}
