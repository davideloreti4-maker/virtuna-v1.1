/**
 * The remix page's server read (`GET /api/remix/page/[id]`): one user's blueprint row (signed, via
 * `readBlueprintAnswer`) and the run's `remix-card` block for the version asked, folded by `buildRemixPageModel`.
 *
 * Ownership holds twice: the row is read by the service client WITH a `user_id` predicate, and the card by the
 * USER's client, so the `messages_select_own` policy confines it to the caller's own threads.
 *
 * Which card: each version of a run has its own block (same `blueprintId`, `blueprintVariant` 0..n-1), all in one
 * message, each with its own `whoItsFor` and, from Part 2, its own `madeFor` / `verdict`. For version n it is the
 * block whose `blueprintVariant ?? 0` is n, else (old one-card runs) the first block of this blueprint. With no
 * version asked, the first block's own version.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createLogger } from "@/lib/logger";
import { RemixCardBlockSchema, type RemixCardBlock } from "@/lib/tools/blocks";
import type { Database } from "@/types/database.types";
import { readBlueprintAnswer } from "./blueprint-answer";
import { buildRemixPageModel, type RemixPageModel } from "./page-model";

const log = createLogger({ module: "remix.read-remix-page" });

const field = (obj: unknown, key: string): unknown =>
  obj !== null && typeof obj === "object" ? (obj as Record<string, unknown>)[key] : undefined;

/**
 * The newest of the user's messages holding a `remix-card` for this blueprint, as its `body.blocks`.
 *
 * `body->blocks @> [...]` matches only the object body form (`{ kcGenVersion, blocks }`); every writer of a card
 * with a `blueprintId` stamps `kcGenVersion` (the remix run route and the chat route), so a card's message is
 * always in that form. The filter goes as a JSON STRING: postgrest-js would turn a JS array into a Postgres array
 * literal, which never matches jsonb.
 */
async function findCardBlocks(
  client: SupabaseClient<Database>,
  blueprintId: string,
  threadId: string | null,
): Promise<unknown[]> {
  let q = client.from("messages").select("body");
  // The row's own thread when it has one; older rows have none, and RLS alone scopes the read.
  if (threadId) q = q.eq("thread_id", threadId);
  const { data, error } = await q
    .contains("body->blocks", JSON.stringify([{ type: "remix-card", props: { blueprintId } }]))
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(`messages read failed: ${error.message}`);
  const blocks = field(data?.[0]?.body, "blocks");
  return Array.isArray(blocks) ? blocks : [];
}

/** The card for `version` among a message's blocks, and the version it is shown at; null when there is none. */
function pickCard(
  blocks: unknown[],
  blueprintId: string,
  version: number | null,
): { block: unknown; version: number } | null {
  const ours = blocks.filter(
    (b) => field(b, "type") === "remix-card" && field(field(b, "props"), "blueprintId") === blueprintId,
  );
  const variantOf = (b: unknown): unknown => field(field(b, "props"), "blueprintVariant") ?? 0;
  const first = ours[0];
  if (first === undefined) return null;
  if (version === null) {
    const own = variantOf(first);
    return { block: first, version: typeof own === "number" ? own : 0 };
  }
  return { block: ours.find((b) => variantOf(b) === version) ?? first, version };
}

/**
 * The model, or null when the user has no such blueprint or its run has no valid card (both a 404).
 * Throws on a read fault (a 500): `readBlueprintAnswer`'s contract, and a failed messages read.
 */
export async function readRemixPage(input: {
  /** The SERVICE client: the blueprint row, scoped by `user_id`. */
  service: SupabaseClient;
  /** The USER's session client: the messages read, scoped by RLS. */
  client: SupabaseClient<Database>;
  userId: string;
  blueprintId: string;
  /** The version asked (`?v`); null for the card's own. */
  version: number | null;
}): Promise<RemixPageModel | null> {
  const { service, client, userId, blueprintId } = input;

  const read = await readBlueprintAnswer(service, userId, blueprintId);
  if (!read) return null;

  const picked = pickCard(await findCardBlocks(client, blueprintId, read.threadId), blueprintId, input.version);
  if (!picked) return null;

  // Validated, then passed on RAW: a zod object parse drops unknown keys at every depth, so the parsed props
  // would lose `madeFor`, `verdict` and the nested `proof.likes` once Part 2 writes them (`.loose()` on the props
  // object would still strip `proof.likes`). The model reads those fields defensively.
  const valid = RemixCardBlockSchema.safeParse(picked.block);
  if (!valid.success) {
    log.warn("remix card failed the block schema — no page", {
      blueprintId,
      issues: valid.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`),
    });
    return null;
  }
  const card = field(picked.block, "props") as RemixCardBlock["props"];

  return buildRemixPageModel({ blueprintId, card, answer: read.answer, version: picked.version });
}
