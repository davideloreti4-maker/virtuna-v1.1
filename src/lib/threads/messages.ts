/**
 * messages.ts — message persistence helpers
 *
 * Provides:
 *   insertMessage(threadId, role, blocks) — validate each block via validateBlock
 *     BEFORE writing; insert one row with body = blocks (D-13 / D-14)
 *   loadMessages(threadId) — select ordered by created_at; run EACH block of
 *     EACH message through validateBlock on rehydration (D-14 / Pitfall #4);
 *     blocks failing validation are mapped to an UnsupportedBlock marker so
 *     the renderer can show a placeholder — the message is NEVER dropped.
 *
 * Design notes:
 * - Writes use createServiceClient (service role bypasses RLS; thread ownership
 *   must be verified by the caller before invoking insertMessage).
 * - Reads use the RLS-scoped session client — DB enforces ownership.
 * - validateBlock is called TWICE per block: on write boundary (insertMessage)
 *   and on rehydration (loadMessages). This is the structural enforcement of
 *   D-14 / "no model-generated UI": blocks outside the registry cannot persist.
 * - user_id is NEVER read from a request body in these helpers.
 *
 * Row types derive from the regenerated database.types.ts (Task 3).
 * messages.body is `Json` in the generated type (jsonb column); role is `string`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { createClient } from "@/lib/supabase/server";
import { validateBlock } from "@/lib/tools/block-registry";
import type { BlockType } from "@/lib/tools/block-registry";
import { parseRunSteps, parseStoredRun, type RunStep, type StoredRun } from "@/lib/tools/run-steps";
import type { Database, Json } from "@/types/database.types";

// ─── Types ────────────────────────────────────────────────────────────────────

/** A valid block already resolved against its schema. */
export interface ValidBlock {
  type: BlockType;
  props: unknown;
}

/** Sentinel for a block that failed validateBlock on rehydration. */
export interface UnsupportedBlock {
  type: "__unsupported__";
  props: { raw: unknown };
}

/** A single hydrated block — either valid or an unsupported placeholder. */
export type HydratedBlock = ValidBlock | UnsupportedBlock;

/** What a message may carry beside its blocks (spec 2026-12-07 §3.2, §3.3b), in the object body form. */
export interface MessageExtras {
  /** An answer's steps: the folded line a reloaded thread draws. Empty: nothing is stored. */
  steps?: readonly RunStep[];
  /** A question's run: its skill, its start, its steps so far. */
  run?: StoredRun;
}

/** Raw message row — derived from the regenerated database.types.ts. */
export type MessageRow = Database["public"]["Tables"]["messages"]["Row"];

/** A message with its blocks already re-validated on rehydration. */
export interface HydratedMessage {
  id: string;
  thread_id: string;
  role: "user" | "assistant" | "tool";
  blocks: HydratedBlock[];
  created_at: string;
  /** A question's run, as stored while it ran. Absent on every other message. */
  run?: StoredRun;
  /** An answer's steps. Absent on a message stored without them. */
  steps?: RunStep[];
}

// ─── insertMessage ────────────────────────────────────────────────────────────
/**
 * Validate each block against the BLOCK_REGISTRY schema, then insert one
 * message row with body = blocks array.
 *
 * Throws if any block fails validation — the caller must only pass
 * registry-valid blocks (the runners validate via per-block safeParse at the
 * build boundary; insertMessage is the belt-and-suspenders check).
 *
 * Uses createServiceClient: the caller is responsible for verifying thread
 * ownership before invoking this (e.g. the open thread from createOpenThreadLazy,
 * whose user_id comes from the authenticated session — never the request body).
 */
export async function insertMessage(
  threadId: string,
  role: "user" | "assistant" | "tool",
  blocks: unknown[],
  kcGenVersion?: string,
  extras?: MessageExtras,
): Promise<MessageRow> {
  // Validate all blocks at the write boundary (D-14).
  for (const raw of blocks) {
    const result = validateBlock(raw);
    if (!result.ok) {
      throw new Error(
        `insertMessage: block failed validation at write boundary: ${JSON.stringify(raw)}`,
      );
    }
  }

  const supabase = createServiceClient();

  // Body is canonically the blocks array. With a KC provenance stamp (T-03-12) or extras (an answer's
  // steps, a question's run) it is the object form instead; loadMessages unwraps both. The blocks are
  // the validated payload either way; the rest is message-level metadata, never validated as a block.
  const body = bodyOf(blocks, kcGenVersion, extras);

  const { data, error } = await supabase
    .from("messages")
    .insert({
      thread_id: threadId,
      role,
      body,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `insertMessage: failed for thread_id=${threadId}: ${error?.message ?? "no data"}`,
    );
  }

  // Bump the parent thread's updated_at so the sidebar sorts by LAST MESSAGE.
  // Opening a thread no longer touches updated_at (active-thread-cookie.ts), so a
  // sent message is now the only thing that promotes a thread up the history list.
  // Best-effort: a failed bump only affects ordering, never the message write.
  await supabase
    .from("threads")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", threadId);

  return data;
}

// ─── insertMessageOnce / findMessage ─────────────────────────────────────────
/**
 * Insert a message under a CALLER-CHOSEN id, at most once. The id is the idempotency key: a second
 * writer with the same id hits the primary key and gets `inserted: false` (Postgres 23505), so two
 * writers racing (a server finishing a run and a client sealing it) cannot both add the row. No
 * schema change: `messages.id` is a uuid the insert may name. Same write boundary as insertMessage.
 * `touchThread: false` stores the row without moving the chat up the history list.
 */
export async function insertMessageOnce(
  id: string,
  threadId: string,
  role: "user" | "assistant" | "tool",
  blocks: unknown[],
  kcGenVersion?: string,
  extras?: MessageExtras,
  opts: { touchThread?: boolean } = {},
): Promise<{ inserted: boolean; row: MessageRow | null }> {
  for (const raw of blocks) {
    const result = validateBlock(raw);
    if (!result.ok) {
      throw new Error(`insertMessageOnce: block failed validation at write boundary: ${JSON.stringify(raw)}`);
    }
  }
  const supabase = createServiceClient();
  const body = bodyOf(blocks, kcGenVersion, extras);
  const { data, error } = await supabase.from("messages").insert({ id, thread_id: threadId, role, body }).select("*").single();
  if (error?.code === "23505") return { inserted: false, row: null };
  if (error || !data) {
    throw new Error(`insertMessageOnce: failed for thread_id=${threadId}: ${error?.message ?? "no data"}`);
  }
  // A row that is not a new message (a turn's version choice, chat regenerate and edit §5.3) leaves the
  // chat where it is in the history list.
  if (opts.touchThread !== false) {
    await supabase.from("threads").update({ updated_at: new Date().toISOString() }).eq("id", threadId);
  }
  return { inserted: true, row: data };
}

/**
 * Delete one message by id (service client). For a route that stored a message and then failed to
 * store the answer that belongs under it: the message is taken back out rather than left with no
 * answer. The caller owns the id (it just inserted it).
 */
export async function deleteMessage(id: string): Promise<void> {
  const supabase = createServiceClient();
  const { error } = await supabase.from("messages").delete().eq("id", id);
  if (error) throw new Error(`deleteMessage: failed for id=${id}: ${error.message}`);
}

/**
 * The text of a chat's latest user turn (service client), or null: a simulation's is the dropped
 * file's name, the pasted link, or typed text. Reads either stored body shape.
 */
export async function lastUserTurnText(threadId: string): Promise<string | null> {
  const supabase = createServiceClient();
  const { data } = await supabase
    .from("messages")
    .select("body")
    .eq("thread_id", threadId)
    .eq("role", "user")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const body = (data as { body?: unknown } | null)?.body;
  const blocks = Array.isArray(body) ? body : ((body as { blocks?: unknown[] } | null)?.blocks ?? []);
  for (const b of blocks as Array<{ props?: { text?: unknown } }>) {
    if (typeof b?.props?.text === "string" && b.props.text.trim()) return b.props.text.trim();
  }
  return null;
}

/** One message by id (service client), or null. */
export async function findMessage(id: string): Promise<MessageRow | null> {
  const supabase = createServiceClient();
  const { data } = await supabase.from("messages").select("*").eq("id", id).maybeSingle();
  return (data as MessageRow | null) ?? null;
}

// ─── insertUserTurnUnlessRepeat ───────────────────────────────────────────────
/**
 * Store the creator's turn (one user block) before a run, unless the thread's LAST message is
 * already that same turn. Every tool route stores the ask before its run starts; a run that fails
 * after that and is retried (Retry replays the request exactly), or the same words sent again after
 * a Stop, used to store the ask twice, and the thread showed the message twice, one under the
 * other. A last message that is this same user turn has, by being last, no answer after it, so it
 * already stands for this ask. The same words after an answer are a new turn and are stored.
 *
 * "Last" is the ordering `loadMessages` draws by (created_at). Two turns match when they are the
 * same block type with the same text, and for a persona turn the same archetype.
 *
 * Validates the block before any read and stores it through `insertMessage` (same stamp, same
 * error on a failed write); a failed read throws too, rather than guessing.
 */
export async function insertUserTurnUnlessRepeat(
  threadId: string,
  block: unknown,
  kcGenVersion?: string,
): Promise<MessageRow> {
  if (!validateBlock(block).ok) {
    throw new Error(
      `insertMessage: block failed validation at write boundary: ${JSON.stringify(block)}`,
    );
  }

  const supabase = createServiceClient();
  const { data: last, error } = await supabase
    .from("messages")
    .select("*")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(
      `insertUserTurnUnlessRepeat: reading the last message failed for thread_id=${threadId}: ${error.message}`,
    );
  }

  if (last && last.role === "user") {
    const blocks = unwrapBody(last.body);
    if (blocks.length === 1 && sameUserTurn(blocks[0], block)) return last;
  }

  return insertMessage(threadId, "user", [block], kcGenVersion);
}

/** Same block type, same text and, for a persona turn, the same archetype. */
function sameUserTurn(a: unknown, b: unknown): boolean {
  const x = a as { type?: unknown; props?: { text?: unknown; archetype?: unknown } } | null;
  const y = b as { type?: unknown; props?: { text?: unknown; archetype?: unknown } } | null;
  if (!x || !y || x.type !== y.type) return false;
  if (typeof x.props?.text !== "string" || x.props.text !== y.props?.text) return false;
  return x.type !== "persona-chat-turn" || x.props.archetype === y.props?.archetype;
}

// ─── unwrapBody ────────────────────────────────────────────────────────────────
/**
 * Normalise a persisted message body to its blocks array. Supports both the bare
 * `Block[]` shape and the `{ kcGenVersion, blocks: Block[] }` provenance wrapper
 * (T-03-12). Anything else → [] (no data loss path: caller maps to placeholders).
 */
function unwrapBody(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object" && Array.isArray((body as { blocks?: unknown }).blocks)) {
    return (body as { blocks: unknown[] }).blocks;
  }
  return [];
}

/** The stored body: the bare blocks array, or the object form `{ kcGenVersion?, blocks, steps?, run? }`. */
function bodyOf(blocks: unknown[], kcGenVersion?: string, extras?: MessageExtras): Json {
  const steps = extras?.steps && extras.steps.length > 0 ? extras.steps : undefined;
  const run = extras?.run;
  if (!kcGenVersion && !steps && !run) return blocks as Json[];
  return {
    ...(kcGenVersion ? { kcGenVersion } : {}),
    blocks,
    ...(steps ? { steps } : {}),
    ...(run ? { run } : {}),
  } as unknown as Json;
}

/** A stored body's run and steps, by the wire's rules: only what is there, malformed parts dropped. */
function extrasOf(body: unknown): { run?: StoredRun; steps?: RunStep[] } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  const b = body as { run?: unknown; steps?: unknown };
  const run = parseStoredRun(b.run);
  const steps = parseRunSteps(b.steps);
  return { ...(run ? { run } : {}), ...(steps.length > 0 ? { steps } : {}) };
}

// ─── loadMessages ────────────────────────────────────────────────────────────
/**
 * Load all messages for a thread, ordered by created_at (oldest first).
 * Re-validates each block via validateBlock on rehydration (D-14 / Pitfall #4).
 *
 * Blocks that fail validation are mapped to an UnsupportedBlock sentinel
 * ({ type: "__unsupported__", props: { raw } }) so the renderer can show a
 * placeholder. The message is NEVER dropped — partial rehydration is correct
 * behaviour.
 *
 * Uses the RLS-scoped session client — the DB enforces ownership via the
 * messages_select_own policy (EXISTS subquery on threads).
 */
export async function loadMessages(threadId: string, client?: SupabaseClient<Database>): Promise<HydratedMessage[]> {
  // The session client (RLS) unless the caller passes one: the rolling summary's background fold passes the
  // service client, for a thread the chat route already proved is the creator's.
  const supabase = client ?? (await createClient());

  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`loadMessages: failed for thread_id=${threadId}: ${error.message}`);
  }

  const rows = data ?? [];

  return rows.map((row) => ({
    id: row.id,
    thread_id: row.thread_id,
    // role is `string` in the generated type; narrow to the known union.
    role: row.role as "user" | "assistant" | "tool",
    created_at: row.created_at,
    // Body is either the raw blocks array or a { kcGenVersion, blocks } provenance
    // wrapper (T-03-12). Unwrap both shapes back to the blocks array for rehydration.
    blocks: unwrapBody(row.body).map((raw): HydratedBlock => {
      // Re-validate each block on rehydration (D-14 + Pitfall #4).
      const result = validateBlock(raw);
      if (result.ok) {
        return result.block as ValidBlock;
      }
      // Failed validation → unsupported placeholder (no data loss, no crash).
      return { type: "__unsupported__", props: { raw } };
    }),
    ...extrasOf(row.body),
  }));
}
