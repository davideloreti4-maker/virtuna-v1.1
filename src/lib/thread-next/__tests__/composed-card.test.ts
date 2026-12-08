import { describe, expect, it } from "vitest";

import { SPINE_RANK } from "@/components/thread/composed-card-block";
import { composed, composedBrief, composedComparison, proof } from "@/components/thread-next/__tests__/fixtures/answers";
import { SECTION_ORDER, composedCardOf } from "@/lib/thread-next/composed-card";

describe("composedCardOf", () => {
  it("keeps the old card's body order", () => {
    expect(SECTION_ORDER).toEqual(SPINE_RANK);
  });

  it("a comparison: the recipe's word, the claim, the receipts hoisted, the reason, then the body in order", () => {
    const card = composedCardOf(composedComparison().props);
    expect(card.label).toBe("Comparison");
    expect(card.title).toMatch(/^For story comedy, the confession holds attention longer\./);
    expect(card.proofs.map((p) => p.handle)).toEqual(["im_roy_lee", "ethantianyiqi", "renshawjay"]);
    expect(card.why).toBe("A confession leaves a story unfinished. A question usually gets finished by the viewer before you do.");
    // The model wrote comparison, proof_strip, note: the strip is hoisted, the rest keeps the old order.
    expect(card.sections.map((s) => s.kind)).toEqual(["comparison", "note"]);
    expect(card.more).toEqual([]);
  });

  it("the title loses the model's wrapping quotes; a blank reason is none", () => {
    const card = composedCardOf(composed({ deliverable: { kind: "line", text: "“This $40 mistake”" }, why: "   " }).props);
    expect(card.title).toBe("This $40 mistake");
    expect(card.why).toBeNull();
  });

  it("sorts the bag of slots into the old order, peers in the model's order", () => {
    const card = composedCardOf(composedBrief().props);
    expect(card.sections.map((s) => s.kind)).toEqual(["stats", "beats", "bullets", "label_values", "quote", "chips", "note"]);
    const twoNotes = composedCardOf(
      composed({ body: [{ kind: "note", text: "First." }, { kind: "comparison", columns: [{ title: "A", points: ["a"] }, { title: "B", points: ["b"] }] }, { kind: "note", text: "Second." }] })
        .props,
    );
    expect(twoNotes.sections.map((s) => (s.kind === "note" ? s.text : s.kind))).toEqual(["comparison", "First.", "Second."]);
  });

  it("one video once: the card's own ref and a strip naming it draw one row; an id with no receipt draws none", () => {
    const card = composedCardOf(
      composed({
        receiptRef: "row-a",
        body: [{ kind: "proof_strip", receiptRefs: ["row-a", "row-x", "row-b"] }, { kind: "note", text: "n" }],
        receipts: { "row-a": proof({ handle: "a" }), "row-b": proof({ handle: "b" }) },
      }).props,
    );
    expect(card.proofs.map((p) => p.handle)).toEqual(["a", "b"]);
  });

  it("figures come from the receipts, never from the model; a row with none resolved is left out", () => {
    const card = composedCardOf(composedBrief().props);
    expect(card.sections[0]).toEqual({
      kind: "stats",
      stats: [
        { value: "50×", label: "Above their usual" },
        { value: "21K", label: "Views" },
      ],
    });
    // A multiple against the niche is not a figure the card shows; its views still are.
    const niche = composedCardOf(
      composedBrief({ receipts: { "row-a": proof({ handle: "dij.arc", multiplier: 8, baselineLabel: "vs niche", views: 21000 }) } }).props,
    );
    expect(niche.sections[0]).toEqual({ kind: "stats", stats: [{ value: "21K", label: "Views" }] });
    const none = composedCardOf(
      composedBrief({ body: [{ kind: "stat_row", stats: [{ metric: "views", label: "Views", receiptRef: "missing" }] }, { kind: "note", text: "n" }] }).props,
    );
    expect(none.sections.map((s) => s.kind)).toEqual(["note"]);
  });

  // D4 (owner 2026-12-08): a figure reads as the source strip reads the same video (`sourceFiguresOf`).
  it("a figure is the strip's: a multiple only from 3x, '100×+' from 100, never the lifetime average; views only above zero", () => {
    const statsOf = (p: Parameters<typeof proof>[0]) =>
      composedCardOf(composedBrief({ receipts: { "row-a": proof(p) } }).props).sections.find((s) => s.kind === "stats") ?? null;
    expect(statsOf({ handle: "dij.arc", multiplier: 2.4, baselineLabel: "their followers", views: 21000 })).toEqual({
      kind: "stats",
      stats: [{ value: "21K", label: "Views" }],
    });
    expect(statsOf({ handle: "dij.arc", multiplier: 2594, baselineLabel: "their followers", views: 21000 })).toEqual({
      kind: "stats",
      stats: [
        { value: "100×+", label: "Above their usual" },
        { value: "21K", label: "Views" },
      ],
    });
    expect(statsOf({ handle: "dij.arc", multiplier: 3, baselineLabel: "their followers", views: 0 })).toEqual({
      kind: "stats",
      stats: [{ value: "3×", label: "Above their usual" }],
    });
    // Nothing printable: the row is left out, not drawn empty.
    expect(statsOf({ handle: "dij.arc", multiplier: 50, baselineLabel: "vs their lifetime average", views: 0 })).toBeNull();
  });

  it("the drawer's slots are the card's more, in the model's order, its receipts resolved", () => {
    expect(composedCardOf(composedBrief().props).more.map((s) => s.kind)).toEqual(["note", "label_values"]);
    const withProof = composedCardOf(
      composed({ disclosure: [{ kind: "proof_strip", receiptRefs: ["row-a"] }], receipts: { "row-a": proof({ handle: "a" }) } }).props,
    );
    expect(withProof.more).toEqual([{ kind: "proofs", proofs: [proof({ handle: "a" })] }]);
    expect(withProof.proofs).toEqual([]);
  });
});
