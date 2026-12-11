/**
 * BLOCK_REGISTRY SSOT — server-importable schema half (no client components).
 *
 * Maps blockType → { schema } so block generation and message rehydration share
 * one validation surface (D-14 + THREAD-06).  Renderer components are wired
 * directly in message-blocks.tsx (no separate component-registry module).
 *
 * Consumers:
 *  - message-blocks.tsx: validateBlock per block on rehydration (the live guard)
 *  - assertBlocksInRegistry: a registry-subset guard retained for re-use; its former
 *    caller (the dispatchToolOutput structured-output boundary) was cut in S4, so it
 *    currently has no production caller (the runners validate via per-block safeParse).
 */

import { type z } from "zod";
import {
  MarkdownBlockSchema,
  RunHeaderBlockSchema,
  TurnStatusBlockSchema,
  TurnChoiceBlockSchema,
  BandBlockSchema,
  PersonasBlockSchema,
  IdeaCardBlockSchema,
  HookCardBlockSchema,
  ScriptCardBlockSchema,
  RemixCardBlockSchema,
  OutlierGridBlockSchema,
  MultiAudienceReadBlockSchema,
  PersonaChatTurnBlockSchema,
  AccountReadBlockSchema,
  InputRequestBlockSchema,
  AskUserBlockSchema,
  CorpusReferencesBlockSchema,
  BroughtCardBlockSchema,
  WebSourcesBlockSchema,
} from "./blocks";
import {
  ProfileReadBlockSchema,
  ReactionDistributionBlockSchema,
  PredictionGaugeBlockSchema,
  VideoTestCardBlockSchema,
  EditBlockSchema,
} from "./profile-blocks";
import { ComposedCardBlockSchema } from "./composed-card-schema";

// ─── Registry ─────────────────────────────────────────────────────────────────

export const BLOCK_REGISTRY = {
  markdown: { schema: MarkdownBlockSchema as z.ZodType },
  "run-header": { schema: RunHeaderBlockSchema as z.ZodType },
  // How a turn ended when it did not simply finish: stopped, cut off, or resumed (turn durability).
  "turn-status": { schema: TurnStatusBlockSchema as z.ZodType },
  // Which version of a turn the creator chose (chat regenerate and edit): read by the version resolver only.
  "turn-choice": { schema: TurnChoiceBlockSchema as z.ZodType },
  // The links a web answer came from (step progress): drawn under the answer in the new look only.
  "web-sources": { schema: WebSourcesBlockSchema as z.ZodType },
  band: { schema: BandBlockSchema as z.ZodType },
  personas: { schema: PersonasBlockSchema as z.ZodType },
  "idea-card": { schema: IdeaCardBlockSchema as z.ZodType },
  "hook-card": { schema: HookCardBlockSchema as z.ZodType },
  "script-card": { schema: ScriptCardBlockSchema as z.ZodType },
  "remix-card": { schema: RemixCardBlockSchema as z.ZodType },
  "outlier-grid": { schema: OutlierGridBlockSchema as z.ZodType },
  "multi-audience-read": { schema: MultiAudienceReadBlockSchema as z.ZodType },
  "persona-chat-turn": { schema: PersonaChatTurnBlockSchema as z.ZodType },
  "account-read": { schema: AccountReadBlockSchema as z.ZodType },
  "input-request": { schema: InputRequestBlockSchema as z.ZodType },
  // The ask-back panel (Part 2): the chat model's ask_user questions or the router's own panel, answered by the
  // creator's next message. Registered so the turn that shows one can be saved (D-14 re-validates every block).
  "ask-user": { schema: AskUserBlockSchema as z.ZodType },
  "corpus-references": { schema: CorpusReferencesBlockSchema as z.ZodType },
  // The ＋ door's own card — a stimulus the creator brought, and the room's measured read of it.
  // It exists so a brought text HAS a descriptor: without one its seal is orphaned (see blocks.ts).
  "brought-card": { schema: BroughtCardBlockSchema as z.ZodType },
  // The composer's one block type — its slot tree is validated by a RECIPE, not by a bespoke schema
  // per card (spec §4.2). Validation HERE is shape-only, deliberately: recipe legality is enforced
  // once, at the emit boundary (parseComposedCard). A card persisted under today's recipes must keep
  // rendering after a recipe's legalSlots is later narrowed — re-validating legality on every render
  // would turn a rule change into retroactive data loss in threads people already have.
  "composed-card": { schema: ComposedCardBlockSchema as z.ZodType },
  "profile-read": { schema: ProfileReadBlockSchema as z.ZodType },
  "reaction-distribution": { schema: ReactionDistributionBlockSchema as z.ZodType },
  "prediction-gauge": { schema: PredictionGaugeBlockSchema as z.ZodType },
  "video-test-card": { schema: VideoTestCardBlockSchema as z.ZodType },
  // The editor's card (plan 2026-11-24-editor-screens-a): a door from a chat to its edit's page.
  edit: { schema: EditBlockSchema as z.ZodType },
} as const;

export type BlockType = keyof typeof BLOCK_REGISTRY;

// ─── validateBlock ────────────────────────────────────────────────────────────
// Never throws — always returns {ok:true, block} | {ok:false}.
// D-14: the live block guard — called per block on message rehydration (message-blocks.tsx).

export function validateBlock(
  raw: unknown,
): { ok: true; block: { type: BlockType; props: unknown } } | { ok: false } {
  try {
    const type = (raw as Record<string, unknown> | null)?.type;
    if (typeof type !== "string") return { ok: false };
    const entry = (BLOCK_REGISTRY as Record<string, { schema: z.ZodType } | undefined>)[type];
    if (!entry) return { ok: false };
    const parsed = entry.schema.safeParse(raw);
    if (!parsed.success) return { ok: false };
    return {
      ok: true,
      block: parsed.data as { type: BlockType; props: unknown },
    };
  } catch {
    return { ok: false };
  }
}

// ─── assertBlocksInRegistry ──────────────────────────────────────────────────
// Throws if any block's type is outside the allowed BlockType subset.
// Registry-subset guard (THREAD-06). Its former caller (dispatchToolOutput) was cut
// in S4; retained for re-use but currently has no production caller.

export function assertBlocksInRegistry(
  blocks: Array<{ type: BlockType; props: unknown }>,
  allowed: BlockType[],
): void {
  for (const block of blocks) {
    if (!allowed.includes(block.type)) {
      throw new Error(
        `Block type "${block.type}" is not in the allowed renderer subset [${allowed.join(", ")}]`,
      );
    }
  }
}
