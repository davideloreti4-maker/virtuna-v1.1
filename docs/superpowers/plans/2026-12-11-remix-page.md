# Remix Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Implementers: `model: "opus"`, at most two at a time (owner rule).

**Goal:** Give every remix its own page (`/remix/[blueprintId]`) in the approved variant-C layout, reached from a small pointer card in the chat, with clean beat data, then (after two owner calls) a live reveal during the run and a projected original-vs-yours verdict.

**Architecture:** Pure read-side helpers (`src/lib/remix/`) turn today's stored data (`remix_blueprints` row + the `remix-card` block in `messages.body.blocks[]`) into one `RemixPageModel`; a server route serves it; the page renders it with the simulation result page's parts. Write-side fixes then make new runs produce that data natively. Parts 3 (live run) and 4 (verdict) start with a gate each: an owner decision and a paid stability measurement.

**Tech Stack:** Next.js 16 (app router, Turbopack), React 19, TypeScript, Tailwind v4 (new look tokens), Supabase, Vitest (`NODE_OPTIONS=--no-experimental-webstorage`), Playwright (WebKit phone / Chromium desktop captures).

**Spec:** `docs/superpowers/specs/2026-12-11-remix-page-design.md` (read it first). Reference look: `src/components/remix-page/variant-c/` + `/dev/remix?v=c` (uncommitted in `~/virtuna-skill-cards-b`; archived at `~/virtuna-worktree-archive/remix-page-design-2026-12-11/`).

## Global Constraints

- Reading text ≥ 15px (your line 18px), labels 13–14px, reading text ≥ 4.5:1 contrast, at most two text greys; measure with `.scratch/pb/typo.cjs`-style text tables, never eyeball.
- Monochrome; `--color-below` (coral) only for "who left". `font-medium` / `font-semibold` / `font-bold`, never `font-[500]` (dark-weights guard).
- UI copy: plain, sentence case, no em dashes, no "→" in buttons, no benefit-led lines; "Projected for your audience, before you film." on any audience number.
- Every number appears once on the page.
- New-look only (`NEW_LOOK_ENABLED`); flag off renders exactly as before. New production surfaces behind `NEXT_PUBLIC_REMIX_PAGE` (page + pointer card) and `REMIX_VERDICT` (server, verdict), both default off.
- Never read `.env*`; never run scripts that read them. Prod DB: read-only SELECTs unless the owner says otherwise; `supabase db push` is unsafe (SQL editor by the owner).
- Commit / push / PR / merge ONLY on the owner's word. A normal `git commit` in this repo auto-pushes to a PUBLIC remote: local snapshots only with `git -c core.hooksPath=/dev/null commit` and only when he allows commits.
- Dev servers: one per port, `-H 127.0.0.1`; stop them when done (owner rule); the reaper kills idle ones after 10 min.
- Tests exercise real behaviour; mocks only at I/O boundaries (Supabase, fetch, model calls).

---

## Part 0: Setup and the two owner calls

### Task 0: Workspace, branch, owner calls

**Files:** none in src (workspace only)

- [ ] **Step 1: Pick the workspace.** Disk is ~4.5 GB free (2026-12-11): reuse `~/virtuna-skill-cards-b` (has `node_modules`). Its branch `claude/skill-cards-pr-b` holds local commits (#740 rebased, PR B, artifact model; kept by `snapshot/remix-docs-artifact-1211` and `backup/skill-cards-b-pre-rebase-1211`). Copy the untracked design files out first (they are already archived, check):
  ```bash
  ls ~/virtuna-worktree-archive/remix-page-design-2026-12-11/{remix-page,remix,public-sketch-local,2026-12-11-remix-page-design.md}
  ```
- [ ] **Step 2: Branch from main.** `git fetch origin && git switch -c claude/remix-page origin/main` (untracked files ride along; `docs/superpowers/plans|specs` files are untracked too). Confirm with `git status` that `src/app/(app)/dev/remix/`, `src/components/remix-page/`, the spec and this plan are present and that `public/sketch-local/` is excluded (`git check-ignore -v public/sketch-local/tom/b0.jpg`).
- [ ] **Step 3: Ask the owner (one AskUserQuestion, two questions):**
  1. Run ownership for the live reveal: R1 client run store (recommended), R2 reveal in the chat card only, R3 persisted progress (needs a table). (Spec §3.)
  2. #740 (card grammar, still OPEN): merge it first and build the pointer card on it (recommended), or build the pointer on main's card.
  Record answers at the top of this plan under "Owner calls".
- [ ] **Step 4: Baseline checks** on the new branch: `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` (if `.next/dev/types/*.d.ts` are garbled, `rm -rf .next` first) and `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next src/lib/thread-next` — note counts.

---

## Part 1: The page on today's data (PR 1, behind `NEXT_PUBLIC_REMIX_PAGE`)

### Task 1: Speech cleanup at beat boundaries

**Files:**
- Create: `src/lib/remix/beat-text.ts`
- Test: `src/lib/remix/__tests__/beat-text.test.ts`

**Interfaces:**
- Produces: `cleanSpeech(text: string | null): string | null`, `stripBoundaryOverlap(prev: string | null, curr: string | null, minWords?: number): string | null`, `dedupeBeatSpeech(spoken: readonly (string | null)[]): (string | null)[]`

- [ ] **Step 1: Write the failing test** (real prod text, the @tom remix row)

```ts
import { describe, expect, it } from "vitest";
import { cleanSpeech, dedupeBeatSpeech, stripBoundaryOverlap } from "../beat-text";

const TOM = [
  "If you catch it, you keep it.",
  "If you catch it, you keep it. [inaudible]",
  null,
  "[inaudible] Let's see what he got. Damn. You needed those? Respect bro.",
  "You needed those? Respect bro. Catch it, you keep it. Oh! Open it up, open it up.",
  "Oh! Open it up, open it up. Brand new AirPods! Let's go!",
];

describe("beat speech cleanup", () => {
  it("drops bracketed noise and empty results", () => {
    expect(cleanSpeech("[inaudible] Let's see")).toBe("Let's see");
    expect(cleanSpeech("[inaudible]")).toBeNull();
    expect(cleanSpeech(null)).toBeNull();
  });
  it("strips the previous beat's tail from the start of the next beat", () => {
    expect(stripBoundaryOverlap(TOM[3], TOM[4])).toBe("Catch it, you keep it. Oh! Open it up, open it up.");
    expect(stripBoundaryOverlap(TOM[4], TOM[5])).toBe("Brand new AirPods! Let's go!");
  });
  it("keeps repeats that are not a boundary overlap", () => {
    // beat 4 repeats the hook's rule, but beat 3 does not end with it: the format's own repeat stays
    expect(stripBoundaryOverlap("Respect bro.", "Catch it, you keep it.")).toBe("Catch it, you keep it.");
  });
  it("ignores overlaps shorter than three words", () => {
    expect(stripBoundaryOverlap("Open it up.", "It up again now.")).toBe("It up again now.");
  });
  it("cleans a whole beat list against each previous ORIGINAL line", () => {
    expect(dedupeBeatSpeech(TOM)).toEqual([
      "If you catch it, you keep it.",
      null,
      null,
      "Let's see what he got. Damn. You needed those? Respect bro.",
      "Catch it, you keep it. Oh! Open it up, open it up.",
      "Brand new AirPods! Let's go!",
    ]);
  });
});
```

- [ ] **Step 2: Run it to see it fail:** `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/remix/__tests__/beat-text.test.ts` → FAIL (module not found).

- [ ] **Step 3: Implement**

```ts
/**
 * Beat speech as the page shows it (remix page spec §5.2, 2026-12-11).
 *
 * The decode writes a CUMULATIVE transcript: 37 of 76 real beats start with words already said at the end of the
 * previous beat. Only that boundary overlap is removed; repeats elsewhere are the format's own and stay.
 */
const NOISE = /\[[^\]]*\]/gu;

export function cleanSpeech(text: string | null): string | null {
  if (!text) return null;
  const out = text.replace(NOISE, " ").replace(/\s+/gu, " ").trim();
  return out.length > 0 ? out : null;
}

const norm = (token: string): string => token.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

export function stripBoundaryOverlap(prev: string | null, curr: string | null, minWords = 3): string | null {
  if (!prev || !curr) return curr;
  const p = prev.split(/\s+/u).map(norm).filter(Boolean);
  const raw = curr.trim().split(/\s+/u);
  const c: { w: string; at: number }[] = [];
  raw.forEach((token, at) => {
    const w = norm(token);
    if (w) c.push({ w, at });
  });
  for (let k = Math.min(p.length, c.length); k >= minWords; k--) {
    let same = true;
    for (let i = 0; i < k; i++) {
      if (p[p.length - k + i] !== c[i]!.w) {
        same = false;
        break;
      }
    }
    if (same) {
      const rest = raw.slice(c[k - 1]!.at + 1).join(" ").trim();
      return rest.length > 0 ? rest : null;
    }
  }
  return curr;
}

export function dedupeBeatSpeech(spoken: readonly (string | null)[]): (string | null)[] {
  const cleaned = spoken.map(cleanSpeech);
  return cleaned.map((line, i) => (i === 0 ? line : stripBoundaryOverlap(cleaned[i - 1] ?? null, line)));
}
```

- [ ] **Step 4: Run the test** → PASS. Then run it over all 11 real rows once (read-only SELECT of `blueprint->'beats'` via the Supabase MCP), print before/after per beat, and read every line: no real words lost. Paste the table into the PR description later.

- [ ] **Step 5: Commit (only if the owner has allowed commits):** `git add src/lib/remix && git -c core.hooksPath=/dev/null commit -m "feat(remix): clean beat speech at beat boundaries"`

### Task 2: Merge beats shorter than 1.5 s

**Files:**
- Create: `src/lib/remix/merge-beats.ts`
- Test: `src/lib/remix/__tests__/merge-beats.test.ts`

**Interfaces:**
- Consumes: `dedupeBeatSpeech` (Task 1); `BlueprintBeat`, `BeatRole` from `src/lib/engine/remix/blueprint.ts`
- Produces:
  ```ts
  export interface ScriptLine { index: number; spoken: string; on_screen_text: string; shot: string; repair?: string }
  export interface MergedBeat { role: BeatRole; t_start: number; t_end: number; spoken: string | null; on_screen_text: string | null; visual_event: string; members: number[] }
  export function mergeShortBeats(beats: readonly BlueprintBeat[], versions: readonly (readonly ScriptLine[])[], minS?: number): { beats: MergedBeat[]; versions: ScriptLine[][] }
  ```

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import type { BlueprintBeat } from "@/lib/engine/remix/blueprint";
import { mergeShortBeats, type ScriptLine } from "../merge-beats";

const beat = (index: number, role: BlueprintBeat["role"], t_start: number, t_end: number, spoken: string | null, on_screen_text: string | null = null): BlueprintBeat => ({
  index, role, t_start, t_end, duration_s: t_end - t_start, spoken, spoken_span_s: null, on_screen_text,
  visual_event: `v${index}`, audio_event: `a${index}`, cuts: 1, weakness: null,
});
const TOM_BEATS = [
  beat(0, "hook", 0, 2, "If you catch it, you keep it.", "IF YOU CATCH IT"),
  beat(1, "hook", 2, 3, "If you catch it, you keep it. [inaudible]", "?"),
  beat(2, "setup", 3, 4, null, "?"),
  beat(3, "turn", 4, 9, "Damn. You needed those? Respect bro.", "DAMN"),
  beat(4, "payoff", 9, 13, "You needed those? Respect bro. Catch it, you keep it.", "CATCH IT"),
  beat(5, "close", 13, 19, "Brand new AirPods! Let's go!", "BRAND NEW AIRPODS"),
];
const line = (index: number, spoken: string, shot = `shot ${index}`, on_screen_text = ""): ScriptLine => ({ index, spoken, on_screen_text, shot });
const V2 = [line(0, "If you catch it, you keep it."), line(1, "Go."), line(2, ""), line(3, "Damn. You needed those? Respect bro."), line(4, "Catch it, you keep it. Oh! Open it up."), line(5, "Brand new Whisk! Let's go!")];

describe("mergeShortBeats", () => {
  it("folds the 1-second beats into the hook (same role first, else the previous beat)", () => {
    const { beats } = mergeShortBeats(TOM_BEATS, [V2]);
    expect(beats.map((b) => [b.role, b.t_start, b.t_end, b.members])).toEqual([
      ["hook", 0, 4, [0, 1, 2]], ["turn", 4, 9, [3]], ["payoff", 9, 13, [4]], ["close", 13, 19, [5]],
    ]);
  });
  it("joins the cleaned speech and the distinct on-screen text of merged beats", () => {
    const { beats } = mergeShortBeats(TOM_BEATS, [V2]);
    expect(beats[0]!.spoken).toBe("If you catch it, you keep it.");
    expect(beats[0]!.on_screen_text).toBe("IF YOU CATCH IT\n?");
    expect(beats[2]!.spoken).toBe("Catch it, you keep it.");
  });
  it("joins each version's lines the same way, beat for beat", () => {
    const { versions } = mergeShortBeats(TOM_BEATS, [V2]);
    expect(versions[0]!.map((l) => l.spoken)).toEqual(["If you catch it, you keep it. Go.", "Damn. You needed those? Respect bro.", "Catch it, you keep it. Oh! Open it up.", "Brand new Whisk! Let's go!"]);
    expect(versions[0]![0]!.shot).toBe("shot 0 shot 1 shot 2");
  });
  it("leaves a blueprint with no short beats as it is", () => {
    const long = [beat(0, "hook", 0, 3, "a b c"), beat(1, "close", 3, 8, "d e f")];
    expect(mergeShortBeats(long, []).beats.map((b) => b.members)).toEqual([[0], [1]]);
  });
});
```

- [ ] **Step 2: Run it** → FAIL (module not found).

- [ ] **Step 3: Implement**

```ts
import type { BeatRole, BlueprintBeat } from "@/lib/engine/remix/blueprint";
import { dedupeBeatSpeech } from "./beat-text";

/** One beat of one written version, as `remix_blueprints.script[v][i]` stores it. */
export interface ScriptLine { index: number; spoken: string; on_screen_text: string; shot: string; repair?: string }

export interface MergedBeat {
  role: BeatRole;
  t_start: number;
  t_end: number;
  spoken: string | null;
  on_screen_text: string | null;
  visual_event: string;
  /** The original beat indexes folded into this one. */
  members: number[];
}

const join = (parts: readonly (string | null | undefined)[], sep: string): string =>
  parts.map((p) => (p ?? "").trim()).filter(Boolean).join(sep);
const joinDistinct = (parts: readonly (string | null | undefined)[], sep: string): string =>
  [...new Set(parts.map((p) => (p ?? "").trim()).filter(Boolean))].join(sep);

/** Remix page spec §5.3: beats under `minS` seconds fold into a same-role neighbour, else the previous beat. */
export function mergeShortBeats(
  beats: readonly BlueprintBeat[],
  versions: readonly (readonly ScriptLine[])[],
  minS = 1.5,
): { beats: MergedBeat[]; versions: ScriptLine[][] } {
  const groups: number[][] = beats.map((_, i) => [i]);
  const span = (g: number[]) => beats[g[g.length - 1]!]!.t_end - beats[g[0]!]!.t_start;
  const roleOf = (g: number[]) => beats[g[0]!]!.role;
  for (;;) {
    const at = groups.findIndex((g) => span(g) < minS);
    if (at < 0 || groups.length < 2) break;
    const prev = at > 0 ? groups[at - 1]! : null;
    const next = at < groups.length - 1 ? groups[at + 1]! : null;
    const role = roleOf(groups[at]!);
    const intoPrev = prev && (roleOf(prev) === role || !next || roleOf(next) !== role);
    if (intoPrev) {
      groups.splice(at - 1, 2, [...prev!, ...groups[at]!]);
    } else {
      groups.splice(at, 2, [...groups[at]!, ...next!]);
    }
  }
  const spoken = dedupeBeatSpeech(beats.map((b) => b.spoken));
  const merged: MergedBeat[] = groups.map((g) => {
    const longest = [...g].sort((a, b) => (beats[b]!.t_end - beats[b]!.t_start) - (beats[a]!.t_end - beats[a]!.t_start) || a - b)[0]!;
    return {
      role: beats[longest]!.role,
      t_start: beats[g[0]!]!.t_start,
      t_end: beats[g[g.length - 1]!]!.t_end,
      spoken: join(g.map((i) => spoken[i]), " ") || null,
      on_screen_text: joinDistinct(g.map((i) => beats[i]!.on_screen_text), "\n") || null,
      visual_event: join(g.map((i) => beats[i]!.visual_event), "; "),
      members: g,
    };
  });
  const mergedVersions = versions.map((lines) =>
    groups.map((g, index) => ({
      index,
      spoken: join(g.map((i) => lines[i]?.spoken), " "),
      on_screen_text: joinDistinct(g.map((i) => lines[i]?.on_screen_text), "\n"),
      shot: join(g.map((i) => lines[i]?.shot), " "),
      repair: join(g.map((i) => lines[i]?.repair), " ") || undefined,
    })),
  );
  return { beats: merged, versions: mergedVersions };
}
```

- [ ] **Step 4: Run** → PASS. **Step 5: Commit** (owner-allowed only): `feat(remix): fold sub-1.5s beats for the remix page`.

### Task 3: Changed words between their line and yours

**Files:**
- Create: `src/lib/remix/word-diff.ts`
- Test: `src/lib/remix/__tests__/word-diff.test.ts`

**Interfaces:**
- Produces: `export interface DiffToken { text: string; changed: boolean }`, `changedWords(theirs: string | null, yours: string | null): { tokens: DiffToken[]; same: boolean }`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { changedWords } from "../word-diff";

const marked = (t: string, y: string) => changedWords(t, y).tokens.filter((x) => x.changed).map((x) => x.text);

describe("changedWords", () => {
  it("marks only the words that differ, in order (longest common subsequence)", () => {
    expect(marked("Brand new AirPods! Let's go!", "Brand new gold whisk! Let's go!")).toEqual(["gold", "whisk!"]);
    // theirs: damn you needed those respect bro / yours: damn you needed that respect → only "that?" differs
    expect(marked("Damn. You needed those? Respect bro.", "Damn. You needed that? Respect.")).toEqual(["that?"]);
  });
  it("reports identical lines as the same words", () => {
    expect(changedWords("If you catch it, you keep it.", "If you catch it, you keep it.").same).toBe(true);
  });
  it("treats a missing side as all changed, never as the same", () => {
    expect(changedWords(null, "On screen only").same).toBe(false);
    expect(changedWords("Their line", null).tokens).toEqual([]);
  });
});
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**

```ts
export interface DiffToken { text: string; changed: boolean }

const norm = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

/** Your line's words, marked where they differ from theirs (LCS over normalized words). */
export function changedWords(theirs: string | null, yours: string | null): { tokens: DiffToken[]; same: boolean } {
  if (!yours) return { tokens: [], same: false };
  const y = yours.trim().split(/\s+/u);
  if (!theirs) return { tokens: y.map((text) => ({ text, changed: true })), same: false };
  const t = theirs.trim().split(/\s+/u).map(norm);
  const yn = y.map(norm);
  const L: number[][] = Array.from({ length: t.length + 1 }, () => new Array<number>(yn.length + 1).fill(0));
  for (let i = t.length - 1; i >= 0; i--)
    for (let j = yn.length - 1; j >= 0; j--)
      L[i]![j] = t[i] === yn[j] ? 1 + L[i + 1]![j + 1]! : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const keep = new Set<number>();
  for (let i = 0, j = 0; i < t.length && j < yn.length; ) {
    if (t[i] === yn[j]) { keep.add(j); i++; j++; }
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) i++;
    else j++;
  }
  const tokens = y.map((text, j) => ({ text, changed: !keep.has(j) && norm(text) !== "" }));
  return { tokens, same: tokens.every((x) => !x.changed) && t.join(" ") === yn.join(" ") };
}
```

- [ ] **Step 4: Run** → PASS. **Step 5: Commit** (owner-allowed only): `feat(remix): mark the words a remix changed`.

### Task 4: The page model

**Files:**
- Create: `src/lib/remix/page-model.ts`
- Test: `src/lib/remix/__tests__/page-model.test.ts` (fixture: the @tom row and its card, `src/lib/remix/__tests__/fixtures/tom.ts`, built from `src/app/(app)/dev/remix/data.ts` + the row's real text in Task 1/2 tests)

**Interfaces:**
- Consumes: Tasks 1–3; `RemixCardBlock` (`src/lib/tools/blocks.ts`); the blueprint route's answer shape (`{ script, blueprint, frames, scrubFrames, clips, sourceUrl }`, `src/app/api/remix/blueprint/[id]/route.ts:113`)
- Produces:
  ```ts
  export interface RemixPageBeat { name: string; start: number; end: number; still: string | null; clip: string | null; why: string | null;
    theirs: string | null; theirsOnScreen: string | null; yours: string | null; yoursOnScreen: string | null; shot: string | null;
    swap: readonly [string, string] | null; same: boolean; tokens: DiffToken[] }
  export interface RemixVerdict { provenance: "projected"; mode: "end" | "hook"; yours: number; original: number }
  export interface RemixPageModel { blueprintId: string; version: number; versionCount: number;
    source: { handle: string | null; url: string | null; views: number | null; likes: number | null; cover: string | null };
    whyPlain: string | null; madeFor: string | null; beats: RemixPageBeat[]; verdict: RemixVerdict | null }
  export function buildRemixPageModel(input: { blueprintId: string; card: RemixCardBlock["props"]; answer: BlueprintAnswer; version?: number }): RemixPageModel
  ```
  `BlueprintAnswer` = exported type of the route's JSON (add `export type BlueprintAnswer` next to the route's reader in `src/lib/remix/blueprint-answer.ts` if no type exists yet; check `src/components/thread-next/use-blueprint-beats.ts` on main for an existing one and reuse it).

- [ ] **Step 1: Failing tests** covering, on the @tom fixture: 4 beats (Hook 0–4, Turn 4–9, Payoff 9–13, Close 13–19); `theirs` cleaned (Task 1); version 2's merged lines (Task 2); `same` true on the hook when the version's line equals theirs after merge, false otherwise; a silent beat (no speech either side) gets `yours: null` and `yoursOnScreen` from the version's on-screen text; `still` = the first member beat's frame (`answer.frames[members[0]]`), `clip` likewise from `answer.clips`; `version` clamped to `[0, versionCount-1]`, default `card.blueprintVariant ?? 0`; `source.cover` prefers `answer.scrubFrames[0]` over `card.proof.coverUrl` (spec §5.5: the platform cover expires); `madeFor` from a future `card.madeFor` else null (never the long `whoItsFor`); `why` from a future `blueprint.beats[i].why` (first member with one) else null; `swap` from a future `script[v][i].swap` else null; `verdict` from a future `card.verdict` else null; `likes` from a future `card.proof.likes` else null. Beat names: `{ hook: "Hook", setup: "Setup", turn: "Turn", payoff: "Payoff", close: "Close" }`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `buildRemixPageModel` exactly to those rules (no I/O; optional fields read with `in`/optional chaining so today's rows pass). **Step 4: Run** → PASS. **Step 5: Commit** (owner-allowed only).

### Task 5: Read route

**Files:**
- Create: `src/app/api/remix/page/[id]/route.ts`, `src/lib/remix/read-remix-page.ts`
- Test: `src/app/api/remix/page/__tests__/route.test.ts`

**Interfaces:**
- Consumes: the blueprint route's signing helpers (`src/app/api/remix/blueprint/[id]/route.ts`: extract its row read + signing into `src/lib/remix/blueprint-answer.ts` → `readBlueprintAnswer(supabase, userId, id): Promise<BlueprintAnswer | null>` and make the old route call it; its existing tests must stay green), Task 4.
- Produces: `GET /api/remix/page/[id]?v=<n>` → `200 { model: RemixPageModel }` | 401 | 400 | 404.

- [ ] **Step 1: Failing tests** (Supabase mocked at the client boundary): 401 signed out; 400 bad id (same regex as the blueprint route); 404 when the blueprint is not the user's; 404 when no `remix-card` block with this `blueprintId` exists in the user's messages; 200 with the model; the card lookup query is `messages` filtered by the user's threads and `body->blocks @> [{"type":"remix-card","props":{"blueprintId":id}}]` (cards live in `messages.body.blocks[]`, checked on prod 2026-12-11), newest first, limit 1.
- [ ] **Step 2–4:** run → FAIL; implement (extract, then the new route); run → PASS, plus `src/app/api/remix/blueprint` tests still pass.
- [ ] **Step 5:** commit (owner-allowed only).

### Task 6: The page (from variant C)

**Files:**
- Create: `src/app/(app)/remix/[id]/page.tsx` (server; `NEW_LOOK_ENABLED` and `NEXT_PUBLIC_REMIX_PAGE` else `notFound()`), `src/app/(app)/remix/[id]/loading.tsx` (copy the simulation page's), `src/components/remix-page/remix-page.tsx` (client; fetches `/api/remix/page/[id]?v=`), `src/components/remix-page/beat-row.tsx`, `remix-video.tsx`, `pinned-player.tsx`, `verdict-card.tsx`, `version-switch.tsx` — moved and adapted from `variant-c/` to render `RemixPageModel`
- Modify: `src/app/(app)/dev/remix/page.tsx` → add `?v=page` rendering `RemixPage` on a fixed model built from `data.ts` (keep a/b/c/d for history until the owner says drop them); `src/lib/flags/` add `REMIX_PAGE_ENABLED` (`process.env.NEXT_PUBLIC_REMIX_PAGE === "true"`, mirror `new-look.ts`)
- Test: `src/components/remix-page/__tests__/remix-page.test.tsx`

Spec §2 is the acceptance list; specifically:
- [ ] **Step 1: Failing tests:** renders the four rows with name, why (when present), @handle line or "Same words", your line with `changed` tokens wrapped in the soft fill, Swap row only when `swap`, Shot; a silent beat shows "On screen: …" and never an empty You line; each number once (`getAllByText("47")` length 1 when a verdict is present; views once); version switch shows "Version 2 of 3" and changes the lines; no verdict → the verdict card shows only Film it / Script it; tapping a row calls the video's seek with the beat's start; the current beat gets `data-current` (outline), names stay ink.
- [ ] **Step 2–4:** run → FAIL; build by moving variant C's components onto the model (keep its classes; fix its weak spots: names of non-current beats in ink, the pinned player from variant C); run → PASS.
- [ ] **Step 5: Look at it.** Dev server (`launch.py` pattern in `.scratch/pb/`, port 3038, stub 54403); capture `/dev/remix?v=page` phone + desktop, dark + light, top + full + phone pinned, with `.scratch/pb/shoot-remix.cjs` (archived copy if missing); montage next to `sim/result-*.png`; measure the text table (`typo.cjs` pattern: size, weight, colour, contrast per text style) and keep it for the PR. Stop the dev server.
- [ ] **Step 6:** commit (owner-allowed only).

### Task 7: Pointer card in the chat

**Files:**
- Modify: `src/components/thread-next/remix-answer.tsx` (on main; read it whole first) — when `REMIX_PAGE_ENABLED` and the block has a `blueprintId`: render the pointer (still, "Remix of @handle", views, the version's first line, an Open link to `/remix/[blueprintId]?v=<blueprintVariant>`); else today's card unchanged. The pager across versions (p11b) maps to the page's `?v=`.
- Modify: `src/app/(app)/dev/answers/dev-answers.tsx` + `page.tsx`: states `p11` / `p11b` / `p11c` render the pointer when the dev page passes the flag (add a `remixPage=1` query to force it on /dev only).
- Test: `src/components/thread-next/__tests__/remix-answer.test.tsx` (extend): flag off = today's DOM (snapshot of roles/text); flag on = pointer with the link href; no blueprintId = today's card.
- [ ] Steps: failing tests → implement → pass → phone + desktop captures of `/dev/answers?state=p11c&remixPage=1` next to today's → commit (owner-allowed only). Then **stop and show the owner Part 1** (montages + text table). PR only on his word.

---

## Part 2: New runs write the page's data (PR 2)

Read first, whole: `src/lib/engine/remix/decode.ts`, `decode-prompts.ts`, `decode-types.ts`, `blueprint.ts`, `adapt.ts`, `src/lib/tools/runners/remix-runner.ts`, `src/lib/engine/remix/resolve-and-rehost.ts`, `src/lib/remix/beat-clips.ts`. Memory to read: `remix-is-a-1to1-copy.md`, `adapt-call-is-nondeterministic.md`, `exemplars-get-copied-verbatim.md`, `supabase-check-constraints-fail-silently.md`.

### Task 8: A `why` per beat

**Files:** Modify `decode-prompts.ts` (ask for one plain sentence per beat about that beat's events, ≤ 90 chars, no em dashes, no hype words), `decode-types.ts` (+ `beat_why: string[]`), `blueprint.ts` (`BlueprintBeat.why?: string | null`, filled by index at build), tests in `src/lib/engine/remix/__tests__/` (parse: missing/extra/too-long entries → null for that beat, never invented; em dash replaced by a full stop).
- [ ] Failing tests → implement → pass → sample 3 real decodes offline from stored omni outputs if any are kept, else one paid run on the owner's OK → commit (owner-allowed only).

### Task 9: Clean and merge before the adapt call

**Files:** Modify `remix-runner.ts` / `blueprint.ts` so the blueprint handed to `adapt` is `mergeShortBeats(beats, [])` with `dedupeBeatSpeech` speech (Tasks 1–2), stored merged (the page's read-time merge then becomes a no-op on new rows: assert that in a test). Tests: a recorded omni structural input (`decode.fixture.ts`) builds the merged beats; the adapt prompt's beat count equals the merged count.
- [ ] Failing tests → implement → pass → commit (owner-allowed only).

### Task 10: Adapt writes `madeFor`, per-beat `swap`, and no broken lines

**Files:** Modify `adapt.ts` (schema + prompt): `madeFor` (≤ 4 words noun phrase), per line `swap?: [their thing, your thing]` only when the beat swaps an object/person/place, silent beats keep on-screen text, never the app's own name (reject + retry once), a line ending mid-sentence ("…", "You can") → retry once. Card block schema (`blocks.ts`): `madeFor?`, `verdict?` (Part 4), `proof.likes?` (Task 11) as optional fields (old rows stay valid). Tests: schema accepts old cards; the validator flags "Attila" and mid-sentence lines; retry count ≤ 1.
- [ ] Failing tests → implement → pass → commit (owner-allowed only).

### Task 11: Cover and likes

**Files:** `remix-runner.ts` (card cover = the first scrub frame path; the page signs it on read), `resolve-and-rehost.ts` (keep `likes` / `comments` / `shares` / `saves` from the Apify item into `proof`), tests with a recorded Apify item (`apify-provider.ts:162-187` field names).
- [ ] Failing tests → implement → pass → commit (owner-allowed only).

### Task 12: The 7-day clip deletion

**Files:** find the clip reaper (grep `clips` + `7` + `reap` under `src/app/api/cron` and `vercel.json`); memory first: `video-retention-cron-never-worked.md`, `filmstrips-bucket-is-never-reaped.md` (unscheduled crons can be DELIBERATE: ask the owner before scheduling anything).
- [ ] Measure why 52 clips since 2026-08-21 survive (read-only: storage object list via SQL on `storage.objects`, the cron's schedule, its logs). Write the finding; fix only with the owner's OK. Then **stop and show the owner Part 2** (one paid run on his OK: the page on a brand-new remix).

---

## Part 3: Live run (PR 3) — gated on the owner's run-ownership call (Task 0)

### Task 13: Stream contract (all options need it)

**Files:** `src/app/api/tools/remix/run/route.ts`, `src/hooks/queries/use-remix-stream.ts`, the runner's callbacks.
**Interfaces (produces):**
```ts
type RemixBeatsEvent = { blueprintId: string; beats: { role: BeatRole; t_start: number; t_end: number; why: string | null; spoken: string | null; on_screen_text: string | null; frame: string | null }[]; whyPlain: string | null };
type RemixScriptsEvent = { versions: { index: number; spoken: string; on_screen_text: string; shot: string; swap?: [string, string] }[][]; madeFor: string | null };
type RemixVerdictEvent = { version: number; provenance: "projected"; mode: "end" | "hook"; yours: number; original: number };
```
`beats` is sent right after decode (frames as signed paths), `scripts` right after adapt, `verdict` after Part 4's fold; the existing events stay. Tests: route emits the new events in order on a recorded run (runner mocked at its I/O), the consumer folds them into a `RemixRunState` that `buildRemixPageModel` can read (extend Task 4 with `fromRunState`).
- [ ] Failing tests → implement → pass → commit (owner-allowed only).

### Task 14: Ownership as decided (write its detailed steps after Task 0's answer)

- R1: `src/lib/remix/run-store.ts` (a store in the app shell keyed by client run id; Discover's `use-remix-launch.ts` and the chat's remix start write to it), route `/remix/run/[clientRunId]` that renders `RemixPage` from the run state and `router.replace`s to `/remix/[blueprintId]` at `done`; reload mid-run shows "This remix is still being made. It will be in your chat."
- R2: the pointer card renders the live run state (still, rows filling) and its Open link appears at `done`.
- R3: a `remix_runs` table (SQL for the owner to apply in the SQL editor; RLS by user), the runner updates it per event, the page polls every 1 s until `done`.
Whichever: arrival animation = rows fill in place, "You" lines fade in 300 ms each, `prefers-reduced-motion` turns it off; capture a phone screen recording (Playwright video) of a recorded run replayed on `/dev/remix?v=page&replay=1` for the owner.

---

## Part 4: Verdict (PR 4) — gated on a paid stability measurement and the owner's look

### Task 15: Text fold adapter

**Files:** Create `src/lib/remix/verdict.ts` (`buildTextScenes(beats: MergedBeat[], lines: ScriptLine[] | null): FoldScene[]` — one scene per beat, timing from the beat, `audio_event` = the line (theirs or yours, ≤ 200 chars, cut at a word), `visual_event` = their visual event or your shot; `aggregateVerdict(original: FoldResult, yours: FoldResult): { original: number[]; yours: number[] }` = still watching of 100 at each beat end). Read first: `src/lib/engine/fold/fold.ts`, `fold-prompts.ts:99-254`, `fold-plays.ts`, `curve.ts`, `scripts/fold-repaint-ab.ts`. Tests on recorded fold outputs (`~/virtuna-worktree-archive/retention-curve/.scratch/fold-plays/*.jsonl`): scene building, aggregation, 200-char cut.
- [ ] Failing tests → implement → pass → commit (owner-allowed only).

### Task 16: Stability gate (paid, owner's OK first)

- [ ] Script `scripts/remix-verdict-stability.ts`: 5 repeats × (original + version) × 2 remixes (the @tom row, id in the local handoff, + the newest real row). Ask the owner before running (≈ 12¢). Report per beat: min / median / max of still-watching for both sides. Rule: end numbers shown only if every end spread ≤ 6 points; else `mode: "hook"` (hook-end numbers). Write the report to `docs/` and show the owner.

### Task 17: Wire it, behind `REMIX_VERDICT`

**Files:** runner (after adapt: fold for original once + each version, in parallel, ≤ 30 s budget, failures drop the verdict silently with a log), card `verdict` field, `verdict` SSE event, the page's verdict card (Task 6 already renders it), the "See how your audience reacts" link (opens the existing text simulation of this version's opener: `/simulation/hook/[threadId]/[key]` builder in `src/lib/result/text-result.ts`; do not build a script simulation page).
- [ ] Failing tests → implement → pass → one paid run on the owner's OK → **owner looks at the numbers** → only then he flips `REMIX_VERDICT` in production (env var + redeploy; Vercel env vars are write-only, probe the running app after).

---

## Owner calls

Asked 2026-12-11 evening (AskUserQuestion), answers verbatim in quotes:

1. **Live run = R1** (client run store), with: "with option 1 can we play the video and the diffrent clips sections on
   it on the final for better ux i think we already had this at some point". Reading: the finished page's video card
   plays the original section by section from the run's beat clips (silent, ≤ 4 s from each beat's start; the app
   holds no full file), one clock over the original's timeline, the beat's still where no clip covers it. What he
   "had at some point": `d5ebcd787` (2026-08-16) "scrub stage plays beat clips: one video, clock leads, stills never
   leave", `src/components/thread/remix-source-viewer.tsx` (legacy look, still on main: `clipWindows`). Task 6's
   video card ports that logic; variant C's full local copy (`public/sketch-local/`) is design-only.
2. **#740 first**: rebase it on main, tsc + tests + build, force-push with his OK at that moment, he merges; Task 7's
   pointer card is built on #740's grammar.
3. **Commits: local only**, `git -c core.hooksPath=/dev/null commit`, nothing pushed until he says so.

## Self-review (2026-12-11)

- Spec coverage: §1 → Tasks 5–7, 14; §2 → Tasks 4, 6; §3 → Tasks 13–14; §4 → Tasks 15–17; §5.1 → 8, §5.2 → 1 + 9, §5.3 → 2 + 9, §5.4 → 10, §5.5–5.6 → 11, §5.7 → 10, §5.8 → 12; §7 iOS pause → Task 6 Step 5 (add an iOS Simulator check of the pinned player, recipe `ios-simulator-safari-recipe.md`, never while the owner uses the Mac); §8 → every task's checks.
- Parts 3 and 4 are intentionally staged: their first task is a gate (owner call / paid measurement) because the spec leaves those to him.
