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

interface Segment<R> {
  userRowId: string | null;
  rows: R[];
  at: number;
}

export function resolveVersions<R extends VersionRow>(input: readonly R[]): ResolvedThread<R> {
  // 1. Segments: a question and the rows after it up to the next question. Choices are taken out.
  const segments: Segment<R>[] = [];
  const choices: Array<{ chosen: string; at: number }> = [];
  input.forEach((raw, at) => {
    let row = raw;
    if (row.role !== "user" && row.blocks?.some((b) => b?.type === CHOICE)) {
      for (const b of row.blocks) {
        const chosen = chosenOf(b);
        if (chosen !== null) choices.push({ chosen, at });
      }
      const rest = row.blocks.filter((b) => b?.type !== CHOICE);
      if (rest.length === 0) return;
      row = { ...row, blocks: rest };
    }
    if (row.role === "user") {
      segments.push({ userRowId: typeof row.id === "string" && row.id ? row.id : null, rows: [row], at });
    } else if (segments.length === 0) {
      segments.push({ userRowId: null, rows: [row], at });
    } else {
      segments[segments.length - 1]!.rows.push(row);
    }
  });

  // 2. Groups: a question that replaces an earlier question joins that question's group.
  const groups: VersionGroup<R>[] = [];
  const groupOfRow = new Map<string, VersionGroup<R>>();
  const groupOfSegment = new Map<Segment<R>, VersionGroup<R>>();
  const firstSegment = new Map<VersionGroup<R>, Segment<R>>();
  const atOf = new Map<string, number>();
  for (const seg of segments) {
    if (seg.userRowId === null) continue;
    const target = replacesOf(seg.rows[0]!);
    const joined = target ? groupOfRow.get(target) : undefined;
    const group = joined ?? { members: [], current: 0 };
    if (!joined) {
      groups.push(group);
      firstSegment.set(group, seg);
    }
    group.members.push({ userRowId: seg.userRowId, rows: seg.rows });
    groupOfRow.set(seg.userRowId, group);
    groupOfSegment.set(seg, group);
    atOf.set(seg.userRowId, seg.at);
  }

  // 3. Current: whichever came last, the newest version's question or a choice naming a member.
  for (const group of groups) {
    let current = group.members.length - 1;
    let currentAt = atOf.get(group.members[current]!.userRowId)!;
    for (const c of choices) {
      if (c.at <= currentAt || groupOfRow.get(c.chosen) !== group) continue;
      current = group.members.findIndex((m) => m.userRowId === c.chosen);
      currentAt = c.at;
    }
    group.current = current;
  }

  // 4. The current path.
  const rows: R[] = [];
  for (const seg of segments) {
    const group = groupOfSegment.get(seg);
    if (!group) rows.push(...seg.rows);
    else if (firstSegment.get(group) === seg) rows.push(...group.members[group.current]!.rows);
  }
  let last: VersionGroup<R> | null = null;
  for (let i = segments.length - 1; i >= 0 && !last; i--) last = groupOfSegment.get(segments[i]!) ?? null;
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
