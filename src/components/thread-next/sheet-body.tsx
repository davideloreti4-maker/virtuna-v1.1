"use client";

import { useId, useRef, useState } from "react";

import { RemixPreview } from "@/components/home-next/remix-carousel";
import type { TextResultModel } from "@/lib/result/text-result";
import type { HookCardBlock, HookProof, IdeaCardBlock } from "@/lib/tools/blocks";
import { foldLead } from "@/lib/thread-next/first-sentence";
import { outboundUrl } from "@/lib/thread-next/outbound-url";
import { usableWhy } from "@/lib/thread-next/pick-line";
import { dropOfProof, sourceStatsOf } from "@/lib/thread-next/run-source";
import { cn } from "@/lib/utils";

import { AnswerPrimary, AnswerSecondary, PROSE, keepHyphens } from "./answer-card";
import { PulseGlyph, type GaugeState } from "./answer-gauge";
import { ChevronIcon, DocIcon, PenIcon } from "./field-icons";
import { MoreButton, useFold } from "./fold-more";
import { ProofCover } from "./proof-cover";
import { SheetAudience } from "./sheet-audience";
import { theirOpening } from "./source-strip";
import { NO_RING, useFocusHold } from "./use-focus-hold";

/**
 * The detail sheet's bodies (skills UI, spec 2026-12-07 §2.2; redesigned with the owner 2026-12-10,
 * `.scratch/sc/SPEC.md` PR A rule 5: the sheets "read like settings pages", a label and a hairline per
 * section). Under the sheet's large line (its heading, with Copy and Save beside it, `AnswerSheet`'s
 * `headingAside`), blocks 20 apart with no label and no hairline, top to bottom:
 *
 * 1. **Built on**, unboxed as the card's source row: the cover, "Built on @handle", the proof line
 *    (`sourceStatsOf`) and "Their opening: “…”" whole (its own public words, never the curated prose). It
 *    opens the video in the app on a phone and a desk alike (the Home carousel's preview, no Remix; it
 *    opened a new tab on a desk until 2026-12-10). No address: a plain row.
 * 2. Why it works, as a plain paragraph: a hook's writer's reason whole when usable, else its mechanism's
 *    lead, folded. An idea's take, its mechanism (folded) and why it fits (folded), a paragraph each.
 * 3. The quiet facts, one muted line each: a hook's "Visual: …"; an idea's "Topic: …" and "Format: …".
 * 4. The test's result (`SheetAudience`), only once there is one to show: running, tested or failed.
 * 5. The actions, at most two (owner 2026-12-10): "Script this one" (the primary, no cost shown) and
 *    "Test" (the secondary) until the text is tested or a test of it is in flight; it is the retry after
 *    a failure, described by "Couldn't test". An idea's sheet keeps its third, quiet "Write hooks" under
 *    them, as before the redesign (reported to the owner, not dropped).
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

/** A plain paragraph in the ink: the sheet's prose, no label over it. */
function Paragraph({ part, children }: { part: string; children: React.ReactNode }) {
  return (
    <p data-sheet={part} className={cn("text-pretty text-ui leading-[22px] text-foreground", PROSE)}>
      {children}
    </p>
  );
}

/** A quiet fact on one muted line, its name leading it ("Visual: …"). */
function Fact({ part, name, children }: { part: string; name: string; children: React.ReactNode }) {
  return (
    <p data-sheet={part} className={cn("text-pretty text-reading leading-5 text-foreground-secondary", PROSE)}>
      {name}: {children}
    </p>
  );
}

/** "Built on": the video the line was built on, and the way to watch it. */
function BuiltOn({ proof }: { proof: HookProof }) {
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
      <ProofCover src={proof.coverUrl} slim />
      <span className={cn("block min-w-0 flex-1 text-meta leading-[18px] text-foreground-secondary", PROSE)}>
        <span className="block truncate">
          Built on <span className="font-[560] text-foreground">@{handle}</span>
        </span>
        {stats && <span className="block tabular-nums">{stats}</span>}
        {opening && (
          <span id={openingId} data-part="their-opening" className="mt-0.5 block text-pretty">
            Their opening: {opening}
          </span>
        )}
      </span>
      {href && (
        <ChevronIcon
          size={14}
          strokeWidth={2.1}
          aria-hidden
          className="shrink-0 text-foreground-muted transition-colors duration-150 group-hover:text-foreground-secondary"
        />
      )}
    </>
  );
  const row = "flex w-full items-center gap-3 text-left";
  return (
    <>
      {!href ? (
        <div data-sheet="built-on" className={row}>
          {body}
        </div>
      ) : (
        <button
          type="button"
          data-sheet="built-on"
          aria-haspopup="dialog"
          aria-label={`${name}. Opens the video`}
          aria-describedby={opening ? openingId : undefined}
          onClick={(event) => setPreview({ open: true, from: event.currentTarget })}
          className={cn(row, "group cursor-pointer rounded-lg")}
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
    </>
  );
}

/**
 * The test's result and the actions under it: "Script this one", and "Test" while the text has no number
 * and no test in flight. Given no handler each is drawn disabled. An idea's sheet adds the quiet "Write
 * hooks" under them (`hooks`).
 *
 * Pressing Test takes the button away with it, and focus would fall out of the sheet's content: once it is
 * gone, the result block that took its place takes focus (`useFocusHold`, final review F1; a place, no
 * ring), else the actions' row. A test the queue refuses keeps its button, and focus on it.
 */
function ResultAndActions({
  gauge,
  onScript,
  onHooks,
  hooks = false,
}: {
  gauge: SheetGauge;
  onScript?: () => void;
  onHooks?: () => void;
  hooks?: boolean;
}) {
  const failedId = useId();
  const block = useRef<HTMLElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const hold = useFocusHold();
  const testable = gauge.state.kind === "empty";
  const { onSimulate } = gauge;
  const startTest = onSimulate
    ? () => {
        hold(() => block.current ?? actions.current);
        onSimulate();
      }
    : undefined;
  return (
    <>
      <SheetAudience
        state={gauge.state}
        failed={gauge.failed}
        result={gauge.result ?? null}
        href={gauge.href}
        statusWords={gauge.statusWords ?? null}
        failedId={failedId}
        blockRef={block}
      />
      <div data-sheet="actions" ref={actions} tabIndex={-1} style={NO_RING} className="flex flex-col items-start gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <AnswerPrimary icon={<DocIcon size={18} aria-hidden className="shrink-0" />} label="Script this one" onClick={onScript} />
          {testable && (
            <AnswerSecondary
              icon={<PulseGlyph size={18} className="shrink-0" />}
              label="Test"
              onClick={startTest}
              describedBy={gauge.failed ? failedId : undefined}
            />
          )}
        </div>
        {hooks && (
          <button
            type="button"
            onClick={onHooks}
            disabled={!onHooks}
            className="-ml-2.5 inline-flex h-10 cursor-pointer items-center gap-[7px] rounded-xl px-2.5 text-reading font-[570] text-foreground-secondary transition-colors duration-150 hover:bg-surface-sunken hover:text-foreground active:bg-surface-sunken active:text-foreground disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <PenIcon size={17} aria-hidden className="shrink-0" />
            Write hooks
          </button>
        )}
      </div>
    </>
  );
}

/** The column every body is: its blocks 20 apart, 2 in from the sheet's edges as its heading is. */
const BODY = "mt-4 flex flex-col gap-5 px-0.5";

export function HookSheetBody({ hook, gauge, onScript }: { hook: HookCardBlock["props"]; gauge: SheetGauge; onScript?: () => void }) {
  const mechanism = hook.mechanism.trim();
  // Attila's pick (spec 2026-11-25-maven-pick-design.md §3.2): the writer's plain reason, short by rule,
  // so it is shown whole; a pack written before it has none and keeps its folded mechanism.
  const why = usableWhy(hook.why, hook.hookLine);
  const visual = hook.visualHook?.onScreen?.trim();
  return (
    <div data-sheet="body" className={BODY}>
      {hook.proof && <BuiltOn proof={hook.proof} />}
      {(why || mechanism) && <Paragraph part="why">{why ? keepHyphens(why) : <FoldedText text={mechanism} />}</Paragraph>}
      {visual && (
        <Fact part="visual" name="Visual">
          {keepHyphens(visual)}
        </Fact>
      )}
      <ResultAndActions gauge={gauge} onScript={onScript} />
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
    <div data-sheet="body" className={BODY}>
      {idea.proof && <BuiltOn proof={idea.proof} />}
      {take && <Paragraph part="take">{keepHyphens(take)}</Paragraph>}
      {mechanism && (
        <Paragraph part="why">
          <FoldedText text={mechanism} />
        </Paragraph>
      )}
      {why && (
        <Paragraph part="fits">
          <FoldedText text={why} />
        </Paragraph>
      )}
      {(topic || format) && (
        // The quiet facts together, 4 apart: one group in the column, not two blocks.
        <div className="flex flex-col gap-1">
          {topic && (
            <Fact part="topic" name="Topic">
              {keepHyphens(topic)}
            </Fact>
          )}
          {format && (
            <Fact part="format" name="Format">
              {keepHyphens(format)}
            </Fact>
          )}
        </div>
      )}
      <ResultAndActions gauge={gauge} onScript={onScript} onHooks={onHooks} hooks />
    </div>
  );
}
