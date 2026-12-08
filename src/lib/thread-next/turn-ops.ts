/**
 * turn-ops.ts — Try again, Edit and the version arrows, as data (spec 2026-12-07-chat-regenerate-edit §6.2,
 * §6.5). Pure: the turn renderer and the composer both read it, and the chat route its pins.
 */
import type { RehydrateTurn } from "@/components/app/home/rehydrate-thread";
import { isLinkTurn, isVideoFileName } from "@/lib/thread-next/turn-text";

/** The blocks the chat route writes: a turn made only of these can be tried again or edited. */
export const CHAT_TURN_TYPES: ReadonlySet<string> = new Set([
  "markdown",
  "composed-card",
  "web-sources",
  "corpus-references",
  "hook-card",
  "idea-card",
  "script-card",
  "multi-audience-read",
  "input-request",
  "run-header",
  "turn-status",
]);

/**
 * Does this turn (the version shown) take Try again and Edit? Its question is stored and typed (not a video's
 * file name, not a link), and every block is one the chat route writes: any other door keeps its own Retry.
 */
export function isReplaceable(turn: { userTurn?: string | null; userMessageId?: string | null; blocks: readonly unknown[] }): boolean {
  const ask = turn.userTurn?.trim() ?? "";
  if (!ask || !turn.userMessageId) return false;
  if (isVideoFileName(ask) || isLinkTurn(ask)) return false;
  return turn.blocks.every((b) => {
    const t = (b as { type?: unknown } | null)?.type;
    return typeof t === "string" && CHAT_TURN_TYPES.has(t);
  });
}

/**
 * The skills a Try again may pin (§5.1 step 5): the generators a chip pins. One list for the client (the skill
 * a Try again names) and the chat route (the skill it takes back from a chip's stored question).
 */
export const TRY_AGAIN_PINS: ReadonlySet<string> = new Set(["hooks", "ideas", "script"]);

/** The skill a Try again pins: the turn's last run header's, when it is one the chat pins. */
export function tryAgainSkillOf(blocks: readonly unknown[]): string | undefined {
  let skill: string | undefined;
  for (const raw of blocks) {
    const b = raw as { type?: unknown; props?: { skill?: unknown } } | null;
    if (b?.type === "run-header" && typeof b.props?.skill === "string") skill = b.props.skill;
  }
  return skill && TRY_AGAIN_PINS.has(skill) ? skill : undefined;
}

/**
 * The turns with the last one showing the version whose question is `userMessageId` (a flip, §6.5): that
 * version as the turn, with every version kept. Not a version of the last turn, or already shown: unchanged.
 */
export function chooseVersion(turns: readonly RehydrateTurn[], userMessageId: string): RehydrateTurn[] {
  const last = turns[turns.length - 1];
  const versions = last?.versions;
  const at = versions ? versions.findIndex((v) => v.userMessageId === userMessageId) : -1;
  if (!last || !versions || at < 0 || at === last.versionIndex) return turns as RehydrateTurn[];
  return [...turns.slice(0, -1), { ...versions[at]!, versions, versionIndex: at }];
}

/** The version of the last turn on screen, whenever that turn has versions: what a send carries as `chosen`. */
export function shownChoiceOf(turns: readonly RehydrateTurn[]): string | null {
  const last = turns[turns.length - 1];
  if (!last?.versions || last.versionIndex === undefined) return null;
  return last.versions[last.versionIndex]?.userMessageId ?? null;
}

/**
 * The newest version of the last turn, whichever is shown, whenever that turn has versions: what a flip names as
 * the newest the screen held (the route refuses the flip once a newer one is stored).
 */
export function newestVersionOf(turns: readonly RehydrateTurn[]): string | null {
  const versions = turns[turns.length - 1]?.versions;
  return versions?.[versions.length - 1]?.userMessageId ?? null;
}
