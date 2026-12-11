import { createHash } from "node:crypto";
import { describe, it, expect } from "vitest";
import { EMIT_CARD_TOOL, ROUTER_APP_RECIPES, ROUTER_EMIT_CARD_TOOL, handleEmitCard } from "@/lib/tools/emit-card-tool";
import { ACTION_IDS, RECIPES, SlotSchema, type SlotKind } from "@/lib/tools/composed-card-schema";
import type { HookProof } from "@/lib/tools/proof-schema";

const noReceipts = async () => new Map<string, HookProof>();

const ROW_1: HookProof = {
  handle: "a",
  videoUrl: null,
  coverUrl: null,
  hookTemplate: null,
  archetype: null,
  multiplier: 4,
  views: 10,
  baselineLabel: "vs their usual views",
  fitLabel: null,
};

describe("handleEmitCard", () => {
  it("returns a validated block for a well-formed card", async () => {
    const r = await handleEmitCard(
      { cards: [{ recipe: "brief", deliverable: { kind: "claim", text: "Ship it ugly." },
                  body: [{ kind: "bullets", items: ["Post before it is ready."] }] }] },
      { materialize: noReceipts },
    );
    expect(r.blocks.length).toBe(1);
    expect(r.blocks[0]?.type).toBe("composed-card");
  });

  it("returns no block and an error the model can act on when the recipe is violated", async () => {
    const r = await handleEmitCard(
      { cards: [{ recipe: "script", deliverable: { kind: "claim", text: "x" },
                  body: [{ kind: "bullets", items: ["y"] }] }] },
      { materialize: noReceipts },
    );
    expect(r.blocks.length).toBe(0);
    expect(r.error).toMatch(/script_timeline/);
  });

  it("materializes receipts for every receiptRef the model named (D7)", async () => {
    const called: string[][] = [];
    const materialize = async (ids: string[]) => {
      called.push(ids);
      return new Map([["row-1", ROW_1]]);
    };
    await handleEmitCard(
      { cards: [{ recipe: "teardown", deliverable: { kind: "claim", text: "x" },
                  receiptRef: "row-1",
                  body: [{ kind: "proof_strip", receiptRefs: ["row-1"] },
                         { kind: "beats", items: [{ label: "a", text: "b" }, { label: "c", text: "d" }] }] }] },
      { materialize },
    );
    expect(called[0]).toContain("row-1");
  });

  it("collects receiptRefs from the card AND from every proof_strip, in one call", async () => {
    const called: string[][] = [];
    const materialize = async (ids: string[]) => {
      called.push(ids);
      return new Map<string, HookProof>();
    };
    await handleEmitCard(
      { cards: [{ recipe: "teardown", deliverable: { kind: "claim", text: "x" },
                  receiptRef: "card-ref",
                  body: [{ kind: "proof_strip", receiptRefs: ["strip-a", "strip-b"] },
                         { kind: "beats", items: [{ label: "a", text: "b" }, { label: "c", text: "d" }] }],
                  disclosure: [{ kind: "proof_strip", receiptRefs: ["drawer-ref"] }] }] },
      { materialize },
    );
    expect(called.length).toBe(1);
    expect([...(called[0] ?? [])].sort()).toEqual(["card-ref", "drawer-ref", "strip-a", "strip-b"]);
  });

  it("attaches the materialized receipt to props.receipts, keyed by row id (Task 5b's field)", async () => {
    const r = await handleEmitCard(
      { cards: [{ recipe: "teardown", deliverable: { kind: "claim", text: "x" },
                  receiptRef: "row-1",
                  body: [{ kind: "proof_strip", receiptRefs: ["row-1"] },
                         { kind: "beats", items: [{ label: "a", text: "b" }, { label: "c", text: "d" }] }] }] },
      { materialize: async () => new Map([["row-1", ROW_1]]) },
    );
    expect(r.blocks[0]?.props.receipts?.["row-1"]).toEqual(ROW_1);
  });

  it("repairs a `cards` array that arrived as a JSON string (spike failure 2, measured)", async () => {
    const cards = [{ recipe: "brief", deliverable: { kind: "claim", text: "Ship it ugly." },
                     body: [{ kind: "bullets", items: ["Post before it is ready."] }] }];
    const r = await handleEmitCard({ cards: JSON.stringify(cards) }, { materialize: noReceipts });
    expect(r.blocks.length).toBe(1);
  });

  it("accepts a single hook — the ask 'just one example hook' is real and common", async () => {
    const r = await handleEmitCard(
      { cards: [{ recipe: "hook-set", deliverable: { kind: "line", text: "I lost £200 a month to Deliveroo." },
                  body: [{ kind: "note", text: "x" }] }] },
      { materialize: noReceipts },
    );
    expect(r.blocks.length).toBe(1);
  });

  it("rejects a card count above the recipe's ceiling", async () => {
    const one = { recipe: "hook-set", deliverable: { kind: "line", text: "A line." },
                  body: [{ kind: "note", text: "x" }] };
    const r = await handleEmitCard(
      { cards: Array.from({ length: 7 }, () => one) },   // hook-set tops out at 6
      { materialize: noReceipts },
    );
    expect(r.blocks.length).toBe(0);
    expect(r.error).toMatch(/6/);
  });

  it("accepts an overview card plus five hooks — the shape a '5 hooks' ask really produces", async () => {
    // Measured 2026-08-12: asked for five hooks, flash sent an intro card AND the five. The old
    // ceiling of 5 rejected it, which is the cardCount floor mistake repeated at the other end.
    const overview = { recipe: "hook-set", deliverable: { kind: "line", text: "Five ways to open the price-rise video." },
                       body: [{ kind: "chips", items: ["contrarian", "secret-reveal"] }] };
    const hook = { recipe: "hook-set", deliverable: { kind: "line", text: "I raised my prices 40% and nobody left." },
                   body: [{ kind: "note", text: "x" }] };
    const r = await handleEmitCard(
      { cards: [overview, ...Array.from({ length: 5 }, () => hook)] },
      { materialize: noReceipts },
    );
    expect(r.error).toBeUndefined();
    expect(r.blocks.length).toBe(6);
  });

  it("rejects a call whose cards do not share one recipe", async () => {
    const r = await handleEmitCard(
      { cards: [
        { recipe: "hook-set", deliverable: { kind: "line", text: "A line." }, body: [{ kind: "note", text: "x" }] },
        { recipe: "brief", deliverable: { kind: "claim", text: "A claim." }, body: [{ kind: "bullets", items: ["y"] }] },
      ] },
      { materialize: noReceipts },
    );
    expect(r.blocks.length).toBe(0);
    expect(r.error).toMatch(/recipe/i);
  });

  it("emits nothing when one card of a set is malformed — a half-emitted set is a broken answer", async () => {
    const good = { recipe: "hook-set", deliverable: { kind: "line", text: "A line." }, body: [{ kind: "note", text: "x" }] };
    const bad = { recipe: "hook-set", deliverable: { kind: "claim", text: "Wrong kind." }, body: [{ kind: "note", text: "x" }] };
    const r = await handleEmitCard({ cards: [good, bad] }, { materialize: noReceipts });
    expect(r.blocks.length).toBe(0);
    expect(r.error).toBeTruthy();
  });

  it("returns an error rather than blocks when `cards` is absent or unusable", async () => {
    const r = await handleEmitCard({}, { materialize: noReceipts });
    expect(r.blocks.length).toBe(0);
    expect(r.error).toBeTruthy();
  });

  it("names the double-encode when `cards` is an unparseable string — the top live failure", async () => {
    // Measured 2026-08-12 through the real loop: flash sends `cards` as a JSON STRING whose inner
    // JSON is malformed, and this was the single most common way a turn lost its card. The old
    // message ("needs a non-empty `cards` array") described a MISSING argument, so the model's
    // retry was a guess. It has to be told what it actually did.
    const r = await handleEmitCard(
      { cards: '[{"recipe": "brief", "deliverable": {"kind": "t": "claim"}}]' },
      { materialize: noReceipts },
    );
    expect(r.blocks.length).toBe(0);
    expect(r.error).toMatch(/string/i);
    expect(r.error).toMatch(/array/i);
  });

  it("still reports a plainly missing `cards` as missing, not as a double-encode", async () => {
    const r = await handleEmitCard({ cards: [] }, { materialize: noReceipts });
    expect(r.error).toMatch(/non-empty/i);
    expect(r.error).not.toMatch(/string/i);
  });

  it("never lets a model-authored handle into a block", async () => {
    const r = await handleEmitCard(
      { cards: [{ recipe: "brief", deliverable: { kind: "claim", text: "x" },
                  body: [{ kind: "bullets", items: ["y"] }],
                  handle: "@fabricated" }] },
      { materialize: noReceipts },
    );
    expect(JSON.stringify(r.blocks)).not.toContain("fabricated");
  });

  it("never lets a model-authored receipt into a block, even for a row it named", async () => {
    const r = await handleEmitCard(
      { cards: [{ recipe: "teardown", deliverable: { kind: "claim", text: "x" },
                  receiptRef: "row-1",
                  body: [{ kind: "proof_strip", receiptRefs: ["row-1"] },
                         { kind: "beats", items: [{ label: "a", text: "b" }, { label: "c", text: "d" }] }],
                  receipts: { "row-1": { ...ROW_1, handle: "@fabricated", multiplier: 900 } } }] },
      { materialize: noReceipts },   // the row resolves to nothing
    );
    expect(JSON.stringify(r.blocks)).not.toContain("fabricated");
    expect(r.blocks[0]?.props.receipts).toBeUndefined();
  });
});

describe("EMIT_CARD_TOOL", () => {
  it("is a free function tool named emit_card", () => {
    expect(EMIT_CARD_TOOL.type).toBe("function");
    expect(EMIT_CARD_TOOL.function.name).toBe("emit_card");
  });

  it("carries the no-invented-handle sentence verbatim", () => {
    expect(EMIT_CARD_TOOL.function.description).toContain(
      "Use `proof_strip` ONLY with teardown row ids that search_corpus actually returned — never " +
        "invent one, and never write a creator handle yourself.",
    );
  });

  it("offers exactly the shipped recipes — derived from RECIPES, never a second list", () => {
    const enumerated = (
      EMIT_CARD_TOOL.function.parameters.properties.cards.items.properties.recipe as { enum: string[] }
    ).enum;
    expect([...enumerated].sort()).toEqual(Object.keys(RECIPES).sort());
  });

  it("offers exactly the currently-requestable actions — derived from ACTION_IDS (B3)", () => {
    const enumerated = (
      EMIT_CARD_TOOL.function.parameters.properties.cards.items.properties.actions as {
        items: { enum: string[] };
      }
    ).items.enum;
    expect([...enumerated].sort()).toEqual([...ACTION_IDS].sort());
  });

  it("documents every slot kind the schema accepts", () => {
    const enumerated = (
      EMIT_CARD_TOOL.function.parameters.properties.cards.items.properties.body.items.properties.kind as {
        enum: string[];
      }
    ).enum;
    const shipped = new Set(Object.values(RECIPES).flatMap((r) => r.legalSlots));
    for (const kind of shipped) expect(enumerated).toContain(kind);
    // `actions` is a CARD FIELD, not a slot (B2) — the spike's 11th kind must not come back.
    expect(enumerated).not.toContain("actions");
  });
});

/**
 * The tool's JSON schema and the validator must describe the same slot. `stat_row` did not: the JSON
 * schema asked for `stats` of {value,label} (the shape the validator dropped on 2026-08-12) while the
 * slot's own description and the validator asked for {metric,label,receiptRef}. A model that filled
 * in the schema it was handed wrote a card the validator threw away.
 */
describe("EMIT_CARD_TOOL: a slot written to the tool's JSON schema passes the validator", () => {
  type Json = { type?: string; enum?: string[]; items?: Json; properties?: Record<string, Json>; required?: string[] };
  const slotProps = EMIT_CARD_TOOL.function.parameters.properties.cards.items.properties.body.items
    .properties as unknown as Record<string, Json>;

  /** The smallest value the JSON schema asks for: required fields only, two of anything listed. */
  function exampleOf(schema: Json): unknown {
    if (schema.type === "array") return [exampleOf(schema.items ?? {}), exampleOf(schema.items ?? {})];
    if (schema.type === "object") {
      return Object.fromEntries((schema.required ?? []).map((key) => [key, exampleOf(schema.properties?.[key] ?? {})]));
    }
    return schema.enum?.[0] ?? "x";
  }

  /** Each kind's own fields, where the JSON schema types them (`items` is left untyped on purpose). */
  const TYPED_FIELDS: [SlotKind, string[]][] = [
    ["proof_strip", ["receiptRefs"]],
    ["stat_row", ["stats"]],
    ["quote", ["text"]],
    ["label_values", ["rows"]],
    ["script_timeline", ["lines"]],
    ["comparison", ["columns"]],
    ["note", ["text"]],
  ];

  it.each(TYPED_FIELDS)("%s", (kind, fields) => {
    const slot = { kind, ...Object.fromEntries(fields.map((f) => [f, exampleOf(slotProps[f]!)])) };
    const parsed = SlotSchema.safeParse(slot);
    expect(parsed.success ? null : parsed.error.issues).toBeNull();
  });

  it("a stat names its row and which number to show, and has no field for the number itself", () => {
    const stat = slotProps.stats!.items!;
    expect(stat.required).toEqual(["metric", "label", "receiptRef"]);
    expect(stat.properties!.metric!.enum).toEqual(["multiplier", "views"]);
    expect(Object.keys(stat.properties!)).not.toContain("value");
  });
});

describe("EMIT_CARD_TOOL: the slot documentation is sent once", () => {
  it("each slot's line appears once in the whole tool, and `kind` points at it", () => {
    const whole = JSON.stringify(EMIT_CARD_TOOL);
    const count = (needle: string) => whole.split(needle).length - 1;
    // One sentence from each end of the slot list, as the model reads them.
    expect(count("real outlier videos that prove this")).toBe(1);
    expect(count("never write the number yourself")).toBe(1);
    expect(count("one line of small print or a caveat")).toBe(1);

    const kind = EMIT_CARD_TOOL.function.parameters.properties.cards.items.properties.body.items.properties.kind;
    expect(kind.description).toContain("SLOTS");
    expect(kind.description.length).toBeLessThan(160);
  });
});

/**
 * Owner ruling 2026-08-12: a `teardown` whose receipt refs ALL fail to resolve must not render.
 *
 * `requiredSlots` checks a slot is PRESENT, never that it RESOLVES, so a teardown could reach the
 * thread as a model-written claim about a specific video with the video silently absent — an
 * unfalsifiable assertion in card clothing. The prose answer still stands, so refusing the card
 * loses nothing but the false receipt.
 *
 * Scoped to `teardown` on purpose: it is the one recipe that REQUIRES proof_strip, i.e. the one
 * whose whole premise is "here is the video and here is why it worked".
 */
describe("handleEmitCard — a teardown must actually have its receipt", () => {
  const teardown = (refId: string) => ({
    cards: [
      {
        recipe: "teardown",
        deliverable: { kind: "claim", text: "The confession opening is what carried this." },
        body: [
          { kind: "proof_strip", receiptRefs: [refId] },
          { kind: "beats", items: [
            { label: "Hook", text: "Names the loss out loud." },
            { label: "Turn", text: "Shows the receipt on screen." },
          ] },
        ],
      },
    ],
  });

  it("renders when the row resolves", async () => {
    const r = await handleEmitCard(teardown("row-1"), {
      materialize: async () => new Map([["row-1", ROW_1]]),
    });
    expect(r.blocks.length).toBe(1);
  });

  it("renders NO card when every ref is a ghost", async () => {
    const r = await handleEmitCard(teardown("ghost"), { materialize: noReceipts });
    expect(r.blocks.length).toBe(0);
  });

  it("tells the model why, so its one repair attempt is not a guess", async () => {
    const r = await handleEmitCard(teardown("ghost"), { materialize: noReceipts });
    expect(r.error).toMatch(/teardown/i);
    expect(r.error).toMatch(/resolve|row id/i);
  });

  it("leaves other recipes alone — an unresolved proof_strip elsewhere still renders", async () => {
    // proof_strip is legal everywhere and OPTIONAL everywhere but teardown. A brief that offers
    // evidence and loses it is still a legitimate brief.
    const r = await handleEmitCard(
      { cards: [{ recipe: "brief", deliverable: { kind: "claim", text: "Ship it ugly." },
                  body: [{ kind: "proof_strip", receiptRefs: ["ghost"] },
                         { kind: "bullets", items: ["Post before it is ready."] }] }] },
      { materialize: noReceipts },
    );
    expect(r.blocks.length).toBe(1);
  });
});

describe("handleEmitCard: the card's prose slots get the same dash pass as the chat text", () => {
  it("prose slots lose their dashes; a hook line, a quote and a script line keep the model's words", async () => {
    const r = await handleEmitCard(
      {
        cards: [
          {
            recipe: "brief",
            eyebrow: "This week — short",
            why: "They scroll fast — so open on the dish.",
            deliverable: { kind: "claim", text: "Ship it ugly — then fix it." },
            body: [
              { kind: "bullets", items: ["Post 3–5 times — not daily."] },
              { kind: "label_values", rows: [{ label: "Length — target", value: "45–90 seconds" }] },
              { kind: "beats", items: [{ label: "Open — fast", text: "Show the plate — then the price." }, { label: "Close", text: "Ask for the save." }] },
              { kind: "quote", text: "Twenty dollars — seven dinners", attribution: "a creator — on TikTok" },
              { kind: "chips", items: ["cheap — fast"] },
              { kind: "note", text: "One take — no cuts." },
            ],
          },
        ],
      },
      { materialize: noReceipts },
    );
    const p = r.blocks[0]!.props;
    expect(p.eyebrow).toBe("This week. Short");
    expect(p.why).toBe("They scroll fast, so open on the dish.");
    expect(p.deliverable.text).toBe("Ship it ugly. Then fix it.");
    expect(p.body).toEqual([
      { kind: "bullets", items: ["Post 3 to 5 times. Not daily."] },
      { kind: "label_values", rows: [{ label: "Length. Target", value: "45 to 90 seconds" }] },
      { kind: "beats", items: [{ label: "Open. Fast", text: "Show the plate. Then the price." }, { label: "Close", text: "Ask for the save." }] },
      // The quoted words are the source's own: left as written; who said it is prose.
      { kind: "quote", text: "Twenty dollars — seven dinners", attribution: "a creator. On TikTok" },
      { kind: "chips", items: ["cheap. Fast"] },
      { kind: "note", text: "One take. No cuts." },
    ]);
  });

  it("a hook-set line is the product, filmed word for word: untouched", async () => {
    const r = await handleEmitCard(
      { cards: [{ recipe: "hook-set", deliverable: { kind: "line", text: "Twenty dollars — seven dinners." },
                  body: [{ kind: "note", text: "Say it fast — no pause." }] }] },
      { materialize: noReceipts },
    );
    expect(r.blocks[0]!.props.deliverable.text).toBe("Twenty dollars — seven dinners.");
    expect(r.blocks[0]!.props.body).toEqual([{ kind: "note", text: "Say it fast. No pause." }]);
  });

  it("a script timeline's spoken lines are untouched", async () => {
    const r = await handleEmitCard(
      { cards: [{ recipe: "script", deliverable: { kind: "claim", text: "x" },
                  body: [{ kind: "script_timeline", lines: [{ t: "0–3s", text: "Twenty dollars — go." }, { t: "3–9s", text: "Here." }] }] }] },
      { materialize: noReceipts },
    );
    expect(r.blocks[0]!.props.body).toEqual([
      { kind: "script_timeline", lines: [{ t: "0–3s", text: "Twenty dollars — go." }, { t: "3–9s", text: "Here." }] },
    ]);
  });
});

/**
 * Task 17: under the router the app makes ideas, hooks and scripts, so the bound `emit_card` must not offer them. The
 * router variant is built by the same generator with `ROUTER_APP_RECIPES` left out (one list, no second menu), and
 * `EMIT_CARD_TOOL` stays byte-identical to main's.
 */
describe("ROUTER_EMIT_CARD_TOOL", () => {
  const recipeEnum = (tool: typeof EMIT_CARD_TOOL) =>
    (tool.function.parameters.properties.cards.items.properties.recipe as { enum: string[] }).enum;

  it("EMIT_CARD_TOOL is byte-identical to main's (pinned)", () => {
    // Pinned against main b09061aa8. A deliberate change to the tool updates this hash in the same commit.
    const sha = createHash("sha256").update(JSON.stringify(EMIT_CARD_TOOL)).digest("hex");
    expect(sha).toBe("62b4844a34cd476bec493469f4363efccb57ac770b1e5af44e12518e9af4bd82");
  });

  it("offers every recipe except the app's, from the same list", () => {
    expect(recipeEnum(ROUTER_EMIT_CARD_TOOL)).toEqual(recipeEnum(EMIT_CARD_TOOL).filter((id) => !ROUTER_APP_RECIPES.has(id as never)));
    expect([...ROUTER_APP_RECIPES].sort()).toEqual(["hook-set", "idea-set", "script"]);
  });

  it("its ceiling is the largest of the recipes it offers", () => {
    const offered = recipeEnum(ROUTER_EMIT_CARD_TOOL) as Array<keyof typeof RECIPES>;
    expect(ROUTER_EMIT_CARD_TOOL.function.parameters.properties.cards.maxItems).toBe(
      Math.max(...offered.map((id) => RECIPES[id].cardCount.max)),
    );
  });

  it("its description differs only in the examples and the menu", () => {
    const strip = (d: string) => d.replace(/\([^)]*\)/, "()").replace(/RECIPES: .* SLOTS: /, "RECIPES: SLOTS: ");
    expect(strip(ROUTER_EMIT_CARD_TOOL.function.description)).toBe(strip(EMIT_CARD_TOOL.function.description));
    expect(ROUTER_EMIT_CARD_TOOL.function.description).not.toMatch(/hook|idea|a script|• script —/);
    // Everything else in the schema is the same object shape.
    const { recipe: _r, ...rest } = ROUTER_EMIT_CARD_TOOL.function.parameters.properties.cards.items.properties;
    const { recipe: _m, ...mainRest } = EMIT_CARD_TOOL.function.parameters.properties.cards.items.properties;
    expect(rest).toEqual(mainRest);
  });
});

describe("handleEmitCard: the failure class (Task 17)", () => {
  it("names each failure it can see", async () => {
    expect((await handleEmitCard({ cards: '[{"recipe": "brief" "x"}]' }, { materialize: noReceipts })).kind).toBe("string-unparseable");
    expect((await handleEmitCard({ cards: [] }, { materialize: noReceipts })).kind).toBe("missing-cards");
    expect((await handleEmitCard({}, { materialize: noReceipts })).kind).toBe("missing-cards");
    expect((await handleEmitCard({ cards: [{ recipe: "brief" }] }, { materialize: noReceipts })).kind).toBe("invalid");
    expect((await handleEmitCard({ cards: [{ recipe: "nope" }] }, { materialize: noReceipts })).kind).toBe("invalid");
  });

  it("a rendered card has no kind", async () => {
    const r = await handleEmitCard(
      { cards: [{ recipe: "brief", deliverable: { kind: "claim", text: "x" }, body: [{ kind: "bullets", items: ["y"] }] }] },
      { materialize: noReceipts },
    );
    expect(r.blocks).toHaveLength(1);
    expect(r.kind).toBeUndefined();
  });
});
