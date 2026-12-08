"use client";

import { useId, useState } from "react";

import { RemixPreview } from "@/components/home-next/remix-carousel";
import type { TextResultModel } from "@/lib/result/text-result";
import type { HookCardBlock, HookProof, IdeaCardBlock } from "@/lib/tools/blocks";
import { foldLead } from "@/lib/thread-next/first-sentence";
import { outboundUrl } from "@/lib/thread-next/outbound-url";
import { usableWhy } from "@/lib/thread-next/pick-line";
import { dropOfProof } from "@/lib/thread-next/run-source";
import { cn } from "@/lib/utils";

import { AnswerPrimary, PROSE, keepHyphens } from "./answer-card";
import type { GaugeState } from "./answer-gauge";
import { ExternalIcon } from "./answer-icons";
import { useWide } from "./answer-sheet";
import { ChevronIcon, DocIcon, PenIcon } from "./field-icons";
import { MoreButton, useFold } from "./fold-more";
import { ProofCover } from "./remix-answer";
import { FLUSH_BOX, SheetAudience } from "./sheet-audience";
import { sourceStatsOf, theirOpening } from "./source-strip";

/**
 * The detail sheet's bodies (skills UI, spec 2026-12-07 §2.2). Under the sheet's large line (its heading,
 * with Copy and Save beside it, `AnswerSheet`'s `headingAside`), top to bottom:
 *
 * 1. **Built on**: the source's cover, handle, proof line (`sourceStatsOf`) and "Their opening: “…”" (its
 *    own public words, never the curated prose). It opens the video: in the app on a phone (the Home
 *    carousel's preview, no Remix), in a new tab on a desk (`useWide`). No address: a plain row.
 * 2. **Your audience** (`SheetAudience`): Test on your audience → the ring and one line while it runs →
 *    the number, the ring by group, the extremes, Full breakdown. The result is one tap from the overview.
 * 3. A hook: "Visual", "Why it works" (the writer's plain reason whole when usable, else its mechanism's
 *    lead, folded). An idea: "Topic", "The take", "Why it works", "Why it fits" (folded), "Format".
 * 4. "Script this one" (the one primary, no cost shown); an idea's sheet adds the quiet "Write hooks".
 *
 * Never: fraction, band, scroll quote, target, rank, seed line, channel.
 */

export interface SheetGauge {
  state: GaugeState;
  /** Its last test failed and it has no number. */
  failed: boolean;
  /** The text it tests. */
  text: string;
  /** The result page, once tested and its key is known; null: no link (yet). */
  href: string | null;
  onSimulate?: () => void;
  /** The per-group result once tested (`TextSimApi.resultOf`); null or absent before. */
  result?: TextResultModel | null;
  /**
   * The running block's one line. SEAM for the loading session (spec §3.4; plan 2026-12-07-loading-steps on
   * claude/loading-steps): `PackSheet` passes `activeStepWords(sim?.stepsOf(text) ?? null)` once the text
   * simulation streams; until then null. Fallbacks are "Testing" (running) and "Waiting" (queued), never
   * "Simulating", never an invented phase. There is no `steps` field here, by contract.
   */
  statusWords?: string | null;
}

/** The first sentence, and "More" that opens the rest in place (focus moves to the whole text; `useFold`). */
function FoldedText({ text }: { text: string }) {
  const { open, openFold, wholeRef } = useFold();
  const whole = text.trim();
  const lead = foldLead(whole);
  if (open || lead === null) {
    return (
      <span tabIndex={open ? -1 : undefined} ref={wholeRef}>
        {keepHyphens(whole)}
      </span>
    );
  }
  return (
    <>
      {keepHyphens(lead)} <MoreButton onOpen={openFold} />
    </>
  );
}

function SheetSection({ label, plain = false, children }: { label: string; plain?: boolean; children: React.ReactNode }) {
  return (
    <section className="border-t border-border px-0.5 py-3">
      <h3 className="text-meta font-[620] text-foreground-secondary">{label}</h3>
      {plain ? children : <p className={cn("mt-[3px] text-pretty text-ui leading-[21px] text-foreground", PROSE)}>{children}</p>}
    </section>
  );
}

/** "Built on": the video the line was built on, and the way to watch it. */
function BuiltOn({ proof }: { proof: HookProof }) {
  const wide = useWide();
  const openingId = useId();
  // The preview stays drawn while it closes (`open` goes first), so it fades out whole.
  const [preview, setPreview] = useState<{ open: boolean; from: HTMLElement | null } | null>(null);
  const handle = proof.handle.trim().replace(/^@+/, "");
  const stats = sourceStatsOf(proof);
  const opening = theirOpening(proof);
  const href = outboundUrl(proof.videoUrl);
  const name = `Built on @${handle}${stats ? `, ${stats}` : ""}`;
  const body = (
    <>
      <ProofCover src={proof.coverUrl} />
      <span className="block min-w-0 flex-1">
        <span className="block truncate text-reading font-[620] leading-[21px] text-foreground">@{handle}</span>
        {stats && <span className="block text-meta leading-[21px] text-foreground-secondary tabular-nums">{stats}</span>}
        {opening && (
          <span id={openingId} data-part="their-opening" className={cn("mt-0.5 block text-pretty text-meta leading-[18px] text-foreground-secondary", PROSE)}>
            Their opening: {opening}
          </span>
        )}
      </span>
      {href &&
        (wide ? (
          <ExternalIcon size={16} aria-hidden className="shrink-0 text-foreground-muted" />
        ) : (
          <ChevronIcon size={14} strokeWidth={2.1} aria-hidden className="shrink-0 text-foreground-muted" />
        ))}
    </>
  );
  const box = cn("mt-2 flex items-center gap-[11px] rounded-xl bg-foreground/5 py-2 pl-2 pr-3.5 text-left", FLUSH_BOX);
  const describedBy = opening ? openingId : undefined;
  return (
    <SheetSection label="Built on" plain>
      {!href ? (
        <div data-sheet="built-on" className={box}>
          {body}
        </div>
      ) : wide ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          data-sheet="built-on"
          aria-label={`${name}. Opens the video in a new tab`}
          aria-describedby={describedBy}
          className={cn(box, "transition-colors duration-150 hover:bg-foreground/8")}
        >
          {body}
        </a>
      ) : (
        <button
          type="button"
          data-sheet="built-on"
          aria-haspopup="dialog"
          aria-label={`${name}. Opens the video`}
          aria-describedby={describedBy}
          onClick={(event) => setPreview({ open: true, from: event.currentTarget })}
          className={cn(box, "cursor-pointer transition-colors duration-150 hover:bg-foreground/8")}
        >
          {body}
        </button>
      )}
      {/* Over the detail sheet: a layer above it, which it dims (final review V1). */}
      {preview && (
        <RemixPreview
          drop={dropOfProof(proof)}
          open={preview.open}
          onOpenChange={(open) => setPreview((p) => (p ? { ...p, open } : p))}
          returnFocus={preview.from}
          nested
        />
      )}
    </SheetSection>
  );
}

function AudienceOf({ gauge }: { gauge: SheetGauge }) {
  return (
    <SheetAudience
      state={gauge.state}
      failed={gauge.failed}
      result={gauge.result ?? null}
      href={gauge.href}
      onTest={gauge.onSimulate}
      statusWords={gauge.statusWords ?? null}
    />
  );
}

/**
 * "Script this one", and under an idea's the quiet "Write hooks" (`onHooks`; hooks have none). Given no
 * handler it is drawn disabled, as the primary is.
 */
function SheetPrimary({ onScript, onHooks, hooks = false }: { onScript?: () => void; onHooks?: () => void; hooks?: boolean }) {
  return (
    <div className="mt-2">
      <AnswerPrimary icon={<DocIcon size={20} aria-hidden className="shrink-0" />} label="Script this one" onClick={onScript} />
      {hooks && (
        <button
          type="button"
          onClick={onHooks}
          disabled={!onHooks}
          className="mt-1.5 flex h-10 w-full cursor-pointer items-center justify-center gap-[7px] rounded-xl text-reading font-[570] text-foreground-secondary transition-colors duration-150 hover:bg-surface-sunken hover:text-foreground active:bg-surface-sunken active:text-foreground disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <PenIcon size={17} aria-hidden className="shrink-0" />
          Write hooks
        </button>
      )}
    </div>
  );
}

export function HookSheetBody({ hook, gauge, onScript }: { hook: HookCardBlock["props"]; gauge: SheetGauge; onScript?: () => void }) {
  const mechanism = hook.mechanism.trim();
  // Attila's pick (spec 2026-11-25-maven-pick-design.md §3.2): the writer's plain reason, short by rule,
  // so it is shown whole; a pack written before it has none and keeps its folded mechanism.
  const why = usableWhy(hook.why, hook.hookLine);
  const visual = hook.visualHook?.onScreen?.trim();
  return (
    <div data-sheet="body" className="mt-3">
      {hook.proof && <BuiltOn proof={hook.proof} />}
      <AudienceOf gauge={gauge} />
      {visual && <SheetSection label="Visual">{keepHyphens(visual)}</SheetSection>}
      {(why || mechanism) && <SheetSection label="Why it works">{why ? keepHyphens(why) : <FoldedText text={mechanism} />}</SheetSection>}
      <SheetPrimary onScript={onScript} />
    </div>
  );
}

/**
 * The ideas runner's grounding line (`buildGroundingLine`, `src/lib/kc/grounding-line.ts`), in both of
 * its forms: "Because: …" and a list of audience tags, or "Based on TikTok baselines — add your
 * profile for tailored ideas" when the profile is thin.
 */
const GROUNDING_LINE = /^(because\s*:|based on .+ baselines\b)/i;

export function IdeaSheetBody({
  idea,
  gauge,
  onScript,
  onHooks,
}: {
  idea: IdeaCardBlock["props"];
  gauge: SheetGauge;
  onScript?: () => void;
  /** Asks for hooks from this idea ("Write hooks"); none: the button is drawn disabled. */
  onHooks?: () => void;
}) {
  const take = idea.take.trim();
  const topic = idea.topic.trim();
  const mechanism = idea.mechanism.trim();
  // Today's ideas runner stores its audience grounding line here: the engine's words, not a reason a
  // creator can read (seen on a real thread, 2026-11-23). Not shown. A sentence is.
  const stored = idea.whyItFits.trim();
  const why = GROUNDING_LINE.test(stored) ? "" : stored;
  const format = idea.format?.trim();
  return (
    <div data-sheet="body" className="mt-3">
      {idea.proof && <BuiltOn proof={idea.proof} />}
      <AudienceOf gauge={gauge} />
      {topic && <SheetSection label="Topic">{keepHyphens(topic)}</SheetSection>}
      {take && <SheetSection label="The take">{keepHyphens(take)}</SheetSection>}
      {mechanism && (
        <SheetSection label="Why it works">
          <FoldedText text={mechanism} />
        </SheetSection>
      )}
      {why && (
        <SheetSection label="Why it fits">
          <FoldedText text={why} />
        </SheetSection>
      )}
      {format && <SheetSection label="Format">{keepHyphens(format)}</SheetSection>}
      <SheetPrimary onScript={onScript} onHooks={onHooks} hooks />
    </div>
  );
}
