/**
 * composed-card.ts — what the new look's composed card shows, in the order it shows it.
 *
 * The legacy card (`src/components/thread/composed-card-block.tsx`) owns the order, and this keeps
 * it: the model composes a BAG of slots, never a layout (its D8). Owner 2026-12-06: the new card
 * keeps the old card's order, "deliverable as title with Copy, proof rows (receipts), the one-line
 * why, body sections". So:
 *
 * - `title`: the deliverable, its wrapping quotes off (the card draws no marks of its own); Copy
 *   takes the same string.
 * - `label`: the header's word for the recipe ("Comparison"). The model's eyebrow is not shown: it
 *   arrives in capitals ("OPENINGS · SIDE BY SIDE") and the header already says what the card is.
 * - `proofs`: the receipts row, hoisted out of the body as the old card hoists it. The card-level
 *   `receiptRef` yields when a `proof_strip` names the same row (one video is not two proofs); an id
 *   the server's `receipts` record cannot resolve is dropped, never drawn as a placeholder.
 * - `why`: the one-line reason, blank dropped.
 * - `sections`: every other body slot, in the old card's fixed order (`SECTION_ORDER`, the old
 *   `SPINE_RANK`; a stable sort, so two slots of one kind keep the model's order). A slot with
 *   nothing to draw is left out (a `stat_row` whose rows do not resolve).
 * - `more`: the old drawer's slots, in the model's order, behind "Show all".
 * - Actions are not shown: nothing routes a card's forward step yet (the old card drew them disabled).
 *
 * Pure: no React.
 */

import { isNicheBasis, timesLabel, viewsLabel } from "@/lib/multiple-words";
import type { ComposedCardBlock, Slot, SlotKind } from "@/lib/tools/composed-card-schema";
import type { HookProof } from "@/lib/tools/proof-schema";
import { stripWrappingQuotes } from "@/lib/utils";

/** The old card's body order (`SPINE_RANK` in composed-card-block.tsx); a test pins the two equal. */
export const SECTION_ORDER: Record<SlotKind, number> = {
  proof_strip: 0,
  stat_row: 1,
  beats: 2,
  script_timeline: 3,
  comparison: 4,
  bullets: 5,
  label_values: 6,
  quote: 7,
  chips: 8,
  note: 9,
};

const RECIPE_LABEL: Record<ComposedCardBlock["props"]["recipe"], string> = {
  "hook-set": "Hooks",
  "format-set": "Formats",
  "angle-set": "Angles",
  "idea-set": "Ideas",
  script: "Script",
  comparison: "Comparison",
  teardown: "Teardown",
  brief: "Brief",
};

/** A body slot as the card draws it: a `proof_strip` carries its resolved videos; a `stat_row` its figures. */
export type Section =
  | { kind: "proofs"; proofs: HookProof[] }
  | { kind: "stats"; stats: { value: string; label: string }[] }
  | Exclude<Slot, { kind: "proof_strip" } | { kind: "stat_row" }>;

export interface ComposedCard {
  label: string;
  title: string;
  proofs: HookProof[];
  why: string | null;
  sections: Section[];
  more: Section[];
}

/**
 * A figure from its receipt, in the words the receipt rows use (`proofStats`), so one figure reads one
 * way on the card. A multiple against the niche is never shown (owner 2026-12-04, `isNicheBasis`).
 */
function figureOf(metric: "multiplier" | "views", proof: HookProof): string | null {
  if (metric === "views") return typeof proof.views === "number" && Number.isFinite(proof.views) ? viewsLabel(proof.views) : null;
  const m = proof.multiplier;
  return typeof m === "number" && Number.isFinite(m) && !isNicheBasis(proof.baselineLabel) ? timesLabel(m) : null;
}

function sectionOf(slot: Slot, receipts: ReadonlyMap<string, HookProof>): Section | null {
  switch (slot.kind) {
    case "proof_strip": {
      const proofs = slot.receiptRefs.map((id) => receipts.get(id)).filter((p): p is HookProof => !!p);
      return proofs.length > 0 ? { kind: "proofs", proofs } : null;
    }
    case "stat_row": {
      const stats = slot.stats.flatMap((s) => {
        const proof = receipts.get(s.receiptRef);
        const value = proof ? figureOf(s.metric, proof) : null;
        return value ? [{ value, label: s.label }] : [];
      });
      return stats.length > 0 ? { kind: "stats", stats } : null;
    }
    default:
      return slot;
  }
}

export function composedCardOf(props: ComposedCardBlock["props"]): ComposedCard {
  const receipts = new Map<string, HookProof>(Object.entries(props.receipts ?? {}));
  const strips = props.body.filter((s): s is Extract<Slot, { kind: "proof_strip" }> => s.kind === "proof_strip");
  // The card's own ref first, then every strip's; one id once.
  const refs = [...new Set([...(props.receiptRef ? [props.receiptRef] : []), ...strips.flatMap((s) => s.receiptRefs)])];
  const proofs = refs.map((id) => receipts.get(id)).filter((p): p is HookProof => !!p);

  const sections = props.body
    .filter((s) => s.kind !== "proof_strip")
    .sort((a, b) => SECTION_ORDER[a.kind] - SECTION_ORDER[b.kind])
    .map((s) => sectionOf(s, receipts))
    .filter((s): s is Section => s !== null);
  const more = (props.disclosure ?? []).map((s) => sectionOf(s, receipts)).filter((s): s is Section => s !== null);

  return {
    label: RECIPE_LABEL[props.recipe],
    title: stripWrappingQuotes(props.deliverable.text).trim(),
    proofs,
    why: props.why?.trim() || null,
    sections,
    more,
  };
}
