/**
 * chat-steps.ts — what the chat is doing while it works (spec 2026-12-07-chat-step-progress §4.1, §4.2):
 * the `step` frame, which tool calls are steps, the words each says, and a per-turn tracker that ends every
 * step it started exactly once.
 *
 * Both halves of the wire load this file: pure, no server imports, no React.
 */

import { hostOf } from "@/lib/tools/web-sources";

export type StepKind = "library" | "web" | "page" | "card" | "video" | "find" | "creator";

/** One `step` frame. Live only: never saved, never replayed (ruling 1). */
export interface StepFrame {
  /** One tool call in one turn: "<round>:<the call's index in that round's stream>". */
  id: string;
  kind: StepKind;
  /**
   * The model's own argument: a library query, a web question, a page's site. An input claim, so true
   * even when the step finds nothing. Absent until the arguments are complete, and always for a card.
   */
  detail?: string;
  status: "active" | "done";
  /**
   * On a `done` frame only: the lookup ran and failed (a web search that timed out, a page that would not
   * load; live sample D6). Additive, never a status of its own: a reader that does not know it still ends
   * the step on `done` (#673's live line), and the run's steps cross it (derive.ts).
   */
  failed?: true;
}

/** What a turn shows: the latest step still running, without its wire fields. */
export type ActiveStep = Pick<StepFrame, "kind" | "detail">;

/**
 * The tool calls that are steps. Skills speak through `dispatch` and their stages; the other free tools are quick.
 * The live tools (Part 2 §5: read_video, find_videos, read_creator) take 30 to 90 seconds, so each is a step.
 */
const STEP_TOOLS: ReadonlyMap<string, StepKind> = new Map<string, StepKind>([
  ["search_corpus", "library"],
  ["web_search", "web"],
  ["read_page", "page"],
  ["emit_card", "card"],
  ["read_video", "video"],
  ["find_videos", "find"],
  ["read_creator", "creator"],
]);

const KINDS: ReadonlySet<string> = new Set<StepKind>(["library", "web", "page", "card", "video", "find", "creator"]);

export function stepKindOf(toolName: string): StepKind | null {
  return STEP_TOOLS.get(toolName) ?? null;
}

/** A detail's ceiling, in characters (spec §4.1). The line itself truncates at one line. */
export const MAX_STEP_DETAIL = 120;

const oneLine = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/**
 * What a step says once its arguments are complete: the model's own words, on one line, capped. A video read says
 * its link's site, a live search its words, a creator read the @handle (an `@` the model added is not doubled).
 */
export function stepDetail(kind: StepKind, args: Record<string, unknown>): string | undefined {
  let detail = "";
  if (kind === "library" || kind === "find") detail = oneLine(args.query);
  else if (kind === "web") detail = oneLine(args.question);
  else if (kind === "page" || kind === "video") detail = hostOf(oneLine(args.url)) ?? "";
  else if (kind === "creator") {
    const handle = oneLine(args.handle).replace(/^@+/, "").trim();
    detail = handle ? `@${handle}` : "";
  }
  if (!detail) return undefined;
  return detail.length > MAX_STEP_DETAIL ? detail.slice(0, MAX_STEP_DETAIL).trimEnd() : detail;
}

/** A `step` frame off the wire, or null for anything malformed: a throw in the reader would end the turn. */
export function parseStepFrame(data: unknown): StepFrame | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (typeof d.id !== "string" || !d.id) return null;
  if (typeof d.kind !== "string" || !KINDS.has(d.kind)) return null;
  if (d.status !== "active" && d.status !== "done") return null;
  const detail = oneLine(d.detail).slice(0, MAX_STEP_DETAIL);
  const failed = d.status === "done" && d.failed === true;
  return { id: d.id, kind: d.kind as StepKind, ...(detail ? { detail } : {}), status: d.status, ...(failed ? { failed: true as const } : {}) };
}

export interface StepTracker {
  /** Its tool's name streamed in. Once per id. */
  start(id: string, kind: StepKind): void;
  /** Its arguments are complete: say what it is doing. Nothing for a step not open, or no words. */
  detail(id: string, detail: string | undefined): void;
  /** It ended. Once per started id. */
  done(id: string): void;
  /** It ran and failed (its result was not ok): ended like `done`, its frame marked `failed`. Once per started id. */
  fail(id: string): void;
  /** Ends every step still open: calls that never ran (refused, malformed, a stopped round). */
  closeAll(): void;
}

export function createStepTracker(emit: (frame: StepFrame) => void): StepTracker {
  const open = new Map<string, StepKind>();
  const started = new Set<string>();
  const end = (id: string, failed: boolean) => {
    const kind = open.get(id);
    if (!kind) return;
    open.delete(id);
    emit({ id, kind, status: "done", ...(failed ? { failed: true as const } : {}) });
  };
  const done = (id: string) => end(id, false);
  return {
    start(id, kind) {
      if (started.has(id)) return;
      started.add(id);
      open.set(id, kind);
      emit({ id, kind, status: "active" });
    },
    detail(id, detail) {
      const kind = open.get(id);
      if (!kind || !detail) return;
      emit({ id, kind, detail, status: "active" });
    },
    done,
    fail: (id) => end(id, true),
    closeAll() {
      for (const id of [...open.keys()]) done(id);
    },
  };
}
