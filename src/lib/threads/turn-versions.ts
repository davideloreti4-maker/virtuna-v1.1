/**
 * turn-versions.ts — a chat's turns and their versions (spec 2026-12-07-chat-regenerate-edit §4).
 *
 * A Try again or an Edit stores a new question row whose markdown names the question it replaces
 * (`replaces`), then its answer rows; a flip of the arrows stores a `turn-choice` row naming the chosen
 * question. Nothing is deleted. This module is the one reader of both: it groups linked turns into
 * versions, picks each group's current one, and gives back the thread's CURRENT PATH (what the model
 * replays and the screen draws).
 *
 * Pure, no server imports: the chat route passes `HydratedMessage`s, the open-thread route and the
 * client pass their own rows. Rows are in stored order (`created_at`). Groups are joined by ids, never
 * by place, so a row that lands late (a left turn's) is no worse than before.
 *
 * A row with no question of its own (an answer, a refine, a field's Read, a react card) belongs to the
 * turn it follows, and within that turn to the version that was CURRENT when it was stored: the newest
 * version's question or a later choice naming a version of that turn, whichever came last so far. So a row
 * stored after a flip back to version 1 lands in version 1, the version on screen (spec §4.3 step 1, final
 * review 2026-12-08).
 */

const CHOICE = "turn-choice";

/** The fields this module reads off a stored row. */
export interface VersionRow {
  id?: string;
  role?: string;
  blocks?: ReadonlyArray<{ type?: string; props?: unknown }>;
}

/** One version of a turn: its question's row id and every row of it, question first. */
export interface TurnVersion<R extends VersionRow> {
  userRowId: string;
  rows: R[];
}

/** A turn with every version it has had, oldest first; `current` indexes `members`. */
export interface VersionGroup<R extends VersionRow> {
  members: TurnVersion<R>[];
  current: number;
}

export interface ResolvedThread<R extends VersionRow> {
  /** The current path: each group's current version at its first version's place; no choice rows. */
  rows: R[];
  /** Every question's turn, in thread order (a turn never replaced is a group of one). */
  groups: VersionGroup<R>[];
  /** The group of the thread's newest question, or null when there is none. */
  last: VersionGroup<R> | null;
}

/** The text of a row's first markdown block, or "". */
function textOf(row: VersionRow | undefined): string {
  const b = row?.blocks?.find((x) => x?.type === "markdown");
  const t = (b?.props as { text?: unknown } | undefined)?.text;
  return typeof t === "string" ? t : "";
}

/** The question a user row replaces, or null. */
function replacesOf(row: VersionRow): string | null {
  if (row.role !== "user") return null;
  const b = row.blocks?.find((x) => x?.type === "markdown");
  const r = (b?.props as { replaces?: unknown } | undefined)?.replaces;
  return typeof r === "string" && r ? r : null;
}

/** The question a `turn-choice` block chose, or null (for any other block too). */
function chosenOf(block: { type?: string; props?: unknown } | undefined): string | null {
  if (block?.type !== CHOICE) return null;
  const c = (block.props as { chosen?: unknown } | undefined)?.chosen;
  return typeof c === "string" ? c : null;
}

/** A row made only of choices is never part of a turn. */
function isChoiceRow(row: VersionRow): boolean {
  const blocks = row.blocks ?? [];
  return row.role !== "user" && blocks.length > 0 && blocks.every((b) => b?.type === CHOICE);
}

/** A run of rows outside every turn: those before the first question, or a question with no id and its answers. */
interface Loose<R> {
  rows: R[];
}

export function resolveVersions<R extends VersionRow>(input: readonly R[]): ResolvedThread<R> {
  const groups: VersionGroup<R>[] = [];
  const groupOfRow = new Map<string, VersionGroup<R>>();
  // Each turn's or loose run's place in the thread, at its first row.
  const places: Array<VersionGroup<R> | Loose<R>> = [];
  let open: VersionGroup<R> | Loose<R> | null = null;
  let last: VersionGroup<R> | null = null;

  // One walk in stored order. A question joins the turn it replaces (or starts one) and is current there
  // when stored; a choice naming a stored version of a turn makes that version current; any other row joins
  // whichever version of the turn it follows is current at that point. Choices are taken out.
  for (const raw of input) {
    let row = raw;
    if (row.role !== "user" && row.blocks?.some((b) => b?.type === CHOICE)) {
      for (const b of row.blocks) {
        const chosen = chosenOf(b);
        const group = chosen === null ? undefined : groupOfRow.get(chosen);
        if (group) group.current = group.members.findIndex((m) => m.userRowId === chosen);
      }
      const rest = row.blocks.filter((b) => b?.type !== CHOICE);
      if (rest.length === 0) continue;
      row = { ...row, blocks: rest };
    }
    if (row.role === "user") {
      const id = typeof row.id === "string" && row.id ? row.id : null;
      if (id === null) {
        open = { rows: [row] };
        places.push(open);
        continue;
      }
      // A question that replaces an earlier question joins that question's group.
      const target = replacesOf(row);
      const joined = target ? groupOfRow.get(target) : undefined;
      const group: VersionGroup<R> = joined ?? { members: [], current: 0 };
      if (!joined) {
        groups.push(group);
        places.push(group);
      }
      group.members.push({ userRowId: id, rows: [row] });
      group.current = group.members.length - 1;
      groupOfRow.set(id, group);
      open = last = group;
    } else if (open === null) {
      open = { rows: [row] };
      places.push(open);
    } else if ("members" in open) {
      open.members[open.current]!.rows.push(row);
    } else {
      open.rows.push(row);
    }
  }

  // The current path: each turn's current version at its first version's place.
  const rows: R[] = [];
  for (const p of places) rows.push(...("members" in p ? p.members[p.current]!.rows : p.rows));
  return { rows, groups, last };
}

/** `rows` without any row of `group` (a replacement's prior turns leave out the turn it replaces). */
export function withoutGroup<R extends VersionRow>(rows: readonly R[], group: VersionGroup<R>): R[] {
  const own = new Set<VersionRow>(group.members.flatMap((m) => m.rows));
  return rows.filter((r) => !own.has(r));
}

/** A turn's versions as they ride on its current question row over the wire (spec §6.1). */
export interface InlineVersions<R> {
  current: number;
  members: R[][];
}

/** The current path, the current question of each turn with more than one version carrying them all. */
export function withInlineVersions<R extends VersionRow>(input: readonly R[]): Array<R & { versions?: InlineVersions<R> }> {
  const { rows, groups } = resolveVersions(input);
  const atQuestion = new Map<R, VersionGroup<R>>();
  for (const g of groups) if (g.members.length > 1) atQuestion.set(g.members[g.current]!.rows[0]!, g);
  return rows.map((row) => {
    const g = atQuestion.get(row);
    return g ? { ...row, versions: { current: g.current, members: g.members.map((m) => m.rows) } } : row;
  });
}

export type ReplacePlan =
  | { kind: "refuse" }
  | { kind: "answer-in-place"; userRowId: string }
  | { kind: "reuse"; userRowId: string }
  | { kind: "new" };

/**
 * What a replacement of `replaces` with `ask` writes (spec §5.1 steps 1 and 4): refused unless `replaces`
 * is a version of the newest question; a version with no answer that is the thread's last row, asked in
 * its own words, is answered in place; a last question row with the same words and the same `replaces`
 * (a retried replacement whose run failed: Retry mints a new turn id) is reused; else a new version.
 * Choice rows after that question are passed over only when every one names it, because a choice naming
 * another version, stored after the question, would date later than it and keep the new answer hidden.
 */
export function planReplacement<R extends VersionRow>(input: readonly R[], replaces: string, ask: string): ReplacePlan {
  const { last } = resolveVersions(input);
  const target = last?.members.find((m) => m.userRowId === replaces);
  if (!target) return { kind: "refuse" };
  // The thread's last row past its trailing choice-only rows, and every question those rows chose.
  let lastRow: R | undefined;
  const trailing: string[] = [];
  for (let i = input.length - 1; i >= 0; i--) {
    const row = input[i]!;
    if (!isChoiceRow(row)) {
      lastRow = row;
      break;
    }
    for (const b of row.blocks ?? []) {
      const chosen = chosenOf(b);
      if (chosen !== null) trailing.push(chosen);
    }
  }
  const onlyChoose = (id: string) => trailing.every((c) => c === id);
  const want = ask.trim();
  if (
    target.rows.length === 1 &&
    lastRow?.id === target.userRowId &&
    textOf(lastRow).trim() === want &&
    onlyChoose(target.userRowId)
  ) {
    return { kind: "answer-in-place", userRowId: target.userRowId };
  }
  if (
    lastRow?.role === "user" &&
    lastRow.id &&
    textOf(lastRow).trim() === want &&
    replacesOf(lastRow) === replaces &&
    onlyChoose(lastRow.id)
  ) {
    return { kind: "reuse", userRowId: lastRow.id };
  }
  return { kind: "new" };
}
