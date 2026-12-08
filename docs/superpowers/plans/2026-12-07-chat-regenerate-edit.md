# Chat regenerate and edit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Try again under the last chat answer, Edit on the last question, both re-running that turn, with every
version kept behind ‹ k/n › arrows (spec `docs/superpowers/specs/2026-12-07-chat-regenerate-edit-design.md`).

**Architecture:** Append-only rows, no migration. A replacement stores a new question row whose markdown props name
the question it replaces (`replaces`); a flip stores a `turn-choice` row. One pure resolver
(`src/lib/threads/turn-versions.ts`) groups linked turns into versions and yields the thread's current path: the chat
route replays only that path to the model, and `GET /api/threads/open` sends only that path, with each turn's
versions riding on its current question row, so every existing client reader of the thread sees one version per
turn. The new look draws an action row (Copy · Try again · arrows) and an inline edit box; the composer runs the
replacement as a chat send with `replaces`, drawn in place of the turn it replaces.

**Tech Stack:** Next.js 15 route handlers, React 19 client components, TypeScript, zod, Vitest + Testing Library
(happy-dom), Supabase (faked in tests by `src/lib/threads/__tests__/fake-messages-db.ts`).

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-07-chat-regenerate-edit-design.md`. Read §2 (owner rulings) and the
  section your task names before starting.
- New look only for anything drawn (`NEW_LOOK_ENABLED` from `@/lib/flags/new-look`). Flag off must render exactly as
  before.
- No migration, no schema change, never `supabase db push`.
- No accent colour anywhere in this work. Colours only from tokens (`text-foreground-muted`, `bg-surface-sunken`,
  `bg-hover`, …): `src/components/thread-next/__tests__/thread-next-guard.test.ts` refuses hex, `rgb()` and Tailwind
  palette names (`text-white`, …) in `src/components/thread-next/`.
- Copy, verbatim: "Try again", "Edit", "Cancel", "Send", "Previous version", "Next version", the count as
  `{k} / {n}`, the edit box's accessible name "Edit your message".
- The edit box caps at 2000 characters (the chat route's `MAX_MESSAGE_LENGTH`).
- A flip is saved once flips have stopped for 600 ms (`TURN_CHOICE_SETTLE_MS`).
- A Try again pins only `hooks`, `ideas` or `script`.
- Tests exercise real behaviour; mocks only at I/O boundaries (Supabase clients, the Qwen client, `fetch`). Never
  mock the unit under test.
- Vitest: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <paths>`. Never
  `pkill -f vitest` (other worktrees run suites).
- Typecheck: `node node_modules/typescript/bin/tsc --noEmit -p .`
- Read a file before editing it. Line numbers below are as of `main` `6927ba64e`; re-find by the quoted text.
- Commits: `type(scope): description`, body ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  Commit only your task's files. Never push.

## File map

| File | Responsibility |
|---|---|
| `src/lib/tools/blocks.ts` | `replaces` on markdown props; the `turn-choice` block (Task 1) |
| `src/lib/tools/block-registry.ts`, `src/lib/tools/on-screen.ts`, `src/components/thread/message-blocks.tsx`, `src/lib/thread-next/answer-parts.ts` | register and never draw `turn-choice` (Task 1) |
| `src/lib/threads/turn-versions.ts` (new) | `resolveVersions`, `withoutGroup`, `withInlineVersions`, `planReplacement` (Task 2) |
| `src/lib/threads/messages.ts` | `insertMessageOnce(…, { touchThread })` (Task 3) |
| `src/app/api/tools/chat/route.ts` | replace mode, `chosen`, current-path prior turns, fresh seed (Task 3) |
| `src/app/api/threads/open/route.ts` | the current path with inline versions (Task 4) |
| `src/app/api/threads/[id]/turn-choice/route.ts` (new) | save a flip (Task 4) |
| `src/components/app/home/rehydrate-thread.ts` | turns carry `userMessageId`, `versions`, `versionIndex` (Task 5) |
| `src/lib/thread-next/turn-text.ts` (new), `src/lib/thread-next/turn-ops.ts` (new) | which turn may be replaced, its pin, a flip, the shown choice (Task 5) |
| `src/hooks/queries/use-chat-stream.ts` | `replaces`, `chosenRef` (Task 6) |
| `src/lib/thread-next/turn-ops-context.ts` (new), `src/components/thread-next/turn-actions.tsx` (new), `answer-icons.tsx`, `streamed-text.tsx`, `thread-turn-next.tsx`, `src/components/thread/thread-turn.tsx`, `persisted-thread-stream.tsx`, `src/app/(app)/dev/gallery/parts.tsx` | the action row and versions on screen (Task 7) |
| `src/components/thread-next/user-turn.tsx`, `src/components/thread/thread-shell.tsx` | the edit box (Task 8) |
| `src/hooks/use-turn-choice.ts` (new), `src/components/app/home/composer.tsx` | the composer's ops and the live replacement (Task 9) |

---

### Task 1: The `turn-choice` block and `replaces` on a question

**Files:**
- Modify: `src/lib/tools/blocks.ts` (`MarkdownBlockSchema` ~45-55; after `turnStatusBlock` ~1097-1108)
- Modify: `src/lib/tools/block-registry.ts` (imports; `BLOCK_REGISTRY` after `"turn-status"`)
- Modify: `src/lib/tools/on-screen.ts` (`NON_RECORD_BLOCKS`, after `"turn-status"`)
- Modify: `src/components/thread/message-blocks.tsx` (`BLOCK_COMPONENTS`, after `"turn-status"`)
- Modify: `src/lib/thread-next/answer-parts.ts` (`partsOf`, second `switch`, after `case "run-header"`)
- Test: `src/lib/tools/__tests__/turn-choice-block.test.ts` (create)

**Interfaces:**
- Produces: `TurnChoiceBlockSchema`, `type TurnChoiceBlock`, `turnChoiceBlock(chosen: string): TurnChoiceBlock`
  (from `@/lib/tools/blocks`); markdown props gain `replaces?: string` (a uuid).

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/tools/__tests__/turn-choice-block.test.ts
import { describe, expect, it } from "vitest";
import { validateBlock } from "@/lib/tools/block-registry";
import { turnChoiceBlock } from "@/lib/tools/blocks";
import { NON_RECORD_BLOCKS } from "@/lib/tools/on-screen";
import { partsOf } from "@/lib/thread-next/answer-parts";

const ROW = "3b8f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

describe("turn-choice block (chat regenerate and edit §4.2)", () => {
  it("validates with a uuid and refuses anything else", () => {
    expect(validateBlock(turnChoiceBlock(ROW)).ok).toBe(true);
    expect(validateBlock({ type: "turn-choice", props: { chosen: "m1" } }).ok).toBe(false);
    expect(validateBlock({ type: "turn-choice", props: {} }).ok).toBe(false);
  });

  it("is never replayed to the model as a result", () => {
    expect(NON_RECORD_BLOCKS["turn-choice"]).toMatch(/not a result/);
  });

  it("draws nothing in the new look", () => {
    expect(partsOf([turnChoiceBlock(ROW)])).toEqual([]);
  });
});

describe("markdown `replaces` (chat regenerate and edit §4.1)", () => {
  it("keeps a uuid `replaces` through validation (zod strips undeclared keys)", () => {
    const v = validateBlock({ type: "markdown", props: { text: "best time to post?", replaces: ROW } });
    expect(v.ok && (v.block.props as { replaces?: string }).replaces).toBe(ROW);
  });

  it("refuses a `replaces` that is not a uuid", () => {
    expect(validateBlock({ type: "markdown", props: { text: "q", replaces: "m1" } }).ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/turn-choice-block.test.ts`
Expected: FAIL (`turnChoiceBlock` is not exported).

- [ ] **Step 3: Implement**

In `src/lib/tools/blocks.ts`, `MarkdownBlockSchema.props` becomes:

```ts
  props: z.object({
    text: z.string(),
    // Provenance marker. … (keep the existing comment)
    origin: z.string().optional(),
    // Chat regenerate and edit (spec 2026-12-07-chat-regenerate-edit §4.1): on a user row only, the
    // `messages.id` of the question this one replaces (a Try again or an Edit). Declared, or the
    // rehydration re-parse would strip it.
    replaces: z.string().uuid().optional(),
  }),
```

After `turnStatusBlock(...)`, add:

```ts
/**
 * Which version of a turn the creator chose (spec 2026-12-07-chat-regenerate-edit §4.2): the user row id
 * of the chosen version's question, in an assistant row of its own. Read only by the version resolver
 * (`src/lib/threads/turn-versions.ts`); never drawn, never replayed.
 */
export const TurnChoiceBlockSchema = z.object({
  type: z.literal("turn-choice"),
  props: z.object({
    chosen: z.string().uuid(),
  }),
});

export type TurnChoiceBlock = z.infer<typeof TurnChoiceBlockSchema>;

export function turnChoiceBlock(chosen: string): TurnChoiceBlock {
  return { type: "turn-choice", props: { chosen } };
}
```

In `src/lib/tools/block-registry.ts`: import `TurnChoiceBlockSchema` with the other `./blocks` imports and add, after
the `"turn-status"` entry:

```ts
  // Which version of a turn the creator chose (chat regenerate and edit): read by the version resolver only.
  "turn-choice": { schema: TurnChoiceBlockSchema as z.ZodType },
```

In `src/lib/tools/on-screen.ts` `NON_RECORD_BLOCKS`, after `"turn-status"`:

```ts
  "turn-choice": "which version of a turn the creator chose, read by the version resolver; not a result, never replayed",
```

In `src/components/thread/message-blocks.tsx`, above `const BLOCK_COMPONENTS`, add
`const TurnChoiceBlockRenderer = () => null;` with the comment
`// A version choice (chat regenerate and edit) is never drawn: the version resolver reads it.`, and in the map after
`"turn-status": TurnStatusBlockRenderer,` add `"turn-choice": TurnChoiceBlockRenderer,`.

In `src/lib/thread-next/answer-parts.ts` `partsOf`, in the second `switch`, after `case "run-header": return;`:

```ts
      case "turn-choice":
        // Which version of a turn the creator chose (chat regenerate and edit §4.2): read by the version
        // resolver and stripped before a turn is built; never drawn.
        return;
```

- [ ] **Step 4: Run the test and the registry's drift tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/turn-choice-block.test.ts src/lib/tools/__tests__/chat-reachability.test.ts src/lib/tools/__tests__/block-registry.test.ts src/lib/thread-next/__tests__ "src/app/(app)/dev/cards/__tests__/fixtures.test.ts"`
Expected: all PASS. If `fixtures.test.ts` demands a gallery fixture for every registry type, add a `turn-choice`
fixture the way `turn-status` has one (search that file for `turn-status`).

- [ ] **Step 5: Typecheck and commit**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .` (expected: clean)

```bash
git add src/lib/tools/blocks.ts src/lib/tools/block-registry.ts src/lib/tools/on-screen.ts src/components/thread/message-blocks.tsx src/lib/thread-next/answer-parts.ts src/lib/tools/__tests__/turn-choice-block.test.ts
git commit -m "feat(chat): a turn-choice block and \`replaces\` on a question, for turn versions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The version resolver

**Files:**
- Create: `src/lib/threads/turn-versions.ts`
- Test: `src/lib/threads/__tests__/turn-versions.test.ts`

**Interfaces:**
- Produces (exact):

```ts
export interface VersionRow { id?: string; role?: string; blocks?: ReadonlyArray<{ type?: string; props?: unknown }> }
export interface TurnVersion<R extends VersionRow> { userRowId: string; rows: R[] }
export interface VersionGroup<R extends VersionRow> { members: TurnVersion<R>[]; current: number }
export interface ResolvedThread<R extends VersionRow> { rows: R[]; groups: VersionGroup<R>[]; last: VersionGroup<R> | null }
export function resolveVersions<R extends VersionRow>(input: readonly R[]): ResolvedThread<R>;
export function withoutGroup<R extends VersionRow>(rows: readonly R[], group: VersionGroup<R>): R[];
export interface InlineVersions<R> { current: number; members: R[][] }
export function withInlineVersions<R extends VersionRow>(input: readonly R[]): Array<R & { versions?: InlineVersions<R> }>;
export type ReplacePlan =
  | { kind: "refuse" }
  | { kind: "answer-in-place"; userRowId: string }
  | { kind: "reuse"; userRowId: string }
  | { kind: "new" };
export function planReplacement<R extends VersionRow>(input: readonly R[], replaces: string, ask: string): ReplacePlan;
```

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/threads/__tests__/turn-versions.test.ts
import { describe, expect, it } from "vitest";
import { planReplacement, resolveVersions, withInlineVersions, withoutGroup } from "@/lib/threads/turn-versions";

type Row = { id: string; role: string; blocks: Array<{ type: string; props: unknown }> };
const Q = (id: string, text: string, replaces?: string): Row => ({
  id,
  role: "user",
  blocks: [{ type: "markdown", props: replaces ? { text, replaces } : { text } }],
});
const A = (id: string, text: string): Row => ({ id, role: "assistant", blocks: [{ type: "markdown", props: { text } }] });
const C = (id: string, chosen: string): Row => ({ id, role: "assistant", blocks: [{ type: "turn-choice", props: { chosen } }] });
const S = (id: string, status: string): Row => ({ id, role: "assistant", blocks: [{ type: "turn-status", props: { status, turnId: "t" } }] });
const ids = (rows: readonly { id?: string }[]) => rows.map((r) => r.id);

describe("resolveVersions", () => {
  it("a thread with no versions is its own current path, every question a group of one", () => {
    const thread = [Q("q1", "a?"), A("a1", "A."), Q("q2", "b?"), A("a2", "B.")];
    const r = resolveVersions(thread);
    expect(r.rows).toEqual(thread);
    expect(r.groups.map((g) => g.members.map((m) => m.userRowId))).toEqual([["q1"], ["q2"]]);
    expect(r.last?.members[0]?.userRowId).toBe("q2");
  });

  it("a Try again and an Edit join the turn they replace: the newest is current, at the first version's place", () => {
    const r = resolveVersions([
      Q("q0", "x?"), A("a0", "X."),
      Q("q1", "a?"), A("a1", "one"),
      Q("q2", "a?", "q1"), A("a2", "two"),
      Q("q3", "a, but short?", "q2"), A("a3", "three"),
    ]);
    expect(ids(r.rows)).toEqual(["q0", "a0", "q3", "a3"]);
    expect(r.last?.members.map((m) => m.userRowId)).toEqual(["q1", "q2", "q3"]);
    expect(r.last?.current).toBe(2);
  });

  it("a version made from an older one joins the same turn", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), Q("q3", "a?", "q1"), A("a3", "three")]);
    expect(r.last?.members.map((m) => m.userRowId)).toEqual(["q1", "q2", "q3"]);
    expect(ids(r.rows)).toEqual(["q3", "a3"]);
  });

  it("a choice makes an older version current, and its row is never part of a turn", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1")]);
    expect(r.last?.current).toBe(0);
    expect(ids(r.rows)).toEqual(["q1", "a1"]);
    expect(r.last?.members[1]?.rows.map((x) => x.id)).toEqual(["q2", "a2"]);
  });

  it("a version made after a choice is current again; of two choices the later wins", () => {
    const made = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1"), Q("q3", "a?", "q1"), A("a3", "three")]);
    expect(made.last?.current).toBe(2);
    expect(ids(made.rows)).toEqual(["q3", "a3"]);
    const twice = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1"), C("c2", "q2")]);
    expect(twice.last?.current).toBe(1);
  });

  it("ignores a choice naming a stranger, and a link to a missing row or to an answer", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "b?", "nope"), A("a2", "two"), Q("q3", "c?", "a2"), A("a3", "three"), C("c1", "stranger")]);
    expect(r.groups.map((g) => g.members.map((m) => m.userRowId))).toEqual([["q1"], ["q2"], ["q3"]]);
    expect(ids(r.rows)).toEqual(["q1", "a1", "q2", "a2", "q3", "a3"]);
  });

  it("a turn with versions mid-thread keeps its place, on the version the thread continued from", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1"), Q("q9", "next?"), A("a9", "next.")]);
    expect(ids(r.rows)).toEqual(["q1", "a1", "q9", "a9"]);
    expect(r.last?.members.map((m) => m.userRowId)).toEqual(["q9"]);
    expect(r.groups[0]?.current).toBe(0);
  });

  it("a stopped version keeps its status row", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "part"), S("s1", "stopped"), Q("q2", "a?", "q1"), A("a2", "two")]);
    expect(r.last?.members[0]?.rows.map((x) => x.id)).toEqual(["q1", "a1", "s1"]);
  });

  it("rows before the first question stay first, outside every group", () => {
    const r = resolveVersions([A("x", "hello"), Q("q1", "a?"), A("a1", "one")]);
    expect(ids(r.rows)).toEqual(["x", "q1", "a1"]);
    expect(r.groups).toHaveLength(1);
  });
});

describe("withoutGroup", () => {
  it("leaves out every row of the turn being replaced", () => {
    const r = resolveVersions([Q("q0", "x?"), A("a0", "X."), Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two")]);
    expect(ids(withoutGroup(r.rows, r.last!))).toEqual(["q0", "a0"]);
  });
});

describe("withInlineVersions", () => {
  it("the current version's question carries every version; a turn of one carries none; choice rows are gone", () => {
    const out = withInlineVersions([Q("q0", "x?"), A("a0", "X."), Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1")]);
    expect(ids(out)).toEqual(["q0", "a0", "q1", "a1"]);
    expect(out[0]).not.toHaveProperty("versions");
    expect(out[2]!.versions).toEqual({
      current: 0,
      members: [
        [Q("q1", "a?"), A("a1", "one")],
        [Q("q2", "a?", "q1"), A("a2", "two")],
      ],
    });
  });
});

describe("planReplacement", () => {
  const base = [Q("q0", "x?"), A("a0", "X."), Q("q1", "a?"), A("a1", "one")];

  it("refuses anything but a version of the newest question", () => {
    expect(planReplacement(base, "q0", "x?")).toEqual({ kind: "refuse" });
    expect(planReplacement(base, "nope", "a?")).toEqual({ kind: "refuse" });
    expect(planReplacement([], "q1", "a?")).toEqual({ kind: "refuse" });
  });

  it("a version with an answer gets a new version", () => {
    expect(planReplacement(base, "q1", "a?")).toEqual({ kind: "new" });
  });

  it("a version with no answer, last in the thread, asked in its own words, is answered in place", () => {
    const thread = [...base, Q("q2", "a?", "q1")];
    expect(planReplacement(thread, "q2", "a?")).toEqual({ kind: "answer-in-place", userRowId: "q2" });
    expect(planReplacement([...thread, C("c1", "q2")], "q2", "a?")).toEqual({ kind: "answer-in-place", userRowId: "q2" });
    expect(planReplacement(thread, "q2", "other words")).toEqual({ kind: "new" });
  });

  it("a retried replacement whose run failed reuses its question row", () => {
    const thread = [...base, Q("q2", "a?", "q1")];
    expect(planReplacement(thread, "q1", "a?")).toEqual({ kind: "reuse", userRowId: "q2" });
    expect(planReplacement(thread, "q1", "different")).toEqual({ kind: "new" });
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/threads/__tests__/turn-versions.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

```ts
// src/lib/threads/turn-versions.ts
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
        const chosen = b?.type === CHOICE ? (b.props as { chosen?: unknown } | undefined)?.chosen : undefined;
        if (typeof chosen === "string") choices.push({ chosen, at });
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
 */
export function planReplacement<R extends VersionRow>(input: readonly R[], replaces: string, ask: string): ReplacePlan {
  const { last } = resolveVersions(input);
  const target = last?.members.find((m) => m.userRowId === replaces);
  if (!target) return { kind: "refuse" };
  let lastRow: R | undefined;
  for (let i = input.length - 1; i >= 0; i--) {
    if (!isChoiceRow(input[i]!)) {
      lastRow = input[i];
      break;
    }
  }
  const want = ask.trim();
  if (target.rows.length === 1 && lastRow?.id === target.userRowId && textOf(lastRow).trim() === want) {
    return { kind: "answer-in-place", userRowId: target.userRowId };
  }
  if (lastRow?.role === "user" && lastRow.id && textOf(lastRow).trim() === want && replacesOf(lastRow) === replaces) {
    return { kind: "reuse", userRowId: lastRow.id };
  }
  return { kind: "new" };
}
```

- [ ] **Step 4: Run the test**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/threads/__tests__/turn-versions.test.ts`
Expected: PASS (all).

- [ ] **Step 5: Typecheck and commit**

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
git add src/lib/threads/turn-versions.ts src/lib/threads/__tests__/turn-versions.test.ts
git commit -m "feat(chat): resolve a thread's turn versions and its current path

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The chat route's replace mode

**Files:**
- Modify: `src/lib/threads/messages.ts` (`insertMessageOnce`, ~134-156)
- Modify: `src/app/api/tools/chat/route.ts`
- Modify: `src/app/api/tools/chat/__tests__/turn-harness.ts` (add `seedTurn`, `seedChoice`)
- Test: `src/lib/threads/__tests__/insert-message-once-touch.test.ts` (create)
- Test: `src/app/api/tools/chat/__tests__/route-replace.test.ts` (create)

**Interfaces:**
- Consumes: `resolveVersions`, `withoutGroup`, `planReplacement`, `type ReplacePlan` (Task 2);
  `turnChoiceBlock` (Task 1).
- Produces: `insertMessageOnce(id, threadId, role, blocks, kcGenVersion?, opts?: { touchThread?: boolean })`; the
  route's body accepts `replaces?: uuid` and `chosen?: uuid`; a new version's question row is stored at
  `deriveRowId(turnId, "user")` with props `{ text, replaces }`; a choice from a send at `deriveRowId(turnId, "choice")`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/threads/__tests__/insert-message-once-touch.test.ts
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createServiceClient } from "@/lib/supabase/service";
import { insertMessageOnce } from "@/lib/threads/messages";
import { turnChoiceBlock } from "@/lib/tools/blocks";
import { fakeMessagesDb, type FakeMessagesDb } from "./fake-messages-db";

const ROW = "3b8f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
let store: FakeMessagesDb;

beforeEach(() => {
  store = fakeMessagesDb();
  store.tables.threads!.push({ id: "t1", user_id: "u1", updated_at: "before" });
  (createServiceClient as Mock).mockReturnValue(store.client);
});

describe("insertMessageOnce touchThread (chat regenerate and edit §5.3)", () => {
  it("a row that is not a new message leaves the chat where it is in the history list", async () => {
    await insertMessageOnce("11111111-1111-4111-8111-111111111111", "t1", "assistant", [turnChoiceBlock(ROW)], undefined, { touchThread: false });
    expect(store.tables.threads![0]!.updated_at).toBe("before");
    expect(store.tables.messages).toHaveLength(1);
  });

  it("by default a row still moves the chat up", async () => {
    await insertMessageOnce("22222222-2222-4222-8222-222222222222", "t1", "assistant", [{ type: "markdown", props: { text: "hi" } }]);
    expect(store.tables.threads![0]!.updated_at).not.toBe("before");
  });
});
```

Add to `src/app/api/tools/chat/__tests__/turn-harness.ts` (module level, next to `seedCutOffTurn`; reset
`seededTurns = 0` in the existing `beforeEach`):

```ts
/** How many finished turns and choices this test seeded: each sorts after the last, before every cut-off seed. */
let seededTurns = 0;

/**
 * A finished turn already in the thread (chat regenerate and edit): its question row at `userId` (a uuid:
 * a `replaces` naming it must validate), optionally naming the question it replaces, then each of `blocks`
 * in a row of its own, then `answer` as its text row (none: a question with no answer).
 */
export function seedTurn(userId: string, t: { ask: string; answer?: string; replaces?: string; blocks?: unknown[] }): void {
  seededTurns += 1;
  const at = (i: number) => new Date(Date.UTC(2025, 11, 30, 0, seededTurns, i)).toISOString();
  const rows = store.tables.messages!;
  const body = (blocks: unknown[]) => ({ kcGenVersion: "gen.1.0.0", blocks });
  rows.push({
    id: userId,
    thread_id: THREAD,
    role: "user",
    created_at: at(0),
    body: body([{ type: "markdown", props: t.replaces ? { text: t.ask, replaces: t.replaces } : { text: t.ask } }]),
  });
  (t.blocks ?? []).forEach((b, i) =>
    rows.push({ id: `${userId}-b${i}`, thread_id: THREAD, role: "assistant", created_at: at(1 + i), body: body([b]) }),
  );
  if (t.answer !== undefined) {
    rows.push({ id: `${userId}-a`, thread_id: THREAD, role: "assistant", created_at: at(40), body: body([{ type: "markdown", props: { text: t.answer } }]) });
  }
}

/** A version choice row naming `chosen`, after every seeded turn so far. */
export function seedChoice(chosen: string): void {
  seededTurns += 1;
  store.tables.messages!.push({
    id: `choice-${seededTurns}`,
    thread_id: THREAD,
    role: "assistant",
    created_at: new Date(Date.UTC(2025, 11, 30, 0, seededTurns, 0)).toISOString(),
    body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "turn-choice", props: { chosen } }] },
  });
}
```

```ts
// src/app/api/tools/chat/__tests__/route-replace.test.ts
/**
 * route-replace.test.ts — Try again and Edit (spec 2026-12-07-chat-regenerate-edit §5.1): a POST with
 * `replaces` stores a new version of the thread's last turn and answers it without the turn it replaces;
 * a POST with `chosen` continues from the version on screen. The real route and loop, with only the I/O
 * faked (turn-harness.ts).
 */
import { describe, expect, it } from "vitest";
import { HOOK_CARD, callRound, db, ledger, lastRequest, post, readAll, requestAt, script, seedChoice, seedTurn, textRound } from "./turn-harness";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { setThreadTitleIfEmpty } from "@/lib/threads/threads";
import { QWEN_SEED } from "@/lib/engine/qwen/client";
import { resolveVersions } from "@/lib/threads/turn-versions";

const Q0 = "10000000-0000-4000-8000-000000000000";
const Q1 = "20000000-0000-4000-8000-000000000000";
const Q2 = "30000000-0000-4000-8000-000000000000";
const T1 = "40000000-0000-4000-8000-000000000000";
const RESUME = "50000000-0000-4000-8000-000000000000";

const context = () => JSON.stringify(lastRequest().messages);
const rowById = (id: string) => db().tables.messages!.find((r) => r.id === id);
const blocksOf = (row: { body?: unknown } | undefined) => ((row?.body as { blocks?: Array<{ type: string; props: unknown }> } | undefined)?.blocks ?? []);
/** The stored thread as the resolver reads it, in stored order. */
const stored = () =>
  [...db().tables.messages!]
    .sort((a, b) => (String(a.created_at) < String(b.created_at) ? -1 : 1))
    .map((r) => ({ id: String(r.id), role: String(r.role), blocks: blocksOf(r) }));

describe("Try again and Edit: replace mode", () => {
  it("Try again: a new question row naming the version it replaces, answered without the old answer, on a fresh seed", async () => {
    seedTurn(Q0, { ask: "what is a hook?", answer: "The first line." });
    seedTurn(Q1, { ask: "best time to post?", answer: "OLD ANSWER evenings" });
    script([textRound("Mornings, mostly.")]);
    const res = await post({ ask: "best time to post?", turnId: T1, replaces: Q1 });
    expect(res.status).toBe(200);
    await readAll(res);

    const question = rowById(deriveRowId(T1, "user"));
    expect(question?.role).toBe("user");
    expect(blocksOf(question)[0]!.props).toEqual({ text: "best time to post?", replaces: Q1 });
    expect(context()).toContain("The first line.");
    expect(context()).not.toContain("OLD ANSWER");
    expect(lastRequest().seed).not.toBe(QWEN_SEED);
    expect(setThreadTitleIfEmpty).not.toHaveBeenCalled();
    expect(rowById(deriveRowId(T1, "text"))).toBeDefined();

    // Read back, the new version is the turn's current one.
    const { last } = resolveVersions(stored());
    expect(last?.members.map((m) => m.userRowId)).toEqual([Q1, deriveRowId(T1, "user")]);
    expect(last?.current).toBe(1);
  });

  it("a plain send still runs on the chat's fixed seed", async () => {
    script([textRound("Hi.")]);
    await readAll(await post({ ask: "hi", turnId: T1 }));
    expect(lastRequest().seed).toBe(QWEN_SEED);
  });

  it("replacing any version of the last turn leaves every version of it out of the context", async () => {
    seedTurn(Q1, { ask: "best time to post?", answer: "FIRST ANSWER" });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1, answer: "SECOND ANSWER" });
    script([textRound("Third.")]);
    await readAll(await post({ ask: "best time to post?", turnId: T1, replaces: Q1 }));
    expect(context()).not.toContain("FIRST ANSWER");
    expect(context()).not.toContain("SECOND ANSWER");
  });

  it("refuses a replace of an older turn, an unknown id, or a replace with a resume: 409, nothing written, no model call", async () => {
    seedTurn(Q0, { ask: "what is a hook?", answer: "The first line." });
    seedTurn(Q1, { ask: "best time to post?", answer: "Evenings." });
    const before = db().tables.messages!.length;
    for (const body of [
      { ask: "what is a hook?", turnId: T1, replaces: Q0 },
      { ask: "best time to post?", turnId: T1, replaces: Q2 },
      { ask: "best time to post?", turnId: T1, replaces: Q1, resumeOf: RESUME },
    ]) {
      const res = await post(body);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "nothing to replace" });
    }
    expect(db().tables.messages!).toHaveLength(before);
    expect(lastRequest()).toBeUndefined();
  });

  it("Edit: the new words, and no skill pinned", async () => {
    seedTurn(Q1, { ask: "hooks for meal prep", blocks: [{ type: "run-header", props: { skill: "hooks" } }, HOOK_CARD], answer: "Five hooks." });
    script([textRound("Here is the strongest one.")]);
    await readAll(await post({ ask: "which one is strongest?", turnId: T1, replaces: Q1 }));
    expect(blocksOf(rowById(deriveRowId(T1, "user")))[0]!.props).toEqual({ text: "which one is strongest?", replaces: Q1 });
    expect(requestAt(0).tool_choice).toBe("auto");
    expect(ledger).toEqual([]);
  });

  it("Try again on a hooks turn: the skill the client names is pinned, gated and billed", async () => {
    seedTurn(Q1, { ask: "hooks for meal prep", blocks: [{ type: "run-header", props: { skill: "hooks" } }, HOOK_CARD], answer: "Five hooks." });
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five fresh ones.")]);
    await readAll(await post({ ask: "hooks for meal prep", turnId: T1, replaces: Q1, skill: "hooks" }));
    expect(JSON.stringify(requestAt(0).tool_choice)).toContain("generate_hooks");
    expect(ledger).toEqual([{ action: "hooks" }]);
  });

  it("a version whose run failed is answered in place: no new question row", async () => {
    seedTurn(Q1, { ask: "best time to post?", answer: "Evenings." });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1 });
    script([textRound("Mornings.")]);
    await readAll(await post({ ask: "best time to post?", turnId: T1, replaces: Q2 }));
    expect(db().userRows("thread-1")).toHaveLength(2);
    expect(rowById(deriveRowId(T1, "user"))).toBeUndefined();
    expect(rowById(deriveRowId(T1, "text"))).toBeDefined();
  });

  it("a retried replacement reuses its question row", async () => {
    seedTurn(Q1, { ask: "best time to post?", answer: "Evenings." });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1 });
    script([textRound("Mornings.")]);
    await readAll(await post({ ask: "best time to post?", turnId: T1, replaces: Q1 }));
    expect(db().userRows("thread-1")).toHaveLength(2);
    expect(rowById(deriveRowId(T1, "user"))).toBeUndefined();
  });
});

describe("chosen: the version on screen when the send was made", () => {
  it("a send made on version 1 writes the choice first, and the model continues from version 1", async () => {
    seedTurn(Q1, { ask: "best time to post?", answer: "FIRST ANSWER" });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1, answer: "SECOND ANSWER" });
    script([textRound("Weekends too.")]);
    await readAll(await post({ ask: "and on weekends?", turnId: T1, chosen: Q1 }));
    expect(blocksOf(rowById(deriveRowId(T1, "choice")))).toEqual([{ type: "turn-choice", props: { chosen: Q1 } }]);
    expect(context()).toContain("FIRST ANSWER");
    expect(context()).not.toContain("SECOND ANSWER");
  });

  it("a choice already current, or a stale one, writes nothing", async () => {
    seedTurn(Q0, { ask: "what is a hook?", answer: "The first line." });
    seedTurn(Q1, { ask: "best time to post?", answer: "FIRST ANSWER" });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1, answer: "SECOND ANSWER" });
    seedChoice(Q1);
    script([textRound("a"), textRound("b")]);
    const ids = ["60000000-0000-4000-8000-000000000000", "70000000-0000-4000-8000-000000000000"];
    await readAll(await post({ ask: "x", turnId: ids[0], chosen: Q1 }));
    expect(rowById(deriveRowId(ids[0]!, "choice"))).toBeUndefined();
    await readAll(await post({ ask: "y", turnId: ids[1], chosen: Q0 }));
    expect(rowById(deriveRowId(ids[1]!, "choice"))).toBeUndefined();
  });

  it("a replacement ignores `chosen`: its own version is current", async () => {
    seedTurn(Q1, { ask: "best time to post?", answer: "FIRST ANSWER" });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1, answer: "SECOND ANSWER" });
    script([textRound("Third.")]);
    await readAll(await post({ ask: "best time to post?", turnId: T1, replaces: Q1, chosen: Q1 }));
    expect(rowById(deriveRowId(T1, "choice"))).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/threads/__tests__/insert-message-once-touch.test.ts src/app/api/tools/chat/__tests__/route-replace.test.ts`
Expected: FAIL (`touchThread` ignored; `replaces` ignored, so no `deriveRowId(T1, "user")` row and no 409).

- [ ] **Step 3: `insertMessageOnce` gains `touchThread`**

In `src/lib/threads/messages.ts`, `insertMessageOnce` takes a sixth parameter and guards its `threads` update:

```ts
export async function insertMessageOnce(
  id: string,
  threadId: string,
  role: "user" | "assistant" | "tool",
  blocks: unknown[],
  kcGenVersion?: string,
  opts: { touchThread?: boolean } = {},
): Promise<{ inserted: boolean; row: MessageRow | null }> {
  // … unchanged up to the insert …
  // A row that is not a new message (a turn's version choice, chat regenerate and edit §5.3) leaves the
  // chat where it is in the history list.
  if (opts.touchThread !== false) {
    await supabase.from("threads").update({ updated_at: new Date().toISOString() }).eq("id", threadId);
  }
  return { inserted: true, row: data };
}
```

Add one line to its doc comment: `` `touchThread: false` stores the row without moving the chat up the history list. ``

- [ ] **Step 4: The route's replace mode**

In `src/app/api/tools/chat/route.ts`:

1. Imports: add `type HydratedMessage` to the `@/lib/threads/messages` import; add
   `import { planReplacement, resolveVersions, withoutGroup, type ReplacePlan } from "@/lib/threads/turn-versions";`;
   add `turnChoiceBlock` to the `@/lib/tools/blocks` import.

2. The header comment: after the TURN DURABILITY paragraph add

```
 * REGENERATE AND EDIT (spec 2026-12-07-chat-regenerate-edit-design.md §5.1): `replaces: <question row id>`
 * re-runs the thread's last turn as a new version (Try again: its own ask, its skill pinned by the client;
 * Edit: new words). The new question names the one it replaces; the model replays the thread's current
 * path without that turn, on a fresh seed. `chosen: <question row id>` is the version of the last turn on
 * screen when a send was made: written as a `turn-choice` row when the thread does not hold it yet.
```

3. Next to `CUT_OFF_MESSAGE`, add:

```ts
/**
 * A replacement's seed (spec 2026-12-07-chat-regenerate-edit §5.1 step 6): never the chat's fixed one, so a
 * Try again at temperature 0.3 is not a near-copy of the answer it replaces.
 */
function freshSeed(): number {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 2_147_483_647;
  return n === CHAT_SEED ? n + 1 : n;
}
```

4. The body type gains `replaces?: unknown; chosen?: unknown;`. Right after
   `const resumeOf = personaGrounding == null ? parseTurnId(body.resumeOf) : null;` add:

```ts
  // Chat regenerate and edit (§5.1): the question of the version a Try again or an Edit replaces, and the
  // version of the last turn on screen when this send was made. Open chat only, as `resumeOf`. A
  // replacement makes its own version current and a resume continues a turn as it stands: neither reads
  // `chosen`.
  const replaces = personaGrounding == null ? parseTurnId(body.replaces) : null;
  const chosen = personaGrounding == null && !replaces && !resumeOf ? parseTurnId(body.chosen) : null;
```

5. After the `resumeOf` 409 block (`if (resumeOf && (resumeOf === turnId || !isChatAgentDispatchEnabled()))`) add:

```ts
  // A replacement with a resume, or with dispatch off (only the agent path stores versions), is refused
  // before anything is written.
  if (replaces && (resumeOf || !isChatAgentDispatchEnabled())) {
    return Response.json({ error: "nothing to replace" }, { status: 409 });
  }
```

6. Replace `const hydratedMessages = openThread ? await loadMessages(openThread.id) : [];` with:

```ts
  const loadedMessages = openThread ? await loadMessages(openThread.id) : [];

  // ── (5b) Versions (spec 2026-12-07-chat-regenerate-edit §5.1, steps 1–3) ──
  // A replacement must name a version of the thread's newest question; anything else is a stale screen.
  const replacePlan: ReplacePlan | null = replaces && openThread ? planReplacement(loadedMessages, replaces, rawAsk) : null;
  if (replaces && (!replacePlan || replacePlan.kind === "refuse")) {
    return Response.json({ error: "nothing to replace" }, { status: 409 });
  }
  // The version on screen when this send was made: a choice the thread does not hold yet is written first,
  // so the model and the next reload continue from what the creator saw. A stale one is ignored.
  let hydratedMessages: HydratedMessage[] = loadedMessages;
  if (openThread && chosen) {
    const { last } = resolveVersions(loadedMessages);
    const at = last ? last.members.findIndex((m) => m.userRowId === chosen) : -1;
    if (last && at >= 0 && at !== last.current) {
      const id = deriveRowId(turnId, "choice");
      const blocks = [turnChoiceBlock(chosen)];
      await insertMessageOnce(id, openThread.id, "assistant", blocks, kcStamp().kcGenVersion, { touchThread: false });
      hydratedMessages = [
        ...loadedMessages,
        { id, thread_id: openThread.id, role: "assistant", blocks: blocks as HydratedMessage["blocks"], created_at: new Date().toISOString() },
      ];
    }
  }
  // What the model replays: the current path. A replacement leaves its whole turn out, so the new version
  // is answered as if its question were asked for the first time.
  const versions = resolveVersions(hydratedMessages);
  const pathMessages = replacePlan && versions.last ? withoutGroup(versions.rows, versions.last) : versions.rows;
```

7. In the prior-turns expression (6), the open-chat branch `openChatPriorTurns(hydratedMessages)` becomes
   `openChatPriorTurns(pathMessages)`. The persona branch and (6b) keep reading `hydratedMessages` (raw rows: Retry
   the rest's checks are about stored order).

8. In (7), replace `if (openThread && !resumeOf) { … }` with:

```ts
  if (openThread && !resumeOf) {
    if (replacePlan) {
      // A new version's question names the version it replaces, at an id derived from the turn (a request
      // handled twice writes one row). Answered in place, or a retried replacement: its question is stored.
      // The thread already has its title.
      if (replacePlan.kind === "new") {
        await insertMessageOnce(
          deriveRowId(turnId, "user"),
          openThread.id,
          "user",
          [{ type: "markdown", props: { text: rawAsk, replaces } }],
          kcStamp().kcGenVersion,
        );
      }
    } else {
      // … the existing userBlock, insertUserTurnUnlessRepeat and setThreadTitleIfEmpty, unchanged …
    }
  }
```

9. In the loop deps, `seed: CHAT_SEED,` becomes `seed: replacePlan ? freshSeed() : CHAT_SEED,`.

- [ ] **Step 5: Run the tests, then every chat route test**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/threads/__tests__/insert-message-once-touch.test.ts src/app/api/tools/chat/__tests__ src/lib/threads/__tests__`
Expected: all PASS.

- [ ] **Step 6: Typecheck and commit**

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
git add src/lib/threads/messages.ts src/app/api/tools/chat/route.ts src/app/api/tools/chat/__tests__/turn-harness.ts src/app/api/tools/chat/__tests__/route-replace.test.ts src/lib/threads/__tests__/insert-message-once-touch.test.ts
git commit -m "feat(chat): replace the last turn with a new version; continue from the version on screen

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The open thread's versions on the wire, and saving a flip

**Files:**
- Modify: `src/app/api/threads/open/route.ts` (the `Response.json({ threadId: … })` line)
- Modify: `src/app/api/threads/open/__tests__/route.test.ts` (one test)
- Create: `src/app/api/threads/[id]/turn-choice/route.ts`
- Test: `src/app/api/threads/[id]/turn-choice/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `withInlineVersions`, `resolveVersions` (Task 2); `turnChoiceBlock` (Task 1); `insertMessageOnce(…,
  { touchThread: false })` (Task 3).
- Produces: `GET /api/threads/open` → `messages` is the current path; the current question row of a turn with more
  than one version carries `versions: { current: number; members: Message[][] }`. `POST /api/threads/{id}/turn-choice`
  body `{ chosen: uuid }` → 200 `{ ok: true, written: boolean }` | 400 | 401 | 404 | 409.

- [ ] **Step 1: Write the failing tests**

Append to `src/app/api/threads/open/__tests__/route.test.ts`, inside `describe("GET /api/threads/open — with open thread", …)`:

```ts
  it("sends the current path, the current question carrying every version (chat regenerate and edit §6.1)", async () => {
    mockCreateClient.mockResolvedValue(makeSupabase("user-1"));
    mockGetOpenThread.mockResolvedValue({ id: "t1", type: "open", user_id: "user-1", reading_id: null });
    const m = (id: string, role: "user" | "assistant", props: Record<string, unknown>): HydratedMessage => ({
      id,
      thread_id: "t1",
      role,
      created_at: "2026-06-18T10:00:00Z",
      blocks: [{ type: "markdown", props }],
    });
    mockLoadMessages.mockResolvedValue([
      m("q1", "user", { text: "best time to post?" }),
      m("a1", "assistant", { text: "Evenings." }),
      m("q2", "user", { text: "best time to post?", replaces: "q1" }),
      m("a2", "assistant", { text: "Mornings." }),
    ]);

    const body = await (await callGET()).json();
    expect(body.messages.map((x: { id: string }) => x.id)).toEqual(["q2", "a2"]);
    expect(body.messages[0].versions.current).toBe(1);
    expect(body.messages[0].versions.members.map((rows: Array<{ id: string }>) => rows.map((r) => r.id))).toEqual([["q1", "a1"], ["q2", "a2"]]);
    expect(body.messages[1]).not.toHaveProperty("versions");
  });
```

```ts
// src/app/api/threads/[id]/turn-choice/__tests__/route.test.ts
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";
import { POST } from "../route";

const T = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const Q0 = "10000000-0000-4000-8000-000000000000";
const Q1 = "20000000-0000-4000-8000-000000000000";
const Q2 = "30000000-0000-4000-8000-000000000000";

let store: FakeMessagesDb;
let user: { id: string } | null;

beforeEach(() => {
  store = fakeMessagesDb();
  user = { id: "u1" };
  store.tables.threads!.push({ id: T, user_id: "u1", updated_at: "before" });
  (createClient as Mock).mockResolvedValue({ ...store.client, auth: { getUser: async () => ({ data: { user } }) } });
  (createServiceClient as Mock).mockReturnValue(store.client);
  const md = (text: string, replaces?: string) => [{ type: "markdown", props: replaces ? { text, replaces } : { text } }];
  const rows: Array<[string, "user" | "assistant", unknown[]]> = [
    [Q0, "user", md("what is a hook?")],
    ["a0", "assistant", md("The first line.")],
    [Q1, "user", md("best time to post?")],
    ["a1", "assistant", md("Evenings.")],
    [Q2, "user", md("best time to post?", Q1)],
    ["a2", "assistant", md("Mornings.")],
  ];
  rows.forEach(([id, role, body], i) =>
    store.tables.messages!.push({ id, thread_id: T, role, body, created_at: new Date(Date.UTC(2025, 0, 1, 0, 0, i)).toISOString() }),
  );
});

const post = (threadId: string, body: unknown) =>
  POST(
    new Request(`http://localhost/api/threads/${threadId}/turn-choice`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: threadId }) },
  );
const choices = () => store.tables.messages!.filter((r) => JSON.stringify(r.body).includes("turn-choice"));

describe("POST /api/threads/[id]/turn-choice (chat regenerate and edit §5.2)", () => {
  it("writes the choice of an older version of the last turn, without moving the chat up the list", async () => {
    const res = await post(T, { chosen: Q1 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, written: true });
    expect(choices()).toHaveLength(1);
    expect(store.tables.threads![0]!.updated_at).toBe("before");
  });

  it("a version already current writes nothing", async () => {
    expect(await (await post(T, { chosen: Q2 })).json()).toEqual({ ok: true, written: false });
    expect(choices()).toHaveLength(0);
  });

  it("refuses a question that is not a version of the last turn (409) and a chosen that is not a uuid (400)", async () => {
    expect((await post(T, { chosen: Q0 })).status).toBe(409);
    expect((await post(T, { chosen: "q1" })).status).toBe(400);
    expect(choices()).toHaveLength(0);
  });

  it("someone else's chat is not found; a signed-out request is refused", async () => {
    user = { id: "u2" };
    expect((await post(T, { chosen: Q1 })).status).toBe(404);
    user = null;
    expect((await post(T, { chosen: Q1 })).status).toBe(401);
    expect(choices()).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/threads/open/__tests__/route.test.ts "src/app/api/threads/[id]/turn-choice/__tests__/route.test.ts"`
Expected: FAIL (no `versions`; route module not found).

- [ ] **Step 3: Implement**

In `src/app/api/threads/open/route.ts`, import `withInlineVersions` from `@/lib/threads/turn-versions` and change the
last line to:

```ts
  // Chat regenerate and edit (§6.1): the current path, each turn with more than one version carrying them all on
  // its current question, so every reader of `messages` sees one version per turn.
  return Response.json({ threadId: openThread.id, messages: withInlineVersions(messages), simSeals: wireSeals });
```

Create `src/app/api/threads/[id]/turn-choice/route.ts`:

```ts
/**
 * POST /api/threads/[id]/turn-choice — the version of a chat's last turn the creator flipped to (spec
 * 2026-12-07-chat-regenerate-edit-design.md §5.2, §6.5). Body `{ chosen: <question row id> }`.
 *
 * The chat is the one in the path, which must be the creator's (not the open-chat pointer: a flip saved as
 * the creator leaves the chat must land in that chat, and the pointer has already moved). `chosen` must be a
 * version of that chat's newest question; already current → nothing is written. The choice is a
 * `turn-choice` row, stored without moving the chat up the history list (a flip is not a new message).
 */
import { createClient } from "@/lib/supabase/server";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { kcStamp } from "@/lib/kc/kc-stamp";
import { insertMessageOnce, loadMessages } from "@/lib/threads/messages";
import { parseTurnId } from "@/lib/threads/turn-ids";
import { resolveVersions } from "@/lib/threads/turn-versions";
import { turnChoiceBlock } from "@/lib/tools/blocks";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const guard = csrfGuard(request);
  if (guard) return guard;

  const { id: threadId } = await params;
  let body: { chosen?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    // refused below
  }
  // A question row id is a uuid the block schema accepts (the same check as a turn id).
  const chosen = parseTurnId(body.chosen);
  if (!threadId || !chosen) return Response.json({ error: "chosen is required" }, { status: 400 });

  const { data: thread } = await supabase.from("threads").select("id").eq("id", threadId).eq("user_id", user.id).maybeSingle();
  if (!thread) return Response.json({ error: "Not found" }, { status: 404 });

  const { last } = resolveVersions(await loadMessages(threadId));
  const at = last ? last.members.findIndex((m) => m.userRowId === chosen) : -1;
  if (!last || at < 0) return Response.json({ error: "not a version of the last turn" }, { status: 409 });
  if (at === last.current) return Response.json({ ok: true, written: false });

  await insertMessageOnce(crypto.randomUUID(), threadId, "assistant", [turnChoiceBlock(chosen)], kcStamp().kcGenVersion, {
    touchThread: false,
  });
  return Response.json({ ok: true, written: true });
}
```

- [ ] **Step 4: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/threads`
Expected: all PASS.

- [ ] **Step 5: Typecheck and commit**

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
git add src/app/api/threads/open/route.ts src/app/api/threads/open/__tests__/route.test.ts "src/app/api/threads/[id]/turn-choice"
git commit -m "feat(chat): send each turn's versions with the open thread; save a flip

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Turns with versions on the client, and which turn may be replaced

**Files:**
- Modify: `src/components/app/home/rehydrate-thread.ts` (`RehydrateMessage`, `RehydrateTurn`, `orderedTurns`)
- Create: `src/lib/thread-next/turn-text.ts`
- Modify: `src/components/thread-next/user-turn.tsx` (use `turn-text.ts`; keep exporting `isVideoFileName`)
- Create: `src/lib/thread-next/turn-ops.ts`
- Test: `src/components/app/home/__tests__/rehydrate-thread.test.ts` (append), `src/lib/thread-next/__tests__/turn-ops.test.ts` (create)

**Interfaces:**
- Produces:
  - `RehydrateMessage.versions?: { current: number; members: RehydrateMessage[][] }`
  - `RehydrateTurn.userMessageId?: string | null`, `RehydrateTurn.versions?: RehydrateTurn[]`,
    `RehydrateTurn.versionIndex?: number`
  - `isVideoFileName(text: string): boolean`, `isLinkTurn(text: string): boolean` (from `@/lib/thread-next/turn-text`)
  - from `@/lib/thread-next/turn-ops`: `CHAT_TURN_TYPES: ReadonlySet<string>`,
    `isReplaceable(turn: { userTurn?: string | null; userMessageId?: string | null; blocks: readonly unknown[] }): boolean`,
    `tryAgainSkillOf(blocks: readonly unknown[]): string | undefined`,
    `chooseVersion(turns: readonly RehydrateTurn[], userMessageId: string): RehydrateTurn[]`,
    `shownChoiceOf(turns: readonly RehydrateTurn[]): string | null`

- [ ] **Step 1: Write the failing tests**

Append to `src/components/app/home/__tests__/rehydrate-thread.test.ts`:

```ts
describe("orderedTurns with versions (chat regenerate and edit §6.1)", () => {
  const q = (id: string, text: string, replaces?: string) => ({ id, role: "user", blocks: [{ type: "markdown", props: replaces ? { text, replaces } : { text } }] });
  const a = (id: string, text: string) => ({ id, role: "assistant", blocks: [{ type: "markdown", props: { text } }] });

  it("each turn names its question's row; a turn with versions carries them all and the current index", () => {
    const v1 = [q("q1", "best time to post?"), a("a1", "Evenings.")];
    const v2 = [q("q2", "best time to post?", "q1"), a("a2", "Mornings.")];
    const turns = orderedTurns([q("q0", "x?"), a("a0", "X."), { ...v2[0]!, versions: { current: 1, members: [v1, v2] } }, v2[1]!]);
    expect(turns.map((t) => t.userMessageId)).toEqual(["q0", "q2"]);
    expect(turns[0]!.versions).toBeUndefined();
    expect(turns[1]!.versionIndex).toBe(1);
    expect(turns[1]!.versions!.map((v) => [v.userMessageId, v.userTurn, (v.blocks[0]!.props as { text: string }).text])).toEqual([
      ["q1", "best time to post?", "Evenings."],
      ["q2", "best time to post?", "Mornings."],
    ]);
    expect(turns[1]!.versions![0]!.blockOrigins).toEqual([{ messageId: "a1", index: 0 }]);
  });
});
```

(`orderedTurns` is already imported at the top of that file; if not, import it from `../rehydrate-thread`.)

```ts
// src/lib/thread-next/__tests__/turn-ops.test.ts
import { describe, expect, it } from "vitest";
import { chooseVersion, isReplaceable, shownChoiceOf, tryAgainSkillOf } from "@/lib/thread-next/turn-ops";
import type { RehydrateTurn } from "@/components/app/home/rehydrate-thread";

const md = (text: string) => ({ type: "markdown", props: { text } });
const runHeader = (skill: string) => ({ type: "run-header", props: { skill } });

describe("isReplaceable (§6.2)", () => {
  it("a typed question answered by the chat's own blocks", () => {
    expect(isReplaceable({ userTurn: "best time?", userMessageId: "q1", blocks: [md("Evenings.")] })).toBe(true);
    expect(isReplaceable({ userTurn: "hooks", userMessageId: "q1", blocks: [runHeader("hooks"), { type: "hook-card", props: {} }, md("Five.")] })).toBe(true);
    expect(isReplaceable({ userTurn: "best time?", userMessageId: "q1", blocks: [] })).toBe(true);
    expect(isReplaceable({ userTurn: "best time?", userMessageId: "q1", blocks: [md("part"), { type: "turn-status", props: { status: "stopped" } }] })).toBe(true);
  });

  it("not a video's turn, a link's turn, another door's answer, or a turn with no stored question", () => {
    expect(isReplaceable({ userTurn: "take 3.mp4", userMessageId: "q1", blocks: [] })).toBe(false);
    expect(isReplaceable({ userTurn: "https://www.tiktok.com/@a/video/1", userMessageId: "q1", blocks: [] })).toBe(false);
    expect(isReplaceable({ userTurn: "read my account", userMessageId: "q1", blocks: [{ type: "account-read", props: {} }] })).toBe(false);
    expect(isReplaceable({ userTurn: "remix", userMessageId: "q1", blocks: [{ type: "remix-card", props: {} }] })).toBe(false);
    expect(isReplaceable({ userTurn: "best time?", userMessageId: null, blocks: [md("x")] })).toBe(false);
    expect(isReplaceable({ userTurn: "  ", userMessageId: "q1", blocks: [md("x")] })).toBe(false);
  });
});

describe("tryAgainSkillOf (§5.1 step 5)", () => {
  it("the last run header's skill, when the chat can pin it", () => {
    expect(tryAgainSkillOf([runHeader("ideas"), runHeader("hooks")])).toBe("hooks");
    expect(tryAgainSkillOf([runHeader("script")])).toBe("script");
    expect(tryAgainSkillOf([runHeader("read")])).toBeUndefined();
    expect(tryAgainSkillOf([md("words")])).toBeUndefined();
  });
});

describe("chooseVersion and shownChoiceOf (§6.5)", () => {
  const v = (id: string, answer: string): RehydrateTurn => ({ userTurn: "best time?", userMessageId: id, blocks: [md(answer)] });
  const versions = [v("q1", "Evenings."), v("q2", "Mornings.")];
  const turns: RehydrateTurn[] = [v("q0", "X."), { ...versions[1]!, versions, versionIndex: 1 }];

  it("a flip shows another version of the last turn, keeping the versions", () => {
    const flipped = chooseVersion(turns, "q1");
    expect(flipped[1]).toEqual({ ...versions[0], versions, versionIndex: 0 });
    expect(flipped[0]).toBe(turns[0]);
    expect(chooseVersion(turns, "q2")).toBe(turns);
    expect(chooseVersion(turns, "nope")).toBe(turns);
  });

  it("the shown version of the last turn, whenever it has versions", () => {
    expect(shownChoiceOf(turns)).toBe("q2");
    expect(shownChoiceOf(chooseVersion(turns, "q1"))).toBe("q1");
    expect(shownChoiceOf([v("q0", "X.")])).toBeNull();
    expect(shownChoiceOf([])).toBeNull();
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/rehydrate-thread.test.ts src/lib/thread-next/__tests__/turn-ops.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/components/app/home/rehydrate-thread.ts`:
- `RehydrateMessage` gains:

```ts
  /**
   * Chat regenerate and edit (§6.1): on the current question of a turn with more than one version, every
   * version's rows (oldest first) and the current one's index, as `GET /api/threads/open` sends them.
   */
  versions?: { current: number; members: RehydrateMessage[][] };
```

- `RehydrateTurn` gains:

```ts
  /** The turn's question row id (`messages.id`), or null (no question, or a hand-built turn). */
  userMessageId?: string | null;
  /** Every version of this turn, oldest first (chat regenerate and edit); absent for a turn of one. */
  versions?: RehydrateTurn[];
  /** The index in `versions` of the version this turn is. */
  versionIndex?: number;
```

- In `orderedTurns`, the user branch builds the turn with its id and its versions:

```ts
    if (m.role === "user") {
      const props = (m.blocks ?? []).find((b) => b.type === "markdown")?.props as { text?: string } | undefined;
      current = {
        userTurn: typeof props?.text === "string" ? props.text : null,
        userMessageId: m.id ?? null,
        blocks: [],
        blockOrigins: [],
      };
      // A turn with versions (chat regenerate and edit §6.1): each version is built as a turn of its own.
      if (m.versions && m.versions.members.length > 1) {
        current.versions = m.versions.members.map((rows) => orderedTurns(rows)[0]!).filter(Boolean);
        current.versionIndex = m.versions.current;
      }
      turns.push(current);
    }
```

(The leading anonymous turn gets `userMessageId: null`.)

Create `src/lib/thread-next/turn-text.ts` by moving the two text rules out of `user-turn.tsx`:

```ts
/**
 * turn-text.ts — what a question's own text says about its turn (moved from `user-turn.tsx` so a pure module
 * can read it: chat regenerate and edit §6.2).
 */

/** A video file's name and nothing else ("take 3.mp4"): what a turn without words is stored as. */
const FILE_NAME = /^[^\n/\\]{1,200}\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i;
export const isVideoFileName = (text: string) => FILE_NAME.test(text.trim());

/**
 * A turn whose text is a link (a Simulate run from a TikTok link). A file name never holds a "/", so a file
 * turn is never taken for one.
 */
const LINK = /^(https?:\/\/)?[\w.-]+\.[a-z]{2,}\/\S*$/i;
export const isLinkTurn = (text: string) => LINK.test(text.trim());
```

In `user-turn.tsx`, delete `FILE_NAME`, `isVideoFileName`, `LINK`, `isLinkTurn` (keep their comments in
`turn-text.ts`), import `{ isLinkTurn, isVideoFileName } from "@/lib/thread-next/turn-text"`, and re-export
`export { isVideoFileName } from "@/lib/thread-next/turn-text";` so existing imports keep working.

Create `src/lib/thread-next/turn-ops.ts`:

```ts
/**
 * turn-ops.ts — Try again, Edit and the version arrows, as data (spec 2026-12-07-chat-regenerate-edit §6.2,
 * §6.5). Pure: the turn renderer and the composer both read it.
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

/** The skills a Try again may pin (§5.1 step 5): the generators a chip pins. */
const PINNABLE: ReadonlySet<string> = new Set(["hooks", "ideas", "script"]);

/** The skill a Try again pins: the turn's last run header's, when it is one the chat pins. */
export function tryAgainSkillOf(blocks: readonly unknown[]): string | undefined {
  let skill: string | undefined;
  for (const raw of blocks) {
    const b = raw as { type?: unknown; props?: { skill?: unknown } } | null;
    if (b?.type === "run-header" && typeof b.props?.skill === "string") skill = b.props.skill;
  }
  return skill && PINNABLE.has(skill) ? skill : undefined;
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
```

- [ ] **Step 4: Run the tests and the user-turn tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/rehydrate-thread.test.ts src/lib/thread-next/__tests__/turn-ops.test.ts src/components/thread-next/__tests__/user-turn.test.ts src/components/thread-next/__tests__/user-turn-view.test.tsx`
Expected: all PASS.

- [ ] **Step 5: Typecheck and commit**

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
git add src/components/app/home/rehydrate-thread.ts src/components/app/home/__tests__/rehydrate-thread.test.ts src/lib/thread-next/turn-text.ts src/lib/thread-next/turn-ops.ts src/lib/thread-next/__tests__/turn-ops.test.ts src/components/thread-next/user-turn.tsx
git commit -m "feat(chat): turns carry their versions; which turn may be tried again or edited

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The chat stream sends `replaces` and the shown version

**Files:**
- Modify: `src/hooks/queries/use-chat-stream.ts`
- Test: `src/hooks/queries/__tests__/use-chat-stream.replace.test.ts` (create)

**Interfaces:**
- Produces on `UseChatStreamReturn`: `replaces: string | null` (the version the run in flight replaces; cleared by
  `reset`), `chosenRef: React.MutableRefObject<string | null>` (the composer writes the shown version; `start` posts
  it as `chosen`, never on a resume); `start`'s `opts` gain `replaces?: string`.

- [ ] **Step 1: Write the failing test**

```ts
// src/hooks/queries/__tests__/use-chat-stream.replace.test.ts
// @vitest-environment happy-dom
/**
 * Try again and Edit through the chat stream (spec 2026-12-07-chat-regenerate-edit §6.7): `replaces` and the
 * shown version (`chosen`) ride on the request; a refused replacement is quiet; a cut-off replacement's Retry
 * continues it without `replaces`. Only `fetch` is faked.
 */
import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useChatStream } from "@/hooks/queries/use-chat-stream";
import { encodeSSE } from "@/test/fixtures/stage-events";

const sse = (frames: string[]) => {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        for (const f of frames) c.enqueue(encoder.encode(f));
        c.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );
};
const bodies = () => (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)));
const CUT = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

describe("useChatStream replace mode", () => {
  it("posts `replaces`, the skill and the shown version; keeps `replaces` until reset", async () => {
    global.fetch = vi.fn(async () => sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    result.current.chosenRef.current = "q1";
    await act(async () => void (await result.current.start("best time?", "tiktok", "hooks", { replaces: "q1" })));
    expect(bodies()[0]).toMatchObject({ ask: "best time?", skill: "hooks", replaces: "q1", chosen: "q1" });
    expect(result.current.replaces).toBe("q1");
    act(() => result.current.reset());
    expect(result.current.replaces).toBeNull();
  });

  it("a plain send carries the shown version only when there is one", async () => {
    global.fetch = vi.fn(async () => sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hi", "tiktok")));
    expect(bodies()[0]).not.toHaveProperty("chosen");
    expect(bodies()[0]).not.toHaveProperty("replaces");
    expect(result.current.replaces).toBeNull();
  });

  it("a resume never carries the shown version", async () => {
    global.fetch = vi.fn(async () => sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    result.current.chosenRef.current = "q1";
    await act(async () => void (await result.current.start("hooks", "tiktok", undefined, { resumeOf: CUT })));
    expect(bodies()[0]).not.toHaveProperty("chosen");
  });

  it("a replacement the route refuses (409) is quiet: no error, it ends as done", async () => {
    global.fetch = vi.fn(async () => new Response(JSON.stringify({ error: "nothing to replace" }), { status: 409 })) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("best time?", "tiktok", undefined, { replaces: "q1" })));
    expect(result.current.error).toBeNull();
    expect(result.current.isDone).toBe(true);
  });

  it("a cut-off replacement's Retry continues it, without `replaces`", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(sse([encodeSSE("meta", { coldStart: false, turnId: CUT }), encodeSSE("error", { message: "x", resumable: true })]))
      .mockResolvedValueOnce(sse([encodeSSE("done", {})])) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("best time?", "tiktok", undefined, { replaces: "q1" })));
    expect(result.current.cutOffTurnId).toBe(CUT);
    await act(async () => void (await result.current.retry()));
    expect(bodies()[1]).toMatchObject({ ask: "best time?", resumeOf: CUT });
    expect(bodies()[1]).not.toHaveProperty("replaces");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/hooks/queries/__tests__/use-chat-stream.replace.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

In `src/hooks/queries/use-chat-stream.ts`:

1. Import `type MutableRefObject` from `react`.
2. `UseChatStreamReturn` gains (with docs):

```ts
  /**
   * The question row of the version this run replaces (Try again or Edit, spec 2026-12-07-chat-regenerate-edit
   * §6.6), else null. Cleared by the next start and by reset().
   */
  replaces: string | null;
  /**
   * The version of the thread's last turn on screen (§6.5), written by the composer: every start posts it as
   * `chosen`, except a resume, which continues a turn as it stands. Null: none to name.
   */
  chosenRef: MutableRefObject<string | null>;
```

   and `start`'s `opts` type (interface and implementation) becomes
   `{ anchor?: string; cards?: string[]; resumeOf?: string; replaces?: string }`. Document `replaces` in `start`'s
   comment: "`replaces` is Try again or Edit: the question row of the version this run replaces. A replacement the
   route refuses (409: no longer the last turn) is quiet, as a resume is."

3. State: `const [replaces, setReplaces] = useState<string | null>(null);` and
   `const chosenRef = useRef<string | null>(null);`. `reset` adds `setReplaces(null);`. In `start`, next to
   `setResumeOf(resuming);` add `setReplaces(opts?.replaces ?? null);` and compute
   `const replacing = opts?.replaces ?? null; const chosen = resuming ? null : chosenRef.current;`.

4. The request body adds, after the `resumeOf` spread:

```ts
          ...(replacing ? { replaces: replacing } : {}),
          ...(chosen ? { chosen } : {}),
```

5. The 409 branch becomes `if (res.status === 409 && (resuming || replacing)) {` (comment: "a refused resume or
   replacement").

6. `retry`, for a cut-off run, drops `replaces`:

```ts
    if (cut) {
      // A cut-off replacement is continued as the turn it made: its version already exists.
      const { replaces: _replaced, ...riders } = last[3] ?? {};
      await start(last[0], last[1], last[2], { ...riders, resumeOf: cut });
    } else await start(...last);
```

7. Return `replaces` and `chosenRef`.

- [ ] **Step 4: Run the new test and every stream-hook test**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/hooks/queries/__tests__/use-chat-stream.replace.test.ts src/hooks/queries/__tests__/use-chat-stream.test.ts src/hooks/queries/__tests__/use-chat-stream.stop.test.ts src/hooks/queries/__tests__/use-chat-stream.steps.test.ts`
Expected: all PASS.

- [ ] **Step 5: Typecheck and commit**

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
git add src/hooks/queries/use-chat-stream.ts src/hooks/queries/__tests__/use-chat-stream.replace.test.ts
git commit -m "feat(chat): the chat stream sends \`replaces\` and the version on screen

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The action row and versions on screen

**Files:**
- Create: `src/lib/thread-next/turn-ops-context.ts`
- Create: `src/components/thread-next/turn-actions.tsx`
- Modify: `src/components/thread-next/answer-icons.tsx` (four glyphs)
- Modify: `src/components/thread-next/streamed-text.tsx` (Copy leaves it)
- Modify: `src/components/thread-next/thread-turn-next.tsx`
- Modify: `src/components/thread/thread-turn.tsx` (`ThreadTurnProps`, `LiveRun`)
- Modify: `src/components/thread/persisted-thread-stream.tsx`
- Modify: `src/app/(app)/dev/gallery/parts.tsx` (~line 578, `StreamedAnswer … copyText`)
- Test: `src/components/thread-next/__tests__/turn-actions.flag-on.test.tsx` (create); move the Copy cases out of
  `streamed-text.test.tsx` (see Step 4)

**Interfaces:**
- Consumes: `isReplaceable`, `tryAgainSkillOf` (Task 5); `RehydrateTurn` fields (Task 5).
- Produces:
  - `TurnOps` and `TurnOpsContext`, `useTurnOps()` from `@/lib/thread-next/turn-ops-context`:

```ts
export interface TurnOps {
  /** Re-run the last turn's shown version: its own ask, its skill pinned (§6.3). `versionCount`: its arrows' n while live. */
  tryAgain: (v: { userMessageId: string; ask: string; skill?: string; versionCount: number }) => void;
  /** Re-run it with new words, no pin (§6.4). */
  edit: (v: { userMessageId: string; text: string; versionCount: number }) => void;
  /** Show and save another version of the last turn (§6.5). */
  choose: (userMessageId: string) => void;
  /** A run is live: every turn's arrows are disabled. */
  busy: boolean;
}
```

  - `ThreadTurnProps` gains `userMessageId?: string | null`, `versions?: RehydrateTurn[]`, `versionIndex?: number`,
    `offerOps?: boolean`; `LiveRun` gains `versionCount?: number | null`.
  - `TurnActions({ copyText?, onTryAgain?, nav? })` from `@/components/thread-next/turn-actions`, with
    `nav: { index: number; count: number; onPrev?: () => void; onNext?: () => void } | null`.
  - Task 8 consumes, inside `thread-turn-next.tsx`'s turn body: `canReplace: boolean`, `tryAgain` (the once-per-burst
    Try again callback, or undefined) and `nextVersionCount: number` (how many versions the turn has, 1 for none).

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/thread-next/__tests__/turn-actions.flag-on.test.tsx
/** @vitest-environment happy-dom */
/**
 * The action row under a turn and its versions (spec 2026-12-07-chat-regenerate-edit §6.3, §6.5), through the
 * real `ThreadTurn` export. The composer's ops are a spy provider (the composer is Task 9's).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ThreadTurn, type ThreadTurnProps } from "@/components/thread/thread-turn";
import { TurnOpsContext, type TurnOps } from "@/lib/thread-next/turn-ops-context";
import type { RehydrateTurn } from "@/components/app/home/rehydrate-thread";
import { ACCOUNT_READ_FULL, MEAL_PREP_HOOKS } from "./fixtures/answers";

afterEach(cleanup);

const md = (text: string) => ({ type: "markdown", props: { text } });
const v = (id: string, ask: string, answer: string): RehydrateTurn => ({
  userTurn: ask,
  userMessageId: id,
  blocks: [md(answer)],
  blockOrigins: [{ messageId: `${id}-a`, index: 0 }],
});
function spyOps(busy = false): TurnOps {
  return { tryAgain: vi.fn(), edit: vi.fn(), choose: vi.fn(), busy };
}
function draw(props: Partial<ThreadTurnProps> & { blocks: unknown[] }, ops: TurnOps | null) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <TurnOpsContext.Provider value={ops}>
        <ThreadTurn showFollowups={false} {...props} />
      </TurnOpsContext.Provider>
    </QueryClientProvider>,
  );
}
const row = () => document.querySelector('[data-part="turn-actions"]') as HTMLElement | null;

describe("the action row", () => {
  it("under the last turn's answer: Copy and Try again; Try again re-runs it with its own ask", () => {
    const ops = spyOps();
    draw({ ...v("q1", "best time to post?", "Evenings."), offerOps: true }, ops);
    const actions = within(row()!);
    expect(actions.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    fireEvent.click(actions.getByRole("button", { name: "Try again" }));
    expect(ops.tryAgain).toHaveBeenCalledWith({ userMessageId: "q1", ask: "best time to post?", skill: undefined, versionCount: 2 });
  });

  it("a hooks turn's Try again pins hooks", () => {
    const ops = spyOps();
    draw(
      { userTurn: "hooks for meal prep", userMessageId: "q1", blocks: [{ type: "run-header", props: { skill: "hooks" } }, ...MEAL_PREP_HOOKS, md("Five hooks.")], offerOps: true },
      ops,
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(ops.tryAgain).toHaveBeenCalledWith(expect.objectContaining({ skill: "hooks" }));
  });

  it("no Try again on an earlier turn, on another door's answer, on a video's turn, or outside the composer", () => {
    const ops = spyOps();
    draw({ ...v("q1", "best time?", "Evenings."), offerOps: false }, ops);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    cleanup();
    draw({ userTurn: "read my account", userMessageId: "q1", blocks: [ACCOUNT_READ_FULL], offerOps: true }, ops);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    cleanup();
    draw({ userTurn: "take 3.mp4", userMessageId: "q1", blocks: [md("x")], offerOps: true }, ops);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    cleanup();
    draw({ ...v("q1", "best time?", "Evenings."), offerOps: true }, null);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("nothing while the answer streams", () => {
    draw({ userTurn: "best time?", blocks: [md("Even")], live: { skill: "chat", isStreaming: true, stages: [] } as ThreadTurnProps["live"], offerOps: true }, spyOps());
    expect(row()).toBeNull();
  });
});

describe("the versions", () => {
  const versions = [v("q1", "best time to post?", "Evenings."), v("q2", "best time to post?", "Mornings.")];

  it("on the last turn a flip is the choice: the composer is told, nothing is browsed here", () => {
    const ops = spyOps();
    draw({ ...versions[1]!, versions, versionIndex: 1, offerOps: true }, ops);
    expect(within(row()!).getByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next version" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(ops.choose).toHaveBeenCalledWith("q1");
    expect(screen.getByText("Mornings.")).toBeInTheDocument();
  });

  it("on an earlier turn the arrows browse it here, and the composer is not told", () => {
    const ops = spyOps();
    draw({ ...versions[1]!, versions, versionIndex: 1, offerOps: false }, ops);
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(screen.getByText("Evenings.")).toBeInTheDocument();
    expect(screen.queryByText("Mornings.")).toBeNull();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(ops.choose).not.toHaveBeenCalled();
  });

  it("an older version shown offers no Retry the rest, even when it was cut off", () => {
    const cut = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
    const cutV1: RehydrateTurn = { userTurn: "best time to post?", userMessageId: "q1", blocks: [md("Even"), { type: "turn-status", props: { status: "cut-off", turnId: cut } }] };
    draw({ ...cutV1, versions: [cutV1, versions[1]!], versionIndex: 0, offerOps: true, offerResume: true }, spyOps());
    expect(screen.getByText("The answer was cut off.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
  });

  it("disabled while a run is live", () => {
    draw({ ...versions[1]!, versions, versionIndex: 1, offerOps: false }, spyOps(true));
    expect(screen.getByRole("button", { name: "Previous version" })).toBeDisabled();
  });

  it("a live replacement shows its own count, both arrows disabled", () => {
    draw({ userTurn: "best time to post?", blocks: [md("Noon")], live: { skill: "chat", isStreaming: true, stages: [], versionCount: 3 } as ThreadTurnProps["live"] }, spyOps(true));
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous version" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next version" })).toBeDisabled();
  });
});
```

(Check `LiveRun`'s required fields in `thread-turn.tsx`; if the `as` cast is not enough for tsc, add the fields it
requires with empty values.)

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next/__tests__/turn-actions.flag-on.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

`src/lib/thread-next/turn-ops-context.ts`:

```ts
"use client";

/**
 * The thread's Try again, Edit and version choice (spec 2026-12-07-chat-regenerate-edit §6.3–§6.5), provided by
 * the composer above the thread. Outside it (a dev page) there is none: no Try again or Edit is drawn, and the
 * arrows browse.
 */
import { createContext, useContext } from "react";

export interface TurnOps {
  /** Re-run the last turn's shown version: its own ask, its skill pinned. `versionCount`: its arrows' n while live. */
  tryAgain: (v: { userMessageId: string; ask: string; skill?: string; versionCount: number }) => void;
  /** Re-run it with new words, no pin. */
  edit: (v: { userMessageId: string; text: string; versionCount: number }) => void;
  /** Show and save another version of the last turn. */
  choose: (userMessageId: string) => void;
  /** A run is live: every turn's arrows are disabled. */
  busy: boolean;
}

export const TurnOpsContext = createContext<TurnOps | null>(null);

export function useTurnOps(): TurnOps | null {
  return useContext(TurnOpsContext);
}
```

Add four glyphs to `src/components/thread-next/answer-icons.tsx`, in the file's style (and name them in its header
comment):

```tsx
/** Try again: an arrow turning back on itself. */
export const RetryIcon: ShellIcon = (props) => (
  <Glyph {...props}>
    <path d="M3 12a9 9 0 1 0 3-6.7" />
    <path d="M3 4v5h5" />
  </Glyph>
);

/** Edit: a pencil. */
export const PencilIcon: ShellIcon = (props) => (
  <Glyph {...props}>
    <path d="M4 20h4L19 9l-4-4L4 16v4z" />
    <path d="M13.5 6.5l4 4" />
  </Glyph>
);

/** The previous version. */
export const ChevronLeftIcon: ShellIcon = (props) => (
  <Glyph {...props}>
    <path d="M15 6l-6 6 6 6" />
  </Glyph>
);

/** The next version. */
export const ChevronRightIcon: ShellIcon = (props) => (
  <Glyph {...props}>
    <path d="M9 6l6 6-6 6" />
  </Glyph>
);
```

`src/components/thread-next/turn-actions.tsx`:

```tsx
"use client";

import { IconButton } from "@/components/ui/icon-button";

import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CopyIcon, RetryIcon } from "./answer-icons";
import { useCopyText } from "./sheet-actions";

/**
 * A turn's quiet actions (spec 2026-12-07-chat-regenerate-edit §6.3): Copy · Try again · ‹ k/n ›, under the
 * turn's last part and above the chips. As the film draws Copy (`.acts`): 34 targets in the muted ink, 8 to the
 * left so the first glyph lines up with the text, 4 up into the column's rhythm, the scale's 12 on hover, no
 * accent. A row with nothing in it is not drawn.
 */
export interface VersionNav {
  index: number;
  count: number;
  /** Absent: the arrow is disabled (the first version, a live run, a live replacement). */
  onPrev?: () => void;
  onNext?: () => void;
}

const ACTION = "h-[34px] w-[34px] rounded-lg text-foreground-muted disabled:opacity-40";

export function TurnActions({
  copyText,
  onTryAgain,
  nav,
}: {
  /** The turn's whole text (rulings 17); none while live or for a closing line under cards. */
  copyText?: string | null;
  onTryAgain?: () => void;
  nav?: VersionNav | null;
}) {
  const versions = nav && nav.count > 1 ? nav : null;
  if (!copyText && !onTryAgain && !versions) return null;
  return (
    <div data-part="turn-actions" className="-ml-2 -mt-1 flex items-center">
      {copyText ? <CopyAction text={copyText} /> : null}
      {onTryAgain ? (
        <IconButton surface="quiet" aria-label="Try again" title="Try again" onClick={onTryAgain} className={ACTION}>
          <RetryIcon aria-hidden size={18} />
        </IconButton>
      ) : null}
      {versions ? (
        <div role="group" aria-label="Versions" className="flex items-center">
          <IconButton surface="quiet" aria-label="Previous version" disabled={!versions.onPrev} onClick={versions.onPrev} className={ACTION}>
            <ChevronLeftIcon aria-hidden size={16} />
          </IconButton>
          <span className="min-w-[3ch] text-center text-caption tabular-nums text-foreground-muted">
            {versions.index + 1} / {versions.count}
          </span>
          <IconButton surface="quiet" aria-label="Next version" disabled={!versions.onNext} onClick={versions.onNext} className={ACTION}>
            <ChevronRightIcon aria-hidden size={16} />
          </IconButton>
        </div>
      ) : null}
    </div>
  );
}

/** Copy: its text; a check and "Copied" for a moment (`useCopyText`, as the script's Copy). */
function CopyAction({ text }: { text: string }) {
  const { copied, copy } = useCopyText(text);
  return (
    <>
      <IconButton surface="quiet" aria-label="Copy" onClick={copy} className={ACTION}>
        {copied ? <CheckIcon aria-hidden data-part="copied-mark" /> : <CopyIcon aria-hidden />}
      </IconButton>
      <span role="status" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </>
  );
}
```

`src/components/thread-next/streamed-text.tsx`: remove the `copyText` prop, `AnswerActions`, and the now-unused
imports (`IconButton`, `CheckIcon`, `CopyIcon`, `useCopyText`); the ended branch returns only the markdown wrapper.
Update the header comment: Copy lives in the turn's action row (`turn-actions.tsx`).

`src/components/thread/thread-turn.tsx`: `LiveRun` gains

```ts
  /** A live Try again or Edit (chat regenerate and edit §6.6): how many versions the turn will have; drawn as `n / n`, disabled. */
  versionCount?: number | null;
```

and `ThreadTurnProps` gains (import `RehydrateTurn` with `BlockOrigin`):

```ts
  /** The turn's question row id (chat regenerate and edit). */
  userMessageId?: string | null;
  /** Every version of this turn, oldest first; absent for a turn of one. */
  versions?: RehydrateTurn[];
  /** The index in `versions` of the version given as this turn. */
  versionIndex?: number;
  /**
   * New look: this turn may offer Try again and Edit, and its arrows choose (§6.2, §6.5): the thread's last
   * turn with no run in flight. Default false. `PersistedThreadStream` decides it.
   */
  offerOps?: boolean;
```

`src/components/thread-next/thread-turn-next.tsx`:

1. Rename the existing `export function ThreadTurnNext({...}: ThreadTurnProps)` to
   `function TurnBody({...}: ThreadTurnProps & { nav: VersionNav | null; nextVersionCount: number })`, destructuring
   also `userMessageId = null`, `offerOps = false`, `nav`, `nextVersionCount`.
2. Add the new export above it:

```tsx
/**
 * A turn and its versions (spec 2026-12-07-chat-regenerate-edit §6.5). The last turn's arrows choose (the
 * composer shows and saves the choice); any other turn's browse it here. The body is keyed by the version
 * shown, so a flip remounts it: no sheet, landing or Copy state carries from one version to another, and a
 * flip never plays the landing.
 */
export function ThreadTurnNext(props: ThreadTurnProps) {
  const ops = useTurnOps();
  const { versions, versionIndex = 0, offerOps = false, live } = props;
  const count = versions && versions.length > 1 ? versions.length : 0;
  const chooses = offerOps && !!ops;
  const [browsed, setBrowsed] = useState<number | null>(null);
  const shownIndex = count === 0 ? 0 : chooses ? versionIndex : (browsed ?? versionIndex);
  const shown = count > 0 && shownIndex !== versionIndex ? versions![shownIndex]! : null;
  // Retry the rest continues only the newest version (the route refuses an older one: a later question is
  // stored after it), so an older version shown offers none (§7).
  const newest = count === 0 || shownIndex === count - 1;
  const turn: ThreadTurnProps = shown
    ? {
        ...props,
        userTurn: shown.userTurn,
        blocks: shown.blocks,
        blockOrigins: shown.blockOrigins,
        userMessageId: shown.userMessageId ?? null,
        offerResume: !!props.offerResume && newest,
      }
    : { ...props, offerResume: !!props.offerResume && newest };
  const flip = (to: number) => {
    if (!chooses) return setBrowsed(to);
    const id = versions![to]?.userMessageId;
    if (id) ops!.choose(id);
  };
  const frozen = !!ops?.busy;
  const nav: VersionNav | null = live?.versionCount
    ? { index: live.versionCount - 1, count: live.versionCount }
    : count > 0
      ? {
          index: shownIndex,
          count,
          onPrev: !frozen && shownIndex > 0 ? () => flip(shownIndex - 1) : undefined,
          onNext: !frozen && shownIndex < count - 1 ? () => flip(shownIndex + 1) : undefined,
        }
      : null;
  return <TurnBody key={turn.userMessageId ?? "turn"} {...turn} nav={nav} nextVersionCount={count || 1} />;
}
```

   Imports: `useTurnOps` from `@/lib/thread-next/turn-ops-context`; `isReplaceable`, `tryAgainSkillOf` from
   `@/lib/thread-next/turn-ops`; `TurnActions, type VersionNav` from `./turn-actions`.

3. In `TurnBody`, after `retryCutOff`, add:

```tsx
  // Try again (§6.2, §6.3): the thread's last turn, nothing live, a typed question, only the chat's blocks.
  const ops = useTurnOps();
  const canReplace = !!ops && offerOps && !live && isReplaceable({ userTurn, userMessageId, blocks });
  // A version with no answer is answered in place (§5.1 step 4): its count does not grow.
  const replaceCount = blocks.length === 0 ? nextVersionCount : nextVersionCount + 1;
  const tryAgain = useOncePerBurst(
    canReplace
      ? () => ops!.tryAgain({ userMessageId: userMessageId!, ask: userTurn!.trim(), skill: tryAgainSkillOf(blocks), versionCount: replaceCount })
      : undefined,
  );
```

4. Copy moves to the row: `PartView` loses its `copyText` prop (and passes none to `StreamedAnswer`); delete
   `copyText={part === lastText ? copyText : null}` at the call site. Keep the `texts`/`lastText`/`copyText`
   computation (it feeds the row).

5. Build the row and put it in the landing group, after the cut-off line and before the chips:

```tsx
  const actions =
    copyText || tryAgain || (nav && nav.count > 1) ? <TurnActions copyText={copyText} onTryAgain={tryAgain} nav={nav} /> : null;
```

   Change the group's condition to `(shown.length > 0 || chips || cutOff || actions)` and, inside it, after the
   `{cutOff && …}` element:

```tsx
              {actions && (
                // The turn's quiet actions (§6.3), one place before the chips in a landing.
                <div className="land" style={landStyle(Math.max(0, chipsLand - 1))}>
                  {actions}
                </div>
              )}
```

   `hasAssistantContent` becomes `shown.length > 0 || waitFor !== null || hasError || !!actions`.

6. Update the file's header comment: "Copy under the last text part" → "the turn's action row (Copy · Try again ·
   ‹ k/n ›, `TurnActions`) under its parts, above the chips; versions (chat regenerate and edit)".

`src/components/thread/persisted-thread-stream.tsx`: after `resumeOn`, add

```ts
  // Try again and Edit (chat regenerate and edit §6.2) on the thread's last turn only, and not while a run is
  // in flight or the video turn follows the history: the rule of Retry the rest.
  const opsOn = (i: number) => !liveTurn && !tail && i === persistedTurns.length - 1;
```

and pass to each persisted `<ThreadTurn>`: `userMessageId={turn.userMessageId ?? null}`, `versions={turn.versions}`,
`versionIndex={turn.versionIndex}`, `offerOps={opsOn(i)}`.

`src/app/(app)/dev/gallery/parts.tsx` (~578): `return <StreamedAnswer text={PROSE} live={false} copyText={PROSE} />;`
becomes

```tsx
      return (
        <>
          <StreamedAnswer text={PROSE} live={false} />
          <TurnActions copyText={PROSE} />
        </>
      );
```

with `import { TurnActions } from "@/components/thread-next/turn-actions";`.

- [ ] **Step 4: Move the Copy cases and run the thread tests**

In `src/components/thread-next/__tests__/streamed-text.test.tsx`, the cases that render `StreamedAnswer` with
`copyText` (search `Copy`) now belong to `TurnActions`: move each into a `describe("TurnActions Copy", …)` block in
`turn-actions.flag-on.test.tsx`, rendering `<TurnActions copyText={…} />` with the same expectations; leave the
"no Copy while it streams" case asserting `StreamedAnswer` draws no Copy.

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next src/components/thread "src/app/(app)/dev"`
Expected: all PASS. The Copy cases in `thread-turn-next.flag-on.test.tsx` (search `Copy`) should pass unchanged:
Copy still sits under a text-last turn, once per turn. If one asserts Copy's DOM parent, update it to the row
(`[data-part="turn-actions"]`) and say so in your report.

- [ ] **Step 5: Typecheck and commit**

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
git add src/lib/thread-next/turn-ops-context.ts src/components/thread-next src/components/thread/thread-turn.tsx src/components/thread/persisted-thread-stream.tsx "src/app/(app)/dev/gallery/parts.tsx"
git commit -m "feat(chat): an action row under each turn — Copy, Try again, versions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Edit the last question in its bubble

**Files:**
- Modify: `src/components/thread-next/user-turn.tsx` (`NextUserTurn`)
- Modify: `src/components/thread/thread-shell.tsx` (`ThreadUserTurn` passes `onEdit`)
- Modify: `src/components/thread-next/thread-turn-next.tsx` (`TurnBody` wires `onEdit`)
- Test: `src/components/thread-next/__tests__/user-turn-edit.flag-on.test.tsx` (create)

**Interfaces:**
- Consumes: `canReplace`, `tryAgain`, `nextVersionCount`, `useTurnOps` (Task 7); `PencilIcon` (Task 7).
- Produces: `NextUserTurn({ text, video?, fileTile?, onEdit?: (text: string) => void })`;
  `ThreadUserTurn({ …, onEdit? })`.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/thread-next/__tests__/user-turn-edit.flag-on.test.tsx
/** @vitest-environment happy-dom */
/** Edit in the bubble (spec 2026-12-07-chat-regenerate-edit §6.4). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { NextUserTurn } from "../user-turn";
import { ThreadTurn } from "@/components/thread/thread-turn";
import { TurnOpsContext, type TurnOps } from "@/lib/thread-next/turn-ops-context";

afterEach(cleanup);

const box = () => screen.getByRole("textbox", { name: "Edit your message" }) as HTMLTextAreaElement;

describe("the edit box", () => {
  it("no pencil without an edit to make", () => {
    render(<NextUserTurn text="best time to post?" />);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("Edit opens the box prefilled and focused; Esc puts the bubble back, sends nothing, and returns focus", () => {
    const onEdit = vi.fn();
    render(<NextUserTurn text="best time to post?" onEdit={onEdit} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(box().value).toBe("best time to post?");
    expect(document.activeElement).toBe(box());
    expect(box().maxLength).toBe(2000);
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Edit your message" })).toBeNull();
    expect(screen.getByText("best time to post?")).toBeInTheDocument();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("Enter sends the new words; Shift+Enter is a new line; Cancel sends nothing", () => {
    const onEdit = vi.fn();
    render(<NextUserTurn text="best time to post?" onEdit={onEdit} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(box(), { target: { value: "best time on weekends?" } });
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
    expect(onEdit).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onEdit).toHaveBeenCalledWith("best time on weekends?");
    expect(screen.queryByRole("textbox", { name: "Edit your message" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(box(), { target: { value: "something else" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("an empty box cannot send", () => {
    const onEdit = vi.fn();
    render(<NextUserTurn text="best time to post?" onEdit={onEdit} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(box(), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(onEdit).not.toHaveBeenCalled();
  });
});

describe("Edit on the thread's last turn", () => {
  const ops = (): TurnOps => ({ tryAgain: vi.fn(), edit: vi.fn(), choose: vi.fn(), busy: false });
  const draw = (o: TurnOps, offerOps: boolean) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TurnOpsContext.Provider value={o}>
          <ThreadTurn
            userTurn="hooks for meal prep"
            userMessageId="q1"
            blocks={[{ type: "run-header", props: { skill: "hooks" } }, { type: "markdown", props: { text: "Five hooks." } }]}
            offerOps={offerOps}
            showFollowups={false}
          />
        </TurnOpsContext.Provider>
      </QueryClientProvider>,
    );

  it("new words are an Edit: no pin, one version more", () => {
    const o = ops();
    draw(o, true);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(box(), { target: { value: "hooks for night shifts" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(o.edit).toHaveBeenCalledWith({ userMessageId: "q1", text: "hooks for night shifts", versionCount: 2 });
  });

  it("unchanged words send as Try again, its skill pinned", () => {
    const o = ops();
    draw(o, true);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(o.tryAgain).toHaveBeenCalledWith(expect.objectContaining({ userMessageId: "q1", ask: "hooks for meal prep", skill: "hooks" }));
    expect(o.edit).not.toHaveBeenCalled();
  });

  it("no pencil on an earlier turn", () => {
    draw(ops(), false);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next/__tests__/user-turn-edit.flag-on.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

In `src/components/thread-next/user-turn.tsx`, `NextUserTurn` gains `onEdit?: (text: string) => void` and the edit
state. Add to its doc comment: "With `onEdit` (the thread's last turn, chat regenerate and edit §6.4): a quiet Edit
under the bubble, shown on hover and focus with a fine pointer and always with a coarse one; pressed, the bubble
becomes a text box of its shape, with Cancel and Send."

```tsx
const EDIT_MAX = 2000; // the chat route's MAX_MESSAGE_LENGTH

export function NextUserTurn({ text, video, fileTile = false, onEdit }: { text: string; video?: UserTurnVideo | null; fileTile?: boolean; onEdit?: (text: string) => void }) {
  const hasTile = …; // unchanged
  const tileOnly = …; // unchanged
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const pencilRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // The box grows with its words, as the bubble did.
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft, editing]);
  useEffect(() => {
    if (!editing) return;
    const el = boxRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);
  const cancel = () => {
    setEditing(false);
    setDraft(text);
    requestAnimationFrame(() => pencilRef.current?.focus());
  };
  const send = () => {
    const t = draft.trim();
    if (!t) return;
    setEditing(false);
    onEdit?.(t);
  };

  return (
    <div className="group/ask -mb-0.5 mt-3.5 flex flex-col items-end first:mt-0">
      <h2 className="sr-only">You</h2>
      {hasTile && …}
      {editing ? (
        <div className="flex w-full flex-col items-end gap-2">
          <textarea
            ref={boxRef}
            aria-label="Edit your message"
            value={draft}
            maxLength={EDIT_MAX}
            rows={1}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                cancel();
              } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            className="w-full resize-none rounded-3xl rounded-br-sm bg-surface-sunken px-[15px] pb-[11px] pt-2.5 text-ui text-foreground outline-none"
          />
          <div className="flex gap-2">
            <Button variant="quiet" size="sm" onClick={cancel}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={send} disabled={!draft.trim()}>
              Send
            </Button>
          </div>
        </div>
      ) : tileOnly ? (
        /* unchanged file-name <p> */
      ) : (
        /* unchanged bubble <p> */
      )}
      {onEdit && !editing ? (
        // From a fine pointer it waits for the question (hover or focus), hidden and not pressable while hidden;
        // on touch it is always there (the library row menu's rule, row-menu-layer.tsx).
        <IconButton
          ref={pencilRef}
          surface="quiet"
          aria-label="Edit"
          title="Edit"
          onClick={() => {
            setDraft(text);
            setEditing(true);
          }}
          className="mt-1 h-[34px] w-[34px] rounded-lg text-foreground-muted pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover/ask:pointer-events-auto pointer-fine:group-hover/ask:opacity-100 pointer-fine:group-focus-within/ask:pointer-events-auto pointer-fine:group-focus-within/ask:opacity-100"
        >
          <PencilIcon aria-hidden size={16} />
        </IconButton>
      ) : null}
    </div>
  );
}
```

Imports: `useEffect, useLayoutEffect, useRef` (with `useState`) from `react`; `Button` from `@/components/ui/button`;
`IconButton` from `@/components/ui/icon-button`; `PencilIcon` from `./answer-icons`. Check `IconButton` forwards
`ref` (it is a `forwardRef`; `icon-button.tsx:22`).

In `src/components/thread/thread-shell.tsx`, `ThreadUserTurn` takes `onEdit?: (text: string) => void` (doc: "New look
only: the thread's last question can be edited (chat regenerate and edit)") and passes it to `NextUserTurn` (not to
`NextUserTurnFromFile`, and not in the legacy branch).

In `thread-turn-next.tsx` `TurnBody`, after `tryAgain`:

```tsx
  // Edit (§6.4): new words re-run the turn with no pin; the same words are a Try again.
  const onEdit = canReplace
    ? (text: string) => {
        const t = text.trim();
        if (!t) return;
        if (t === userTurn!.trim()) tryAgain?.();
        else ops!.edit({ userMessageId: userMessageId!, text: t, versionCount: nextVersionCount + 1 });
      }
    : undefined;
```

and the question line becomes
`<ThreadUserTurn text={userTurn.trim()} video={videoOfTurn(blocks)} onEdit={onEdit} />`.

- [ ] **Step 4: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next src/components/thread`
Expected: all PASS (including `thread-next-guard.test.ts`).

- [ ] **Step 5: Typecheck and commit**

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
git add src/components/thread-next/user-turn.tsx src/components/thread/thread-shell.tsx src/components/thread-next/thread-turn-next.tsx src/components/thread-next/__tests__/user-turn-edit.flag-on.test.tsx
git commit -m "feat(chat): edit the last question in its bubble

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: The composer runs the replacement and saves the choice

**Files:**
- Create: `src/hooks/use-turn-choice.ts`
- Modify: `src/components/app/home/composer.tsx`
- Test: `src/hooks/__tests__/use-turn-choice.test.ts` (create)
- Test: `src/components/app/home/__tests__/composer-regenerate.flag-on.test.tsx` (create)

**Interfaces:**
- Consumes: `TurnOpsContext`, `type TurnOps` (Task 7); `chooseVersion`, `shownChoiceOf` (Task 5);
  `chat.replaces`, `chat.chosenRef` (Task 6); `LiveRun.versionCount` (Task 7).
- Produces: `TURN_CHOICE_SETTLE_MS = 600` and `useTurnChoice(threadId: string | null): { save(chosen: string): void; flush(): void }`
  from `@/hooks/use-turn-choice`.

- [ ] **Step 1: Write the failing hook test**

```ts
// src/hooks/__tests__/use-turn-choice.test.ts
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { TURN_CHOICE_SETTLE_MS, useTurnChoice } from "@/hooks/use-turn-choice";

const posts = () => (global.fetch as ReturnType<typeof vi.fn>).mock.calls.map((c) => [String(c[0]), JSON.parse(String((c[1] as RequestInit).body))]);

beforeEach(() => {
  vi.useFakeTimers();
  global.fetch = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
});
afterEach(() => vi.useRealTimers());

describe("useTurnChoice (chat regenerate and edit §6.5)", () => {
  it("saves the last flip once flips have stopped for 600 ms", () => {
    const { result } = renderHook(() => useTurnChoice("t1"));
    act(() => result.current.save("q1"));
    act(() => result.current.save("q2"));
    act(() => vi.advanceTimersByTime(TURN_CHOICE_SETTLE_MS - 1));
    expect(posts()).toEqual([]);
    act(() => vi.advanceTimersByTime(1));
    expect(posts()).toEqual([["/api/threads/t1/turn-choice", { chosen: "q2" }]]);
  });

  it("leaving the chat sends what is pending to that chat at once", () => {
    const { result, rerender } = renderHook(({ id }) => useTurnChoice(id), { initialProps: { id: "t1" as string | null } });
    act(() => result.current.save("q1"));
    rerender({ id: "t2" });
    expect(posts()).toEqual([["/api/threads/t1/turn-choice", { chosen: "q1" }]]);
  });

  it("unmounting sends what is pending; no chat, nothing", () => {
    const { result, unmount } = renderHook(() => useTurnChoice("t1"));
    act(() => result.current.save("q1"));
    unmount();
    expect(posts()).toHaveLength(1);
    const none = renderHook(() => useTurnChoice(null));
    act(() => none.result.current.save("q1"));
    act(() => vi.advanceTimersByTime(TURN_CHOICE_SETTLE_MS));
    expect(posts()).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run it to see it fail, then implement the hook**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/hooks/__tests__/use-turn-choice.test.ts` → FAIL.

```ts
// src/hooks/use-turn-choice.ts
"use client";

/**
 * useTurnChoice — saves the version of a chat's last turn the creator flipped to (spec
 * 2026-12-07-chat-regenerate-edit §6.5): once flips have stopped for `TURN_CHOICE_SETTLE_MS`, and at once
 * when the chat is left (a new thread id) or the composer unmounts, to the chat it was made in. A failed save
 * is quiet: the next send carries the choice anyway (`chosen`).
 */
import { useCallback, useEffect, useRef } from "react";

export const TURN_CHOICE_SETTLE_MS = 600;

export function useTurnChoice(threadId: string | null): { save: (chosen: string) => void; flush: () => void } {
  const pending = useRef<{ threadId: string; chosen: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = null;
    if (!p) return;
    void fetch(`/api/threads/${encodeURIComponent(p.threadId)}/turn-choice`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chosen: p.chosen }),
      keepalive: true,
    }).catch(() => undefined);
  }, []);

  const save = useCallback(
    (chosen: string) => {
      if (!threadId) return;
      if (pending.current && pending.current.threadId !== threadId) flush();
      pending.current = { threadId, chosen };
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(flush, TURN_CHOICE_SETTLE_MS);
    },
    [threadId, flush],
  );

  // Leaving the chat (a new id) or unmounting sends what is pending, to the chat it was made in.
  useEffect(() => flush, [threadId, flush]);

  return { save, flush };
}
```

Run the test again → PASS.

- [ ] **Step 3: Write the failing composer test**

Model it on `src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx`: copy its header mocks
(`next/navigation`, `@/lib/supabase/client`, the three flags), its `beforeEach` fetch router (with `calls`, `stops`,
`streams`, `threadFixture`), `requests`, `bodyOf`, `field`, `inField`, `text`, `send`, `settle`, `renderComposer`
and `sse` helpers verbatim, then:

```tsx
const at = "2026-11-21T00:00:00.000Z";
const q = (id: string, words: string, replaces?: string) => ({
  id,
  thread_id: "t1",
  role: "user",
  blocks: [{ type: "markdown", props: replaces ? { text: words, replaces } : { text: words } }],
  created_at: at,
});
const a = (id: string, words: string) => ({ id, thread_id: "t1", role: "assistant", blocks: [{ type: "markdown", props: { text: words } }], created_at: at });
const ASK = "best time to post?";
/** One finished turn. */
const oneVersion = () => ({ threadId: "t1", messages: [q("q1", ASK), a("a1", "Evenings.")], simSeals: {} });
/** The turn after a Try again, as the open route sends it: the current question carries every version. */
const twoVersions = (current: 0 | 1 = 1) => {
  const v1 = [q("q1", ASK), a("a1", "Evenings.")];
  const v2 = [q("q2", ASK, "q1"), a("a2", "Mornings.")];
  const cur = current === 1 ? v2 : v1;
  return { threadId: "t1", messages: [{ ...cur[0]!, versions: { current, members: [v1, v2] } }, cur[1]!], simSeals: {} };
};
/** A stream the test drives frame by frame. */
function liveStream() {
  const encoder = new TextEncoder();
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
  return {
    response: { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response,
    send: (event: string, data: unknown) => ctl.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)),
    close: () => ctl.close(),
  };
}
const answerCount = (words: string) => threadText().split(words).length - 1;

describe("Try again on the last answer (chat regenerate and edit §6.3, §6.6)", () => {
  it("re-runs the turn in place: the old answer hidden while the new one streams, the question once; after the fold, 2 / 2", async () => {
    threadFixture = oneVersion();
    const s = liveStream();
    streams["/api/tools/chat"] = () => s.response;
    await renderComposer();
    await screen.findByText("Evenings.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    expect(bodyOf(requests("/api/tools/chat")[0]!)).toEqual({ ask: ASK, platform: "tiktok", turnId: expect.any(String), replaces: "q1" });
    await act(async () => s.send("token", { delta: "Mornings." }));
    await waitFor(() => expect(threadText()).toContain("Mornings."));
    expect(answerCount("Evenings.")).toBe(0);
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(screen.getByText("2 / 2")).toBeInTheDocument();

    threadFixture = twoVersions();
    await act(async () => {
      s.send("done", {});
      s.close();
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Previous version" })).toBeEnabled());
    expect(answerCount("Mornings.")).toBe(1);
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
  });

  it("a replacement the route refuses (409) is quiet: no error, the thread is read again", async () => {
    threadFixture = oneVersion();
    streams["/api/tools/chat"] = () => ({ ok: false, status: 409, json: async () => ({ error: "nothing to replace" }) }) as unknown as Response;
    await renderComposer();
    await screen.findByText("Evenings.");
    const reads = requests("/api/threads/open").length;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(reads));
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(answerCount("Evenings.")).toBe(1);
  });

  it("Stop during a replacement: once a read brings the row its Stop saved, the stopped version is drawn once, in place", async () => {
    threadFixture = oneVersion();
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: "Morn" }]], true);
    await renderComposer();
    await screen.findByText("Evenings.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(threadText()).toContain("Morn"));
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
    await waitFor(() => expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull());
    await settle();
    const turnId = bodyOf(requests("/api/tools/chat")[0]!).turnId as string;
    // The route's rows for the stopped version: its question, its words, its Stop (named by its turn id), and
    // the row of the read that brings them (an evidence drop, which reads the thread without a chat send).
    const v1 = [q("q1", ASK), a("a1", "Evenings.")];
    const v2 = [
      q("q2", ASK, "q1"),
      a("a2", "Morn"),
      { id: "s2", thread_id: "t1", role: "assistant", blocks: [{ type: "turn-status", props: { status: "stopped", turnId } }], created_at: at },
    ];
    threadFixture = {
      threadId: "t1",
      messages: [{ ...v2[0]!, versions: { current: 1, members: [v1, v2] } }, v2[1]!, v2[2]!, a("m9", "Read your chat.")],
      simSeals: {},
    };
    fireEvent.change(evidenceInput(), { target: { files: [new File(["me: hi"], "chat.txt", { type: "text/plain" })] } });
    fireEvent.click(send());
    expect(await screen.findByText("Read your chat.")).toBeInTheDocument();
    await settle();

    // In history now (its Stop's row): the live turn gave way, the turn shows its stopped version once.
    expect(screen.getByText("Stopped")).toBeInTheDocument();
    expect(answerCount("Morn")).toBe(1);
    expect(answerCount("Evenings.")).toBe(0);
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
  });
});

describe("Edit the last question (§6.4)", () => {
  it("the new words are posted with `replaces` and no skill", async () => {
    threadFixture = oneVersion();
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: "Saturdays." }], ["done", {}]], false);
    await renderComposer();
    await screen.findByText("Evenings.");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Edit your message" }), { target: { value: "best time on weekends?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    expect(bodyOf(requests("/api/tools/chat")[0]!)).toEqual({ ask: "best time on weekends?", platform: "tiktok", turnId: expect.any(String), replaces: "q1" });
  });
});

describe("the arrows on the last turn (§6.5)", () => {
  it("a flip is drawn at once, saved once it settles, and the next send carries it", async () => {
    threadFixture = twoVersions(1);
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: "Weekends too." }], ["done", {}]], false);
    await renderComposer();
    await screen.findByText("Mornings.");
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(await screen.findByText("Evenings.")).toBeInTheDocument();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    await waitFor(() => expect(requests("/api/threads/t1/turn-choice")).toHaveLength(1), { timeout: 2000 });
    expect(bodyOf(requests("/api/threads/t1/turn-choice")[0]!)).toEqual({ chosen: "q1" });

    fireEvent.change(text(), { target: { value: "and on weekends?" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    expect(bodyOf(requests("/api/tools/chat")[0]!)).toMatchObject({ ask: "and on weekends?", chosen: "q1" });
  });
});
```

(`threadText` and `evidenceInput` are in the copied helpers.) Run:
`NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/composer-regenerate.flag-on.test.tsx`
Expected: FAIL (no Try again: no ops provider).

- [ ] **Step 4: Implement in the composer**

In `src/components/app/home/composer.tsx` (read each region before editing; anchors are quoted):

1. Imports: `TurnOpsContext, type TurnOps` from `@/lib/thread-next/turn-ops-context`; `chooseVersion, shownChoiceOf`
   from `@/lib/thread-next/turn-ops`; `useTurnChoice` from `@/hooks/use-turn-choice`.

2. Right after `sendChatFollowup` (the `useCallback` ending `[chat, platform, showSentTurn, sendOrHold, setLastUserTurn],`), add:

```tsx
  // ── Try again, Edit and the version arrows (spec 2026-12-07-chat-regenerate-edit §6.3–§6.6) ──
  // A replacement is a chat send naming the version it replaces (`replaces`): the turn re-runs in place,
  // held like a chip while the last stream closes. `versionCount` is the arrows' n while it runs (one more
  // than the turn has, or as many when it answers a failed version in place).
  const [replaceVersionCount, setReplaceVersionCount] = useState<number | null>(null);
  const replaceLastTurn = useCallback(
    (replaces: string, ask: string, versionCount: number, skill?: string) => {
      const t = ask.trim();
      if (!t) return;
      sendOrHold(() => {
        showSentTurn();
        setLastUserTurn(t);
        setReplaceVersionCount(versionCount);
        chat.reset();
        void chat.start(t, platform, skill, { replaces });
      });
    },
    [chat, platform, showSentTurn, sendOrHold, setLastUserTurn],
  );
  // A flip of the last turn's arrows: drawn at once, saved once flips settle (`useTurnChoice`), and named by
  // every chat send meanwhile (`chat.chosenRef`, kept below).
  const { save: saveTurnChoice } = useTurnChoice(openThreadId);
  const chooseLastVersion = useCallback(
    (userMessageId: string) => {
      setPersistedChatTurns((turns) => chooseVersion(turns, userMessageId));
      saveTurnChoice(userMessageId);
    },
    [saveTurnChoice],
  );
  // The version of the last turn on screen, for every chat send (`chosen`). Before paint, so no send reads
  // a stale one.
  const chosenRef = chat.chosenRef;
  useLayoutEffect(() => {
    chosenRef.current = shownChoiceOf(persistedChatTurns);
  }, [persistedChatTurns, chosenRef]);
```

   (`openThreadId`, `setPersistedChatTurns` and `persistedChatTurns` are declared earlier in the component.)

3. The stopped-tail effect's `stoppedResumeTurn` (anchor: `const stoppedResumeTurn = activeRun?.stream === "chat" && chat.resumeOf ? chat.turnId : null;`)
   becomes:

```tsx
  // …and a stopped Try again or Edit (chat regenerate and edit §6.6): it adds no turn and its words can equal
  // the version it replaces, so it is in once a read brings the row its Stop saved, named by its turn id.
  const stoppedResumeTurn = activeRun?.stream === "chat" && (chat.resumeOf || chat.replaces) ? chat.turnId : null;
```

   and add one sentence to the comment block above it saying so.

4. `persistedStreamTurns` (anchor: `const persistedStreamTurns = persistedChatTurns;`) becomes:

```tsx
  // A live Try again or Edit (§6.6) draws in place of the turn it replaces: that turn is not drawn while the
  // replacement owns the live slot. The fold (or a stopped replacement's reset) brings it back, on its new
  // version.
  const replacingId = activeRun?.stream === "chat" ? chat.replaces : null;
  const lastPersisted = persistedChatTurns[persistedChatTurns.length - 1];
  const replacingLast =
    !!replacingId && !!lastPersisted && (lastPersisted.versions ?? [lastPersisted]).some((v) => v.userMessageId === replacingId);
  const persistedStreamTurns = replacingLast ? persistedChatTurns.slice(0, -1) : persistedChatTurns;
```

   `persistedStreamTurns` is used further down (`liveTurn`, `PersistedThreadStream`); `historyNamesTurn` and the
   stopped/cut-off effects keep reading `persistedChatTurns`. If this block sits after a place that reads
   `persistedStreamTurns`, move it up so it is declared first.

5. In `liveTurn.live` (anchor: `cutOff: liveCutOff,`), add:

```tsx
          // A live Try again or Edit: its arrows at n / n, disabled (§6.6).
          versionCount: replacingId ? replaceVersionCount : null,
```

6. Right after `const testSubmitPending = …;`, add:

```tsx
  // The thread's Try again, Edit and version choice (§6.3–§6.5), for the turn renderer. Busy (every arrow
  // disabled) while any run is live, the video's included. Flag off: none.
  const turnOps = useMemo<TurnOps | null>(
    () =>
      NEW_LOOK_ENABLED
        ? {
            tryAgain: ({ userMessageId, ask, skill, versionCount }) => replaceLastTurn(userMessageId, ask, versionCount, skill),
            edit: ({ userMessageId, text, versionCount }) => replaceLastTurn(userMessageId, text, versionCount),
            choose: chooseLastVersion,
            busy: isAnyStreaming || testSubmitPending,
          }
        : null,
    [replaceLastTurn, chooseLastVersion, isAnyStreaming, testSubmitPending],
  );
```

   (Check `testSubmitPending` is a boolean; coerce with `!!` if not.)

7. Wrap the thread stream: inside `<FollowupContext.Provider value={sendChatFollowup}>`, put
   `<TurnOpsContext.Provider value={turnOps}>` around the children it already has, closing before
   `</FollowupContext.Provider>`.

- [ ] **Step 5: Run the composer tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/composer-regenerate.flag-on.test.tsx src/hooks/__tests__/use-turn-choice.test.ts`
Expected: PASS. Then every composer test (they share the renderer):
`NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home src/components/thread src/components/thread-next`
Expected: all PASS. A failure in a file you did not touch: run that file alone twice (the suite flakes 0-7 tests
under load). If it still fails, check whether it can reach your diff at all; report it with its output and do not
"fix" unrelated tests.

- [ ] **Step 6: Typecheck and commit**

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
git add src/hooks/use-turn-choice.ts src/hooks/__tests__/use-turn-choice.test.ts src/components/app/home/composer.tsx src/components/app/home/__tests__/composer-regenerate.flag-on.test.tsx
git commit -m "feat(chat): Try again and Edit re-run the last turn in place; a flip is saved

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Verify and ship (the controller, not a sub-agent)

- [ ] **Step 1:** Whole-branch review (Opus reviewer over `git diff main...HEAD`), one fix wave.
- [ ] **Step 2:** `node node_modules/typescript/bin/tsc --noEmit -p .` — clean.
- [ ] **Step 3:** Full suite: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run` (in the
  background; >2 min). Report failures with output; check each against `main`.
- [ ] **Step 4:** `rm -rf .next && node node_modules/next/dist/bin/next build` — Ready.
- [ ] **Step 5:** Live run on a local dev server (new look on, `LIVE_SCRAPE_DEFAULT=false ENGINE_GUESS_PIN=false`,
  `APIFY_TOKEN` unset, env from `~/virtuna-v1.1/.env.local`), signed in with a minted session
  (`~/virtuna-v1.1/.claude/worktrees/angry-gauss-9ff0c6/.scratch/step-progress/mint-session.ts`), raw-Playwright
  screenshots at desktop and phone (one browser context each). The four turns of spec §10.2, one paid; stop the dev
  server when done.
- [ ] **Step 6:** Rebase on `main` if it moved (`git rev-list --count HEAD..origin/main`), re-run tsc + the touched
  tests, push, open the PR. Merge only on the owner's word.
