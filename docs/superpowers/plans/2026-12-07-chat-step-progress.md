# Chat Step Progress Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While the chat searches the library, looks something up on the web, reads a page or composes a card, the new look says so in one specific line; a composed card shows the moment it lands; a web answer keeps a row of its real sources.

**Architecture:** The chat loop sends a new `step` SSE frame through an `onStep` callback: `active` when a bound tool's name streams in, `active` again with the model's own words once its arguments are complete, `done` exactly once (a per-turn tracker guarantees it). The stream hook holds the latest active step; `ThreadTurnNext` draws it with the existing `RunStatus` line. Web lookups return their sources (a link shows only if the answer cites it AND the search returned it), saved as a new `web-sources` block the new look draws under the answer.

**Tech Stack:** Next.js route handler (`/api/tools/chat`), TypeScript, zod 4, React (new look under `NEXT_PUBLIC_NEW_LOOK`), Vitest + Testing Library (happy-dom).

**Spec:** `docs/superpowers/specs/2026-12-07-chat-step-progress-design.md` (approved 2026-12-07). Read it first.

**Rulings during the build (owner, 2026-12-07) — they supersede this plan's text where it differs:** links are
compared KEEPING their query (fallback to site + path only when the cited link has no query; Task 1/2 code here
predates it); the web step reads `Searching the web: {question}` (colon form). A final review added: sources over
2048 characters are skipped and the loop drops a block that fails validation; the unbound/sealed done path applies
F-1 too; a composed turn's Sources row waits for the end. See the spec §4.3–§4.5.

**Branch:** `claude/chat-step-progress`, cut from PR #664's head `90a1dc2b8` (`claude/turn-durability-spec`). Its PR goes up only once #664 is on `main` and the owner says to push.

## Global Constraints

- Owner rulings (spec §2): only web sources stay after the answer lands; the line quotes the model's query / question / page host; a new `step` frame (never `stage`); a composed card shows when it lands and the words written before it disappear then (F-1).
- Copy, exactly (spec §4.3): `Looking through proven videos` / `Looking through proven videos: {query}`; `Searching the web` / `Searching the web: {question}`; `Reading a page` / `Reading {host}`; `Putting it in a card`. The row label is `Sources`. No counts, no durations.
- `step` frame: `{ id: string, kind: "library" | "web" | "page" | "card", detail?: string, status: "active" | "done" }`. `id` = `"<round>:<the call's stream index>"`. `detail` one line, at most 120 characters. Live only: never saved, never replayed.
- `web-sources` block: `{ type: "web-sources", props: { sources: [{ url, title? }] } }`, 1 to 5 sources, http(s) only.
- New look only. Flag off renders exactly as before: no step line, `toBlocks()` unsliced, `web-sources` draws nothing.
- Monochrome: no accent colour anywhere in this work (CLAUDE.md "Accent dosage"). Use the existing `RunStatus`, `text-foreground-muted`, `text-foreground-secondary`, `text-meta` tokens. Never change an `@theme` value.
- Tests fake only I/O boundaries: the model stream, the web runner, the corpus executor, `fetch`, Supabase (the route harness). Never mock the unit under test.
- Node 25: run vitest as `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <paths>`. Never `pkill -f vitest` (other worktrees run suites).
- Commit format `type(scope): description`, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Commit on this branch only; do not push.
- Sub-agents: Opus only (owner).

## Before you start

- [ ] In the worktree root: `pnpm install` (a new worktree has no `node_modules`).
- [ ] Confirm the branch and base: `git rev-parse --abbrev-ref HEAD` → `claude/chat-step-progress`; `git merge-base --is-ancestor 90a1dc2b8 HEAD && echo ok` → `ok`.
- [ ] Baseline: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools src/hooks/queries src/lib/thread-next src/components/thread-next src/app/api/tools/chat` — note any failures that exist before your change (the suite flakes 0–7 tests under load; memory `suite-flakes-scraping-omni`).

## File map

| File | Status | Responsibility |
|---|---|---|
| `src/lib/tools/web-sources.ts` | create | `MAX_WEB_SOURCES`, `WebSource`, `hostOf`, `webSourceKey`, `mergeWebSources` (pure, both halves of the wire) |
| `src/lib/tools/chat-steps.ts` | create | `StepKind`, `StepFrame`, `ActiveStep`, `stepKindOf`, `stepDetail`, `parseStepFrame`, `createStepTracker` (pure) |
| `src/lib/thread-next/step-words.ts` | create | `stepWords` (pure) |
| `src/lib/tools/web-tool.ts` | modify | `WebResult.sources`, `citedSourcesOf`, `sourcesOf`; `runWebTool` returns sources |
| `src/lib/tools/blocks.ts` | modify | `WebSourcesBlockSchema`, `webSourcesBlock` |
| `src/lib/tools/block-registry.ts` | modify | register `web-sources` |
| `src/lib/tools/on-screen.ts` | modify | `NON_RECORD_BLOCKS["web-sources"]` |
| `src/components/thread/web-sources-block.tsx` | create | legacy renderer: draws nothing |
| `src/components/thread/message-blocks.tsx` | modify | map `web-sources` |
| `src/lib/tools/chat-agent-loop.ts` | modify | `onStep`; steps at name / detail / done; `web-sources` block; tool result unchanged |
| `src/app/api/tools/chat/route.ts` | modify | `onStep` → `fromLoop("step", frame)` |
| `src/lib/tools/turn-record.ts` | modify | early-exit save drops pre-card prose (F-1) |
| `src/hooks/queries/use-chat-stream.ts` | modify | `step` state; flag on: `toBlocks()` drops pre-card text |
| `src/components/thread/thread-turn.tsx` | modify | `LiveRun.step` |
| `src/components/app/home/composer.tsx` | modify | pass `step` beside `preGuess` |
| `src/lib/thread-next/answer-parts.ts` | modify | `web-sources` part (merged, after the last text); export `isComposedOnly` |
| `src/components/thread-next/web-sources-row.tsx` | create | the Sources row |
| `src/components/thread-next/thread-turn-next.tsx` | modify | draw the `web-sources` part; step line; composed card while live |
| tests | create/modify | listed per task |

---

### Task 1: The shared pure units (sources helpers, step contract, step words)

**Files:**
- Create: `src/lib/tools/web-sources.ts`
- Create: `src/lib/tools/chat-steps.ts`
- Create: `src/lib/thread-next/step-words.ts`
- Test: `src/lib/tools/__tests__/web-sources.test.ts`, `src/lib/tools/__tests__/chat-steps.test.ts`, `src/lib/thread-next/__tests__/step-words.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `web-sources.ts`: `MAX_WEB_SOURCES = 5`; `interface WebSource { url: string; title?: string }`; `hostOf(url: string): string | null`; `webSourceKey(url: string): string | null`; `mergeWebSources(lists: readonly (readonly WebSource[])[]): WebSource[]`.
  - `chat-steps.ts`: `type StepKind = "library" | "web" | "page" | "card"`; `interface StepFrame { id: string; kind: StepKind; detail?: string; status: "active" | "done" }`; `type ActiveStep = Pick<StepFrame, "kind" | "detail">`; `stepKindOf(toolName: string): StepKind | null`; `MAX_STEP_DETAIL = 120`; `stepDetail(kind: StepKind, args: Record<string, unknown>): string | undefined`; `parseStepFrame(data: unknown): StepFrame | null`; `interface StepTracker { start(id: string, kind: StepKind): void; detail(id: string, detail: string | undefined): void; done(id: string): void; closeAll(): void }`; `createStepTracker(emit: (frame: StepFrame) => void): StepTracker`.
  - `step-words.ts`: `stepWords(step: ActiveStep): string`.

- [ ] **Step 1: Write the failing tests**

`src/lib/tools/__tests__/web-sources.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { MAX_WEB_SOURCES, hostOf, mergeWebSources, webSourceKey } from "@/lib/tools/web-sources";

describe("hostOf", () => {
  it("is the site of an http(s) address, lowercase, without www.", () => {
    expect(hostOf("https://www.TikTok.com/discover/x")).toBe("tiktok.com");
    expect(hostOf("http://support.tiktok.com/en/a")).toBe("support.tiktok.com");
  });
  it("is null for anything else", () => {
    expect(hostOf("javascript:alert(1)")).toBeNull();
    expect(hostOf("file:///etc/hosts")).toBeNull();
    expect(hostOf("tiktok.com")).toBeNull();
    expect(hostOf("")).toBeNull();
  });
});

describe("webSourceKey", () => {
  it("matches the same page across www., case, a trailing slash, a query and a fragment", () => {
    const key = webSourceKey("https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools");
    expect(webSourceKey("https://www.SUPPORT.tiktok.com/en/using-tiktok/creating-videos/camera-tools/")).toBe(key);
    expect(webSourceKey("http://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools?srsltid=abc#top")).toBe(key);
  });
  it("tells two pages on one site apart", () => {
    expect(webSourceKey("https://a.com/x")).not.toBe(webSourceKey("https://a.com/y"));
  });
  it("is null for a non-web address", () => {
    expect(webSourceKey("mailto:a@b.c")).toBeNull();
  });
});

describe("mergeWebSources", () => {
  it("keeps order, drops a page seen before, and stops at MAX_WEB_SOURCES", () => {
    const a = [{ url: "https://a.com/1", title: "A" }, { url: "https://b.com/1" }];
    const b = [{ url: "https://www.a.com/1/" }, ...["c", "d", "e", "f"].map((h) => ({ url: `https://${h}.com/1` }))];
    const merged = mergeWebSources([a, b]);
    expect(merged.map((s) => s.url)).toEqual(["https://a.com/1", "https://b.com/1", "https://c.com/1", "https://d.com/1", "https://e.com/1"]);
    expect(merged).toHaveLength(MAX_WEB_SOURCES);
    expect(merged[0]!.title).toBe("A");
  });
  it("drops an address that is not http(s)", () => {
    expect(mergeWebSources([[{ url: "javascript:x" }, { url: "https://a.com" }]])).toEqual([{ url: "https://a.com" }]);
  });
});
```

`src/lib/tools/__tests__/chat-steps.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { MAX_STEP_DETAIL, createStepTracker, parseStepFrame, stepDetail, stepKindOf, type StepFrame } from "@/lib/tools/chat-steps";

describe("stepKindOf", () => {
  it("names the four tools that are steps", () => {
    expect(stepKindOf("search_corpus")).toBe("library");
    expect(stepKindOf("web_search")).toBe("web");
    expect(stepKindOf("read_page")).toBe("page");
    expect(stepKindOf("emit_card")).toBe("card");
  });
  it("is null for skills, the other free tools and inherited names", () => {
    for (const name of ["generate_hooks", "request_input", "revise_remix", "constructor", "toString", ""]) {
      expect(stepKindOf(name)).toBeNull();
    }
  });
});

describe("stepDetail", () => {
  it("is the library query, the web question, the page's host", () => {
    expect(stepDetail("library", { query: "  gym transformation\nhooks " })).toBe("gym transformation hooks");
    expect(stepDetail("web", { question: "What is TikTok's max upload length?" })).toBe("What is TikTok's max upload length?");
    expect(stepDetail("page", { url: "https://www.lidl.de/offers?x=1" })).toBe("lidl.de");
  });
  it("is undefined when there is nothing to say, and always for a card", () => {
    expect(stepDetail("library", {})).toBeUndefined();
    expect(stepDetail("web", { question: "   " })).toBeUndefined();
    expect(stepDetail("page", { url: "not a link" })).toBeUndefined();
    expect(stepDetail("card", { query: "x" })).toBeUndefined();
  });
  it("is cut at MAX_STEP_DETAIL characters", () => {
    expect(stepDetail("web", { question: "a".repeat(300) })).toHaveLength(MAX_STEP_DETAIL);
  });
});

describe("parseStepFrame", () => {
  it("reads a well-formed frame", () => {
    expect(parseStepFrame({ id: "1:0", kind: "web", detail: "q", status: "active" })).toEqual({ id: "1:0", kind: "web", detail: "q", status: "active" });
    expect(parseStepFrame({ id: "1:0", kind: "card", status: "done" })).toEqual({ id: "1:0", kind: "card", status: "done" });
  });
  it("is null for anything malformed", () => {
    expect(parseStepFrame(null)).toBeNull();
    expect(parseStepFrame({ id: "", kind: "web", status: "active" })).toBeNull();
    expect(parseStepFrame({ id: "1:0", kind: "skill", status: "active" })).toBeNull();
    expect(parseStepFrame({ id: "1:0", kind: "web", status: "running" })).toBeNull();
  });
});

describe("createStepTracker", () => {
  const run = () => {
    const frames: StepFrame[] = [];
    return { frames, t: createStepTracker((f) => frames.push(f)) };
  };

  it("start → detail → done, once each", () => {
    const { frames, t } = run();
    t.start("1:0", "web");
    t.start("1:0", "web");
    t.detail("1:0", "q");
    t.done("1:0");
    t.done("1:0");
    expect(frames).toEqual([
      { id: "1:0", kind: "web", status: "active" },
      { id: "1:0", kind: "web", detail: "q", status: "active" },
      { id: "1:0", kind: "web", status: "done" },
    ]);
  });

  it("says nothing for a detail of a step not open, or with no words", () => {
    const { frames, t } = run();
    t.detail("9:9", "q");
    t.start("1:0", "library");
    t.detail("1:0", undefined);
    expect(frames).toEqual([{ id: "1:0", kind: "library", status: "active" }]);
  });

  it("closeAll ends every step still open, and only those", () => {
    const { frames, t } = run();
    t.start("1:0", "web");
    t.start("1:1", "page");
    t.done("1:0");
    t.closeAll();
    t.closeAll();
    expect(frames.filter((f) => f.status === "done").map((f) => f.id)).toEqual(["1:0", "1:1"]);
  });

  it("never restarts a step that ended", () => {
    const { frames, t } = run();
    t.start("1:0", "card");
    t.done("1:0");
    t.start("1:0", "card");
    expect(frames).toHaveLength(2);
  });
});
```

`src/lib/thread-next/__tests__/step-words.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { stepWords } from "@/lib/thread-next/step-words";

describe("stepWords", () => {
  it("says the step alone before its words are known", () => {
    expect(stepWords({ kind: "library" })).toBe("Looking through proven videos");
    expect(stepWords({ kind: "web" })).toBe("Searching the web");
    expect(stepWords({ kind: "page" })).toBe("Reading a page");
    expect(stepWords({ kind: "card" })).toBe("Putting it in a card");
  });
  it("quotes the model's own words once known", () => {
    expect(stepWords({ kind: "library", detail: "gym transformation hooks" })).toBe("Looking through proven videos: gym transformation hooks");
    expect(stepWords({ kind: "web", detail: "TikTok Shop's seller fee" })).toBe("Searching the web: TikTok Shop's seller fee");
    expect(stepWords({ kind: "page", detail: "tiktok.com" })).toBe("Reading tiktok.com");
  });
  it("a card never takes words, and blank words are none", () => {
    expect(stepWords({ kind: "card", detail: "x" })).toBe("Putting it in a card");
    expect(stepWords({ kind: "web", detail: "  " })).toBe("Searching the web");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/web-sources.test.ts src/lib/tools/__tests__/chat-steps.test.ts src/lib/thread-next/__tests__/step-words.test.ts`
Expected: FAIL — the three modules do not exist.

- [ ] **Step 3: Write the implementation**

`src/lib/tools/web-sources.ts`:

```ts
/**
 * web-sources.ts — the links a web answer came from (spec 2026-12-07-chat-step-progress §4.4): how two
 * addresses are compared, the site name a link shows, and one list from several lookups.
 *
 * Pure: loaded by the server (web-tool.ts, blocks.ts) and the client (answer-parts.ts, chat-steps.ts).
 */

/** At most this many links in a row: more stops being a citation. */
export const MAX_WEB_SOURCES = 5;

export interface WebSource {
  url: string;
  /** The words the answer put before the link on its Sources line, when there were any. */
  title?: string;
}

/** An http(s) address's site: its host, lowercase, without "www."; null for anything else. */
export function hostOf(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

/**
 * Two addresses name the same page when their site (`hostOf`) and path (no trailing slash) match. The query
 * and the fragment are ignored: search results carry tracking parameters the answer's citation drops.
 */
export function webSourceKey(url: string): string | null {
  const host = hostOf(url);
  if (!host) return null;
  return `${host}${new URL(url.trim()).pathname.replace(/\/+$/, "")}`;
}

/** Several lookups' sources as one list: in order, each page once, at most MAX_WEB_SOURCES. */
export function mergeWebSources(lists: readonly (readonly WebSource[])[]): WebSource[] {
  const seen = new Set<string>();
  const out: WebSource[] = [];
  for (const list of lists) {
    for (const source of list) {
      const key = webSourceKey(source.url);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(source);
      if (out.length === MAX_WEB_SOURCES) return out;
    }
  }
  return out;
}
```

`src/lib/tools/chat-steps.ts`:

```ts
/**
 * chat-steps.ts — what the chat is doing while it works (spec 2026-12-07-chat-step-progress §4.1, §4.2):
 * the `step` frame, which tool calls are steps, the words each says, and a per-turn tracker that ends every
 * step it started exactly once.
 *
 * Both halves of the wire load this file: pure, no server imports, no React.
 */

import { hostOf } from "@/lib/tools/web-sources";

export type StepKind = "library" | "web" | "page" | "card";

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
}

/** What a turn shows: the latest step still running, without its wire fields. */
export type ActiveStep = Pick<StepFrame, "kind" | "detail">;

/** The tool calls that are steps. Skills speak through `dispatch` and their stages; the other free tools are quick. */
const STEP_TOOLS: ReadonlyMap<string, StepKind> = new Map<string, StepKind>([
  ["search_corpus", "library"],
  ["web_search", "web"],
  ["read_page", "page"],
  ["emit_card", "card"],
]);

const KINDS: ReadonlySet<string> = new Set<StepKind>(["library", "web", "page", "card"]);

export function stepKindOf(toolName: string): StepKind | null {
  return STEP_TOOLS.get(toolName) ?? null;
}

/** A detail's ceiling, in characters (spec §4.1). The line itself truncates at one line. */
export const MAX_STEP_DETAIL = 120;

const oneLine = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** What a step says once its arguments are complete: the model's own words, on one line, capped. */
export function stepDetail(kind: StepKind, args: Record<string, unknown>): string | undefined {
  let detail = "";
  if (kind === "library") detail = oneLine(args.query);
  else if (kind === "web") detail = oneLine(args.question);
  else if (kind === "page") detail = hostOf(oneLine(args.url)) ?? "";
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
  return { id: d.id, kind: d.kind as StepKind, ...(detail ? { detail } : {}), status: d.status };
}

export interface StepTracker {
  /** Its tool's name streamed in. Once per id. */
  start(id: string, kind: StepKind): void;
  /** Its arguments are complete: say what it is doing. Nothing for a step not open, or no words. */
  detail(id: string, detail: string | undefined): void;
  /** It ended. Once per started id. */
  done(id: string): void;
  /** Ends every step still open: calls that never ran (refused, malformed, a stopped round). */
  closeAll(): void;
}

export function createStepTracker(emit: (frame: StepFrame) => void): StepTracker {
  const open = new Map<string, StepKind>();
  const started = new Set<string>();
  const done = (id: string) => {
    const kind = open.get(id);
    if (!kind) return;
    open.delete(id);
    emit({ id, kind, status: "done" });
  };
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
    closeAll() {
      for (const id of [...open.keys()]) done(id);
    },
  };
}
```

`src/lib/thread-next/step-words.ts`:

```ts
/**
 * step-words.ts — what the live line says while the chat works (spec 2026-12-07-chat-step-progress §4.3,
 * owner rulings 2026-12-07: specific words). Input claims only: what it is looking at, never what it found.
 * No counts, no durations.
 *
 * Pure: no React.
 */

import type { ActiveStep } from "@/lib/tools/chat-steps";

const BARE: Readonly<Record<ActiveStep["kind"], string>> = {
  library: "Looking through proven videos",
  web: "Searching the web",
  page: "Reading a page",
  card: "Putting it in a card",
};

export function stepWords(step: ActiveStep): string {
  const detail = step.detail?.trim();
  if (!detail) return BARE[step.kind];
  switch (step.kind) {
    case "library":
      return `${BARE.library}: ${detail}`;
    case "web":
      return `${BARE.web} for ${detail}`;
    case "page":
      return `Reading ${detail}`;
    case "card":
      return BARE.card;
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/web-sources.test.ts src/lib/tools/__tests__/chat-steps.test.ts src/lib/thread-next/__tests__/step-words.test.ts`
Expected: PASS (all).

- [ ] **Step 5: Commit**

```bash
git add src/lib/tools/web-sources.ts src/lib/tools/chat-steps.ts src/lib/thread-next/step-words.ts src/lib/tools/__tests__/web-sources.test.ts src/lib/tools/__tests__/chat-steps.test.ts src/lib/thread-next/__tests__/step-words.test.ts
git commit -m "feat(chat): the step frame's contract, its words, and the web-sources helpers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: A web lookup's sources, and the `web-sources` block

**Files:**
- Modify: `src/lib/tools/web-tool.ts:72` (`WebResult`), after `answerOf` (`:103-113`), and `runWebTool` (`:115-147`)
- Modify: `src/lib/tools/blocks.ts` (after `turnStatusBlock`, `:1096-1106`)
- Modify: `src/lib/tools/block-registry.ts:49` (beside `"turn-status"`)
- Modify: `src/lib/tools/on-screen.ts:261` (`NON_RECORD_BLOCKS`, beside `"turn-status"`)
- Create: `src/components/thread/web-sources-block.tsx`
- Modify: `src/components/thread/message-blocks.tsx:21,51`
- Create: `src/lib/tools/__tests__/fixtures/web-search-reply.ts`
- Test: `src/lib/tools/__tests__/web-tool.test.ts` (modify one assert, add a describe), `src/lib/tools/__tests__/web-sources-block.test.tsx` (create)

**Interfaces:**
- Consumes (Task 1): `MAX_WEB_SOURCES`, `WebSource`, `hostOf`, `webSourceKey` from `@/lib/tools/web-sources`.
- Produces:
  - `web-tool.ts`: `type WebResult = { ok: true; answer: string; sources?: WebSource[] } | { ok: false; error: string }`; `citedSourcesOf(answer: string): WebSource[]`; `sourcesOf(reply: unknown, givenPage?: string): WebSource[]`; `runWebTool` returns `sources` on success.
  - `blocks.ts`: `WebSourcesBlockSchema`; `type WebSourcesBlock`; `webSourcesBlock(sources: readonly WebSource[]): WebSourcesBlock`.
  - `web-sources-block.tsx`: `WebSourcesBlockRenderer` (returns null).

**Measured reply shape** (spec §4.4, 2026-12-07): `output` = two `web_search_call` items (`action.sources: [{ type: "url", url }]`, 16 and 19 urls) then one `message` whose `content[0].annotations` is `[]` and whose text ends in a `Sources:` line. The raw reply is in `.scratch/step-progress/web-sources-reply.json` (gitignored); the fixture below is a trimmed copy.

- [ ] **Step 1: Write the fixture**

`src/lib/tools/__tests__/fixtures/web-search-reply.ts`:

```ts
/**
 * A real Responses reply to one `web_search` lookup (2026-12-07, qwen4-max, the body `webRequest` builds),
 * trimmed: each `web_search_call` keeps 5 of its returned addresses, including the one the answer cites and
 * the tracking-parameter one; the message is verbatim. `annotations` was empty in the real reply.
 */
export const WEB_SEARCH_REPLY = {
  output: [
    {
      type: "web_search_call",
      status: "completed",
      action: {
        type: "search",
        query: "TikTok maximum video length upload mobile app 2026",
        sources: [
          { type: "url", url: "https://outfeed.ai/blog/how-long-can-tiktok-videos-be/" },
          { type: "url", url: "https://deepege.com/en/guides/tiktok-video-length/" },
          { type: "url", url: "https://metricool.com/tiktok-video-length/" },
          { type: "url", url: "https://www.obsbot.com/blog/tiktok/how-to-make-a-tiktok-longer?srsltid=AY6E9621ROz" },
          { type: "url", url: "https://www.tiktok.com/discover/can-you-upload-videos-longer-than-10-minutes" },
        ],
      },
    },
    {
      type: "web_search_call",
      status: "completed",
      action: {
        type: "search",
        query: "TikTok support creating a TikTok video length 10 minutes upload 60 minutes",
        sources: [
          { type: "url", url: "https://wccftech.com/tiktok-tests-60-minute-video-uploads/" },
          { type: "url", url: "https://www.engadget.com/tiktok-time-limit-10-minutes-174130936.html" },
          { type: "url", url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools" },
          { type: "url", url: "https://support.tiktok.com/en/using-tiktok/creating-videos/tiktok-stories" },
          { type: "url", url: "https://support.tiktok.com/en/using-tiktok/creating-videos/sounds" },
        ],
      },
    },
    {
      type: "message",
      role: "assistant",
      status: "completed",
      content: [
        {
          type: "output_text",
          annotations: [],
          text:
            "TikTok’s official support page says videos **uploaded in the TikTok app can be up to 60 minutes long**. " +
            "Videos recorded with TikTok’s camera are capped at 10 minutes.\n\nSources:\n" +
            "- Camera tools — TikTok Support, https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools, accessed December 7, 2026",
        },
      ],
    },
  ],
};
```

- [ ] **Step 2: Write the failing tests**

In `src/lib/tools/__tests__/web-tool.test.ts`:
1. Extend the import on line 7 to `import { MAX_WEB_CALLS, RESPONSES_URL, WEB_TIMEOUT_MS, answerOf, citedSourcesOf, runWebTool, sourcesOf, webRequest } from "../web-tool";` and add `import { WEB_SEARCH_REPLY } from "./fixtures/web-search-reply";`.
2. In "posts the request to the Responses endpoint and returns the answer" change the assert to `expect(res).toEqual({ ok: true, answer: expect.stringContaining("€4.49"), sources: [] });` (that reply's Sources line holds no link).
3. Append:

```ts
describe("citedSourcesOf", () => {
  it("reads each link on the Sources lines, with the words before it as its title", () => {
    expect(citedSourcesOf(answerOf(WEB_SEARCH_REPLY))).toEqual([
      { url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools", title: "Camera tools — TikTok Support" },
    ]);
  });
  it("reads markdown links and numbered lines", () => {
    const answer = "Yes.\n\n**Sources:**\n1. [Seller fees](https://seller.tiktok.com/fees).\n2. https://a.com/b";
    expect(citedSourcesOf(answer)).toEqual([{ url: "https://seller.tiktok.com/fees", title: "Seller fees" }, { url: "https://a.com/b" }]);
  });
  it("with no Sources line, reads links anywhere in the answer", () => {
    expect(citedSourcesOf("See https://a.com/x, it says so.")).toEqual([{ url: "https://a.com/x", title: "See" }]);
  });
});

/** A copy of the measured reply with its answer text rewritten. */
const withAnswer = (edit: (text: string) => string) => {
  const reply = structuredClone(WEB_SEARCH_REPLY);
  const part = (reply.output[2] as unknown as { content: { text: string }[] }).content[0]!;
  part.text = edit(part.text);
  return reply;
};

describe("sourcesOf", () => {
  it("keeps a link the answer cites AND the search returned, as the search returned it", () => {
    expect(sourcesOf(WEB_SEARCH_REPLY)).toEqual([
      { url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools", title: "Camera tools — TikTok Support" },
    ]);
  });
  it("drops a cited link the search never returned: an invented link never shows", () => {
    const reply = withAnswer((t) => `${t}\n- Made up, https://invented.example/page`);
    expect(sourcesOf(reply).map((s) => s.url)).not.toContain("https://invented.example/page");
  });
  it("matches across a tracking parameter, a trailing slash and www.", () => {
    const reply = withAnswer(() => "x\n\nSources:\n- Obsbot, https://obsbot.com/blog/tiktok/how-to-make-a-tiktok-longer/");
    expect(sourcesOf(reply)).toEqual([
      { url: "https://www.obsbot.com/blog/tiktok/how-to-make-a-tiktok-longer?srsltid=AY6E9621ROz", title: "Obsbot" },
    ]);
  });
  it("counts the page the creator gave as returned (a page read)", () => {
    const reply = { output: [{ type: "message", content: [{ text: "It says 60 minutes.\n\nSources:\n- Camera tools, https://support.tiktok.com/en/camera" }] }] };
    expect(sourcesOf(reply, "https://support.tiktok.com/en/camera")).toEqual([{ url: "https://support.tiktok.com/en/camera", title: "Camera tools" }]);
    expect(sourcesOf(reply)).toEqual([]);
  });
  it("keeps each page once and at most five", () => {
    const urls = ["a", "b", "c", "d", "e", "f"].map((h) => `https://${h}.com/p`);
    const reply = {
      output: [
        { type: "web_search_call", action: { sources: urls.map((url) => ({ type: "url", url })) } },
        { type: "message", content: [{ text: `x\n\nSources:\n${[...urls, urls[0]].map((u) => `- ${u}`).join("\n")}` }] },
      ],
    };
    expect(sourcesOf(reply).map((s) => s.url)).toEqual(urls.slice(0, 5));
  });
  it("is empty for a reply with no output", () => {
    expect(sourcesOf(null)).toEqual([]);
  });
});

describe("runWebTool sources", () => {
  it("returns the reply's sources beside its answer", async () => {
    const res = await runWebTool("web_search", { question: "TikTok max upload" }, { fetch: reply(WEB_SEARCH_REPLY), apiKey: "k" });
    expect(res).toEqual({
      ok: true,
      answer: expect.stringContaining("60 minutes"),
      sources: [{ url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools", title: "Camera tools — TikTok Support" }],
    });
  });
});
```

(`reply(...)` is the file's existing fetch stand-in, used by the runWebTool tests above.)

`src/lib/tools/__tests__/web-sources-block.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { validateBlock } from "@/lib/tools/block-registry";
import { webSourcesBlock } from "@/lib/tools/blocks";
import { NON_RECORD_BLOCKS } from "@/lib/tools/on-screen";
import { WebSourcesBlockRenderer } from "@/components/thread/web-sources-block";

describe("web-sources block", () => {
  it("validates one to five http(s) sources, titles optional", () => {
    expect(validateBlock(webSourcesBlock([{ url: "https://a.com/x", title: "A" }, { url: "http://b.com" }])).ok).toBe(true);
  });
  it("caps at five", () => {
    const six = ["a", "b", "c", "d", "e", "f"].map((h) => ({ url: `https://${h}.com` }));
    expect(webSourcesBlock(six).props.sources).toHaveLength(5);
  });
  it("refuses no sources, or an address that is not http(s)", () => {
    expect(validateBlock({ type: "web-sources", props: { sources: [] } }).ok).toBe(false);
    expect(validateBlock({ type: "web-sources", props: { sources: [{ url: "javascript:alert(1)" }] } }).ok).toBe(false);
  });
  it("is never replayed to the model as a result", () => {
    expect(NON_RECORD_BLOCKS["web-sources"]).toMatch(/not a result/);
  });
  it("draws nothing in the legacy look", () => {
    expect(renderToStaticMarkup(<WebSourcesBlockRenderer />)).toBe("");
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/web-tool.test.ts src/lib/tools/__tests__/web-sources-block.test.tsx`
Expected: FAIL — `citedSourcesOf`, `sourcesOf`, `webSourcesBlock`, the renderer do not exist; `runWebTool` returns no `sources`.

- [ ] **Step 4: Implement `web-tool.ts`**

Add `import { MAX_WEB_SOURCES, webSourceKey, type WebSource } from "@/lib/tools/web-sources";` to the imports. Replace line 72:

```ts
/**
 * A lookup's answer, and the links it came from (step progress spec §4.4): each cited by the answer AND
 * returned by the search. The chat model reads `answer` alone; `sources` are drawn for the creator.
 */
export type WebResult = { ok: true; answer: string; sources?: WebSource[] } | { ok: false; error: string };
```

After `answerOf`, add:

```ts
/** An http(s) address in running text; trailing punctuation is dropped after the match. */
const LINK_IN_TEXT = /https?:\/\/[^\s<>()[\]"'`]+/g;
const MARKDOWN_LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/;
const SOURCES_MARKER = /\bsources?\s*\**\s*:/gi;

const trimLink = (url: string) => url.replace(/[.,;:!?*_]+$/, "");
/** The words before a link on its line, without list marks, the Sources marker, markdown and joining punctuation. */
const titleOf = (before: string): string | undefined => {
  const t = before
    .replace(SOURCES_MARKER, "")
    .replace(/^[\s\-*•>\d.)]+/, "")
    .replace(/\*\*/g, "")
    .replace(/[\s,:;—–(-]+$/, "")
    .trim()
    .slice(0, 200);
  return t || undefined;
};

/**
 * The links the answer cites: each one on its "Sources:" lines (the instruction asks for them), or anywhere in
 * the answer when it has no such line, with the words before it on its line as its title. In order.
 */
export function citedSourcesOf(answer: string): WebSource[] {
  const markers = [...answer.matchAll(SOURCES_MARKER)];
  const last = markers[markers.length - 1];
  const section = last?.index !== undefined ? answer.slice(last.index) : answer;
  const out: WebSource[] = [];
  for (const line of section.split("\n")) {
    const md = MARKDOWN_LINK.exec(line);
    if (md) {
      const title = titleOf(md[1]!);
      out.push({ url: md[2]!, ...(title ? { title } : {}) });
      continue;
    }
    for (const match of line.matchAll(LINK_IN_TEXT)) {
      const title = titleOf(line.slice(0, match.index));
      out.push({ url: trimLink(match[0]), ...(title ? { title } : {}) });
    }
  }
  return out;
}

/**
 * The sources a reply may show (spec §4.4, measured 2026-12-07: the reply carries no structured citation, and
 * its search calls list every address they returned, most of them unused): a link the answer cites AND a search
 * call returned (or, for a page read, the page the creator gave), as the search returned it. An invented link
 * never shows; a returned page the answer did not use is not a source. Each page once, at most five.
 */
export function sourcesOf(reply: unknown, givenPage?: string): WebSource[] {
  const returned = new Map<string, string>();
  const add = (url: unknown) => {
    if (typeof url !== "string") return;
    const key = webSourceKey(url);
    if (key && !returned.has(key)) returned.set(key, url.trim());
  };
  const output = (reply as { output?: unknown } | null)?.output;
  if (Array.isArray(output)) {
    for (const item of output) {
      const listed = (item as { action?: { sources?: unknown } } | null)?.action?.sources;
      if (Array.isArray(listed)) for (const s of listed) add((s as { url?: unknown } | null)?.url);
    }
  }
  if (givenPage) add(givenPage);
  const out: WebSource[] = [];
  const seen = new Set<string>();
  for (const cited of citedSourcesOf(answerOf(reply))) {
    const key = webSourceKey(cited.url);
    const url = key ? returned.get(key) : undefined;
    if (!key || !url || seen.has(key)) continue;
    seen.add(key);
    out.push({ url, ...(cited.title ? { title: cited.title } : {}) });
    if (out.length === MAX_WEB_SOURCES) break;
  }
  return out;
}
```

In `runWebTool`, replace

```ts
    const answer = answerOf(await res.json().catch(() => null));
    if (!answer) return failed("the web lookup came back empty");
    return { ok: true, answer: answer.slice(0, MAX_ANSWER_CHARS) };
```

with

```ts
    const reply: unknown = await res.json().catch(() => null);
    const answer = answerOf(reply);
    if (!answer) return failed("the web lookup came back empty");
    return { ok: true, answer: answer.slice(0, MAX_ANSWER_CHARS), sources: sourcesOf(reply, name === "read_page" ? text(args.url) : undefined) };
```

- [ ] **Step 5: Implement the block**

`src/lib/tools/blocks.ts`: add `import { MAX_WEB_SOURCES, hostOf, type WebSource } from "./web-sources";` beside the other imports, and after `turnStatusBlock`:

```ts
/**
 * The links a web answer came from (spec 2026-12-07-chat-step-progress §4.4): each cited by the answer AND
 * returned by the search (`sourcesOf`, web-tool.ts). The new look draws them as one row under the answer;
 * the legacy look draws nothing.
 */
export const WebSourcesBlockSchema = z.object({
  type: z.literal("web-sources"),
  props: z.object({
    sources: z
      .array(
        z.object({
          url: z.string().max(2048).refine((u) => hostOf(u) !== null, "an http(s) address"),
          title: z.string().max(200).optional(),
        }),
      )
      .min(1)
      .max(MAX_WEB_SOURCES),
  }),
});

export type WebSourcesBlock = z.infer<typeof WebSourcesBlockSchema>;

export function webSourcesBlock(sources: readonly WebSource[]): WebSourcesBlock {
  return {
    type: "web-sources",
    props: { sources: sources.slice(0, MAX_WEB_SOURCES).map((s) => ({ url: s.url, ...(s.title ? { title: s.title } : {}) })) },
  };
}
```

`src/lib/tools/block-registry.ts`: add `WebSourcesBlockSchema,` to the import from `./blocks`, and after the `"turn-status"` row:

```ts
  // The links a web answer came from (step progress): drawn under the answer in the new look only.
  "web-sources": { schema: WebSourcesBlockSchema as z.ZodType },
```

`src/lib/tools/on-screen.ts`, in `NON_RECORD_BLOCKS` after `"turn-status"`:

```ts
  "web-sources": "the links a web answer came from, drawn under it; not a result, the answer itself is replayed as its turn",
```

`src/components/thread/web-sources-block.tsx`:

```tsx
'use client';

/**
 * Legacy look: draws nothing (spec 2026-12-07-chat-step-progress §4.7: flag off renders as before). The new
 * look draws a turn's sources as one row (`WebSourcesRow`, thread-next).
 */
export function WebSourcesBlockRenderer(): null {
  return null;
}
```

`src/components/thread/message-blocks.tsx`: `import { WebSourcesBlockRenderer } from '@/components/thread/web-sources-block';` beside the turn-status import, and `"web-sources": WebSourcesBlockRenderer,` after `"turn-status": TurnStatusBlockRenderer,`.

- [ ] **Step 6: Run the tests to verify they pass, with the registry drift guards**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/web-tool.test.ts src/lib/tools/__tests__/web-sources-block.test.tsx src/lib/tools/__tests__/chat-reachability.test.ts src/lib/tools/__tests__/block-registry.test.ts "src/app/(app)/dev/cards/__tests__/fixtures.test.ts"`
Expected: PASS. `chat-reachability` fails with `Block "web-sources" has no representation…` if the `NON_RECORD_BLOCKS` row is missing.

- [ ] **Step 7: Commit**

```bash
git add src/lib/tools/web-tool.ts src/lib/tools/blocks.ts src/lib/tools/block-registry.ts src/lib/tools/on-screen.ts src/components/thread/web-sources-block.tsx src/components/thread/message-blocks.tsx src/lib/tools/__tests__/fixtures/web-search-reply.ts src/lib/tools/__tests__/web-tool.test.ts src/lib/tools/__tests__/web-sources-block.test.tsx
git commit -m "feat(chat): a web lookup keeps the links its answer cites and its search returned

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The loop sends steps and the sources block; the route streams them

**Files:**
- Modify: `src/lib/tools/chat-agent-loop.ts` — input interface (`:349`), tracker (`:1217`), round tools (`:1293-1297`), stream accumulation (`:1404-1413`), calls (`:1423-1425`), corpus (`:1493-1506`), `emit_card` (`:1655-1661`), web (`:1740-1749`), round end (`:1971-1973`)
- Modify: `src/app/api/tools/chat/route.ts` — header doc (`:24-29`), callbacks (`:872`)
- Test: `src/lib/tools/__tests__/chat-agent-loop-steps.test.ts` (create), `src/app/api/tools/chat/__tests__/route-steps.test.ts` (create)

**Interfaces:**
- Consumes: Task 1 `createStepTracker`, `stepDetail`, `stepKindOf`, `StepFrame`; Task 2 `webSourcesBlock`, `WebResult.sources`.
- Produces: `ChatAgentStreamInput.onStep?: (frame: StepFrame) => void`; the route's `event: step` frame with the `StepFrame` JSON; a `web-sources` block through `onBlock` and `uiBlocks`.

- [ ] **Step 1: Write the failing loop tests**

`src/lib/tools/__tests__/chat-agent-loop-steps.test.ts`:

```ts
/**
 * chat-agent-loop-steps.test.ts — the chat's steps (spec 2026-12-07-chat-step-progress §4.2): a step starts
 * the moment a bound tool's name streams in, says the model's own words once its arguments are complete, and
 * ends exactly once on every path; a web lookup's sources become a saved block while the model reads the
 * answer alone. The model stream, the web runner and the corpus executor are the scripted I/O boundaries.
 */
import { describe, expect, it, vi } from "vitest";
import {
  runChatAgentStream,
  type ChatAgentStreamDeps,
  type ChatAgentStreamInput,
  type StreamChunk,
  type StreamingChatComplete,
} from "@/lib/tools/chat-agent-loop";
import type { StepFrame } from "@/lib/tools/chat-steps";
import type { WebRunner } from "@/lib/tools/web-tool";

const textChunk = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const nameChunk = (index: number, id: string, name: string): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, id, function: { name } }] } }],
});
const argsChunk = (index: number, args: unknown): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, function: { arguments: JSON.stringify(args) } }] } }],
});

/** Rounds of chunks; a string in a round is pushed to `events` when the stream reaches it. */
function scripted(rounds: Array<Array<StreamChunk | string>>, events: string[]) {
  let i = 0;
  const fn = vi.fn(async (_params: Record<string, unknown>) => {
    const items = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const item of items) {
        if (typeof item === "string") events.push(item);
        else yield item;
      }
    })();
  });
  return fn as typeof fn & StreamingChatComplete;
}

function recorder() {
  const events: string[] = [];
  const frames: StepFrame[] = [];
  const input = (over: Partial<ChatAgentStreamInput> = {}): ChatAgentStreamInput => ({
    ask: "x",
    context: { platform: "tiktok", profileRow: null, audience: null },
    systemPrompt: "sys",
    onToken: vi.fn(),
    onBlock: (b) => events.push(`block ${(b as { type: string }).type}`),
    onStep: (f) => {
      frames.push(f);
      events.push(`step ${f.id} ${f.status}${f.detail ? ` ${f.detail}` : ""}`);
    },
    ...over,
  });
  return { events, frames, input };
}

const deps = (streamComplete: StreamingChatComplete, over: Partial<ChatAgentStreamDeps> = {}): ChatAgentStreamDeps => ({
  streamComplete,
  model: "test-model",
  seed: 1,
  skills: [],
  web: null,
  ...over,
});

const SOURCE = { url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools", title: "Camera tools" };
const BRIEF = { cards: [{ recipe: "brief", deliverable: { kind: "claim", text: "Ship it ugly." }, body: [{ kind: "bullets", items: ["Post before it is ready."] }] }] };
const donesOf = (frames: StepFrame[]) => frames.filter((f) => f.status === "done").map((f) => f.id).sort();

describe("runChatAgentStream [steps]", () => {
  it("a web lookup: active at its name before its arguments, then its question, done, then its sources block", async () => {
    const { events, input } = recorder();
    const web = vi.fn<WebRunner>(async () => ({ ok: true, answer: "Sixty minutes.", sources: [SOURCE] }));
    const stream = scripted(
      [[nameChunk(0, "w1", "web_search"), "arguments streaming", argsChunk(0, { question: "TikTok max upload length" })], [textChunk("Sixty minutes.")]],
      events,
    );

    await runChatAgentStream(input(), deps(stream, { web }));

    expect(events).toEqual([
      "step 1:0 active",
      "arguments streaming",
      "step 1:0 active TikTok max upload length",
      "step 1:0 done",
      "block web-sources",
    ]);
  });

  it("the model reads the answer alone, exactly as before the sources existed", async () => {
    const { events, input } = recorder();
    const web = vi.fn<WebRunner>(async () => ({ ok: true, answer: "Sixty minutes.", sources: [SOURCE] }));
    const stream = scripted([[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "q" })], [textChunk("ok")]], events);

    const res = await runChatAgentStream(input(), deps(stream, { web }));

    const second = stream.mock.calls[1]![0] as { messages: { role: string; tool_call_id?: string; content?: string }[] };
    expect(second.messages).toContainEqual({ role: "tool", tool_call_id: "w1", content: JSON.stringify({ ok: true, answer: "Sixty minutes." }) });
    expect(res.uiBlocks).toContainEqual({ type: "web-sources", props: { sources: [SOURCE] } });
  });

  it("no sources block when the lookup failed or kept no link", async () => {
    for (const result of [{ ok: false as const, error: "the web lookup took too long" }, { ok: true as const, answer: "x", sources: [] }]) {
      const { events, input } = recorder();
      const stream = scripted([[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "q" })], [textChunk("ok")]], events);
      const res = await runChatAgentStream(input(), deps(stream, { web: vi.fn<WebRunner>(async () => result) }));
      expect(events.filter((e) => e.startsWith("block"))).toEqual([]);
      expect(res.uiBlocks).toEqual([]);
    }
  });

  it("a page read says the page's site", async () => {
    const { frames, input } = recorder();
    const stream = scripted([[nameChunk(0, "p1", "read_page"), argsChunk(0, { url: "https://www.lidl.de/offers" })], [textChunk("ok")]], []);
    await runChatAgentStream(input(), deps(stream, { web: vi.fn<WebRunner>(async () => ({ ok: true, answer: "x" })) }));
    expect(frames.map((f) => f.detail).filter(Boolean)).toEqual(["lidl.de"]);
    expect(frames[0]).toEqual({ id: "1:0", kind: "page", status: "active" });
  });

  it("a library search says its query; a repeat the governor refuses ends without one", async () => {
    const { events, input } = recorder();
    const executeCorpus = vi.fn(async () => ({ content: "[]", citable: [] })) as unknown as ChatAgentStreamDeps["executeCorpus"];
    const q = { query: "gym transformation hooks" };
    const stream = scripted(
      [[nameChunk(0, "s1", "search_corpus"), argsChunk(0, q), nameChunk(1, "s2", "search_corpus"), argsChunk(1, q)], [textChunk("ok")]],
      events,
    );

    await runChatAgentStream(input({ grounding: true }), deps(stream, { executeCorpus }));

    expect(events).toEqual([
      "step 1:0 active",
      "step 1:1 active",
      "step 1:0 active gym transformation hooks",
      "step 1:1 done",
      "step 1:0 done",
    ]);
    expect(executeCorpus).toHaveBeenCalledTimes(1);
  });

  it("a card: active at its name, done after its card went out, and never any words", async () => {
    const { events, input } = recorder();
    const stream = scripted([[nameChunk(0, "c1", "emit_card"), argsChunk(0, BRIEF)], [textChunk("That's the brief.")]], events);

    await runChatAgentStream(input({ composedCards: true }), deps(stream));

    expect(events).toEqual(["step 1:0 active", "block composed-card", "step 1:0 done"]);
  });

  it("a card that fails its recipe still ends its step", async () => {
    const { frames, input } = recorder();
    const stream = scripted([[nameChunk(0, "c1", "emit_card"), argsChunk(0, { cards: [] })], [textChunk("In words, then.")]], []);
    await runChatAgentStream(input({ composedCards: true }), deps(stream));
    expect(donesOf(frames)).toEqual(["1:0"]);
  });

  it("a tool this round does not bind starts no step", async () => {
    const { frames, input } = recorder();
    // No web runner, no grounding, composed cards off: the model calls all three anyway.
    const stream = scripted(
      [[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "q" }), nameChunk(1, "s1", "search_corpus"), argsChunk(1, { query: "q" }), nameChunk(2, "c1", "emit_card"), argsChunk(2, BRIEF)], [textChunk("ok")]],
      [],
    );
    await runChatAgentStream(input(), deps(stream));
    expect(frames).toEqual([]);
  });

  it("every started step ends: the third web call over the limit ends without words", async () => {
    const { frames, input } = recorder();
    const stream = scripted(
      [[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "a" }), nameChunk(1, "w2", "web_search"), argsChunk(1, { question: "b" }), nameChunk(2, "p1", "read_page"), argsChunk(2, { url: "https://a.com" })], [textChunk("ok")]],
      [],
    );
    await runChatAgentStream(input(), deps(stream, { web: vi.fn<WebRunner>(async () => ({ ok: true, answer: "x" })) }));
    expect(donesOf(frames)).toEqual(["1:0", "1:1", "1:2"]);
    expect(frames.some((f) => f.id === "1:2" && f.detail)).toBe(false);
  });

  it("a Stop during a lookup ends the round's other steps too", async () => {
    const { frames, input } = recorder();
    const stop = new AbortController();
    const web = vi.fn<WebRunner>(async () => {
      stop.abort("stop");
      return { ok: true, answer: "x" };
    });
    const stream = scripted(
      [[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "a" }), nameChunk(1, "w2", "web_search"), argsChunk(1, { question: "b" })], [textChunk("ok")]],
      [],
    );
    await runChatAgentStream(input(), deps(stream, { web, signal: stop.signal }));
    expect(web).toHaveBeenCalledTimes(1);
    expect(donesOf(frames)).toEqual(["1:0", "1:1"]);
    expect(frames.some((f) => f.id === "1:1" && f.detail)).toBe(false);
  });
});
```

- [ ] **Step 2: Write the failing route test**

`src/app/api/tools/chat/__tests__/route-steps.test.ts`:

```ts
/**
 * The chat route streams the loop's steps as `step` frames (spec 2026-12-07-chat-step-progress §4.1). The
 * route harness fakes the Qwen client, Supabase and the billing ledger; the route and the loop are real.
 */
import { describe, expect, it, vi } from "vitest";
import { callRound, post, readAll, script, textRound } from "./turn-harness";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

describe("chat route steps", () => {
  it("a composed card's step goes out as `step` frames: active at its name, done after it", async () => {
    vi.stubEnv("COMPOSED_CARDS", "true");
    script([callRound("emit_card", { cards: [] }), textRound("Here it is in words.")]);
    const sse = await readAll(await post({ ask: "compare my two hooks", turnId: TURN }));
    expect(sse).toContain('event: step\ndata: {"id":"1:0","kind":"card","status":"active"}\n\n');
    expect(sse).toContain('event: step\ndata: {"id":"1:0","kind":"card","status":"done"}\n\n');
    expect(sse.indexOf('"status":"active"')).toBeLessThan(sse.indexOf('"status":"done"'));
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/chat-agent-loop-steps.test.ts src/app/api/tools/chat/__tests__/route-steps.test.ts`
Expected: FAIL — no `step` events / frames are produced (`onStep` is never called).

- [ ] **Step 4: Implement in the loop**

Imports (top of `chat-agent-loop.ts`):

```ts
import { createStepTracker, stepDetail, stepKindOf, type StepFrame } from "@/lib/tools/chat-steps";
import { webSourcesBlock } from "@/lib/tools/blocks";
```

(If `blocks.ts` is already imported in this file, add `webSourcesBlock` to that import instead.)

In `ChatAgentStreamInput`, after `onDispatch?: (skill: string) => void;` (`:349`):

```ts
  /**
   * What the chat is doing while it works (step progress spec §4.1, §4.2): a library search, a web lookup, a
   * page read or a card being composed. `active` the moment a tool this round binds streams its name in,
   * `active` again with the model's own words once its arguments are complete, then `done` exactly once on
   * every path. The route streams it as the `step` SSE frame; live only, never saved.
   */
  onStep?: (frame: StepFrame) => void;
```

Beside `let webCalls = 0;` (`:1217`):

```ts
  /** The turn's steps (step progress §4.2): each started step ends exactly once. */
  const steps = createStepTracker((frame) => input.onStep?.(frame));
```

Right after the `roundTools` filter (after `:1297`):

```ts
    const roundToolNames = new Set(roundTools.map((t) => (t as { function?: { name?: string } }).function?.name ?? ""));
```

Replace the tool-call accumulation (`:1404-1413`):

```ts
        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            const acc = toolAcc.get(idx) ?? { args: "" };
            const named = !!acc.name;
            if (tc.id) acc.id = tc.id;
            if (tc.function?.name) acc.name = tc.function.name;
            if (tc.function?.arguments) acc.args += tc.function.arguments;
            toolAcc.set(idx, acc);
            // A step starts the moment its tool's name streams in (step progress §4.2): for a card the
            // arguments ARE the card, and streaming them is the slow part. Only a tool this round binds.
            if (!named && acc.name && roundToolNames.has(acc.name)) {
              const kind = stepKindOf(acc.name);
              if (kind) steps.start(`${round}:${idx}`, kind);
            }
          }
        }
```

Replace the calls resolution (`:1423-1425`) so each call carries its step id (same `id` values as before):

```ts
    // Resolve the round's calls (ids stable so the assistant message + tool results line up). `step` is the
    // call's step id, "<round>:<stream index>", as it started above.
    const calls = [...toolAcc.entries()]
      .filter(([, c]) => c.name)
      .map(([idx, c], i) => ({ id: c.id ?? `call_${round}_${i}`, name: c.name as string, args: c.args, step: `${round}:${idx}` }));
```

Then `grep -n "calls\b" src/lib/tools/chat-agent-loop.ts` and confirm no use spreads a call object into a message (they build `{ id, type, function }` explicitly); the added `step` field must not reach the model.

Corpus searches (`:1493-1506`), inside `governed.map(async ({ call, parsed, verdict }) => {`:

```ts
        if (!verdict.allow) {
          // Not executed: no embed, no RPC, no rows. The refusal IS the tool result.
          steps.done(call.step);
          return { id: call.id, refusal: verdict.refusal, content: "", citable: [] as RetrievedExample[], record: undefined };
        }
        steps.detail(call.step, stepDetail("library", parsed));
        // Row ids only when a composed card could carry one — see ROW_ID_NOTE in corpus-tool.ts.
        // A grounded turn with cards off sends exactly the payload it sends today.
        const res = await executeCorpus(parsed, input.context.platform, round, retrieve, {
          includeRowIds: !!input.composedCards,
        });
        steps.done(call.step);
        return { id: call.id, refusal: undefined, content: res.content, citable: res.citable ?? [], record: res.record };
```

`emit_card` (`:1655-1661`): right after the `for (const block of blocks) { … }` loop that follows `const { blocks, error } = await handleEmitCard(parsed);`, add:

```ts
        steps.done(call.step); // its card (if any) went out first
```

Web tools (`:1740-1749`):

```ts
        if (webCalls >= MAX_WEB_CALLS) {
          steps.done(call.step);
          toolCalls.push({ name: call.name, ran: false, note: "web limit reached" });
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, error: "no more web lookups this turn: answer from what you found" }) });
          continue;
        }
        webCalls++;
        steps.detail(call.step, stepDetail(stepKindOf(call.name) ?? "web", parsed));
        const result = await web(call.name as WebToolName, parsed);
        steps.done(call.step);
        toolCalls.push({ name: call.name, ran: result.ok, ...(result.ok ? {} : { note: result.error }) });
        // The links the answer came from, under it (step progress §4.4): saved like the library's Sources card.
        if (result.ok && result.sources && result.sources.length > 0) {
          const block = webSourcesBlock(result.sources);
          input.onBlock(block); // live render this turn…
          uiBlocks.push(block); // …and persist, or the row vanishes on reload
        }
        // The model reads the answer alone, as before: the sources are the creator's.
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result.ok ? { ok: true, answer: result.answer } : result) });
        continue;
```

Round end (`:1971-1973`), before the existing `if (deps.signal?.aborted) break;`:

```ts
    // A step whose call never ran (refused, malformed, a stopped round) ends here (step progress §4.2).
    steps.closeAll();
```

- [ ] **Step 5: Implement in the route**

`src/app/api/tools/chat/route.ts`, header doc: after the `event: dispatch` line add

```ts
 *   event: step  { id, kind, detail?, status } — what the chat is doing: a library search, a web lookup, a
 *                                         page read, a card being composed (chat-steps.ts); live only
```

After `onDispatch: (skill) => fromLoop("dispatch", { skill }),` (`:872`):

```ts
                // What the chat is doing while it works (step progress §4.1): live only, so never recorded.
                onStep: (frame) => fromLoop("step", frame),
```

- [ ] **Step 6: Run the new tests and the existing loop and route suites**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools src/app/api/tools/chat`
Expected: PASS, including `chat-agent-loop-steps.test.ts`, `route-steps.test.ts`, `chat-agent-loop-web.test.ts` (its tool-result asserts still hold: the payload is unchanged) and `chat-agent-loop-stop.test.ts`.

- [ ] **Step 7: Commit**

```bash
git add src/lib/tools/chat-agent-loop.ts src/app/api/tools/chat/route.ts src/lib/tools/__tests__/chat-agent-loop-steps.test.ts src/app/api/tools/chat/__tests__/route-steps.test.ts
git commit -m "feat(chat): the loop says what it is doing — a step frame per search, lookup, page and card

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: An early-exit save drops the words before a card (F-1)

**Files:**
- Modify: `src/lib/tools/turn-record.ts` (`block`, `runPersisted`, `rowsFor`)
- Test: `src/lib/tools/__tests__/turn-record.test.ts` (one expectation changes, two tests added)

**Interfaces:**
- Consumes: nothing new.
- Produces: `TurnRecord.rowsFor` saves only the prose recorded after the first card (a `composed-card` block, or a run's cards via `runPersisted`), the same rule as the loop's `postCardText`.

- [ ] **Step 1: Change the expectation and add the failing tests**

In `turn-record.test.ts`, test "writes what streamed, minus the runs already saved, then the prose, then the status": change the text expectation to

```ts
    // F-1 (step progress §4.5): the words before the card are its narration; the done path drops them too.
    expect(rows[1]!.blocks).toEqual([{ type: "markdown", props: { text: "Five hooks are up.", origin: "chat-agent" } }]);
```

Append inside `describe("TurnRecord", …)`:

```ts
  it("a composed card drops the words before it, as the screen and the done path do (F-1)", () => {
    const r = new TurnRecord();
    r.text("Here is the comparison:");
    r.block({ type: "composed-card", props: {} });
    r.text("\n\nLead with the cost.");
    const text = r.rowsFor("stopped", TURN).find((x) => x.id === deriveRowId(TURN, "text"))!;
    expect(text.blocks).toEqual([{ type: "markdown", props: { text: "Lead with the cost.", origin: "chat-agent" } }]);
  });

  it("a turn with no card keeps all its prose, sources rows and all", () => {
    const r = new TurnRecord();
    r.text("Checking. ");
    r.block(sources);
    r.block({ type: "web-sources", props: { sources: [{ url: "https://a.com" }] } });
    r.text("It is sixty minutes.");
    const text = r.rowsFor("cut-off", TURN).find((x) => x.id === deriveRowId(TURN, "text"))!;
    expect(text.blocks).toEqual([{ type: "markdown", props: { text: "Checking. It is sixty minutes.", origin: "chat-agent" } }]);
  });
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/turn-record.test.ts`
Expected: FAIL — the first test and the composed-card test still save the pre-card words.

- [ ] **Step 3: Implement**

In `TurnRecord`, add the field and helper, and change `block`, `runPersisted` and the start of `rowsFor`'s text:

```ts
  /**
   * Where the prose stood when the first card landed (F-1, the loop's `postCardText`): the words before a
   * card are its narration, which the done path does not save and the new look drops when the card lands
   * (step progress spec §4.5), so a stopped or cut-off turn reloads as the screen showed it. Null until a card.
   */
  private cardAt: number | null = null;

  private markCard(): void {
    if (this.cardAt === null) this.cardAt = this.prose.length;
  }

  block(b: unknown): void {
    if ((b as { type?: unknown } | null)?.type === "composed-card") this.markCard();
    if (!this.persisted.has(b)) this.blocks.push(b);
  }

  runPersisted(blocks: unknown[], skillKey?: string): void {
    if (blocks.length > 0) this.markCard();
    for (const b of blocks) this.persisted.add(b);
    if (skillKey && !this.skills.includes(skillKey)) this.skills.push(skillKey);
  }
```

and in `rowsFor` replace `const text = capRunawayProse(stripLeakedReasoning(this.prose)).trim();` with

```ts
    const prose = this.cardAt === null ? this.prose : this.prose.slice(this.cardAt);
    const text = capRunawayProse(stripLeakedReasoning(prose)).trim();
```

Update the file's header comment line "Done turns keep today's assembly; this serves Stop, errors and the soft deadline" by appending: "Like the done path, it saves only the prose after the first card (F-1)."

- [ ] **Step 4: Run the record and route durability suites**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/turn-record.test.ts src/app/api/tools/chat`
Expected: PASS. (`route-turn-durability`'s "error after a paid run" saves "Five hooks are", written after the card: unchanged.)

- [ ] **Step 5: Commit**

```bash
git add src/lib/tools/turn-record.ts src/lib/tools/__tests__/turn-record.test.ts
git commit -m "fix(chat): a stopped or cut-off turn saves only the words after its card, as the done path does

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The stream hook holds the step and drops pre-card text; the live turn carries the step

**Files:**
- Modify: `src/hooks/queries/use-chat-stream.ts` (return type `:44-200`, state `:221-246`, `reset` `:282-302`, `stop` `:304-312`, `start` reset `:363-383`, frame handlers `:481-608`, `finally` `:600-606`, `toBlocks` `:619-627`, return `:629-655`)
- Modify: `src/components/thread/thread-turn.tsx:106-141` (`LiveRun`)
- Modify: `src/components/app/home/composer.tsx:4209`
- Test: `src/hooks/queries/__tests__/use-chat-stream.steps.test.ts` (create, flag on), `src/hooks/queries/__tests__/use-chat-stream.test.ts` (add one flag-off test)

**Interfaces:**
- Consumes: Task 1 `parseStepFrame`, `StepFrame`, `ActiveStep`; `RESULT_TYPES` from `@/lib/thread-next/answer-parts`; `NEW_LOOK_ENABLED` from `@/lib/flags/new-look`.
- Produces: `UseChatStreamReturn.step: ActiveStep | null`; `LiveRun.step?: ActiveStep | null`; flag on, `toBlocks()` returns only the text that arrived after the first result-card `block` frame (leading whitespace trimmed).

- [ ] **Step 1: Write the failing tests**

`src/hooks/queries/__tests__/use-chat-stream.steps.test.ts`:

```ts
// @vitest-environment happy-dom
/**
 * useChatStream and the chat's steps (spec 2026-12-07-chat-step-progress §4.5, §4.6): the latest active step
 * is the one the turn shows; it clears on done, on the stream's end and on Stop. Flag on, the words written
 * before a card go when the card lands, as the save drops them. The network (`fetch`) is the only stand-in.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { useChatStream } from "@/hooks/queries/use-chat-stream";
import { encodeSSE } from "@/test/fixtures/stage-events";

/** A chat response whose frames the test sends one by one; `close` ends it. */
function controlled() {
  const enc = new TextEncoder();
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
  return {
    response: new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    push: (event: string, data: unknown) => ctl.enqueue(enc.encode(encodeSSE(event, data))),
    close: () => ctl.close(),
  };
}

function mount(chat: ReturnType<typeof controlled>) {
  global.fetch = vi.fn(async (url: unknown) =>
    String(url).endsWith("/api/tools/chat/stop") ? new Response(null, { status: 204 }) : chat.response,
  ) as unknown as typeof fetch;
  const hook = renderHook(() => useChatStream());
  let running: Promise<void> = Promise.resolve();
  act(() => void (running = hook.result.current.start("q", "tiktok")));
  return { ...hook, running: () => running };
}

beforeEach(() => vi.restoreAllMocks());

describe("useChatStream — steps", () => {
  it("shows the latest active step, with its words once they come, and falls back as steps end", async () => {
    const chat = controlled();
    const { result } = mount(chat);
    chat.push("meta", { coldStart: false });
    chat.push("step", { id: "1:0", kind: "web", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "web" }));
    chat.push("step", { id: "1:0", kind: "web", detail: "TikTok max length", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "web", detail: "TikTok max length" }));
    chat.push("step", { id: "1:1", kind: "library", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "library" }));
    chat.push("step", { id: "1:1", kind: "library", status: "done" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "web", detail: "TikTok max length" }));
    chat.push("step", { id: "1:0", kind: "web", status: "done" });
    await waitFor(() => expect(result.current.step).toBeNull());
    chat.close();
  });

  it("ignores a malformed step frame", async () => {
    const chat = controlled();
    const { result } = mount(chat);
    chat.push("step", { id: "1:0", kind: "skill", status: "active" });
    chat.push("token", { delta: "ok" });
    await waitFor(() => expect(result.current.streamingText).toBe("ok"));
    expect(result.current.step).toBeNull();
    chat.close();
  });

  it("clears the step when the stream ends, even with no done for it", async () => {
    const chat = controlled();
    const { result, running } = mount(chat);
    chat.push("step", { id: "2:0", kind: "card", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "card" }));
    chat.push("done", {});
    chat.close();
    await act(async () => void (await running()));
    expect(result.current.step).toBeNull();
  });

  it("clears the step at Stop", async () => {
    const chat = controlled();
    const { result } = mount(chat);
    chat.push("meta", { coldStart: false, turnId: "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11" });
    chat.push("step", { id: "1:0", kind: "web", status: "active" });
    await waitFor(() => expect(result.current.step).toEqual({ kind: "web" }));
    act(() => result.current.stop());
    expect(result.current.step).toBeNull();
  });

  it("flag on: once a card lands, toBlocks drops the words written before it", async () => {
    const chat = controlled();
    const { result, running } = mount(chat);
    chat.push("token", { delta: "Here is the comparison:" });
    chat.push("block", { block: { type: "composed-card", props: {} } });
    chat.push("token", { delta: "\n\nLead with the cost." });
    chat.push("done", {});
    chat.close();
    await act(async () => void (await running()));
    expect(result.current.streamingText).toBe("Here is the comparison:\n\nLead with the cost.");
    expect(result.current.toBlocks()).toEqual([{ type: "markdown", props: { text: "Lead with the cost." } }]);
  });

  it("flag on: a block that is not a card (sources) keeps the words", async () => {
    const chat = controlled();
    const { result, running } = mount(chat);
    chat.push("token", { delta: "Checking. " });
    chat.push("block", { block: { type: "web-sources", props: { sources: [{ url: "https://a.com" }] } } });
    chat.push("token", { delta: "Sixty minutes." });
    chat.close();
    await act(async () => void (await running()));
    expect(result.current.toBlocks()).toEqual([{ type: "markdown", props: { text: "Checking. Sixty minutes." } }]);
  });
});
```

In `src/hooks/queries/__tests__/use-chat-stream.test.ts`, inside `describe("useChatStream", …)` (this file runs flag off):

```ts
  it("flag off: toBlocks keeps the words written before a card (legacy renders as before)", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      mockSSEResponse([
        encodeSSE("token", { delta: "Here is the comparison:" }),
        encodeSSE("block", { block: { type: "composed-card", props: {} } }),
        encodeSSE("token", { delta: "\n\nLead with the cost." }),
        encodeSSE("done", {}),
      ]),
    );
    const { result } = renderHook(() => useChatStream());
    await act(async () => {
      await result.current.start("compare", "tiktok");
    });
    expect(result.current.toBlocks()).toEqual([{ type: "markdown", props: { text: "Here is the comparison:\n\nLead with the cost." } }]);
  });
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/hooks/queries/__tests__/use-chat-stream.steps.test.ts src/hooks/queries/__tests__/use-chat-stream.test.ts`
Expected: FAIL — `step` is undefined; flag-on `toBlocks()` still returns the whole text. (The flag-off test passes already; it guards the change.)

- [ ] **Step 3: Implement the hook**

Imports:

```ts
import { NEW_LOOK_ENABLED } from '@/lib/flags/new-look';
import { RESULT_TYPES } from '@/lib/thread-next/answer-parts';
import { parseStepFrame, type ActiveStep, type StepFrame } from '@/lib/tools/chat-steps';
```

Header doc, after the `event: token` line: ` *   event: step  { id, kind, detail?, status } — what the chat is doing (chat-steps.ts); the latest active one is `step``.

`UseChatStreamReturn`, after `stages`:

```ts
  /**
   * What the chat is doing right now (`step` SSE frame, spec 2026-12-07-chat-step-progress §4.6): the latest
   * step still running, with the model's own words once they are known. Null between steps, and cleared on
   * done, on the stream's end and on Stop. Live only.
   */
  step: ActiveStep | null;
```

State and refs (beside `stagesRef`):

```ts
  const [step, setStep] = useState<ActiveStep | null>(null);
  // The steps still running, in start order; the last is the one the turn shows.
  const stepsRef = useRef<StepFrame[]>([]);
  // Flag on (step progress §4.5): where the text stood when the first card landed; the words before it go.
  const [cardTextAt, setCardTextAt] = useState<number | null>(null);
  const cardTextAtRef = useRef<number | null>(null);
```

A helper inside the hook (after the refs):

```ts
  /** The turn's step, from the steps still running: the latest, without its wire fields. */
  const showStep = useCallback(() => {
    const last = stepsRef.current[stepsRef.current.length - 1];
    setStep(last ? { kind: last.kind, ...(last.detail ? { detail: last.detail } : {}) } : null);
  }, []);
```

In `reset` and in `start()`'s reset block add:

```ts
    stepsRef.current = [];
    setStep(null);
    cardTextAtRef.current = null;
    setCardTextAt(null);
```

In `stop`, inside `if (isMountedRef.current) { … }`, add:

```ts
      stepsRef.current = [];
      setStep(null);
```

In the `block` handler, after `blocksRef.current = [...blocksRef.current, block];`:

```ts
              // Flag on (step progress §4.5): the first card ends the narration before it, as the save does.
              const type = (block as { type?: unknown } | null)?.type;
              if (NEW_LOOK_ENABLED && cardTextAtRef.current === null && typeof type === 'string' && RESULT_TYPES.has(type)) {
                cardTextAtRef.current = textRef.current.length;
                if (isLive()) setCardTextAt(cardTextAtRef.current);
              }
```

A new handler beside `evidence`:

```ts
          } else if (eventType === 'step') {
            // What the chat is doing (step progress §4.6). parseStepFrame is total: a malformed frame is
            // dropped, never thrown, since a throw here would end the whole turn.
            const frame = parseStepFrame(data);
            if (frame && isLive()) {
              if (frame.status === 'done') {
                stepsRef.current = stepsRef.current.filter((s) => s.id !== frame.id);
              } else if (stepsRef.current.some((s) => s.id === frame.id)) {
                stepsRef.current = stepsRef.current.map((s) => (s.id === frame.id ? { ...s, detail: frame.detail ?? s.detail } : s));
              } else {
                stepsRef.current = [...stepsRef.current, frame];
              }
              showStep();
            }
```

In the `done` handler, inside `if (isLive())`: add `stepsRef.current = []; setStep(null);`.

In `finally`, inside `if (isLive()) { setIsStreaming(false); }`: add `stepsRef.current = []; setStep(null);`.

`start`'s `useCallback` deps: add `showStep` beside `letGo`.

`toBlocks`:

```ts
  const toBlocks = useCallback((): MarkdownBlock[] => {
    // Flag on: once a card landed, only the words after it (step progress §4.5; the save's F-1 rule).
    const text = cardTextAt === null ? streamingText : streamingText.slice(cardTextAt).trimStart();
    if (!text) return [];
    return [{ type: 'markdown', props: { text } }];
  }, [streamingText, cardTextAt]);
```

Return object: add `step,` after `stages,`.

- [ ] **Step 4: Carry the step to the turn**

`src/components/thread/thread-turn.tsx`, in `LiveRun` after `preGuess`:

```ts
  /**
   * What the chat is doing while it works (spec 2026-12-07-chat-step-progress §4.6): a library search, a web
   * lookup, a page read or a card being composed, with the model's own words once known. Read only by the new
   * look, only while no skill run is named. Live only.
   */
  step?: ActiveStep | null;
```

with `import type { ActiveStep } from "@/lib/tools/chat-steps";`.

`src/components/app/home/composer.tsx`, after `preGuess: activeRun.skill === "chat" ? chat.preGuess : null,` (`:4209`):

```ts
          // The chat's step while it works (step progress §4.6), only while the chat run owns the tail.
          step: activeRun.stream === "chat" ? chat.step : null,
```

- [ ] **Step 5: Run the tests and the composer suites**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/hooks/queries src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx`
Expected: PASS.

- [ ] **Step 6: Typecheck**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/hooks/queries/use-chat-stream.ts src/hooks/queries/__tests__/use-chat-stream.steps.test.ts src/hooks/queries/__tests__/use-chat-stream.test.ts src/components/thread/thread-turn.tsx src/components/app/home/composer.tsx
git commit -m "feat(chat): the stream holds the chat's current step; a card ends the words before it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The Sources row under a web answer

**Files:**
- Modify: `src/lib/thread-next/answer-parts.ts` (`AnswerPart` `:47-67`, `composedOnly` `:110-114`, `partsOf` `:116-217`, header doc)
- Create: `src/components/thread-next/web-sources-row.tsx`
- Modify: `src/components/thread-next/thread-turn-next.tsx` (`PartView` switch `:403-452`)
- Test: `src/lib/thread-next/__tests__/answer-parts.web-sources.test.ts` (create), `src/components/thread-next/__tests__/web-sources-row.flag-on.test.tsx` (create)

**Interfaces:**
- Consumes: Task 1 `mergeWebSources`, `hostOf`, `WebSource`; Task 2 `WebSourcesBlock`.
- Produces: `AnswerPart` gains `{ kind: "web-sources"; index: number; sources: WebSource[] }` (one per turn, merged, placed right after the last text part, else before the first status part, else last); `export function isComposedOnly(blocks: readonly unknown[]): boolean` (the renamed `composedOnly`); `WebSourcesRow({ sources }: { sources: readonly WebSource[] })`.

- [ ] **Step 1: Write the failing tests**

`src/lib/thread-next/__tests__/answer-parts.web-sources.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { isComposedOnly, partsOf } from "@/lib/thread-next/answer-parts";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const md = (text: string) => ({ type: "markdown", props: { text } });
const web = (...urls: string[]) => ({ type: "web-sources", props: { sources: urls.map((url) => ({ url })) } });
const status = { type: "turn-status", props: { status: "stopped", turnId: TURN } };
const kinds = (blocks: unknown[]) => partsOf(blocks).map((p) => p.kind);

describe("partsOf — web sources", () => {
  it("sits under the answer's words, whatever order the rows were saved in", () => {
    expect(kinds([web("https://a.com"), md("Sixty minutes.")])).toEqual(["text", "web-sources"]);
    expect(kinds([md("Sixty minutes."), web("https://a.com")])).toEqual(["text", "web-sources"]);
  });
  it("goes above how the turn ended", () => {
    expect(kinds([web("https://a.com"), md("Sixty"), status])).toEqual(["text", "web-sources", "status"]);
    expect(kinds([web("https://a.com"), status])).toEqual(["web-sources", "status"]);
  });
  it("two lookups make one row: in order, each page once, at most five", () => {
    const parts = partsOf([web("https://a.com/1", "https://b.com/1"), web("https://www.a.com/1/", "https://c.com", "https://d.com", "https://e.com", "https://f.com"), md("x")]);
    const row = parts.find((p) => p.kind === "web-sources");
    expect(row && row.kind === "web-sources" ? row.sources.map((s) => s.url) : []).toEqual([
      "https://a.com/1",
      "https://b.com/1",
      "https://c.com",
      "https://d.com",
      "https://e.com",
    ]);
  });
  it("a sources row is not a result card: the words beside it stay", () => {
    expect(isComposedOnly([web("https://a.com"), md("x")])).toBe(false);
    expect(kinds([web("https://a.com"), md("x")])).toContain("text");
  });
});
```

`src/components/thread-next/__tests__/web-sources-row.flag-on.test.tsx`:

```tsx
/** @vitest-environment happy-dom */

/**
 * The Sources row (spec 2026-12-07-chat-step-progress §4.4): under a web answer's words and above its chips,
 * each source's site as a link to it in a new tab; none while the answer is still streaming. Reached through
 * the real `ThreadTurn`, whose constant fork picks `ThreadTurnNext` in the flag-on build.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ThreadTurn, type ThreadTurnProps } from "@/components/thread/thread-turn";

afterEach(() => cleanup());

const ANSWER = "Uploads can be up to sixty minutes.";
const md = (text: string) => ({ type: "markdown", props: { text } });
const web = (...sources: { url: string; title?: string }[]) => ({ type: "web-sources", props: { sources } });
const CAMERA = { url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools", title: "Camera tools — TikTok Support" };

function renderTurn(props: ThreadTurnProps) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ThreadTurn {...props} />
    </QueryClientProvider>,
  );
}

describe("the Sources row", () => {
  it("draws each site as a link to its page, in a new tab, under the words and above the chips", () => {
    const { container } = renderTurn({ userTurn: "how long can a tiktok be?", blocks: [web(CAMERA, { url: "https://www.engadget.com/x" }), md(ANSWER)] });
    const row = container.querySelector('[data-part="web-sources"]')!;
    expect(row).not.toBeNull();
    expect(row.textContent).toContain("Sources");
    const link = screen.getByRole("link", { name: /support\.tiktok\.com/ });
    expect(link).toHaveAttribute("href", CAMERA.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent("support.tiktok.com");
    expect(screen.getByRole("link", { name: /engadget\.com/ })).toHaveTextContent("engadget.com");
    const words = screen.getByText(ANSWER);
    expect(words.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const chips = screen.getByTestId("followup-row");
    expect(row.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("names a link by its title when it has one", () => {
    renderTurn({ userTurn: "q", blocks: [web(CAMERA), md(ANSWER)] });
    expect(screen.getByRole("link", { name: /Camera tools — TikTok Support/ })).toBeTruthy();
  });

  it("is not drawn while the answer is still streaming", () => {
    const { container } = renderTurn({
      userTurn: "q",
      blocks: [web(CAMERA), md("Uploads can")],
      live: { skill: "chat", isStreaming: true, stages: [] },
    });
    expect(container.querySelector('[data-part="web-sources"]')).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/thread-next/__tests__/answer-parts.web-sources.test.ts src/components/thread-next/__tests__/web-sources-row.flag-on.test.tsx`
Expected: FAIL — no `web-sources` part (the block falls to a `fallback` part); `isComposedOnly` is not exported.

- [ ] **Step 3: Implement the part**

`answer-parts.ts`:
- Imports: add `WebSourcesBlock` to the type import from `@/lib/tools/blocks`, and `import { mergeWebSources, type WebSource } from "@/lib/tools/web-sources";`.
- `AnswerPart`: add `| { kind: "web-sources"; index: number; sources: WebSource[] }`.
- Rename `function composedOnly(` to `export function isComposedOnly(` and its one call in `partsOf` (`const closingText = !showText && isComposedOnly(blocks);`).
- Header doc: add a bullet "- `web-sources` (the links a web answer came from, spec 2026-12-07 step progress §4.4): one part per turn, every such block merged (in order, each page once, at most five), placed right after the last text part, else before how the turn ended, else last. Not a result card."
- In `partsOf`, before the `forEach`, declare:

```ts
  // Every web-sources block in the turn, drawn as ONE row under the words (step progress §4.4).
  const webLists: WebSourcesBlock["props"]["sources"][] = [];
  let webIndex: number | null = null;
```

- In the `switch (block.type)`, add:

```ts
      case "web-sources": {
        webLists.push((block as WebSourcesBlock).props.sources);
        if (webIndex === null) webIndex = index;
        return;
      }
```

- After the `forEach`, before `return parts;`:

```ts
  if (webIndex !== null) {
    const sources = mergeWebSources(webLists);
    if (sources.length > 0) {
      const lastText = parts.map((p) => p.kind).lastIndexOf("text");
      const firstStatus = parts.findIndex((p) => p.kind === "status");
      const at = lastText >= 0 ? lastText + 1 : firstStatus >= 0 ? firstStatus : parts.length;
      parts.splice(at, 0, { kind: "web-sources", index: webIndex, sources });
    }
  }
```

- [ ] **Step 4: Implement the row and draw it**

`src/components/thread-next/web-sources-row.tsx`:

```tsx
"use client";

import { outboundUrl } from "@/lib/thread-next/outbound-url";
import { hostOf, type WebSource } from "@/lib/tools/web-sources";

/**
 * The Sources row (spec 2026-12-07-chat-step-progress §4.4, owner 2026-12-07: only web sources stay once the
 * answer lands). Under a web answer's words, above its chips: "Sources" in the muted ink, then each source's
 * site as a link to its page (new tab), separated by " · ", wrapping. Monochrome: no accent. A source whose
 * address is not a plain web address is not drawn; a row with none is not drawn.
 */
export function WebSourcesRow({ sources }: { sources: readonly WebSource[] }) {
  const links = sources.flatMap((s) => {
    const href = outboundUrl(s.url);
    const host = href ? hostOf(href) : null;
    return href && host ? [{ href, host, title: s.title }] : [];
  });
  if (links.length === 0) return null;
  return (
    <div data-part="web-sources" className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-meta leading-[18px]">
      <span className="text-foreground-muted">Sources</span>
      {links.map((link, i) => (
        <span key={link.href} className="flex items-baseline gap-x-1.5">
          {i > 0 ? (
            <span aria-hidden="true" className="text-foreground-muted">
              ·
            </span>
          ) : null}
          <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${link.title ? `${link.title}, ` : ""}${link.host}. Opens in a new tab`}
            className="text-foreground-secondary underline-offset-2 transition-colors duration-150 hover:text-foreground hover:underline"
          >
            {link.host}
          </a>
        </span>
      ))}
    </div>
  );
}
```

`thread-turn-next.tsx`: `import { WebSourcesRow } from "./web-sources-row";` and in `PartView`'s switch, after `case "status": …`:

```tsx
    case "web-sources":
      // The links a web answer came from (step progress §4.4): under its words, above the chips.
      return <WebSourcesRow sources={part.sources} />;
```

- [ ] **Step 5: Run the tests and the existing parts/turn suites**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/thread-next src/components/thread-next`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/thread-next/answer-parts.ts src/components/thread-next/web-sources-row.tsx src/components/thread-next/thread-turn-next.tsx src/lib/thread-next/__tests__/answer-parts.web-sources.test.ts src/components/thread-next/__tests__/web-sources-row.flag-on.test.tsx
git commit -m "feat(thread): a web answer keeps a Sources row of the sites it came from

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The live line and a composed card that shows when it lands

**Files:**
- Modify: `src/components/thread-next/thread-turn-next.tsx` (header doc `:11-15`, `RunWait` `:485-495`, the waiting branch `:572-590`, the mark `:652`)
- Modify: `src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx:1333-1342` (the composed waiting test)
- Test: `src/components/thread-next/__tests__/step-progress.flag-on.test.tsx` (create)

**Interfaces:**
- Consumes: Task 1 `stepWords`, `ActiveStep`; Task 5 `LiveRun.step`; Task 6 `isComposedOnly`.
- Produces: the drawn behaviour of spec §4.5–§4.6. Nothing new exported.

- [ ] **Step 1: Write the failing tests**

`src/components/thread-next/__tests__/step-progress.flag-on.test.tsx`:

```tsx
/** @vitest-environment happy-dom */

/**
 * The chat's live line (spec 2026-12-07-chat-step-progress §4.5, §4.6): a step's words take "Thinking"'s place
 * before the first word, and the working mark's place under words already written; a named run keeps its own
 * words. A composed card shows the moment it lands, its closing line streaming under it. Reached through the
 * real `ThreadTurn` (flag on).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ThreadTurn, type LiveRun, type ThreadTurnProps } from "@/components/thread/thread-turn";
import { composed, md, runHeader } from "./fixtures/answers";

afterEach(() => cleanup());

function renderTurn(props: ThreadTurnProps) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (p: ThreadTurnProps) => (
    <QueryClientProvider client={qc}>
      <ThreadTurn {...p} />
    </QueryClientProvider>
  );
  const r = render(ui(props));
  return { ...r, rerender: (p: ThreadTurnProps) => r.rerender(ui(p)) };
}

const live = (over: Partial<LiveRun> = {}): LiveRun => ({ skill: "chat", isStreaming: true, stages: [], ...over });
const marks = (c: HTMLElement) => [...c.querySelectorAll('[data-part="audience-mark"]')];
const cards = (c: HTMLElement) => c.querySelectorAll('[data-answer="card"]');

describe("the step line", () => {
  it("before the first word, a step's words take Thinking's place", () => {
    renderTurn({ userTurn: "q", blocks: [], live: live({ step: { kind: "web", detail: "TikTok's max upload length" } }) });
    expect(screen.getByRole("status")).toHaveTextContent("Searching the web: TikTok's max upload length");
    expect(screen.queryByText("Thinking")).toBeNull();
  });

  it("says the step alone until its words come", () => {
    renderTurn({ userTurn: "q", blocks: [], live: live({ step: { kind: "library" } }) });
    expect(screen.getByRole("status")).toHaveTextContent("Looking through proven videos");
  });

  it("with no step, the wait still says Thinking", () => {
    renderTurn({ userTurn: "q", blocks: [], live: live() });
    expect(screen.getByRole("status")).toHaveTextContent("Thinking");
  });

  it("under words already written, the step's line takes the working mark's place", () => {
    const { container } = renderTurn({ userTurn: "q", blocks: [md("Checking this week's prices.")], live: live({ step: { kind: "page", detail: "lidl.de" } }) });
    expect(container.textContent).toContain("Checking this week's prices.");
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Reading lidl.de");
    // One mark: the line's own, not a second one under the words.
    expect(marks(container)).toHaveLength(1);
    expect(status).toContainElement(marks(container)[0] as HTMLElement);
  });

  it("once the step ends, the words keep the working mark and no line", () => {
    const { container } = renderTurn({ userTurn: "q", blocks: [md("Checking this week's prices.")], live: live({ step: null }) });
    expect(screen.queryByRole("status")).toBeNull();
    expect(marks(container)).toHaveLength(1);
    expect(marks(container)[0]).toHaveAttribute("data-state", "working");
  });

  it("a named run keeps its own words: a step never speaks over it", () => {
    renderTurn({ userTurn: "hooks for meal prep", blocks: [runHeader("hooks")], live: live({ skill: "hooks", step: { kind: "web" } }) });
    expect(screen.getByRole("status")).toHaveTextContent("Writing hooks");
  });
});

describe("a composed card while the turn streams", () => {
  it("shows the moment it lands, with its closing line under it as it streams; the chips wait for the end", () => {
    const { container, rerender } = renderTurn({ userTurn: "compare my hooks", blocks: [], live: live({ step: { kind: "card" } }) });
    expect(screen.getByRole("status")).toHaveTextContent("Putting it in a card");
    expect(cards(container)).toHaveLength(0);

    rerender({ userTurn: "compare my hooks", blocks: [composed(), md("Lead with")], live: live() });
    expect(cards(container)).toHaveLength(1);
    expect(container.textContent).toContain("Lead with");
    expect(screen.queryByText("Thinking")).toBeNull();
    expect(screen.queryByTestId("followup-row")).toBeNull();

    rerender({ userTurn: "compare my hooks", blocks: [composed(), md("Lead with the cost.")], live: live({ isStreaming: false }) });
    expect(cards(container)).toHaveLength(1);
    expect(screen.getByText("Lead with the cost.")).toBeTruthy();
    expect(screen.getByTestId("followup-row")).toBeTruthy();
  });
});
```

In `thread-turn-next.flag-on.test.tsx`, replace the test "while a composed turn streams it waits: no card and no words until the stream ends" with:

```tsx
  // Step progress (owner 2026-12-07, spec §4.5): it no longer waits for the end.
  it("while a composed turn streams its card shows at once, and its closing line streams under it", () => {
    const live = { skill: "chat" as const, isStreaming: true, stages: [] };
    const blocks = [composedComparison(), md("The confession wins", "chat-agent")];
    const { container, rerender } = renderTurn({ userTurn: "confession vs question", blocks, live });
    expect(cards(container)).toHaveLength(1);
    expect(container.textContent).toContain("The confession wins");
    rerender({ userTurn: "confession vs question", blocks: [composedComparison(), md(COMPOSED_CLOSING, "chat-agent")], live: { ...live, isStreaming: false } });
    expect(cards(container)).toHaveLength(1);
    expect(screen.getByText(COMPOSED_CLOSING)).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next/__tests__/step-progress.flag-on.test.tsx src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx`
Expected: FAIL — the line says "Thinking"; under words there is no line; a composed card hides while streaming.

- [ ] **Step 3: Implement**

Imports in `thread-turn-next.tsx`: `import { stepWords } from "@/lib/thread-next/step-words";`, `import type { ActiveStep } from "@/lib/tools/chat-steps";`, and add `isComposedOnly` to the existing import from `@/lib/thread-next/answer-parts`.

Header doc, the "while the run is live" bullet: after `("Thinking" before the run is named;` insert `the chat's step while it searches, reads a page or composes a card, in place of "Thinking" or under its words (step progress spec 2026-12-07);`. And add to the list: `a composed card draws the moment it lands, its closing line streaming under it (step progress §4.5).`

`RunWait`:

```tsx
function RunWait({
  skill,
  stages,
  evidence,
  step = null,
}: {
  skill: string;
  stages: readonly StageState[];
  evidence: RunEvidence | null | undefined;
  /** The chat's step (step progress §4.6): its words replace "Thinking" while the run is not named. */
  step?: ActiveStep | null;
}) {
  const note = useUsualNote(skill);
  const words = step ? stepWords(step) : statusWords(skill, stages);
```

(the rest of `RunWait` unchanged).

In `ThreadTurnNext`, after `const chatText = skill === "chat" && !cardsIn;`:

```tsx
  // The chat's step while it works (step progress §4.6): only while no skill run is named.
  const step = skill === "chat" ? (live?.step ?? null) : null;
```

The waiting branch becomes:

```tsx
  if (isStreaming && !answerIsIn({ isStreaming, stages, blocks })) {
    if (chatText) {
      // A plain chat answer: its text as it streams (while the run is live), "Thinking" (or the chat's step)
      // before its first word, and the wait kept rather than an empty flash.
      if (runLive) shown = parts.filter((p) => p.kind === "text");
      if (shown.length === 0) waitFor = UNNAMED;
    } else if (skill === "chat" && isComposedOnly(blocks)) {
      // A composed card shows the moment it lands (step progress §4.5): the card, then its closing line as it
      // streams. `answerIsIn` is untouched, so Stop stays in the field and the chips and Copy wait for the end.
    } else {
      // A named run shows its wait and nothing else: no preamble, no half-landed cards. A
      // chat-dispatched run finishes its stages, then bills, then writes its cards, so for a round
      // trip its blocks are only the streamed preamble.
      shown = [];
      waitFor = skill;
    }
  }
```

(In the composed branch `shown` stays `parts` and `waitFor` stays `null`.)

The wait: `{waitFor !== null && <RunWait skill={waitFor} stages={stages} evidence={live?.evidence} step={step} />}`.

The mark (`:652`) becomes:

```tsx
          {writing && step ? (
            // The chat's step under words already written (step progress §4.6): its line, with its own mark.
            <div className="mt-0.5">
              <RunStatus words={stepWords(step)} />
            </div>
          ) : writing || resting ? (
            <AudienceMark state={writing ? "working" : "rest"} className="mt-0.5" />
          ) : null}
```

- [ ] **Step 4: Run the new tests and every thread-next and thread suite**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next src/components/thread src/lib/thread-next src/components/app/home`
Expected: PASS. A composer test that expected a composed card to hide behind "Thinking" while streaming is now wrong by ruling (spec §4.5): change its expectation, and say so in the task report.

- [ ] **Step 5: Typecheck and lint the touched files**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .` then `node node_modules/eslint/bin/eslint.js src/components/thread-next src/lib/thread-next src/lib/tools/chat-steps.ts src/lib/tools/web-sources.ts src/lib/tools/web-tool.ts src/hooks/queries/use-chat-stream.ts src/components/thread/web-sources-block.tsx`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/components/thread-next/thread-turn-next.tsx src/components/thread-next/__tests__/step-progress.flag-on.test.tsx src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx
git commit -m "feat(thread): the chat says what it is doing, and a composed card shows when it lands

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Prove it — the whole suite, the build, and a live signed-in run

**Files:**
- Modify (only if a check finds something): whatever it points at.
- Scratch (gitignored): `.scratch/step-progress/` — the live script and screenshots.
- Modify: `docs/superpowers/specs/2026-12-07-chat-step-progress-design.md` §4.4 — record what the live `read_page` reply looked like.

- [ ] **Step 1: Typecheck, the full suite, the build**

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run
node node_modules/next/dist/bin/next build
```

Run the suite in the background (it takes minutes). Expected: tsc clean; suite green apart from the known pre-existing flakes (compare with the baseline from "Before you start"; for any red test, ask whether it can reach this diff); build succeeds. If the build fails on `next/font/google … exactly one entry`, `rm -rf .next` and build again (memory `next-font-cached-bad-google-answer`).

- [ ] **Step 2: Start the signed-in dev server**

Add a launch configuration (this worktree's `.claude/launch.json`, gitignored) modelled on the previous session's, on a free port (check `lsof -ti:3008 -sTCP:LISTEN`):

```json
{
  "version": "0.0.1",
  "configurations": [
    {
      "name": "dev-step-progress",
      "runtimeExecutable": "bash",
      "runtimeArgs": ["-c", "set -a; . ~/virtuna-v1.1/.env.local; set +a; unset APIFY_TOKEN; export NEXT_PUBLIC_NEW_LOOK=true LIVE_SCRAPE_DEFAULT=false ENGINE_GUESS_PIN=false CHAT_THINKING=false; NODE_OPTIONS='--max-old-space-size=2048' exec node ./node_modules/next/dist/bin/next dev -p 3008"],
      "port": 3008
    }
  ]
}
```

Start it with `preview_start {name: "dev-step-progress"}`. Mint a signed-in storage state with the handoff's script (`docs/HANDOFF-2026-12-07-engine-review.md` §5: `~/virtuna-v1.1/.claude/worktrees/attila-engine-review-113295/.scratch/engine-review-2/mint-session.ts`; copy it into `.scratch/step-progress/` first, and point it at port 3008). Stop the dev server the moment the run is done (memory `stop-dev-server-when-idle`).

- [ ] **Step 3: The live run (paid, owner-approved small sample)**

Owner approved "about three chat turns". This run is **four** (one per step kind, since `read_page`'s reply shape is unmeasured): ask the owner before the fourth, or fold the page read into the web ask if they decline. Write `.scratch/step-progress/live-steps.ts` (raw Playwright, the CLAUDE.md recipe: one browser context at 1280×900, `colorScheme: "dark"`, the minted cookies; screenshots with `animations: "disabled"`, `caret: "hide"` and a tight `clip` around the turn). For each ask, type it into the Home field, press Enter, poll `[data-part="run-words"]` every 200 ms and screenshot the first moment its text starts with the expected words; then wait for the follow-up chips (`[data-testid="followup-row"]`), screenshot the landed turn; reload the page, screenshot the same turn again.

| Ask | Expect live | Expect landed and after reload |
|---|---|---|
| "What's the longest video I can upload to TikTok right now? Look it up." | `Searching the web: …` | answer text, then `Sources` with at least one site link |
| "What does https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools say about video length?" | `Reading support.tiktok.com` | a Sources row with that page; log the raw reply's `output[].type` list from the server log (add a temporary `log.info` in `runWebTool` locally, never committed) |
| "Find me proven gym transformation hooks from the library." | `Looking through proven videos: …` | the existing library Sources card |
| "Compare a confession opening with a question opening for my next video, side by side." | `Putting it in a card` | the composed card with its closing line under it; no pre-card words after the card, live or after reload |

Record per ask: did the step line appear (screenshot path), seconds from send to the line, seconds to the answer, and whether the reload matches the landed turn. If an ask does not trigger its tool (the model chose otherwise), say so; do not re-run it more than once without the owner.

- [ ] **Step 4: Write down the `read_page` shape**

Add one paragraph to the spec §4.4 under "Measured": the `output[].type` list the live page read returned and whether its items carry `action.sources`. If they do not and the given page is not cited by the answer, the row will be empty for page reads: report it to the owner rather than loosening the rule.

- [ ] **Step 5: Commit the spec note; report**

```bash
git add docs/superpowers/specs/2026-12-07-chat-step-progress-design.md
git commit -m "docs(spec): step progress — what the live page read returned

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Report to the owner: the screenshots (paths), the timings table, the suite / tsc / build results with any failures quoted, and that the branch is local and unpushed. Before any push: `git fetch` and confirm #664 is on `main` (`gh pr view 664 --json state`); then rebase this branch onto `origin/main` (resolving the #650 conflict in `chat-agent-loop.ts` if #650 merged: keep `thinking` and the `deps.signal` argument), re-run Step 1, and push only on the owner's word.
