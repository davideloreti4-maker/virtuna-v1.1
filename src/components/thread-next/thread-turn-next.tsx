"use client";

/**
 * ThreadTurnNext — the thread's turn under the new look (spec 2026-11-21 §3, §4; plan Task 5):
 * the ONE renderer of every turn, persisted and live. `ThreadTurn` picks it in the flag-on build
 * (a constant fork at its export), so history, the live tail and `/dev/cards` all draw through it.
 *
 *     the user turn (slice 1's bubble, a reloaded video's tile above it)
 *     → the "Attila" label
 *     → while the run is live (spec 2026-12-07 §1.1), in one polite region kept for as long as the
 *       stream is open: its steps as they arrive (`RunSteps`), or before the first one the line that
 *       says what it is doing ("Thinking" before the run is named, the chat's step words while it
 *       searches); never a card, outline or skeleton. A plain chat answer's text as it streams, word by
 *       word (`StreamedAnswer`); a composed card draws the moment it lands, its closing line streaming
 *       under it (step progress §4.5)
 *     → once the answer is in, the steps folded to one line above it (`StepsLine`), open while one
 *       works, on a live error, or when one failed; a live run whose stream has ended closes its working
 *       steps with the cross, as the server stores them (`closeEnded`)
 *     → the error and Retry (today's copy), when the run failed, under its steps
 *     → after: one part per result (`partsOf`): a card per pack, script, remix, video and account
 *       read, a chat answer's text, the interactive legacy blocks, the fallback card for the rest;
 *       under a pack, Attila's pick before the numbers are in (hooks), then the one computed
 *       sentence; how the turn ended when it did not simply finish ("Stopped", or cut off with Retry
 *       the rest: `TurnStatusLine`), and a live run the route has just cut off the same line, its
 *       Retry the run's own
 *     → the turn's action row (Copy · Try again · ‹ k/n ›, `TurnActions`) under its parts, above the
 *       chips; versions (chat regenerate and edit): Copy once the turn has ended (rulings 17), Try
 *       again on the thread's last chat turn, the arrows on a turn with more than one version
 *     → the two chips, under the last answer only
 *
 * The landing (§4.3, rulings 11): a turn that waited in this visit and then shows its cards draws
 * them in one after another (`LandingGroup`, each card's `land` places, the chips 3 after the
 * last), and remembers that moment (`markLanded`, by the answer's key, `landingKeyOf`); the turn drawn
 * in its place within the landing's window (the persisted copy after the fold) carries on from
 * there (`landedAgo`, read once at mount). Every other mount is at rest.
 *
 * Not drawn, by rule (spec §3.1): the intro line, the run's live spine and its receipt, warnings,
 * the outliers offer, the closing paragraph and its forward chip, any narration in a turn with a
 * result card, and the room's scroll-spy anchors (the room is off under the flag).
 *
 * Each part sits in `BlockOriginContext` with the origin of its ORIGINAL block (a pack's or a
 * remix run's first item), so a save keeps its message ref however many blocks were dropped.
 *
 * Text simulations go through the thread's one queue (`useTextSim`, provided by the composer):
 * hooks as "hook", ideas as "idea", a script's opening as "script", a remix hook as "remix", keyed
 * by the text itself (`sealKey`). Outside the provider (and without the composer's handoffs) the
 * cards draw their controls disabled.
 *
 * Step 2: a pack row opens its details sheet (`PackSheet`), which saves with that row's OWN origin;
 * a pack row never links (its tested number is a chip; the result is in its sheet, spec 2026-12-07
 * §2.1). A simulated text links to its result page (`resultLinkOf`) once the thread id
 * (`ThreadIdContext`) and its key (`useSealKeys`) are known: a script's opener as an opening line, a
 * remix hook as a hook. Every text-result link waits while any test in the thread is queued or running
 * (`busy`, owner 2026-12-08): leaving the thread drops them all. A video card's primaries do not (owner D1).
 */

import { useContext, useRef, useState } from "react";

import { FollowupRow } from "@/components/thread/followup-row";
import { FieldWaitContext, type FieldWaitProps } from "@/components/thread/field-wait";
import { MessageBlocks } from "@/components/thread/message-blocks";
import { SKILL_RUN_META } from "@/components/thread/run-capsule";
import type { StageState } from "@/components/thread/progress-checklist";
import { SkillRunError } from "@/components/thread/run-notices";
import { ThreadUserTurn } from "@/components/thread/thread-shell";
import type { LiveRun, ThreadTurnProps } from "@/components/thread/thread-turn";
import { useFollowupHandler } from "@/lib/followup-context";
import { useOnWriteScriptHook } from "@/lib/hook-test-context";
import { runErrorCopy } from "@/lib/net/run-failure";
import { plannedSteps, workingWordsOf } from "@/lib/run-steps/derive";
import { BlockOriginContext, ThreadIdContext } from "@/lib/save-provenance-context";
import { useOnTestScript } from "@/lib/script-test-context";
import { useTurnOps } from "@/lib/thread-next/turn-ops-context";
import { isReplaceable, tryAgainSkillOf } from "@/lib/thread-next/turn-ops";
import { scriptBrief } from "@/lib/script-utils";
import { accountCardOf } from "@/lib/thread-next/account-card";
import { answerIsIn } from "@/lib/thread-next/answer-in";
import { hasResultCard, isComposedOnly, partsOf, type AnswerPart } from "@/lib/thread-next/answer-parts";
import { fallbackOf } from "@/lib/thread-next/fallback-lines";
import { ideaLineOf } from "@/lib/thread-next/idea-line";
import { landStyle, landedAgo, landingGrew, landingKeyOf, markLanded } from "@/lib/thread-next/landing";
import { nextFollowups } from "@/lib/thread-next/next-followups";
import { rowProofOf } from "@/lib/thread-next/row-proof";
import { runSourceOf } from "@/lib/thread-next/run-source";
import { fieldWaitWords, statusWords } from "@/lib/thread-next/run-status";
import { stepWords } from "@/lib/thread-next/step-words";
import { sealKey } from "@/lib/threads/sim-seals";
import { blockTypesOf, cardLinesOf, classifyTurn, type ChatTurnKind } from "@/lib/tools/chat-followups";
import type { AccountReadBlock, ScriptCardBlock } from "@/lib/tools/blocks";
import type { ActiveStep } from "@/lib/tools/chat-steps";
import type { RunStep } from "@/lib/tools/run-steps";
import type { BlockOrigin } from "@/components/app/home/rehydrate-thread";

import { AccountAnswer, accountLands } from "./account-answer";
import { AskPanel } from "./ask-panel";
import { NextAssistantTurn } from "./assistant-label";
import { AudienceMark } from "./audience-mark";
import type { GaugeState } from "./answer-gauge";
import { PackSentence } from "./answer-sentence";
import { ComposedAnswer } from "./composed-answer";
import { FallbackAnswer } from "./fallback-answer";
import { LandingGroup } from "./landing-group";
import { PackAnswer, packLastLand, type PackRow } from "./pack-answer";
import { PackSheet } from "./pack-sheet";
import { useAdoptDetail } from "./side-panel";
import { CardSave } from "./sheet-actions";
import { RemixAnswer, remixLands } from "./remix-answer";
import { EvidenceRow, RunStatus } from "./run-status";
import { RunSteps, StepsLine, useRunClock } from "./run-steps";
import { ScriptAnswer, scriptLastLand } from "./script-answer";
import { StreamedAnswer } from "./streamed-text";
import { TurnActions, type VersionArrow, type VersionNav } from "./turn-actions";
import { CutOffLine, TurnStatusLine } from "./turn-status-line";
import { useTextSim, type TextKind, type TextSimApi } from "./text-sim";
import { resultLinkOf, useSealKeys } from "./use-seal-keys";
import { useOncePerBurst } from "./use-once-per-burst";
import { videoOfTurn } from "./user-turn";
import { VideoAnswer } from "./video-answer";
import { VideoRunning } from "./video-running";
import { EditAnswer } from "./edit-answer";
import { WebSourcesRow } from "./web-sources-row";

const EMPTY: GaugeState = { kind: "empty" };

/** No steps: one array, so a turn without any does not draw a new one each render. */
const NO_STEPS: readonly RunStep[] = [];

/** The chat's own work (a search, a page, a card: chat-steps.ts), never crossed once it has finished. */
const isChatOwn = (step: RunStep) => step.id.startsWith("tool:");

/**
 * A live run whose stream has ended (it finished, was stopped, or failed): no frame reaches the turn any
 * more (a stream hook stops reading at `error`, before the crosses the recorder sends after it), so its
 * steps close here as the server closes them and the stored run keeps them (recorder.ts `fail` / `close`,
 * derive.ts `fromFail`): every working step takes the cross. A run that `failed` with none of its own
 * steps working: its last step takes it, in the words it showed while it worked (`workingWordsOf`), so
 * the list never claims a result that does not exist. Never one of the chat's own steps. The same list
 * when nothing changes.
 */
function closeEnded(steps: readonly RunStep[], failed: boolean): readonly RunStep[] {
  const runWorked = steps.some((s) => s.status === "active" && !isChatOwn(s));
  let next: RunStep[] | null = steps.some((s) => s.status === "active")
    ? steps.map((s) => (s.status === "active" ? { ...s, status: "failed" as const } : s))
    : null;
  if (failed && !runWorked) {
    const at = steps.findLastIndex((s) => !isChatOwn(s));
    const last = steps[at];
    if (last && last.status !== "failed") {
      next ??= steps.slice();
      next[at] = { ...last, status: "failed", words: workingWordsOf(last.words) };
    }
  }
  return next ?? steps;
}

/** The wait of a run not named yet: the line "Thinking" (`statusWords` of a kind it does not know). */
const UNNAMED = "chat";

/**
 * The persisted run stamp's skill, if the turn has one: the LAST `run-header` that names one. A turn can
 * hold two runs (an old chip-launched run saved no user turn, so it folded into the turn before), and
 * the chips, the wait and the error copy all belong to the latest run (Task 7 critic).
 */
function stampedSkillOf(blocks: readonly unknown[]): string | null {
  let skill: string | null = null;
  for (const raw of blocks) {
    const b = raw as { type?: unknown; props?: { skill?: unknown } } | null;
    if (b?.type === "run-header" && typeof b.props?.skill === "string") skill = b.props.skill;
  }
  return skill;
}

/** An in-thread field's wait, drawn as this look's wait: the status line and its evidence row. */
function drawFieldWait({ skill, stages, plan, evidence }: FieldWaitProps): React.ReactNode {
  return (
    <div data-part="field-wait" className="flex flex-col gap-1.5 py-1">
      <RunStatus words={fieldWaitWords(skill, stages, plan)} note={null} />
      <EvidenceRow evidence={evidence} />
    </div>
  );
}

/** The turn's display kind, in the legacy turn's precedence: the live run, the stamp, the cards. */
function skillOf(blocks: readonly unknown[], live: LiveRun | null | undefined): ChatTurnKind {
  return live?.skill ?? ((stampedSkillOf(blocks) as ChatTurnKind | null) || classifyTurn(blockTypesOf(blocks)));
}

/** A row's gauge, read from the thread's one queue (empty, and no control, outside it). */
function rowOf(sim: TextSimApi | null, text: string): PackRow {
  return { key: sealKey(text), text, state: sim?.stateOf(text) ?? EMPTY, failed: sim?.failed(text) ?? false };
}

// ─── The parts ───────────────────────────────────────────────────────────────

function PackPart({ part, origins }: { part: Extract<AnswerPart, { kind: "hooks" | "ideas" }>; origins: readonly (BlockOrigin | null)[] }) {
  const sim = useTextSim();
  // A script costs 2 credits: a tap that lands twice must write one (`useOncePerBurst`).
  const writeScript = useOncePerBurst(useOnWriteScriptHook());
  // "Write hooks" on an idea's sheet: the thread's one way to send a follow-up with its skill picked
  // (`useFollowupHandler`, as the account card's button). A hooks run costs credits: a tap that lands
  // twice sends one.
  const followup = useOncePerBurst(useFollowupHandler());
  const kind: TextKind = part.kind === "hooks" ? "hook" : "idea";
  // One proven video per run (spec 2026-12-07 §1.3, §2.1): drawn once, on top, when every item carries
  // the same one; an older pack (a source per row, or gaps) keeps a hook's own line on its row.
  const source = runSourceOf(part.items.map(({ block }) => block.props.proof));
  // A hook's row carries the video it is built on, and the writer's rank and plain reason for the line
  // under the pack (Attila's pick); an idea's carries none of them. No row links anywhere: a tested row's
  // result is in its sheet, one tap away (spec 2026-12-07 §2.2).
  const rows: PackRow[] =
    part.kind === "hooks"
      ? part.items.map(({ block }) => ({
          ...rowOf(sim, block.props.hookLine),
          proof: rowProofOf(block.props.proof),
          rank: block.props.rank,
          why: block.props.why,
        }))
      : part.items.map(({ block }) => ({ ...rowOf(sim, block.props.title), sub: ideaLineOf(block.props) }));
  const texts = rows.map((r) => r.text);
  const queue = sim?.progress(texts) ?? null;
  // The row whose sheet is open (kept while it animates closed) and the button that opened it.
  const [sheet, setSheet] = useState<{ index: number; open: boolean; trigger: HTMLElement | null } | null>(null);
  // Every row opened so far keeps its own sheet for the life of the pack: its saved state (a live run's
  // lives only there) and "Copied" survive a visit to another row, and a closing sheet finishes its
  // animation while the next one opens. ("More" does not: it lives in the sheet's content, which
  // Radix removes on close, so a reopened sheet is folded again.)
  const [opened, setOpened] = useState<readonly number[]>([]);
  const openRow = (index: number, trigger: HTMLElement | null) => {
    setOpened((o) => (o.includes(index) ? o : [...o, index]));
    setSheet({ index, open: true, trigger });
  };
  // Desktop side panel (owner 2026-12-10): this pack's copy after the fold (the live turn gives way to the
  // persisted one) opens the row the panel was showing, so the panel stays (`useAdoptDetail`). No button
  // opened it here: closing it hands the focus to no row.
  useAdoptDetail(texts, (index) => openRow(index, null));

  // What a script starts from: a hook's line and its audience tag; an idea's seed hook, else its title.
  const scriptFrom = (i: number): [string, string] | null => {
    if (part.kind === "hooks") {
      const p = part.items[i]?.block.props;
      return p ? [p.hookLine, p.audienceArchetype ?? ""] : null;
    }
    const p = part.items[i]?.block.props;
    return p ? [p.seedHook || p.title, ""] : null;
  };
  // ONE script call for a row: the card's primary and the sheet's "Script this one" both make it. The
  // primary names the row ("hook 2", 1-based) for the message it sends; the sheet does not (§4.7:
  // "From a sheet, a remix or anywhere with no row number", the message stays "from this hook").
  const scriptRow = writeScript
    ? (i: number, label?: string) => {
        const from = scriptFrom(i);
        if (!from) return;
        if (label) writeScript(from[0], from[1], label);
        else writeScript(...from);
      }
    : undefined;

  // Hooks from an idea's row: it names the row ("idea 3", 1-based) as the script does, and carries the
  // idea as the run's anchor (the idea the hooks develop), so the run writes its usual pack about it
  // and not about strangers. Never as `cards`: that is a pack of hooks to rewrite, and a pack of one
  // made the run rewrite one line.
  const hooksRow =
    followup && part.kind === "ideas"
      ? (i: number) => {
          const p = part.items[i]?.block.props;
          if (!p) return;
          followup(`Write hooks for idea ${i + 1}.`, "hooks", {
            anchor: p.angle ? `${p.title} — ${p.angle}` : p.title,
          });
        }
      : undefined;

  return (
    <>
      <PackAnswer
        kind={kind}
        rows={rows}
        queue={queue}
        source={source}
        onSimulateAll={sim ? () => sim.fireAll(texts.map((text) => ({ text, kind }))) : undefined}
        onScript={scriptRow ? (i) => scriptRow(i, `${kind} ${i + 1}`) : undefined}
        onOpen={openRow}
      />
      <PackSentence kind={kind} rows={rows} />
      {opened.map((i) => (
        <PackSheet
          key={i}
          part={part}
          index={i}
          origin={origins[i] ?? null}
          open={sheet?.index === i && sheet.open}
          // Set, never toggled, and only for this row: a close can be reported twice (the handle and the shell).
          onOpenChange={(open) => setSheet((s) => (s?.index === i ? { ...s, open } : s))}
          // A sheet closing while another opens hands focus to no one: the new sheet takes it.
          returnFocus={sheet?.index === i ? sheet.trigger : null}
          onScript={scriptRow ? () => scriptRow(i) : undefined}
          onHooks={hooksRow ? () => hooksRow(i) : undefined}
        />
      ))}
    </>
  );
}

/** A script's opening line: the text its slot fires AND looks up (what the legacy card's door fired). */
function openerOf(block: ScriptCardBlock): string {
  return block.props.openingBeatSeed || block.props.beats[0]?.content || "";
}

function ScriptPart({ block }: { block: ScriptCardBlock }) {
  const sim = useTextSim();
  const testScript = useOnTestScript();
  const threadId = useContext(ThreadIdContext);
  const { beats } = block.props;
  const opener = openerOf(block);
  const keys = useSealKeys(opener ? [opener] : []);
  const state = sim?.stateOf(opener) ?? EMPTY;
  return (
    <ScriptAnswer
      block={block}
      opener={{
        state,
        failed: sim && opener ? sim.failed(opener) : false,
        onSimulate: sim && opener ? () => sim.fire(opener, "script") : undefined,
        // No link while any test in the thread waits: leaving would drop them all (`busy`).
        href: sim?.busy ? null : resultLinkOf(state, threadId, keys.get(opener.trim()), "opening"),
      }}
      onAddTake={testScript ? () => testScript(opener, scriptBrief(beats)) : undefined}
      save={<CardSave itemType="script" title={block.props.openingBeatSeed || beats[0]?.content || "Script"} snapshot={block.props} />}
    />
  );
}

function RemixPart({ part, origins }: { part: Extract<AnswerPart, { kind: "remix" }>; origins: readonly (BlockOrigin | null)[] }) {
  const sim = useTextSim();
  // A script costs 2 credits: a tap that lands twice must write one (`useOncePerBurst`).
  const writeScript = useOncePerBurst(useOnWriteScriptHook());
  const threadId = useContext(ThreadIdContext);
  const keys = useSealKeys(part.items.map((i) => i.block.props.adaptedHook));
  return (
    <RemixAnswer
      items={part.items.map((i) => i.block)}
      hookOf={(hook) => {
        const state = sim?.stateOf(hook) ?? EMPTY;
        return {
          state,
          failed: sim ? sim.failed(hook) : false,
          onSimulate: sim ? () => sim.fire(hook, "remix") : undefined,
          // No link while any test in the thread waits: leaving would drop them all (`busy`).
          href: sim?.busy ? null : resultLinkOf(state, threadId, keys.get(hook.trim()), "hook"),
        };
      }}
      onScript={writeScript ? (hook) => writeScript(hook, "") : undefined}
      // Each page saves with its OWN block's origin (a run's pages are separate blocks).
      save={(item, i) => <CardSave origin={origins[i] ?? null} itemType="remix" title={item.props.adaptedHook} snapshot={item.props} />}
      busy={!!sim?.busy}
    />
  );
}

/**
 * The account read's card (thread depth, second part §3). Its one button sends its ask as an Ideas run
 * through the thread's one way to send a follow-up (`useFollowupHandler`: the composer's, which holds
 * it while the last run is still closing). An Ideas run costs a credit: a tap that lands twice sends
 * one (`useOncePerBurst`). Outside the composer (a dev page) the button is drawn and does nothing.
 */
function AccountPart({ block }: { block: AccountReadBlock }) {
  const followup = useOncePerBurst(useFollowupHandler());
  return (
    <AccountAnswer
      block={block}
      onIdeas={followup ? (ask) => followup(ask, "ideas") : undefined}
      save={<CardSave itemType="read" title={`Account Read — @${block.props.handle}`} snapshot={block.props} />}
    />
  );
}

/** Every text this turn's rows can simulate: the same strings they fire (pack rows, the script's
 *  opener, the remix hooks). */
function simTextsOf(parts: readonly AnswerPart[]): string[] {
  return parts.flatMap((part) => {
    switch (part.kind) {
      case "hooks":
        return part.items.map((i) => i.block.props.hookLine);
      case "ideas":
        return part.items.map((i) => i.block.props.title);
      case "script": {
        const opener = openerOf(part.item.block);
        return opener ? [opener] : [];
      }
      case "remix":
        return part.items.map((i) => i.block.props.adaptedHook);
      default:
        return [];
    }
  });
}

/** The index of the ORIGINAL block a part stands for (a pack's or a remix run's: its first item). */
function originalIndexOf(part: AnswerPart): number {
  switch (part.kind) {
    case "hooks":
    case "ideas":
    case "remix":
      return part.items[0]?.index ?? -1;
    case "script":
    case "video":
    case "edit":
    case "account":
    case "composed":
      return part.item.index;
    default:
      return part.index;
  }
}

/** The place of a part's last element in a landing (thread feel §4.3): the chips come 3 after it. A
 *  part that comes in whole (a video, a legacy block, the fallback card) is one place, 0. */
function lastLandOf(part: AnswerPart): number {
  switch (part.kind) {
    case "hooks":
    case "ideas":
      return packLastLand(part.items.length);
    case "script":
      return scriptLastLand(part.item.block.props.beats.length);
    case "remix": {
      const first = part.items[0];
      return first ? remixLands(first.block, part.items.length > 1).last : 0;
    }
    case "account":
      return accountLands(accountCardOf(part.item.block.props)).last;
    default:
      return 0;
  }
}

function PartView({
  part,
  origin,
  origins,
  live,
  ask,
  offerResume,
}: {
  part: AnswerPart;
  origin: BlockOrigin | null;
  /** The turn's block origins: a pack's sheet saves with its row's own. */
  origins: readonly BlockOrigin[] | undefined;
  live: boolean;
  /** The turn's own ask: what Retry the rest sends again, naming the cut-off turn. */
  ask: string;
  /** The thread's last turn, no run in flight: its cut-off line may offer Retry the rest. */
  offerResume: boolean;
}) {
  switch (part.kind) {
    case "hooks":
    case "ideas":
      return <PackPart part={part} origins={part.items.map((i) => origins?.[i.index] ?? null)} />;
    case "script":
      return <ScriptPart block={part.item.block} />;
    case "remix":
      return <RemixPart part={part} origins={part.items.map((i) => origins?.[i.index] ?? null)} />;
    case "account":
      return <AccountPart block={part.item.block} />;
    case "composed":
      // The chat's own card; its closing line follows as a text part. In a landing it comes in whole.
      return <ComposedAnswer block={part.item.block} />;
    case "video":
      // In a landing it comes in whole, first; the video's card is not touched (rulings 9).
      return (
        <div className="land">
          <VideoAnswer block={part.item.block} />
        </div>
      );
    case "edit":
      // The door to the editor: in a landing it comes in whole, as a video's card does.
      return (
        <div className="land">
          <EditAnswer block={part.item.block} />
        </div>
      );
    case "text":
      // A plain chat answer (thread feel §4.5): word by word while it streams, read politely; today's
      // markdown once it has ended. Its Copy is the turn's action row's.
      return <StreamedAnswer text={part.text} live={live} />;
    case "legacy":
      // Interactive (a link field, the outlier grid): today's renderer, with its own origin; in a
      // landing it comes in whole.
      return (
        <div className="land">
          {/* A field's wait in this look's own words and mark, not the legacy spine (loading audit L7). */}
          <FieldWaitContext.Provider value={drawFieldWait}>
            <MessageBlocks body={[part.block]} blockOrigins={[origin]} />
          </FieldWaitContext.Provider>
        </div>
      );
    case "fallback":
      return <FallbackAnswer {...fallbackOf(part.block)} />;
    case "status":
      // How the turn ended (turn durability §4.6): under what it delivered, as it ended.
      return (
        <TurnStatusLine status={part.status} turnId={part.turnId} resumable={part.resumable && offerResume} ask={ask} />
      );
    case "web-sources":
      // The links a web answer came from (step progress §4.4): under its words, above the chips.
      return <WebSourcesRow sources={part.sources} />;
    case "ask":
      // The ask-back panel (Part 2): the turn's last part, open, answered or not, as the thread's answers say.
      return <AskPanel block={part.block} />;
  }
}

// ─── The wait ────────────────────────────────────────────────────────────────

/**
 * The wait on the rail (spec 2026-12-07 §1.1, §9), inside the turn's one polite region (`ThreadTurnNext`),
 * from the send for as long as the stream is open: the run's steps as they arrive, the run's clock on the
 * one being worked on (counted from the run's start, so a reopened wait counts on), and on a fixed
 * pipeline the steps not reached yet, dim (`plannedSteps`). When no step works, a working row says the run
 * still does: the chat's own step while it has no checkpoint yet (a card being put together, a lookup whose
 * argument has not streamed), else before the first step "Thinking" on a run with a plan, or the words the
 * run is named by; else, while the answer is not in, a wordless row with the clock. Once words or cards are
 * showing and nothing works, no row: the writing mark under the words says it (one place says it).
 */
function RunWait({
  waiting,
  skill,
  stages,
  step = null,
  steps,
  startedAt,
}: {
  /** The answer is not in yet. */
  waiting: boolean;
  skill: string;
  stages: readonly StageState[];
  /** The chat's step (step progress §4.6), while it has no checkpoint of its own. */
  step?: ActiveStep | null;
  steps: readonly RunStep[];
  startedAt?: number | null;
}) {
  const [sentAt] = useState(() => Date.now());
  const clock = useRunClock(startedAt ?? sentAt);
  let working: string | null = null;
  if (!steps.some((s) => s.status === "active")) {
    if (step) working = stepWords(step);
    else if (steps.length === 0) working = plannedSteps(skill, steps).length > 0 ? "Thinking" : statusWords(skill, stages);
    else if (waiting) working = "";
  }
  return <RunSteps steps={steps} plan={skill} note={clock} working={working} live={false} />;
}

/**
 * Whether this turn's answer lands (§4.3, rulings 11), as the ms since it landed, or null at rest.
 *
 * - A turn that waits remembers it; on the render where its answer (a card) first shows after the
 *   wait, it lands now and says so (`markLanded`, by the answer's key as it stands: its first card
 *   line, else its first result block, and how many result blocks it holds; every answer with a card
 *   has one, and one without would land unremembered). A second wait in the same turn (a chat turn
 *   that runs twice) lands its answer again, from its own moment: its key holds more blocks.
 * - An answer that grows in place once landed (a dispatched pack's cards arriving one by one) is the
 *   same landing: the memory follows its key (`landingGrew`), so the persisted copy still matches.
 * - A turn that never waited reads the memory once, at mount (`landedAgo`): the persisted copy drawn
 *   in the landed turn's place within the window carries on from there; anything else is at rest.
 * - A plain answer does not land: its words fade in as they stream.
 *
 * Kept as state compared during render, not a ref read in render (the repo's `react-hooks/refs`
 * rule; the same pattern as the gauge's count-up), so the first frame the cards are committed in
 * already knows its landing.
 */
function useLanding(waiting: boolean, answerIn: boolean, key: string | null): number | null {
  const [landing, setLanding] = useState<{ waited: boolean; since: number | null; key: string | null }>(() => ({
    waited: waiting,
    since: !waiting && answerIn && key ? landedAgo(key) : null,
    key,
  }));
  if (waiting && (!landing.waited || landing.since !== null)) {
    // A wait (again): whatever landed before is over; the next answer lands from its own moment.
    setLanding({ waited: true, since: null, key: null });
  } else if (!waiting && landing.waited && landing.since === null && answerIn) {
    setLanding({ waited: true, since: key ? markLanded(key) : 0, key });
  } else if (!waiting && landing.waited && landing.since !== null && key && landing.key && key !== landing.key) {
    landingGrew(landing.key, key);
    setLanding({ ...landing, key });
  }
  return landing.since;
}

// ─── The turn ────────────────────────────────────────────────────────────────

/**
 * A turn and its versions (spec 2026-12-07-chat-regenerate-edit §6.5). The last turn's arrows choose (the
 * composer shows and saves the choice); any other turn's browse it here. The body is keyed by the version
 * shown, so a flip remounts it: no sheet, landing or Copy state carries from one version to another, and a
 * flip never plays the landing. The arrow a flip pressed keeps the focus across that remount: this wrapper
 * is not keyed, so it remembers the press, and the row the flipped-to version mounts takes it once.
 */
export function ThreadTurnNext(props: ThreadTurnProps) {
  const ops = useTurnOps();
  const { versions, versionIndex = 0, offerOps = false, live } = props;
  const count = versions && versions.length > 1 ? versions.length : 0;
  const chooses = offerOps && !!ops;
  // A browsed version is its group's (named by the group's first version): a turn of another group drawn in
  // this place starts at its own current version.
  const group = versions?.[0]?.userMessageId ?? null;
  const [browsed, setBrowsed] = useState<{ group: string | null; index: number } | null>(null);
  const browsedIndex = browsed?.group === group ? browsed.index : null;
  const wanted = chooses ? versionIndex : (browsedIndex ?? versionIndex);
  const shownIndex = count === 0 ? 0 : Math.min(Math.max(wanted, 0), count - 1);
  const shown = count > 0 && shownIndex !== versionIndex ? versions![shownIndex]! : null;
  // Retry the rest continues only the newest version (the route refuses an older one: a later question is
  // stored after it), so an older version shown offers none (§7).
  const newest = count === 0 || shownIndex === count - 1;
  const turn: ThreadTurnProps = shown
    ? {
        ...props,
        userTurn: shown.userTurn,
        blocks: shown.blocks,
        blockOrigins: shown.blockOrigins,
        userMessageId: shown.userMessageId ?? null,
        offerResume: !!props.offerResume && newest,
      }
    : { ...props, offerResume: !!props.offerResume && newest };
  const bodyKey = turn.userMessageId ?? "turn";
  // The arrow a flip pressed, with the version it flipped to: only that version's row takes it, once, as it
  // mounts; any other mount (a fold putting a new version in) clears it and takes no focus.
  const focusAfterFlip = useRef<{ key: string; arrow: VersionArrow } | null>(null);
  const takeFocus = () => {
    const asked = focusAfterFlip.current;
    focusAfterFlip.current = null;
    return asked?.key === bodyKey ? asked.arrow : null;
  };
  const flip = (to: number, arrow: VersionArrow) => {
    const id = versions![to]?.userMessageId;
    if (chooses && !id) return;
    focusAfterFlip.current = { key: id ?? "turn", arrow };
    if (chooses) ops!.choose(id!);
    else setBrowsed({ group, index: to });
  };
  const frozen = !!ops?.busy;
  const nav: VersionNav | null = live?.versionCount
    ? { index: live.versionCount - 1, count: live.versionCount }
    : count > 0
      ? {
          index: shownIndex,
          count,
          onPrev: !frozen && shownIndex > 0 ? () => flip(shownIndex - 1, "prev") : undefined,
          onNext: !frozen && shownIndex < count - 1 ? () => flip(shownIndex + 1, "next") : undefined,
          takeFocus,
        }
      : null;
  return <TurnBody key={bodyKey} {...turn} nav={nav} nextVersionCount={count || 1} shownIsNewest={newest} />;
}

function TurnBody({
  userTurn,
  blocks,
  live,
  blockOrigins,
  steps: storedSteps,
  showFollowups = true,
  offerResume = false,
  userMessageId = null,
  offerOps = false,
  nav,
  nextVersionCount,
  shownIsNewest,
}: ThreadTurnProps & { nav: VersionNav | null; nextVersionCount: number; shownIsNewest: boolean }) {
  const skill = skillOf(blocks, live);
  const isStreaming = live?.isStreaming ?? false;
  const stages = live?.stages ?? [];
  // The legacy turn's definition (thread-turn.tsx): live until every stage is done. A fresh dispatch
  // clears the stages, so none yet counts as live; once they are done the cards land, even while the
  // stream stays open for the closing line.
  const runLive = isStreaming && (stages.length === 0 || stages.some((s) => s.status !== "done"));
  const hasError = !!live?.error && !isStreaming;
  // The route cut the run off (turn durability §4.5) and saved what it delivered: the line a saved
  // cut-off turn shows, under the words, in place of the failure box; its Retry the rest is the run's
  // own Retry, which continues the turn, offered as a saved turn's is (`offerResume`).
  const cutOff = hasError && !!live?.cutOff;
  // A resume costs a run: a tap that lands twice continues the turn once.
  const retryCutOff = useOncePerBurst(live?.onRetry);
  // Try again (§6.2, §6.3): the thread's last turn, nothing live, a typed question, only the chat's blocks.
  const ops = useTurnOps();
  const canReplace = !!ops && offerOps && !live && isReplaceable({ userTurn, userMessageId, blocks });
  // The newest version with no answer (the thread's last row) is answered in place (§5.1 step 4): its count
  // does not grow. An older one is replaced as any version is.
  const replaceCount = blocks.length === 0 && shownIsNewest ? nextVersionCount : nextVersionCount + 1;
  const tryAgain = useOncePerBurst(
    canReplace
      ? () =>
          ops!.tryAgain({
            userMessageId: userMessageId!,
            ask: userTurn!.trim(),
            skill: tryAgainSkillOf(blocks),
            versionCount: replaceCount,
          })
      : undefined,
  );
  // Edit (§6.4): new words re-run the turn with no pin; the same words are a Try again.
  const onEdit = canReplace
    ? (text: string) => {
        const t = text.trim();
        if (!t) return;
        if (t === userTurn!.trim()) tryAgain?.();
        else ops!.edit({ userMessageId: userMessageId!, text: t, versionCount: nextVersionCount + 1 });
      }
    : undefined;

  // `partsOf` runs on this turn's assistant blocks only (a user turn's blocks live in its message).
  const parts = partsOf(blocks);
  const cardsIn = hasResultCard(blocks);

  // The run's steps: the live run's, else the stored turn's (its answer's `body.steps`, or a run kept as
  // failed on its question); a live run whose stream has ended, closed as the server stores it
  // (`closeEnded`: the working steps crossed; on a live error with no result, the last step too). After
  // the wait they stay open while one still works (only while the stream is open), on a live error, or
  // when one failed (the cross shows where the run stopped); else they fold to one line (spec §1.3).
  const runSteps = live?.steps ?? storedSteps ?? NO_STEPS;
  const steps = live && !isStreaming ? closeEnded(runSteps, hasError && !cardsIn) : runSteps;
  const stepsWorking = isStreaming && steps.some((s) => s.status === "active");
  const stepsOpen = hasError || steps.some((s) => s.status === "failed");
  // A plain chat answer: no skill named and no result card. Only its text streams while live.
  // The pre-router's guess (`live.preGuess`) is not read: it names nothing in this look (spec §4.2,
  // §4.5). Most guessed asks are answered in plain words, so a guessed turn streams like any plain
  // answer until `dispatch` names a run, which then shows its wait in the named-run branch below.
  const chatText = skill === "chat" && !cardsIn;
  // The chat's step while it works (step progress §4.6): only while no skill run is named.
  const step = skill === "chat" ? (live?.step ?? null) : null;

  // What the wait is for: the run's kind, or `UNNAMED` ("Thinking", no outline) before it is named.
  // The answer is in by the rule the composer's settle and field read too (`answerIsIn`): its cards
  // once every stage it reported is done, though the stream stays open for the closing line; else
  // when the stream has ended. Until then the turn shows its wait, except a plain answer's words.
  let shown: AnswerPart[] = parts;
  let waitFor: string | null = null;
  if (isStreaming && !answerIsIn({ isStreaming, stages, blocks })) {
    if (chatText) {
      // A plain chat answer: its text as it streams (while the run is live), "Thinking" (or the chat's step)
      // before its first word, and the wait kept rather than an empty flash.
      if (runLive) shown = parts.filter((p) => p.kind === "text");
      if (shown.length === 0) waitFor = UNNAMED;
    } else if (skill === "chat" && isComposedOnly(blocks)) {
      // A composed card shows the moment it lands (step progress §4.5): the card, then its closing line as it
      // streams. `answerIsIn` is untouched, so Stop stays in the field and the chips wait for the end; the
      // card's own Copy shows with the card, which lands whole. A web Sources row waits for the end too (§4.4).
      if (runLive) shown = parts.filter((p) => p.kind !== "web-sources");
    } else {
      // A named run shows its wait and nothing else: no preamble, no half-landed cards. A
      // chat-dispatched run finishes its stages, then bills, then writes its cards, so for a round
      // trip its blocks are only the streamed preamble.
      shown = [];
      waitFor = skill;
    }
  }

  // The chips follow the answer: none while it is still on its way, nor while its rows simulate (P4), nor
  // under a run's steps alone (a run kept as failed with no answer).
  const sim = useTextSim();
  const simulating = !!sim && sim.progress(simTextsOf(parts)) !== null;
  const followups = nextFollowups(skill);
  // An edit's card is the whole answer: the next step is in the editor, not in the chat (plan 2026-11-24-editor-screens-a).
  const chips =
    showFollowups && !runLive && waitFor === null && (shown.length > 0 || hasError) && !simulating && followups.length > 0 && !parts.some((part) => part.kind === "edit");

  const landedMs = useLanding(waitFor !== null, cardsIn && shown.length > 0, landingKeyOf(blocks));
  const chipsLand = Math.max(0, ...shown.map(lastLandOf)) + 3;

  // Copy sits under the last text part only, and takes the turn's whole text; none while it is live.
  // A composed card's closing line takes no Copy: the card's own Copy holds what is worth taking.
  const texts = shown.filter((p): p is Extract<AnswerPart, { kind: "text" }> => p.kind === "text" && !p.closing);
  const lastText = texts[texts.length - 1] ?? null;
  const copyText = !isStreaming && lastText ? texts.map((p) => p.text.trim()).filter(Boolean).join("\n\n") : null;
  // The turn's quiet actions (§6.3): Copy, Try again, the versions. A row with nothing in it is not drawn.
  const actions =
    copyText || tryAgain || (nav && nav.count > 1) ? <TurnActions copyText={copyText} onTryAgain={tryAgain} nav={nav} /> : null;
  const hasAssistantContent = shown.length > 0 || waitFor !== null || hasError || steps.length > 0 || !!actions;

  // A video test reopened mid-run waits on its own running card. Else the run's region holds the wait, and
  // after it the run's list for as long as the stream is open (spec §9, live sample D3): whatever lands
  // under it (cards, words), the list folds only at the run's real end, never between two steps.
  const videoRun = waitFor !== null ? (live?.videoRun ?? null) : null;
  const holdsRun = !videoRun && isStreaming && (waitFor !== null || steps.length > 0 || !!step);
  // Something on the rail says the run works: a step, the chat's own step, or the wait's working row.
  const railWorking = holdsRun && (waitFor !== null || stepsWorking || !!step);

  // The chat's mark (owner 2026-12-04, spec 2026-12-04 §5): working under an answer still being
  // written (a plain answer's streaming words, or a run's closing line once its cards are in) while the
  // rail above says nothing is working (one place says it); resting under the latest finished answer, the
  // one turn that takes the follow-up chips (`showFollowups`).
  const writing = isStreaming && waitFor === null && shown.length > 0 && !railWorking;
  const resting = showFollowups && !isStreaming && !hasError && waitFor === null && shown.length > 0;

  return (
    <>
      {userTurn?.trim() ? <ThreadUserTurn text={userTurn.trim()} video={videoOfTurn(blocks)} onEdit={onEdit} /> : null}
      {hasAssistantContent && (
        <NextAssistantTurn>
          {isStreaming && (
            // The run's one polite region, on the page for as long as the stream is open, words or not: a
            // region mounted with its content already in it is often not read, so the line, and then each
            // step, is ADDED to this one (the line and the list inside it are no regions of their own).
            // Atomic for the line (its words and note read together); once there is a list only what
            // changed is read. Empty, it takes back the column's gap so the page does not move.
            <div
              data-part="run-live"
              role="status"
              aria-live="polite"
              aria-atomic={steps.length === 0}
              className={holdsRun ? "flex flex-col gap-2.5" : "-mt-3 md:-mt-3.5"}
            >
              {holdsRun && (
                <RunWait
                  waiting={waitFor !== null}
                  skill={waitFor ?? skill}
                  stages={stages}
                  step={step}
                  steps={steps}
                  startedAt={live?.startedAt}
                />
              )}
            </div>
          )}
          {videoRun && <VideoRunning file={null} analysisId={videoRun.analysisId} startedAt={videoRun.startedAt} />}
          {waitFor !== null && !videoRun && steps.length === 0 && <EvidenceRow evidence={live?.evidence} />}
          {!isStreaming && steps.length > 0 && (
            // Keyed on the rule: `StepsLine` reads `defaultOpen` at mount only, so a list drawn folded opens
            // when it turns out to hold a failure (a stored step crossed later, a run failing after its cards).
            // A finished list that stays open is this line, open, so a tap can fold it.
            <StepsLine key={stepsOpen ? "open" : "folded"} steps={steps} defaultOpen={stepsOpen} />
          )}
          {hasError && !cutOff && <RunError live={live} skill={skill} />}
          {/* While the turn waits (a live Try again's arrows are drawn from its send) the row sits under the
              wait (the run's region above), outside the landing group: the group keeps the first landing it is
              given, so mounted now it would draw the cards at rest. Once the answer is in, the row is the group's,
              before the chips. */}
          {waitFor !== null && actions}
          {(shown.length > 0 || chips || cutOff || (actions && waitFor === null)) && (
            <LandingGroup sinceMs={landedMs}>
              {shown.map((part) => {
                const index = originalIndexOf(part);
                const origin = blockOrigins?.[index] ?? null;
                return (
                  <BlockOriginContext.Provider key={`${part.kind}-${index}`} value={origin}>
                    <PartView
                      part={part}
                      origin={origin}
                      origins={blockOrigins}
                      live={runLive}
                      ask={userTurn?.trim() ?? ""}
                      offerResume={offerResume}
                    />
                  </BlockOriginContext.Provider>
                );
              })}
              {cutOff && (
                <div role="alert">
                  <CutOffLine onRetry={offerResume ? retryCutOff : undefined} />
                </div>
              )}
              {actions && waitFor === null && (
                // The turn's quiet actions (§6.3), one place before the chips in a landing.
                <div className="land" style={landStyle(Math.max(0, chipsLand - 1))}>
                  {actions}
                </div>
              )}
              {chips && (
                // The legacy row is not this look's to change: its place in a landing rides on a wrapper.
                <div className="land -mt-0.5" style={landStyle(chipsLand)}>
                  <FollowupRow followups={followups} cardLines={cardLinesOf(blocks)} />
                </div>
              )}
            </LandingGroup>
          )}
          {writing || resting ? <AudienceMark state={writing ? "working" : "rest"} className="mt-0.5" /> : null}
        </NextAssistantTurn>
      )}
    </>
  );
}

/** The failed run: today's copy (cause first, skill second, default last) and its Retry. */
function RunError({ live, skill }: { live: LiveRun | null | undefined; skill: ChatTurnKind }) {
  const copy = runErrorCopy(live?.error, skill);
  const isDefaultLabel = copy.retryLabel === "Retry the run";
  return (
    <SkillRunError
      onRetry={live?.onRetry}
      retryLabel={isDefaultLabel && SKILL_RUN_META[skill] ? `Retry the ${skill} run` : copy.retryLabel}
      headline={copy.headline}
      body={copy.body}
    />
  );
}
