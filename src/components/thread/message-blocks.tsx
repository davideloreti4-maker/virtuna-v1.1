'use client';

/**
 * MessageBlocks — maps a message body (array of raw blocks) to renderer components.
 *
 * D-14: re-validates EACH block via validateBlock() on render (not just at write time).
 * Unknown or invalid blocks → <UnsupportedBlock> (static placeholder, never executes props).
 * This is the structural enforcement of THREAD-04 "no model-generated UI":
 * the model can only produce block types already in the registry.
 */

import { Fragment } from 'react';
import { AmbientCardIdContext } from '@/lib/hook-test-context';
import { BlockOriginContext } from '@/lib/save-provenance-context';
import type { BlockOrigin } from '@/components/app/home/rehydrate-thread';
import { validateBlock } from '@/lib/tools/block-registry';
import type { BlockType } from '@/lib/tools/block-registry';
import { toAmbientDescriptor } from '@/components/app/home/ambient-descriptors';
import { MarkdownBlockRenderer } from '@/components/thread/markdown-block';
import { RunHeaderBlockRenderer } from '@/components/thread/run-header-block';
import { TurnStatusBlockRenderer } from '@/components/thread/turn-status-block';
import { WebSourcesBlockRenderer } from '@/components/thread/web-sources-block';
import { BandBlockRenderer } from '@/components/thread/band-block';
import { PersonasBlockRenderer } from '@/components/thread/personas-block';
import { IdeaCardRenderer } from '@/components/thread/idea-card-block';
import { HookCardRenderer } from '@/components/thread/hook-card-block';
import { ScriptCardRenderer } from '@/components/thread/script-card-block';
import { RemixCardRenderer } from '@/components/thread/remix-card-block';
import { OutlierGridBlockRenderer } from '@/components/thread/outlier-grid-block';
import { MultiAudienceReadBlockRenderer } from '@/components/thread/multi-audience-read-block';
import { PersonaChatTurnBlockRenderer } from '@/components/thread/persona-chat-turn-block';
import { AccountReadBlockRenderer } from '@/components/thread/account-read-block';
import { InputRequestBlockRenderer } from '@/components/thread/input-request-block';
import { ProfileReadBlockRenderer } from '@/components/thread/profile-read-block';
import { ReactionDistributionBlockRenderer } from '@/components/thread/reaction-distribution-block';
import { PredictionGaugeBlockRenderer } from '@/components/thread/prediction-gauge-block';
import { VideoTestCardRenderer } from '@/components/thread/video-test-card-block';
import { CorpusReferencesBlockRenderer } from '@/components/thread/corpus-references-block';
import { BroughtCardRenderer } from '@/components/thread/brought-card-block';
import { ComposedCardRenderer } from '@/components/thread/composed-card-block';
import { EditBlockRenderer } from '@/components/thread/edit-block';
import { AskPanel } from '@/components/thread-next/ask-panel';
import type { AskUserBlock } from '@/lib/tools/blocks';
import { UnsupportedBlock } from './unsupported-block';

// A version choice (chat regenerate and edit) is never drawn: the version resolver reads it.
const TurnChoiceBlockRenderer = () => null;
// The ask-back panel (Part 2, CHAT_ROUTER only): the new look's panel, the same in both looks (its state comes from
// the thread's answers, `PersistedThreadStream`).
const AskUserBlockRenderer = ({ block }: { block: AskUserBlock }) => <AskPanel block={block} />;

// Component map: same keys as BLOCK_REGISTRY (TypeScript enforces completeness).
// Inline here to avoid the .ts/.tsx module resolution ambiguity with block-registry.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const BLOCK_COMPONENTS: Record<BlockType, React.ComponentType<{ block: any }>> = {
  markdown: MarkdownBlockRenderer,
  // Metadata, not UI — <ThreadTurn> reads it; this renders null. Kept in the array (never filtered)
  // so the ambient ledger's positional card ids stay aligned. See run-header-block.tsx.
  'run-header': RunHeaderBlockRenderer,
  "turn-status": TurnStatusBlockRenderer,
  "turn-choice": TurnChoiceBlockRenderer,
  "web-sources": WebSourcesBlockRenderer,
  band: BandBlockRenderer,
  personas: PersonasBlockRenderer,
  "idea-card": IdeaCardRenderer,
  "hook-card": HookCardRenderer,
  "script-card": ScriptCardRenderer,
  "remix-card": RemixCardRenderer,
  "outlier-grid": OutlierGridBlockRenderer,
  "multi-audience-read": MultiAudienceReadBlockRenderer,
  "persona-chat-turn": PersonaChatTurnBlockRenderer,
  "account-read": AccountReadBlockRenderer,
  "input-request": InputRequestBlockRenderer,
  "ask-user": AskUserBlockRenderer,
  "corpus-references": CorpusReferencesBlockRenderer,
  "brought-card": BroughtCardRenderer,
  // The composer's one card. Invoked as `<Component block={block} />` like every other renderer, and
  // it needs nothing else: its server-materialized receipts ride in `props.receipts`, a DECLARED
  // schema field, so they survive the validateBlock re-parse two screens down instead of being
  // stripped as an undeclared key. Its `onAction` seam still arrives undefined — see the header of
  // composed-card-block.tsx; the bar renders disabled until something routes the forward step.
  "composed-card": ComposedCardRenderer,
  "profile-read": ProfileReadBlockRenderer,
  "reaction-distribution": ReactionDistributionBlockRenderer,
  "prediction-gauge": PredictionGaugeBlockRenderer,
  "video-test-card": VideoTestCardRenderer,
  edit: EditBlockRenderer,
};

export interface MessageBlocksProps {
  /** Raw JSON array stored in messages.body (D-13). */
  body: unknown[];
  /**
   * The concept text this message's audience reacted to (LIVE-03 / LIVE-06). When present
   * it is threaded into the `personas` block so the text-Read surface mounts the reusable
   * AudienceLens with a concept to ground the "Ask them why →" chat. Additive/optional:
   * when absent the renderer falls back to the in-band concept (a co-located `markdown`
   * block in the SAME body — the concept the personas reacted to in that turn). Every other
   * block renderer is invoked byte-identically (`<Component block={block} />`) regardless.
   */
  conceptText?: string;
  /**
   * The ambient room's scroll-spy anchor seam. When set, every reactable card this call renders is
   * wrapped in a `[data-ambient-card]` node carrying the LEDGER id for that card, so
   * `useAmbientFocus`'s IntersectionObserver tracks the real cards as they scroll.
   *
   * The value is this body's offset into `buildAmbientDescriptors`' source array — NOT the DOM
   * position. The two differ: the tool views render this run's cards ABOVE the earlier ones under an
   * "Earlier" divider, while the ledger is `[...persisted, ...streaming]`. Passing the true offset is
   * what keeps a card's id pointing at its OWN descriptor.
   *
   * OPT-IN by design (undefined = no anchors). Ids are positional, so a body that is NOT part of the
   * ledger — the profile thread view, the /dev/cards gallery — must never emit them: it would mint a
   * colliding `idea-0` and hand the room another card's reaction.
   *
   * Guard: `__tests__/ambient-card-anchors.test.tsx`.
   */
  ambientBaseIndex?: number;
  /**
   * Per-block provenance, aligned index-for-index with `body` — the message row each block was
   * persisted in. Provided down to <SaveAffordance> so a save records where it came from, which the
   * eleven card renderers cannot do themselves (every one is invoked as `<Component block={block} />`).
   *
   * OPT-IN. Omitted → saves carry a null ref, exactly as they do today. A surface that renders
   * blocks it did not load from a thread (the /dev/cards gallery) must leave it unset rather than
   * hand a save someone else's id.
   */
  blockOrigins?: (BlockOrigin | null)[];
}

/**
 * In-band concept fallback: the concept text a `personas` block reacted to is, by the
 * test-turn shape, carried as a `markdown` block in the SAME message body. We pick the
 * FIRST validated markdown block's text. Honest — never fabricated; returns undefined
 * when no markdown block is present (the Lens then gates chat off, by design).
 */
function inBandConceptText(body: unknown[]): string | undefined {
  for (const rawBlock of body) {
    const result = validateBlock(rawBlock);
    // `props` is typed `unknown` on the validated block (block-registry); read `text`
    // defensively rather than relying on a type-discriminant narrow.
    if (result.ok && result.block.type === 'markdown') {
      const props = result.block.props as { text?: unknown };
      const text = props.text;
      if (typeof text === 'string' && text.trim().length > 0) return text;
    }
  }
  return undefined;
}

export function MessageBlocks({
  body,
  conceptText,
  ambientBaseIndex,
  blockOrigins,
}: MessageBlocksProps) {
  // Prefer the explicit concept (threaded by the test/Read view); else derive the
  // in-band concept from a co-located markdown block (LIVE-06 text-Read surface).
  const personaConcept = conceptText ?? inBandConceptText(body);

  return (
    <div className="flex flex-col gap-3">
      {body.map((rawBlock, index) => {
        const result = validateBlock(rawBlock);

        if (!result.ok) {
          return <UnsupportedBlock key={index} />;
        }

        const { block } = result;
        const Component = BLOCK_COMPONENTS[block.type];

        if (!Component) {
          // Fallback for a registered type with no component (should not happen but be safe).
          return <UnsupportedBlock key={index} />;
        }

        // The `personas` (text-Read) renderer additively accepts a `conceptText` so the
        // shared AudienceLens mounts with a concept to ground chat (LIVE-03 (b) / LIVE-06).
        // All other renderers are invoked byte-identically — no behavior change for them.
        const renderedBare =
          block.type === 'personas' && personaConcept ? (
            // block is the validated personas block; props is typed `unknown` on the registry
            // result, so cast to the renderer's expected shape (already schema-validated above).
            <PersonasBlockRenderer
              block={block as Parameters<typeof PersonasBlockRenderer>[0]['block']}
              conceptText={personaConcept}
            />
          ) : (
            <Component block={block} />
          );

        // Tell this block's <SaveAffordance> which message row it came from. A provider emits no
        // DOM, so the rendered tree stays byte-identical whether or not origins were supplied.
        const origin = blockOrigins?.[index] ?? null;
        const rendered = origin ? (
          <BlockOriginContext.Provider value={origin}>{renderedBare}</BlockOriginContext.Provider>
        ) : (
          renderedBare
        );

        // The ambient room's scroll-spy anchor. The id is resolved by `toAmbientDescriptor` — the
        // SAME function `buildAmbientDescriptors` uses to build the ledger — fed the SAME raw block
        // at its true ledger index. One function, one input: the DOM and the ledger cannot disagree
        // about what this card is, which is the failure shape of PR #306 (one fact, two sources).
        // It also decides WHETHER this is a card the room reacts to at all, so prose and non-scored
        // blocks are never anchored.
        const ambientId =
          ambientBaseIndex === undefined
            ? null
            : (toAmbientDescriptor(rawBlock, ambientBaseIndex + index)?.id ?? null);

        // Not an anchor → a Fragment emits no DOM: the unanchored tree stays byte-identical.
        if (ambientId === null) return <Fragment key={index}>{rendered}</Fragment>;

        // Provide the card's ledger id down to ProofUnit's "See the room →" so a tap resolves by id
        // (dup-concept safe) instead of by concept text — the SAME id on the scroll-spy anchor below.
        return (
          <div key={index} data-ambient-card="" data-card-id={ambientId}>
            <AmbientCardIdContext.Provider value={ambientId}>{rendered}</AmbientCardIdContext.Provider>
          </div>
        );
      })}
    </div>
  );
}
