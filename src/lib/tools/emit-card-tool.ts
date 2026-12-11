/**
 * emit-card-tool.ts — the model-facing door to `composed-card`, and the ONLY writer of
 * `props.receipts`.
 *
 * A FREE tool, deliberately. It follows `search_corpus` (corpus-tool.ts), not `SkillTool`:
 * `emit_card` renders an answer the model has already thought of — it spends nothing, runs no
 * generator, and must never be registered in the skills array or reach the credit gate.
 *
 * Two things happen here that can happen nowhere else:
 *
 *  1. **The `cards` array is repaired.** `parseComposedCard` repairs `body`/`disclosure` *inside*
 *     one card; nothing repairs the array that holds them. The composition spike measured flash
 *     sending `cards` as a JSON **string** (spec §2.1 failure 2) — this boundary is the only code
 *     that ever sees that value, so the one double-encode actually observed is repaired here or
 *     not at all.
 *  2. **Receipts are attached.** The model names a teardown row id; `materializeReceipts` turns it
 *     into a real `HookProof` (D7). Attached AFTER validation, because `parseComposedCard` deletes
 *     any model-supplied `receipts` unconditionally — that deletion is the security property, and
 *     writing the server's receipts before it would throw them away.
 *
 * Degrade rule (spec §5): *"model emits an invalid tree → one repair attempt, then degrade to prose
 * (never a broken card)."* Invalid input returns **no blocks and an error**; the caller relays the
 * error and the model retries once or answers in prose. It never returns a partial card.
 */
import {
  ACTION_IDS,
  RECIPES,
  parseComposedCard,
  type ComposedCardBlock,
  type RecipeId,
  type Slot,
  type SlotKind,
} from "@/lib/tools/composed-card-schema";
import { materializeReceipts } from "@/lib/tools/composed-card-receipt";
import { plainDashes } from "@/lib/tools/plain-dashes";
import type { HookProof } from "@/lib/tools/proof-schema";

/**
 * One line per slot kind, as the model reads it. A `Record<SlotKind, …>` on purpose: add a kind to
 * `SlotSchema` and this fails to compile until it is documented, so the tool description cannot
 * silently fall behind the schema it describes.
 *
 * `actions` is absent because it is a CARD FIELD, not a slot (B2). The spike's 11th slot kind was
 * promoted to a top-level field by spec §4.2 and must not come back through this door.
 */
const SLOT_DOC: Record<SlotKind, string> = {
  proof_strip:
    "real outlier videos that prove this, as tiles (needs `receiptRefs`: teardown ROW IDS from search_corpus).",
  beats: "the structural moments of a format (needs `items` of {label,text}, 2-6).",
  stat_row:
    "1-4 headline numbers drawn from real rows (needs `stats` of {metric,label,receiptRef}; " +
    "`metric` is \"multiplier\" or \"views\", `receiptRef` is a teardown ROW ID from search_corpus). " +
    "You choose the row and which number to show — never write the number yourself.",
  bullets: "short unordered points (needs `items`, 1-6 strings).",
  quote: "one verbatim line (needs `text`; optional `attribution`).",
  label_values: "a compact spec table (needs `rows` of {label,value}).",
  script_timeline: "timed script beats (needs `lines` of {t,text}, 2-12).",
  comparison: "2-3 columns side by side (needs `columns` of {title,points}).",
  chips: "short tags (needs `items`, 1-8 strings).",
  note: "one line of small print or a caveat (needs `text`).",
};

const SLOT_KINDS = Object.keys(SLOT_DOC) as SlotKind[];
const RECIPE_IDS = Object.keys(RECIPES) as RecipeId[];

/**
 * The composed-card recipes that ARE the app's artefacts. Under the router (CHAT_ROUTER) only the app makes ideas,
 * hooks and scripts, so a free `emit_card` of one of these would be the same pack by another door: the router's
 * `emit_card` (`ROUTER_EMIT_CARD_TOOL`) does not offer them, and the loop refuses one that is called anyway.
 */
export const ROUTER_APP_RECIPES: ReadonlySet<RecipeId> = new Set<RecipeId>(["hook-set", "idea-set", "script"]);

/**
 * Each recipe as the description's example list names it ("Prefer a card whenever the answer has structure (…)").
 * A `Record<RecipeId, …>` for the same reason as SLOT_DOC: a new recipe fails to compile until it is named here, and a
 * tool that leaves a recipe out leaves its example out with it.
 */
const RECIPE_EXAMPLE: Record<RecipeId, string> = {
  "hook-set": "hooks",
  "format-set": "formats",
  "angle-set": "angles",
  "idea-set": "ideas",
  script: "a script",
  comparison: "a comparison",
  teardown: "a teardown",
  brief: "a brief",
};

/**
 * The recipe menu, generated from `RECIPES`. Written by hand it would be a second list to
 * remember — the exact failure B3 rejected for `ActionId` — and it would drift the first time a
 * recipe's legal slots changed.
 */
function recipeMenu(ids: readonly RecipeId[]): string {
  return ids.map((id) => {
    const r = RECIPES[id];
    const requires = r.requiredSlots.length > 0 ? `must include ${r.requiredSlots.join(" + ")}` : "no required slot";
    const count = r.cardCount.max > 1 ? `up to ${r.cardCount.max} cards` : "exactly 1 card";
    return `• ${id} — deliverable is a ${r.deliverable}; slots: ${r.legalSlots.join(", ")}; ${requires}; ${count}.`;
  }).join(" ");
}

/**
 * The tool schema for the recipes `ids` offers: its recipe enum, its RECIPES menu, its example list and its
 * `cards.maxItems` all come from `ids`, so a variant that leaves a recipe out cannot still name it anywhere.
 */
function emitCardTool(ids: RecipeId[]) {
  return {
    type: "function" as const,
    function: {
      name: "emit_card",
      description:
        "Render your answer as CARDS in the creator's thread instead of writing it as prose. Prefer a " +
        `card whenever the answer has structure (${ids.map((id) => RECIPE_EXAMPLE[id]).join(", ")}). ` +
        "Pick ONE recipe and compose the card from the slots that recipe allows — " +
        "the recipe decides what the payoff must be and which slots are legal, and a card that breaks it " +
        "is rejected rather than shown. `deliverable` is the one thing the creator takes away: a `line` " +
        "is a usable sentence they can post, a `claim` is an assertion, a `name` is a label. " +
        "All cards in one call must use the SAME recipe. " +
        "RECIPES: " +
        recipeMenu(ids) +
        " SLOTS: " +
        SLOT_KINDS.map((k) => `${k}: ${SLOT_DOC[k]}`).join(" ") +
        " Put a second labelled section in `disclosure` (the drawer) — it obeys the same recipe " +
        "vocabulary. Never write a number, a view count or a multiplier yourself: name the row and the " +
        "server fills in the real figures. " +
        "`cards` must be a real JSON ARRAY, never a string containing JSON — a quoted, escaped array " +
        "is the single commonest way this call is lost. " +
        "Use `proof_strip` ONLY with teardown row ids that search_corpus actually returned — never " +
        "invent one, and never write a creator handle yourself.",
      parameters: {
        type: "object",
        properties: {
          cards: {
            type: "array",
            minItems: 1,
            maxItems: Math.max(...ids.map((id) => RECIPES[id].cardCount.max)),
            description: "One or more cards, all using the same recipe.",
            items: {
              type: "object",
              properties: {
                recipe: {
                  type: "string",
                  enum: ids,
                  description: "Which recipe this card follows. Decides the legal slots and the deliverable kind.",
                },
                eyebrow: { type: "string", description: "Quiet uppercase kicker, e.g. 'FORMAT · 1 of 3'." },
                deliverable: {
                  type: "object",
                  description: "The ONE thing the creator takes away. Required.",
                  properties: {
                    kind: { type: "string", enum: ["line", "claim", "name"] },
                    text: { type: "string" },
                  },
                  required: ["kind", "text"],
                },
                receiptRef: {
                  type: "string",
                  description:
                    "A teardown ROW ID from search_corpus that this whole card rests on. The server " +
                    "materializes the handle and the numbers — never write them yourself.",
                },
                why: { type: "string", description: "One line on why this works. Optional." },
                body: {
                  type: "array",
                  minItems: 1,
                  maxItems: 8,
                  description: "The card body. Compose it from the slots this recipe allows.",
                  items: {
                    type: "object",
                    properties: {
                      // A pointer, not the slot documentation again: the full text is in the tool
                      // description (SLOTS) and was sent a second time here, word for word.
                      kind: {
                        type: "string",
                        enum: SLOT_KINDS,
                        description: "Which slot this is. Each kind and the fields it needs are listed under SLOTS in the tool description.",
                      },
                      receiptRefs: { type: "array", items: { type: "string" }, description: "proof_strip: teardown row ids, 1-4." },
                      // Untyped on purpose: `items` is a string list for bullets/chips and an
                      // object list for beats. A JSON-schema union here is worse understood by the
                      // model than no constraint — the zod parse is the real gate either way.
                      items: { type: "array", items: {} },
                      // The validator's shape (composed-card-schema.ts `stat_row`), not the retired
                      // {value,label}: the model names a row and which of its numbers to show, and
                      // has no field to write the number in. This said {value,label} while SLOT_DOC
                      // and the validator said otherwise, and a card written to it was thrown away.
                      stats: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            metric: { type: "string", enum: ["multiplier", "views"] },
                            label: { type: "string" },
                            receiptRef: { type: "string" },
                          },
                          required: ["metric", "label", "receiptRef"],
                        },
                      },
                      rows: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: { label: { type: "string" }, value: { type: "string" } },
                          required: ["label", "value"],
                        },
                      },
                      lines: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: { t: { type: "string" }, text: { type: "string" } },
                          required: ["t", "text"],
                        },
                      },
                      columns: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            title: { type: "string" },
                            points: { type: "array", items: { type: "string" } },
                          },
                          required: ["title", "points"],
                        },
                      },
                      text: { type: "string", description: "quote / note: the line itself." },
                      attribution: { type: "string", description: "quote: who said it. Optional." },
                    },
                    required: ["kind"],
                  },
                },
                disclosure: {
                  type: "array",
                  maxItems: 4,
                  description: "A second labelled section, shown in a drawer. Same slot vocabulary as the body.",
                  items: { type: "object", properties: { kind: { type: "string", enum: SLOT_KINDS } }, required: ["kind"] },
                },
                actions: {
                  type: "array",
                  maxItems: 3,
                  description:
                    "Next steps to offer at the foot of the card. You choose WHICH — the button's label " +
                    "and copy come from the product, never from you.",
                  items: { type: "string", enum: [...ACTION_IDS] },
                },
              },
              required: ["recipe", "deliverable", "body"],
            },
          },
        },
        required: ["cards"],
      },
    },
  };
}

/** OpenAI/DashScope tool schema. Handed to `chat.completions.create({ tools: [EMIT_CARD_TOOL] })`. Every recipe. */
export const EMIT_CARD_TOOL = emitCardTool(RECIPE_IDS);

/**
 * The router's `emit_card` (CHAT_ROUTER): the same tool without the app's recipes (`ROUTER_APP_RECIPES`). The loop
 * refuses a card of one of them under the router, so offering them only invites a round that renders nothing.
 */
export const ROUTER_EMIT_CARD_TOOL = emitCardTool(RECIPE_IDS.filter((id) => !ROUTER_APP_RECIPES.has(id)));

/**
 * Why an `emit_card` call rendered nothing, as a short code for the route's `chat card` log (no error text, no model
 * text). `handleEmitCard` sees the last three; the loop adds the rest: `args-unparseable` (the call's arguments are
 * not JSON), `truncated` (the round ended on `max_tokens`), `app-recipe` (the router's refusal).
 */
export type EmitCardFailureKind =
  | "string-unparseable"
  | "args-unparseable"
  | "truncated"
  | "missing-cards"
  | "invalid"
  | "app-recipe";

export interface EmitCardResult {
  /** Validated, receipt-bearing blocks. Empty whenever `error` is set — never a partial set. */
  blocks: ComposedCardBlock[];
  /** A sentence the model can act on: what was wrong, in its own vocabulary. */
  error?: string;
  /** Set with `error`: `cards` was a string that did not parse, was missing or empty, or a card broke its recipe. */
  kind?: Extract<EmitCardFailureKind, "string-unparseable" | "missing-cards" | "invalid">;
}

/**
 * G3 — the `cards` array itself, re-parsed once when it arrives double-encoded. Mirrors
 * `repairArrayField` in composed-card-schema.ts, one level up, because the model can double-encode
 * at either level and the spike measured this one.
 */
function repairCardsArray(value: unknown): unknown {
  if (!Array.isArray(value) && typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      /* fall through — the shape guard below reports it */
    }
  }
  return value;
}

function readRecipe(card: unknown): string | undefined {
  if (!card || typeof card !== "object") return undefined;
  const value = (card as { recipe?: unknown }).recipe;
  return typeof value === "string" ? value : undefined;
}

/**
 * The `recipe` each card of a call names, read before any validation (a double-encoded `cards` repaired as above).
 * The router's app-recipe refusal is judged on this, so a hook-set card that also breaks its recipe is refused as
 * the app's, not invited to fix the recipe and retry.
 */
export function cardRecipes(rawArgs: unknown): string[] {
  const cards = repairCardsArray((rawArgs as { cards?: unknown } | null | undefined)?.cards);
  return Array.isArray(cards) ? cards.map(readRecipe).filter((r): r is string => r !== undefined) : [];
}

function isRecipeId(value: string | undefined): value is RecipeId {
  return value !== undefined && Object.prototype.hasOwnProperty.call(RECIPES, value);
}

/** Every teardown row id a validated card refers to — the card-level ref plus every proof_strip. */
function receiptRefsOf(block: ComposedCardBlock): string[] {
  const slots: Slot[] = [...block.props.body, ...(block.props.disclosure ?? [])];
  const fromStrips = slots.flatMap((slot) => (slot.kind === "proof_strip" ? slot.receiptRefs : []));
  // stat_row's figures are server-materialized too (owner ruling 2026-08-12) — its refs must reach
  // the same round-trip, or every stat would resolve to nothing and render blank.
  const fromStats = slots.flatMap((slot) => (slot.kind === "stat_row" ? slot.stats.map((s) => s.receiptRef) : []));
  const all = [...fromStrips, ...fromStats];
  return block.props.receiptRef ? [block.props.receiptRef, ...all] : all;
}

/**
 * The chat thread's dash pass (plain-dashes.ts) over a composed card's PROSE: labels, notes,
 * bullets, beats, comparison points. The words a creator films or quotes keep the model's
 * punctuation: a hook-set `line` deliverable, a `quote` slot's text, a `script_timeline` line.
 * Ids and receipt refs are not text and are never touched.
 */
function plainSlot(slot: Slot): Slot {
  switch (slot.kind) {
    case "beats":
      return { ...slot, items: slot.items.map((b) => ({ label: plainDashes(b.label), text: plainDashes(b.text) })) };
    case "stat_row":
      return { ...slot, stats: slot.stats.map((it) => ({ ...it, label: plainDashes(it.label) })) };
    case "bullets":
    case "chips":
      return { ...slot, items: slot.items.map(plainDashes) };
    case "quote":
      return slot.attribution === undefined ? slot : { ...slot, attribution: plainDashes(slot.attribution) };
    case "label_values":
      return { ...slot, rows: slot.rows.map((r) => ({ label: plainDashes(r.label), value: plainDashes(r.value) })) };
    case "comparison":
      return {
        ...slot,
        columns: slot.columns.map((c) => ({ ...c, title: plainDashes(c.title), points: c.points.map(plainDashes) })),
      };
    case "note":
      return { ...slot, text: plainDashes(slot.text) };
    default:
      return slot;
  }
}

function plainCardProse(block: ComposedCardBlock): ComposedCardBlock {
  const p = block.props;
  return {
    ...block,
    props: {
      ...p,
      ...(p.eyebrow !== undefined ? { eyebrow: plainDashes(p.eyebrow) } : {}),
      ...(p.why !== undefined ? { why: plainDashes(p.why) } : {}),
      deliverable: p.deliverable.kind === "line" ? p.deliverable : { ...p.deliverable, text: plainDashes(p.deliverable.text) },
      body: p.body.map(plainSlot),
      ...(p.disclosure !== undefined ? { disclosure: p.disclosure.map(plainSlot) } : {}),
    },
  };
}

/**
 * Validate a model `emit_card` call and return renderable blocks.
 *
 * All-or-nothing by design. A set is one answer — three hooks where the creator asked for three —
 * so emitting the two that parsed would silently hand over a different, smaller answer than the
 * model composed, with no way for the creator to know. Returning the error instead costs one round
 * and keeps §5's promise: never a broken card.
 */
export async function handleEmitCard(
  rawArgs: unknown,
  deps: { materialize?: typeof materializeReceipts } = {},
): Promise<EmitCardResult> {
  const materialize = deps.materialize ?? materializeReceipts;

  const raw = (rawArgs as { cards?: unknown } | null | undefined)?.cards;
  const cards = repairCardsArray(raw);
  if (!Array.isArray(cards) || cards.length === 0) {
    // A double-encode that the repair could not parse is by far the commonest live failure
    // (measured 2026-08-12), and it is NOT the same problem as a missing argument. Saying
    // "needs a non-empty array" left the model guessing at a retry; naming what it actually sent
    // is what makes its one repair attempt worth having.
    if (typeof raw === "string") {
      return {
        blocks: [],
        kind: "string-unparseable",
        error:
          "your `cards` argument arrived as a STRING containing JSON, and that JSON could not be " +
          "parsed. Send `cards` as a real JSON array of card objects — not as a quoted string, and " +
          "not escaped. Keep each card short enough to write out correctly.",
      };
    }
    return { blocks: [], kind: "missing-cards", error: "emit_card needs a non-empty `cards` array" };
  }

  const recipe = readRecipe(cards[0]);
  if (!isRecipeId(recipe)) {
    return { blocks: [], kind: "invalid", error: `unknown recipe "${recipe ?? "(missing)"}" — choose one of: ${RECIPE_IDS.join(", ")}` };
  }
  if (cards.some((card) => readRecipe(card) !== recipe)) {
    return { blocks: [], kind: "invalid", error: "every card in one emit_card call must use the same recipe" };
  }

  // A CEILING, never a floor (see Recipe.cardCount): this stops a model emitting twenty cards and
  // must never stop a creator asking for one.
  const { max } = RECIPES[recipe].cardCount;
  if (cards.length > max) {
    return {
      blocks: [],
      kind: "invalid",
      error: `recipe "${recipe}" renders at most ${max} card(s) per call — you sent ${cards.length}`,
    };
  }

  const blocks: ComposedCardBlock[] = [];
  for (const card of cards) {
    const parsed = parseComposedCard({ type: "composed-card", props: card });
    if (!parsed.ok) return { blocks: [], kind: "invalid", error: parsed.reason };
    blocks.push(plainCardProse(parsed.block));
  }

  // D7 — one round-trip for the whole call, then attach. `materializeReceipts` already de-dupes,
  // and an id that does not resolve is simply absent: the card renders without that receipt rather
  // than with a placeholder.
  const refs = Array.from(new Set(blocks.flatMap(receiptRefsOf)));
  if (refs.length > 0) {
    const resolved = await materialize(refs);
    for (const block of blocks) {
      const receipts: Record<string, HookProof> = {};
      for (const id of receiptRefsOf(block)) {
        const receipt = resolved.get(id);
        if (receipt) receipts[id] = receipt;
      }
      // Left undefined when nothing resolved, so a card never carries an empty receipts object
      // that reads, to every later consumer, as "we looked and found none" rather than "no refs".
      if (Object.keys(receipts).length > 0) block.props.receipts = receipts;
    }
  }

  /**
   * A `teardown` must actually HAVE its receipt (owner ruling 2026-08-12).
   *
   * `requiredSlots` checks a slot is PRESENT, never that it RESOLVES. Without this, a teardown
   * whose refs all miss reaches the thread as the model's claim about a specific video — "the
   * confession opening is what carried this" — with the video and the numbers silently absent.
   * That is an unfalsifiable assertion wearing the card that means "here is the proof".
   *
   * Scoped to `teardown`: it is the only recipe that REQUIRES proof_strip. Everywhere else
   * proof_strip is optional, so a card that offered evidence and lost it is still a legitimate
   * card and keeps rendering (spec §5's "an id that does not resolve renders nothing").
   *
   * Returning an error rather than silently dropping: the caller relays it and the model retries
   * once or answers in prose. The prose answer was never at risk, so refusing the card costs the
   * turn nothing but the false receipt.
   */
  if (recipe === "teardown") {
    const withProof = blocks.filter((b) => Object.keys(b.props.receipts ?? {}).length > 0);
    if (withProof.length === 0) {
      return {
        blocks: [],
        kind: "invalid",
        error:
          "none of the `receiptRef` row ids in that teardown resolved to a real corpus row, so the " +
          "card would claim proof it cannot show. Use a teardown ROW ID returned by search_corpus, " +
          "or answer in prose instead.",
      };
    }
    return { blocks: withProof };
  }

  return { blocks };
}
