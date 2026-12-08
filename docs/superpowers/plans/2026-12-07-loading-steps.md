# Loading Steps (PR A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every new-look wait shows the run's real checkpoints as a list of steps (the chat's working mark → check → cross, each with the real videos, profiles and pages it touched, as chips at the old rail's size), no result card or outline while a run works, the list folding to one line once the answer lands; and a creator who leaves mid-run and comes back (same tab, leaving /home, a reload, another device) sees the run's steps again — a failed run with the cross where it stopped.

**Architecture:** One server module turns what the routes already report (stage, evidence, the runners' `source` frame, a new recorder-only report of the videos the pick compared, a chat dispatch, the chat step progress's own `step` frames and `web-sources` block, a dispatched skill's end) into `run-step` SSE frames, upserted by id, and keeps the run's progress on its question row (`body.run`) and the finished list on the answer (`body.steps`). The client applies `run-step` frames with one total reducer; the seven stream hooks keep reading a run's steps after it is let go and write them into a per-tab store of left runs, keyed by chat; the composer's reopened wait draws the left run's steps, else the question row's, read by its existing 3-second poll. `/api/tools/react` streams its three phases on request.

**Tech Stack:** Next.js 15 route handlers (SSE), React 19 client components, TypeScript, Tailwind v4 (new-look tokens), Supabase (`messages.body` jsonb), Vitest + happy-dom/jsdom.

**Spec:** `docs/superpowers/specs/2026-12-07-loading-steps-design.md` (owner-approved 2026-12-07). Adapted from the skills session's plan `2026-12-07-chat-process-steps.md` (worktree `skills-ui-ux-polish-7d9041`, untracked there; never write to that worktree). Depends on PR #674 (one proven video per run: `pickSource`, the `source` frame, the carried source), which this branch is cut from, and on #664 (`fromLoop`, `TurnControl`, `TurnRecord`, `insertMessageOnce`) and #673 (the chat's `step` frame and `web-sources` block), both on main.

**Branch:** `claude/loading-steps` in worktree `production-ui-refinement-d63744` = #674's head `2830dca3a` + a merge of `origin/main` (`5a7e02ebe`). Commit only here. When #674 squash-merges into main: `git rebase --onto origin/main 5a7e02ebe`.

## Decisions made while planning

Marked **(owner)** where the owner ruled on 2026-12-07 (the skills session's rulings and this brainstorm's, spec §0); the rest are planner choices the spec adopted.

1. **The server derives the steps; the client only applies `run-step` frames.** One `RunRecorder` wraps each route's `send`: `stage`, `evidence`, `source`, `dispatch`, the chat's `step`, `block` and `error` frames still go out unchanged (the old look reads `stage` / `evidence`; the live line reads `step`) and each may also become `run-step` frames. The words live in one table (`src/lib/run-steps/derive.ts`), so a dispatched skill and the skill's own route say the same thing.
2. **Frame contract:** `event: run-step`, data `{ id, words, status: "active" | "done" | "failed", evidence?: { items?, source?, query?, pages? } }`, upserted by `id`; a status change re-sends the id with past-tense words ("Searching the web" → "Searched the web").
3. **(owner) No numbers in step words:** "Writing hooks on its shape", "Read these pages" with the domains as chips. The picked video's own views is the one number, and it lives in the source chip (`evidence.source.metric`, "2.1M views"), not in the words: the source step reads "Picked the video to build on". So no step word holds a digit at all.
4. hooks / ideas / script draw no `evidence` frame as a step: in single-source mode it is the same one video the source step already draws. **(owner) The find step instead shows the videos the pick compared** (decision 24).
5. **The `source` frame comes after grounding ends** (the runners announce it after assembly, b6bc33d06: grounding done → `source` → Generating). So grounding's end says nothing; the find step turns done when `source` arrives; if Generating starts with no source, the find step closes as **"No proven video to build on"** (done, neutral: the corpus may be empty or the assembler may shed the video — not a fault). This replaces the skills spec's "Couldn't reach the proven videos", which the run cannot tell apart from those cases.
6. "Working out why it worked" has no step for hooks / ideas / script (single mode skips the adapt briefer: no event exists). Remix keeps its own (its `Decoding` stage).
7. Before the first step (and for a question stored before this change) the wait is today's one line (`RunStatus`: "Thinking", or the run's own words). It is not a step and is never stored.
8. **Stored progress:** the question row gains `body.run = { skill, startedAt, steps, ended?, analysisId? }`; the answer's row gains `body.steps`. A Retry restamps `run.startedAt`, so the reopen window counts from the retry. **Write cost:** ≈5–8 question-row body rewrites per skill run (one naming the run at once, then one per step change, coalesced: at most one write in flight plus one queued); one extra write per plain chat turn (the run named at once); one more on a chat turn that ends with no text row (the steps attached to its last run row). Each write is a select of the row's stored run plus an update, behind the newer-run guard (`questionRunWriter`: a write from a run older than the stored one is refused), so ≈10–16 database calls per skill run, each ~29 ms in dub1, never on the run's critical path.
9. **(owner, §0.4) Remix and explore keep their full steps after a reload.** Their question is stored by the client (`/api/threads/user-turn`, now with `skill`); their routes keep the run on it through a writer that finds the chat's latest user row whose `run.skill` is theirs, started inside the 2-minute wait window, retrying the lookup on each write until it finds the row (the client's store races the route's first step).
10. **Video simulation:** its question names `test` at once; the analyze route stamps `analysisId` on it only when the chat's latest question is a `test` run started within 60 s, retrying the lookup once after 2 s (the client's store races the `started` frame); a return draws `VideoRunning`; without an id, "Thinking" as today.
11. **The account read stores its question at the start — new look only.** Server-side `NEW_LOOK_ENABLED`; flag off keeps today's store-with-read path exactly. Every exit that delivers no read takes the message back out; its error frame goes out before the take-back.
12. **Left runs are keyed by chat**, not by the question's words (an anchored hooks / script run and the account read store words the composer never typed); one per chat, a newer run in that chat replaces it.
13. **Text simulation:** `/api/tools/react` streams only for `Accept: text/event-stream`; `text-sim.tsx` sends it; the legacy door and onboarding stay on JSON. PR A's visible consumer is the sheet's running label; the ring and the row's "Testing" are the skills session's PR 2.
14. Favicons load from the site itself (`https://<domain>/favicon.ico`, `referrerPolicy="no-referrer"`), never a third-party favicon service; a missing icon is a plain tile.
15. `AnswerOutline` and `outlineOf` stay in the tree, unused by the thread (deleting files needs the owner's OK); follow-up to delete them.
16. **(owner, §0.5) A failed run, on return, shows the steps it reached with the cross where it stopped.** A question whose `run.ended` is set and has no answer gets its run's steps as the stored turn's steps (`orderedTurns`); no wait is drawn. A stored list holding a failed step stays open (not folded).
17. After the answer: the list stays open while a step still works, on a live error, or when a stored step failed; otherwise it folds to the one line.
18. **Stop:** the chat recorder sends through the turn's own gate (`fromLoop`): after Stop or the deadline nothing is sent, derived or kept, so no step reaches the creator after Stop. The early-end rows carry the list with its working steps closed as failed.
19. A chat resume (`resumeOf`) writes no question row: its steps are live only.
20. Refine says "Rewriting the hook" / "Rewriting the idea": it rewrites one card, not a pack.
21. **(owner, §0.9)** The chat's `read_concept` dispatch (skill `read`) gets one dispatch-level step, "Reading it past your audience", from its `dispatch` to the run's end (the loop's new `onSkillEnd`). Its inner phases wait for the next PR.
22. **(owner: storing is ruled) Coexistence with the chat step progress (#673, on main; spec `2026-12-07-chat-step-progress-design.md`).** That work streams a live `step` frame `{ id, kind, detail?, status }` for each library search, web lookup, page read and card, and saves a `web-sources` block after a lookup. This plan does not add a second instrument for the same tools: the recorder reads those frames and that block and derives its checkpoints from them ("Searched the web", "Read a page", "Read these pages" with the sources' domains), sending them as **`run-step`** — a new name, because `step` is taken. The loop gains one listener only (`onSkillEnd`, for the read). The live line (`RunStatus` + `stepWords`) stays the wait until the first checkpoint, and stays the fallback wherever there is no list. The owner ruled (2026-12-07 ~20:30, spec §0 ruling 6) that plain chat turns collapse to a STORED line too, superseding #673's "live only": the *derived checkpoints* are stored; the raw `step` frames never are.
23. **A step's query reads after a colon, as the live line does** ("Searched the web: best time to post", `src/lib/thread-next/step-words.ts`), not in quotes as the skills spec's mock-up drew it, so the line and the list say it the same way.

24. **(owner) The compared videos.** In single-source mode `gatherCorpusForRun` reports, once per run and before the pick, the rows the pick chose from through a new optional callback `onFind({ carried, items })` (Task 4a): `items` are video covers built by `buildVideoEvidence` rules (pictures only: label, metric and link stripped, at most 5), `carried: true` (with no items) when the run builds on a carried source (`pinnedSourceId`). Runners and `skill-dispatch` pass it through; routes hand it to the recorder's `found()` only — **never** as an `evidence` frame, so the old look's rail does not change. The find step draws them as a row of covers.
25. **Find and source words.** Find: "Looking through proven videos" → "Looked through proven videos" (no "on this": hooks retrieval is structural, not topical). Carried: "Finding the video it was built on" → "Found the video it was built on". Neutral close (no source by the time writing starts): "No proven video to build on", and its covers are dropped (no picture beside a "no video" claim). Source: "Picked the video to build on"; carried: "Building on the same video" (the pick may fall back under the 3× bar, so the words never call it proven).
26. **(owner) Chips at the old rail's size** (Task 13): several videos → a row of 9:16 covers 28 × 50, radius 4, 4 apart, pictures only; one video with a label (the source, remix's post) → a chip: cover 36 × 64 (radius 6) + `@handle` (13 / 18, primary ink) + one stat (muted), a link to the original when safe; one profile → round avatar 28 + `@handle` + one stat; pages → 18-tall chips (favicon 12 + domain). At most 5 pictures, 4 pages. `frame` items (on a step: the account read's recent post covers) draw as covers in their order.
27. **The active step carries the chat's working mark** (`AudienceMark state="working"`, at 14 as `RunStatus` draws it; owner 2026-12-04 made it the mark of a working run), not a generic spinner. Done: check 14; failed: cross 14; muted ink.
28. **(owner) Two PRs.** This plan is PR A. predict / simulate / profile / read streaming is PR B, right after.

## Out of scope (PR B, right after this one — owner)

predict, simulate, profile and read (their own routes and waits), and `read_concept`'s inner phases beyond its one dispatch-level step. They keep "Thinking" (or their current wait) until that PR. The video simulation's running screen (`running.tsx`) stays as it is (spec §6).

## Global Constraints

- Steps come only from real server events at real boundaries. Never: a step the server did not report, a count of what was scraped or pulled (owner 2026-08-05), a step for the sort ("Ranking"), a guess at what the result will be.
- No result card, outline or skeleton while a run works (owner 2026-12-07: "we don't want to show the user the results panel 30 s loading"). The step list alone is the wait; the result card appears only when the result exists.
- When the answer lands the list folds to one quiet line above it: skills "Built on @handle · 4 steps ›", chat "Searched the web · 3 steps ›" (the first step's words, then the count of steps). A tap reopens it in place. Stored on the assistant message (`body.steps`, object body form, additive); messages without steps draw nothing. No durations stored or shown (owner 2026-12-06).
- No numbers in step words (owner §0.3); the picked video's own views are the one number.
- The active step carries the chat's working mark (`AudienceMark`), never a generic spinner. Evidence chips at the old rail's size (decision 26).
- The compared videos reach the recorder only (`found()`), never an `evidence` frame: flag off renders exactly as before.
- "about N s" sits on the active step only, "taking longer" past twice the usual (`USUAL_S`: hooks 20, ideas 30, script 30).
- Asset numbers only when sourced: the searchable library measured 670 rows on 2026-12-07; "10M videos" has no source and is never shown. (No such number appears in this plan.)
- Monochrome: no accent (`--color-accent`, `#FF6363`, coral) anywhere in these parts (CLAUDE.md "Accent dosage"). Primary actions stay neutral.
- New-look code only; flag off renders exactly as before. New-look UI lives in `src/components/thread-next/` and the composer's flag-gated branches; server behaviour that changes what flag off would show (the account read's early question) is gated on `NEW_LOOK_ENABLED`. `stage` and `evidence` frames keep flowing for the old look, and the chat's `step` frames for its live line, unchanged; `run-step` frames are additive.
- A step never goes out after Stop: the chat's recorder sends through the turn's own gate.
- Colours from tokens only (`thread-next-guard.test.ts`). Never pass a custom `text-*` size and a colour through `cn()` together (tailwind-merge silently strips custom `text-*` roles); write such class strings plain.
- Tests exercise real behaviour; mocks only at I/O we cannot run (Qwen, retrieval, the web, `fetch`, Supabase — the in-memory `fakeMessagesDb` wherever a write must be read back). Event ORDER is measured through the real runners, never scripted from memory. Never `pkill -f vitest` (other worktrees run suites).
- Run tools directly (`node node_modules/<bin>`), not through `npx` (its wrapper swallows output).
- Node here is 25: prefix every vitest command with `NODE_OPTIONS=--no-experimental-webstorage` (without it jsdom suites fail with `localStorage.* is not a function`). The commands below include it.
- Never edit files with `perl -0pi` (it double-encodes UTF-8 when the replacement holds a non-ASCII character, and this plan's strings hold `·`, `“`, `”`, `›`). Use the Edit tool.
- Other sessions edit `src/lib/tools/runners/*`, `src/app/api/tools/*/route.ts` and their `__tests__` (on #674's branch and on main). Line numbers below were read on 2026-12-07 on the skills branch; they will move. Before editing a route: `git log -1 --format=%h -- <file>`, re-read it, anchor on the quoted code, not the number. New route tests go in NEW files (`route-steps.test.ts`, `route-stream.test.ts`, `route-question.test.ts`); the one shared harness this plan extends (`chat/__tests__/turn-harness.ts`) gets additive exports only.
- PR #674 must be on the branch (it is: the branch is cut from it): `grep -n '"source"' src/app/api/tools/{chat,hooks,ideas,script}/route.ts` must print a line for each route (the chat's goes through `fromLoop("source", …)`). If not, stop and report: the source step reads #674's `source` frame.
- Commit format `type(scope): description`, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Commit only on branch `claude/loading-steps`; push and PR only when the owner says so.

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/tools/run-steps.ts` (create) | The `run-step` frame contract, both halves of the wire: types, total parsers, the frame reducer, the folded line's words |
| `src/lib/tools/evidence.ts` (modify) | export `parseEvidenceItems` (the item rules `parseRunEvidence` already applies) |
| `src/lib/run-steps/derive.ts` (create) | Pure server deriver: stage / evidence / source / find / dispatch / chat-step / web-sources / skill-end / fail events → steps; the words table; `domainsOf`; `REACT_PHASES` |
| `src/lib/grounding/gather-for-run.ts`, `src/lib/tools/runners/{hooks,ideas,script}-runner.ts`, `src/lib/tools/skill-dispatch.ts` (modify) | `onFind`: the rows the one-source pick compared (or `carried`), reported before the pick, for the recorder only |
| `src/lib/run-steps/recorder.ts` (create) | `createRunRecorder`: wraps a route's `send` (behind an optional live gate), reads the chat's `step` frames and `web-sources` block, emits `run-step` frames, keeps the run on its question row, hands the steps to the answer, closes them on an early end; `skillEnd` |
| `src/lib/run-steps/question-run.ts` (create) | the question row's `body.run`: `withRun`, `questionRunWriter`, `findRecentQuestion`, `recentQuestionRunWriter`, `writeAnswerSteps`, `stampRecentVideoRun` |
| `src/lib/threads/messages.ts` (modify) | `insertMessage` / `insertMessageOnce` extras store `steps` / `run`; `loadMessages` returns them |
| `src/lib/threads/__tests__/fake-messages-db.ts` (modify) | the in-memory store learns `delete` |
| `src/app/api/tools/{hooks,ideas,script}/route.ts` (modify) | recorder on `send`; the question row they hold; steps on the answer |
| `src/app/api/tools/chat/route.ts` (modify) | recorder IS `fromLoop`; question row; steps on the done rows and the early-end rows; `onBlock` through `fromLoop`; `onSkillEnd` |
| `src/lib/tools/chat-agent-loop.ts` (modify) | `onSkillEnd`: a dispatched skill's run returned or threw (nothing else: its tools already stream `step` frames) |
| `src/app/api/tools/remix/run/route.ts`, `explore/route.ts`, `refine/route.ts` (modify) | recorder; remix / explore keep the run on the question the client stored; refine live only |
| `src/app/api/threads/user-turn/route.ts` (modify) | optional `skill` names the question's run |
| `src/app/api/account-read/route.ts` (modify) | new look: question stored at the start, taken back on every exit with no read; steps |
| `src/app/api/analyze/route.ts` (modify) | stamps the run's `analysisId` on its question (60 s window, one retry) |
| `src/app/api/tools/react/route.ts` (modify) | `Accept: text/event-stream` → steps + a `done` frame equal to the JSON body |
| `src/components/thread-next/text-sim.tsx`, `sheet-body.tsx`, `pack-sheet.tsx` (modify) | read the react stream; `stepsOf(text)`; the sheet's running label |
| `src/lib/thread-next/left-runs.ts` (create) | Per-tab store of runs let go mid-way, keyed by chat, and their steps since |
| `src/hooks/queries/use-let-go-run.ts` (modify) | a request's step feed; hand a let-go run to its left run |
| `src/hooks/queries/use-{chat,ideas,hooks,script,remix,explore,account-read}-stream.ts` (modify) | `steps` state; `run-step` frames; `onLeave` option |
| `src/components/thread-next/run-steps.tsx` (create) | `RunSteps` (the list: working mark / check / cross, chips at the old rail's size) and `StepsLine` (the folded line) |
| `src/components/thread/thread-turn.tsx`, `persisted-thread-stream.tsx` (modify) | `LiveRun.steps / startedAt / videoRun`; `ThreadTurnProps.steps` |
| `src/components/app/home/rehydrate-thread.ts`, `use-active-run.ts` (modify) | a stored turn's steps (its answer's, or a failed run's question's); the active run's steps |
| `src/components/thread-next/thread-turn-next.tsx` (modify) | the wait is steps or the line, never an outline; the folded line above the answer; a reopened video's running card |
| `src/components/app/home/composer.tsx` (modify) | live steps; `onLeave` → left runs; the reopened wait from the left run and the question row; the client-stored question names its run |
| `src/app/(app)/dev/answers/*`, `src/app/(app)/dev/gallery/catalog.ts` (modify) | wait fixtures w1–w7, wa, wap, wl, wc on the new steps |

**Tasks:** 1 contract · 2 deriver · 3 recorder · 4 stored progress · 4a the compared videos (grounding seam) · 5 hooks/ideas/script routes · 6 chat route · 7 the chat's own work · 8 remix/explore/refine + client-stored questions · 9 account read · 10 video stamp · 11 react stream · 12 stream hooks + left runs · 13 RunSteps · 14 type plumbing · 15 the thread's wait · 16 composer: live steps and rejoin · 17 dev fixtures · 18 verification.

---

### Task 1: The run-step contract

**Files:**
- Create: `src/lib/tools/run-steps.ts`
- Modify: `src/lib/tools/evidence.ts` (append `parseEvidenceItems` after `parseRunEvidence`, ~L177)
- Test: `src/lib/tools/__tests__/run-steps.test.ts` (create)

**Interfaces:**
- Produces: `type StepStatus = "active" | "done" | "failed"`; `interface StepSource { handle: string; image?: string; href?: string; metric?: string }`; `interface StepEvidence { items?: EvidenceItem[]; source?: StepSource; query?: string; pages?: string[] }`; `interface RunStep { id: string; words: string; status: StepStatus; evidence?: StepEvidence }`; `interface StoredRun { skill: string; startedAt: string; steps: RunStep[]; ended?: "failed"; analysisId?: string }`
- Produces: `parseRunStep(raw: unknown): RunStep | null`; `applyStepFrame(steps: RunStep[], raw: unknown): RunStep[]` (returns the SAME array when nothing changed); `parseRunSteps(raw: unknown): RunStep[]`; `parseStoredRun(raw: unknown): StoredRun | null`; `stepsSummary(steps: readonly RunStep[]): string | null`; `activeStepWords(steps: readonly RunStep[] | null | undefined): string | null`; `MAX_STEPS = 24`
- Produces (evidence.ts): `parseEvidenceItems(raw: unknown): EvidenceItem[]`

- [ ] **Step 0: Set up the worktree** (a worktree shares neither `node_modules` nor `.env.local`)

```bash
ls node_modules/vitest/vitest.mjs node_modules/typescript/bin/tsc node_modules/next/dist/bin/next || (pnpm install --prefer-offline && git checkout -- pnpm-lock.yaml)
grep -n '"source"' src/app/api/tools/{chat,hooks,ideas,script}/route.ts
grep -n 'export function parseStepFrame' src/lib/tools/chat-steps.ts
```
Expected: the three paths print; each of the four routes prints a `"source"` line (the chat's is `fromLoop("source", proof)`: PR 1 is on the branch); `parseStepFrame` prints (the chat step progress, #673, is on the branch). If either grep prints less, stop and report.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/tools/__tests__/run-steps.test.ts
import { describe, it, expect } from "vitest";
import {
  MAX_STEPS,
  activeStepWords,
  applyStepFrame,
  parseRunStep,
  parseRunSteps,
  parseStoredRun,
  stepsSummary,
  type RunStep,
} from "../run-steps";
import { parseEvidenceItems } from "../evidence";

const FIND: RunStep = { id: "find", words: "Looking through proven videos", status: "active" };
const FOUND: RunStep = { id: "find", words: "Looked through proven videos", status: "done" };
const PICKED: RunStep = {
  id: "source",
  words: "Picked the video to build on",
  status: "done",
  evidence: { source: { handle: "nia.makes", image: "https://cdn.example/c.jpg", href: "https://www.tiktok.com/@nia.makes/video/1", metric: "2.1M views" } },
};

describe("parseRunStep", () => {
  it("keeps a well-formed step", () => {
    expect(parseRunStep(PICKED)).toEqual(PICKED);
  });

  it("refuses a step without an id, words or a known status", () => {
    expect(parseRunStep({ words: "x", status: "done" })).toBeNull();
    expect(parseRunStep({ id: "a", status: "done" })).toBeNull();
    expect(parseRunStep({ id: "a", words: "x", status: "pending" })).toBeNull();
    expect(parseRunStep({ id: "a", words: "   ", status: "done" })).toBeNull();
    expect(parseRunStep({ id: "a".repeat(65), words: "x", status: "done" })).toBeNull();
  });

  it("drops evidence it would not draw: unsafe links, a bad domain; strips the '@'; clips a long query", () => {
    const step = parseRunStep({
      id: "web:1",
      words: "Searching the web",
      status: "active",
      evidence: {
        source: { handle: "@nia.makes", image: "javascript:alert(1)", href: "//evil.example/x", metric: `  ${"9".repeat(60)}  ` },
        query: `  ${"q".repeat(400)}  `,
        pages: ["Lidl.de", "bad domain", "aldi.de/path", "lidl.de", "a.b", "c.d", "e.f", "g.h"],
        items: [{ kind: "video", image: "https://cdn.example/v.jpg" }, { kind: "nope" }],
      },
    });
    // A stat past 40 characters is not a stat: dropped, never clipped into a different number.
    expect(step!.evidence!.source).toEqual({ handle: "nia.makes" });
    expect(step!.evidence!.query).toHaveLength(160);
    expect(step!.evidence!.pages).toEqual(["lidl.de", "a.b", "c.d", "e.f", "g.h"]);
    expect(step!.evidence!.items).toEqual([{ kind: "video", image: "https://cdn.example/v.jpg" }]);
  });

  it("an evidence with nothing drawable is no evidence", () => {
    expect(parseRunStep({ id: "a", words: "x", status: "done", evidence: { pages: ["nope nope"] } })).toEqual({ id: "a", words: "x", status: "done" });
  });
});

describe("applyStepFrame", () => {
  it("appends a new step and replaces a known one in place", () => {
    const one = applyStepFrame([], FIND);
    expect(one).toEqual([FIND]);
    const two = applyStepFrame(one, PICKED);
    expect(two).toEqual([FIND, PICKED]);
    expect(applyStepFrame(two, FOUND)).toEqual([FOUND, PICKED]);
  });

  it("returns the same list for anything malformed, and never throws", () => {
    const steps = [FIND];
    for (const raw of [null, undefined, 42, "step", [], {}, { id: "x" }, { id: 1, words: "x", status: "done" }]) {
      expect(applyStepFrame(steps, raw)).toBe(steps);
    }
  });

  it("stops growing at MAX_STEPS, but still updates a known step", () => {
    let steps: RunStep[] = [];
    for (let i = 0; i < MAX_STEPS + 5; i++) steps = applyStepFrame(steps, { id: `s${i}`, words: "w", status: "done" });
    expect(steps).toHaveLength(MAX_STEPS);
    expect(applyStepFrame(steps, { id: "s0", words: "again", status: "failed" })[0]!.words).toBe("again");
  });
});

describe("parseRunSteps", () => {
  it("reads a stored list: malformed entries dropped, a repeated id keeps its first place and last value", () => {
    expect(parseRunSteps([FIND, { nope: true }, PICKED, FOUND])).toEqual([FOUND, PICKED]);
    expect(parseRunSteps("not a list")).toEqual([]);
  });
});

describe("parseStoredRun", () => {
  it("reads the question row's run", () => {
    const run = { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: [FIND, { bad: 1 }], ended: "failed", analysisId: "an-1" };
    expect(parseStoredRun(run)).toEqual({ skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: [FIND], ended: "failed", analysisId: "an-1" });
  });

  it("refuses a run with no skill or no readable start", () => {
    expect(parseStoredRun({ startedAt: "2026-12-07T10:00:00.000Z", steps: [] })).toBeNull();
    expect(parseStoredRun({ skill: "hooks", startedAt: "yesterday", steps: [] })).toBeNull();
    expect(parseStoredRun(null)).toBeNull();
  });

  it("ignores an `ended` it does not know", () => {
    expect(parseStoredRun({ skill: "chat", startedAt: "2026-12-07T10:00:00.000Z", steps: [], ended: "maybe" })).toEqual({
      skill: "chat",
      startedAt: "2026-12-07T10:00:00.000Z",
      steps: [],
    });
  });
});

describe("stepsSummary", () => {
  it("a run built on a video: 'Built on @handle', then the count", () => {
    expect(stepsSummary([FOUND, PICKED, { id: "write", words: "Wrote hooks on its shape", status: "done" }])).toBe("Built on @nia.makes · 3 steps");
  });

  it("otherwise the first step's words", () => {
    const web: RunStep[] = [
      { id: "web:1", words: "Searched the web", status: "done", evidence: { query: "x" } },
      { id: "web:1:read", words: "Read these pages", status: "done", evidence: { pages: ["lidl.de"] } },
    ];
    expect(stepsSummary(web)).toBe("Searched the web · 2 steps");
    expect(stepsSummary(web.slice(0, 1))).toBe("Searched the web · 1 step");
  });

  it("nothing for no steps", () => {
    expect(stepsSummary([])).toBeNull();
  });
});

describe("activeStepWords", () => {
  it("the latest active step's words, else null", () => {
    expect(activeStepWords([FOUND, { id: "b", words: "Counting who stops", status: "active" }])).toBe("Counting who stops");
    expect(activeStepWords([FOUND])).toBeNull();
    expect(activeStepWords(null)).toBeNull();
  });
});

describe("parseEvidenceItems", () => {
  it("the rules of an evidence frame's items, on a bare list", () => {
    expect(parseEvidenceItems([{ kind: "profile", image: "https://cdn.example/a.jpg", label: "@x" }, { kind: "frame" }, "junk"])).toEqual([
      { kind: "profile", image: "https://cdn.example/a.jpg", label: "@x" },
    ]);
    expect(parseEvidenceItems(undefined)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/run-steps.test.ts`
Expected: FAIL — `Cannot find module '../run-steps'` (and `parseEvidenceItems` is not exported).

- [ ] **Step 3: Export `parseEvidenceItems` from `evidence.ts`** — append right after the closing brace of `parseRunEvidence` (~L177):

```ts
/**
 * A bare list of items off the wire, by the same rules as an `evidence` frame's: a malformed item is
 * dropped, at most `MAX_EVIDENCE_ITEMS` kept. For a step's pictures (run-steps.ts), which carry items
 * without a headline of their own.
 */
export function parseEvidenceItems(raw: unknown): EvidenceItem[] {
  return (Array.isArray(raw) ? raw : [])
    .map(parseItem)
    .filter((i): i is EvidenceItem => i !== null)
    .slice(0, MAX_EVIDENCE_ITEMS);
}
```

- [ ] **Step 4: Create `src/lib/tools/run-steps.ts`**

```ts
/**
 * run-steps.ts — RUN STEPS: what a run did, checkpoint by checkpoint, on the wire (spec 2026-12-07 §3).
 *
 * The thread's wait used to be one line whose words swapped ("Writing hooks"), and every earlier
 * step vanished. A run now reports its checkpoints as `run-step` SSE frames, each upserted by `id`, its
 * words in the creator's language, its status, and the real material it touched; the thread draws
 * them as a list that stays (`RunSteps`) and folds it to one line once the answer is in
 * (`stepsSummary`). The same list is stored on the answer (`body.steps`), and a run's progress on its
 * question (`body.run`), so a reload draws it too.
 *
 * HONESTY: a step exists only because the server reported it (run-steps/derive.ts builds every one
 * from a stage, an evidence, a source or a tool event at its real boundary). Nothing here invents,
 * estimates or counts.
 *
 * Pure types + total parsers. Both halves of the wire import it: no server imports, no React. A
 * malformed frame is dropped, never thrown — this runs inside SSE read loops, where a throw kills the
 * whole stream (the same rule as `parseRunEvidence`).
 */

import { isSafeEvidenceUrl, parseEvidenceItems, type EvidenceItem } from "./evidence";

export type StepStatus = "active" | "done" | "failed";

/** The one video a run is built on (the `source` frame): its cover, its link, and its own views. */
export interface StepSource {
  handle: string;
  image?: string;
  href?: string;
  /** ONE measured stat, pre-formatted ("2.1M views"): the only number a step carries (owner 2026-12-07). */
  metric?: string;
}

/** What a step touched, drawn on its row. */
export interface StepEvidence {
  /** Pictures as an `evidence` frame carries them: video covers, a profile picture, the creator's frames. */
  items?: EvidenceItem[];
  source?: StepSource;
  /** What was searched for: the model's own question or query, drawn after a colon ("Searched the web: …"). */
  query?: string;
  /** Pages read, by bare domain ("lidl.de"), drawn with their icons. */
  pages?: string[];
}

export interface RunStep {
  /** Stable within a run: a status change re-sends the same id. */
  id: string;
  /** The checkpoint in the creator's words; past tense once done. */
  words: string;
  status: StepStatus;
  evidence?: StepEvidence;
}

/** A run's progress as kept on its question row (`body.run`), for a reload or another device. */
export interface StoredRun {
  /** The run's kind, in the thread's display namespace ("hooks", "ideas", "chat", "test", …). */
  skill: string;
  /** ISO time the run began: the reopened wait's window and its "about N s" count from it. */
  startedAt: string;
  steps: RunStep[];
  /** The run ended without an answer. */
  ended?: "failed";
  /** A video simulation's run, once it has one: its running card on return. */
  analysisId?: string;
}

const MAX_ID = 64;
const MAX_WORDS = 140;
const MAX_QUERY = 160;
const MAX_HANDLE = 64;
const MAX_METRIC = 40;
const MAX_PAGES = 5;
/** A run reports a handful of steps; a list past this is a runaway producer, not a run. */
export const MAX_STEPS = 24;
/** A bare host name: letters, digits, hyphens, dots, at least one dot. Nothing that could steer a URL. */
const DOMAIN = /^(?=.{1,253}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v.length > 0 && v.length <= max ? v : null;
}

function parseSource(raw: unknown): StepSource | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const handle = typeof r.handle === "string" ? r.handle.trim().replace(/^@+/, "") : "";
  if (!handle || handle.length > MAX_HANDLE) return null;
  const metric = cleanText(r.metric, MAX_METRIC);
  return {
    handle,
    ...(isSafeEvidenceUrl(r.image) ? { image: r.image.trim() } : {}),
    ...(isSafeEvidenceUrl(r.href) ? { href: r.href.trim() } : {}),
    ...(metric ? { metric } : {}),
  };
}

function parseEvidence(raw: unknown): StepEvidence | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const items = parseEvidenceItems(r.items);
  const source = parseSource(r.source);
  const query = typeof r.query === "string" && r.query.trim() ? r.query.trim().slice(0, MAX_QUERY) : null;
  const pages = (Array.isArray(r.pages) ? r.pages : [])
    .filter((p): p is string => typeof p === "string" && DOMAIN.test(p.trim()))
    .map((p) => p.trim().toLowerCase())
    .filter((p, i, all) => all.indexOf(p) === i)
    .slice(0, MAX_PAGES);
  const evidence: StepEvidence = {
    ...(items.length > 0 ? { items } : {}),
    ...(source ? { source } : {}),
    ...(query ? { query } : {}),
    ...(pages.length > 0 ? { pages } : {}),
  };
  return Object.keys(evidence).length > 0 ? evidence : null;
}

/** One step off the wire, or null. */
export function parseRunStep(raw: unknown): RunStep | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = cleanText(r.id, MAX_ID);
  const words = cleanText(r.words, MAX_WORDS);
  const status = r.status === "active" || r.status === "done" || r.status === "failed" ? r.status : null;
  if (!id || !words || !status) return null;
  const evidence = parseEvidence(r.evidence);
  return { id, words, status, ...(evidence ? { evidence } : {}) };
}

/**
 * A `run-step` frame applied to the list: a new id is appended (up to `MAX_STEPS`), a known one replaced in
 * place. Anything malformed returns the SAME list, so a caller can skip a re-render by identity.
 */
export function applyStepFrame(steps: RunStep[], raw: unknown): RunStep[] {
  const step = parseRunStep(raw);
  if (!step) return steps;
  const i = steps.findIndex((s) => s.id === step.id);
  if (i === -1) return steps.length >= MAX_STEPS ? steps : [...steps, step];
  const next = steps.slice();
  next[i] = step;
  return next;
}

/** A stored list (`body.steps`, `body.run.steps`), read by the same rules. */
export function parseRunSteps(raw: unknown): RunStep[] {
  if (!Array.isArray(raw)) return [];
  return raw.reduce<RunStep[]>((steps, item) => applyStepFrame(steps, item), []);
}

/** The question row's `body.run`, or null. */
export function parseStoredRun(raw: unknown): StoredRun | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const skill = cleanText(r.skill, 32);
  const startedAt = typeof r.startedAt === "string" && Number.isFinite(Date.parse(r.startedAt)) ? r.startedAt : null;
  if (!skill || !startedAt) return null;
  const analysisId = cleanText(r.analysisId, MAX_ID);
  return {
    skill,
    startedAt,
    steps: parseRunSteps(r.steps),
    ...(r.ended === "failed" ? { ended: "failed" as const } : {}),
    ...(analysisId ? { analysisId } : {}),
  };
}

/**
 * The folded line (spec §1.3): "Built on @handle · 4 steps" when the run picked a video, else the
 * first step's words ("Searched the web · 3 steps"). Null for no steps: nothing is drawn.
 */
export function stepsSummary(steps: readonly RunStep[]): string | null {
  if (steps.length === 0) return null;
  const source = steps.find((s) => s.evidence?.source)?.evidence?.source;
  const head = source ? `Built on @${source.handle}` : steps[0]!.words;
  return `${head} · ${steps.length} ${steps.length === 1 ? "step" : "steps"}`;
}

/** The words of the step being worked on (the latest active one), or null. */
export function activeStepWords(steps: readonly RunStep[] | null | undefined): string | null {
  if (!steps) return null;
  for (let i = steps.length - 1; i >= 0; i--) if (steps[i]!.status === "active") return steps[i]!.words;
  return null;
}
```

- [ ] **Step 5: Run to verify they pass**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/run-steps.test.ts src/lib/tools/__tests__/evidence.test.ts`
Expected: PASS (the evidence suite, if it exists under that name, stays green; if `ls src/lib/tools/__tests__ | grep -i evidence` shows another name, run that one).

- [ ] **Step 6: Commit**

```bash
git add src/lib/tools/run-steps.ts src/lib/tools/evidence.ts src/lib/tools/__tests__/run-steps.test.ts
git commit -m "feat(steps): the run-step frame contract — total parsers, the reducer, the folded line

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The server deriver — one table of step words for every run

**Files:**
- Create: `src/lib/run-steps/derive.ts`
- Test: `src/lib/run-steps/__tests__/derive.test.ts` (create)

**Interfaces:**
- Consumes: `RunStep`, `StepEvidence` (Task 1); `isSafeEvidenceUrl`, `normalizeHandle`, `RunEvidence` (`evidence.ts`); `hostOf` (`web-sources.ts`); `formatCount` (`@/lib/account-metrics/account-metrics`).
- Consumes: `StepFrame` (`src/lib/tools/chat-steps.ts`, the chat step progress already on this branch: `{ id, kind: "library" | "web" | "page" | "card", detail?, status: "active" | "done" }`).
- Produces: `type StepEvent` (`stage`, `evidence`, `source`, `find` (`{ carried: boolean; items: EvidenceItem[] }`, the recorder-only report of decision 24), `dispatch`, `chat-step` (a `StepFrame`), `web-sources` (the URLs of a lookup's `web-sources` block), `skill-end` (`{ skill, ok }`), `fail`); `interface StepsState { skill: string; prefix: string; dispatches: number; sourced: boolean; carried: boolean; lastLookup: { id: string; kind: "web" | "page" } | null; steps: RunStep[] }`; `initialSteps(skill: string): StepsState`; `deriveSteps(state: StepsState, event: StepEvent): { state: StepsState; changed: RunStep[] }`; `domainsOf(urls: readonly string[]): string[]`; `REACT_PHASES = { build, watch, count }`; `GROUNDING_STAGE = "Finding proven outliers"`; `STEP_WORDS: readonly string[]`. Recorder skill names it knows: `hooks`, `ideas`, `script`, `remix`, `explore`, `account`, `react`, `chat`, `refine:hooks`, `refine:ideas`; dispatch-level step for `read`.

- [ ] **Step 1: Write the failing tests**

The event orders below are the real ones (hooks-runner.ts ~L656-736 since b6bc33d06: grounding lights and ends inside `gatherCorpusForRun`, the runner announces `source` after assembly, then Generating). Task 5 measures that order through the real runner.

```ts
// src/lib/run-steps/__tests__/derive.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  GROUNDING_STAGE,
  REACT_PHASES,
  STEP_WORDS,
  deriveSteps,
  domainsOf,
  initialSteps,
  type StepEvent,
  type StepsState,
} from "../derive";
import type { EvidenceItem } from "@/lib/tools/evidence";

/** Run events through the deriver; the list at the end and every frame it would have sent. */
function run(skill: string, events: StepEvent[]): { state: StepsState; sent: Array<[string, string, string]> } {
  let state = initialSteps(skill);
  const sent: Array<[string, string, string]> = [];
  for (const event of events) {
    const out = deriveSteps(state, event);
    state = out.state;
    for (const s of out.changed) sent.push([s.id, s.status, s.words]);
  }
  return { state, sent };
}
const stage = (name: string, status: "active" | "done"): StepEvent => ({ type: "stage", name, status });
const source = (over: Partial<Extract<StepEvent, { type: "source" }>> = {}): StepEvent => ({
  type: "source",
  handle: "@nia.makes",
  image: "https://cdn.example/c.jpg",
  href: "https://www.tiktok.com/@nia.makes/video/1",
  views: 2_100_000,
  ...over,
});
const found = (carried: boolean, items: EvidenceItem[]): StepEvent => ({ type: "find", carried, items });
const evidence = (step?: string): StepEvent => ({
  type: "evidence",
  evidence: { headline: "x", items: [{ kind: "video", image: "https://cdn.example/v.jpg", label: "creator_one", metric: "154K views" }], ...(step ? { step } : {}) },
});

describe("grounded skills (hooks, ideas, script), in the runners' real order", () => {
  it("grounding ends before the source is announced: the find step waits for the source, then the writing on its shape; Ranking says nothing", () => {
    const { state, sent } = run("hooks", [
      stage(GROUNDING_STAGE, "active"),
      evidence(),
      stage(GROUNDING_STAGE, "done"),
      source(),
      stage("Generating", "active"),
      stage("Generating", "done"),
      stage("Ranking", "active"),
      stage("Ranking", "done"),
    ]);
    expect(sent).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "active", "Writing hooks on its shape"],
      ["write", "done", "Wrote hooks on its shape"],
    ]);
    expect(state.steps.map((s) => s.id)).toEqual(["find", "source", "write"]);
    expect(state.steps[1]!.evidence).toEqual({
      source: { handle: "nia.makes", image: "https://cdn.example/c.jpg", href: "https://www.tiktok.com/@nia.makes/video/1", metric: "2.1M views" },
    });
    // The evidence frame drew nothing: the source step's chip is the picked video.
    expect(state.steps[0]!.evidence).toBeUndefined();
  });

  it("the compared videos (decision 24): their covers on the find step, pictures only; the pick after them", () => {
    const { state, sent } = run("hooks", [
      stage(GROUNDING_STAGE, "active"),
      found(false, [
        { kind: "video", image: "https://cdn.example/a.jpg", label: "creator_a", metric: "1.2M views", href: "https://www.tiktok.com/@creator_a/video/1" },
        { kind: "video", image: "https://cdn.example/b.jpg", label: "creator_b" },
      ]),
      stage(GROUNDING_STAGE, "done"),
      source(),
      stage("Generating", "active"),
    ]);
    expect(sent.slice(0, 2)).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
    ]);
    // Label, stat and link stripped: a row of covers says "these were looked through", nothing more.
    expect(state.steps[0]).toEqual({
      id: "find",
      words: "Looked through proven videos",
      status: "done",
      evidence: { items: [{ kind: "video", image: "https://cdn.example/a.jpg" }, { kind: "video", image: "https://cdn.example/b.jpg" }] },
    });
  });

  it("a carried source (script from a hook): the find step says so, no covers, and the source builds on the same video", () => {
    const { sent } = run("script", [stage(GROUNDING_STAGE, "active"), found(true, []), stage(GROUNDING_STAGE, "done"), source(), stage("Generating", "active")]);
    expect(sent).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Finding the video it was built on"],
      ["find", "done", "Found the video it was built on"],
      ["source", "done", "Building on the same video"],
      ["write", "active", "Writing your script on its beats"],
    ]);
  });

  it("a carried pin that fails falls back to a pick: the later report wins, and the words say what happened", () => {
    const { state } = run("script", [
      stage(GROUNDING_STAGE, "active"),
      found(true, []),
      found(false, [{ kind: "video", image: "https://cdn.example/a.jpg" }]),
      source(),
    ]);
    expect(state.steps.map((s) => s.words)).toEqual(["Looked through proven videos", "Picked the video to build on"]);
  });

  it("a find report with no find step working (grounding never lit) makes no step", () => {
    expect(run("hooks", [found(false, [{ kind: "video", image: "https://cdn.example/a.jpg" }])]).state.steps).toEqual([]);
  });

  it("no source by the time the writing starts (an empty corpus, a shed video): a neutral close, never a failure, its covers dropped, and plain writing words", () => {
    const { state, sent } = run("hooks", [
      stage(GROUNDING_STAGE, "active"),
      found(false, [{ kind: "video", image: "https://cdn.example/a.jpg" }]),
      stage(GROUNDING_STAGE, "done"),
      stage("Generating", "active"),
    ]);
    expect(sent).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "No proven video to build on"],
      ["write", "active", "Writing hooks"],
    ]);
    // No picture beside a "no video" claim.
    expect(state.steps[0]!.evidence).toBeUndefined();
  });

  it("grounding off (no grounding stage): the writing alone", () => {
    expect(run("hooks", [stage("Generating", "active")]).sent).toEqual([["write", "active", "Writing hooks"]]);
  });

  it.each([
    ["ideas", "Finding ideas in its format", "Found ideas in its format"],
    ["script", "Writing your script on its beats", "Wrote your script on its beats"],
  ])("%s says its own writing words", (skill, active, done) => {
    const { sent } = run(skill, [stage(GROUNDING_STAGE, "active"), stage(GROUNDING_STAGE, "done"), source(), stage("Generating", "active"), stage("Generating", "done")]);
    expect(sent.slice(-2)).toEqual([
      ["write", "active", active],
      ["write", "done", done],
    ]);
  });

  it("a source with no views has no stat in its chip, and an unsafe cover is not kept", () => {
    const { state } = run("hooks", [source({ views: null, image: "javascript:x", href: null })]);
    expect(state.steps[0]).toEqual({ id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes" } } });
  });

  it("a source with no handle is no step, and no find step is ever invented", () => {
    expect(run("hooks", [source({ handle: "  " })]).state.steps).toEqual([]);
    expect(run("hooks", [source()]).state.steps.map((s) => s.id)).toEqual(["source"]);
  });
});

describe("runs whose stages already speak", () => {
  it("remix: its post lands on the newest step", () => {
    const { state, sent } = run("remix", [stage("Resolving", "active"), stage("Resolving", "done"), evidence(), stage("Decoding", "active")]);
    expect(sent.map(([, status, words]) => [status, words])).toEqual([
      ["active", "Getting the video"],
      ["done", "Got the video"],
      ["done", "Got the video"],
      ["active", "Working out why it worked"],
    ]);
    expect(state.steps[0]!.evidence!.items![0]!.label).toBe("creator_one");
  });

  it("the account read: each phase's evidence lands on its own step, by name", () => {
    const { state } = run("account", [
      stage("Finding your profile", "active"),
      stage("Reading your recent posts", "active"),
      stage("Reading your recent posts", "done"),
      evidence("Reading your recent posts"),
      stage("Finding your profile", "done"),
    ]);
    expect(state.steps.map((s) => [s.words, !!s.evidence])).toEqual([
      ["Found your profile", false],
      ["Read your recent posts", true],
    ]);
  });

  it("explore, the text simulation, and a refine (one card, not a pack)", () => {
    expect(run("explore", [stage("Pulling outliers", "active"), stage("Scoring for your audience", "active")]).state.steps.map((s) => s.words)).toEqual([
      "Finding videos",
      "Checking them against your audience",
    ]);
    expect(
      run("react", [stage(REACT_PHASES.build, "done"), stage(REACT_PHASES.watch, "done"), stage(REACT_PHASES.count, "active")]).state.steps.map((s) => s.words),
    ).toEqual(["Built your audience", "Your viewers watched it", "Counting who stops"]);
    expect(run("refine:hooks", [stage("Generating", "active")]).sent).toEqual([["write", "active", "Rewriting the hook"]]);
    expect(run("refine:ideas", [stage("Generating", "done")]).sent).toEqual([["write", "done", "Rewrote the idea"]]);
  });

  it("a stage no table names says nothing, and evidence for a step that does not exist is dropped", () => {
    expect(run("remix", [stage("Simulating your audience", "active"), evidence("Nope")]).state.steps).toEqual([]);
    expect(run("chat", [stage("Generating", "active")]).state.steps).toEqual([]);
  });
});

describe("the chat's own work (its step frames and web sources, chat step progress)", () => {
  const chatStep = (id: string, kind: "library" | "web" | "page" | "card", status: "active" | "done", detail?: string): StepEvent => ({
    type: "chat-step",
    frame: { id, kind, status, ...(detail ? { detail } : {}) },
  });

  it("a web lookup: its question once known, then 'Read these pages' with the domains its sources name", () => {
    const { state, sent } = run("chat", [
      chatStep("1:0", "web", "active"),
      chatStep("1:0", "web", "active", "best time to post on TikTok"),
      chatStep("1:0", "web", "done"),
      { type: "web-sources", urls: ["https://www.later.com/blog/x", "https://sproutsocial.com/a", "https://later.com/b"] },
    ]);
    expect(sent).toEqual([
      ["tool:1:0", "active", "Searching the web"],
      ["tool:1:0", "active", "Searching the web"],
      ["tool:1:0", "done", "Searched the web"],
      ["tool:1:0:read", "done", "Read these pages"],
    ]);
    expect(state.steps[0]!.evidence).toEqual({ query: "best time to post on TikTok" });
    expect(state.steps[1]!.evidence).toEqual({ pages: ["later.com", "sproutsocial.com"] });
  });

  it("a page read names its site as a page chip; a library search its query; a card says it is composing", () => {
    const { state } = run("chat", [
      chatStep("1:0", "page", "active", "nytimes.com"),
      chatStep("1:0", "page", "done"),
      chatStep("2:0", "library", "active", "meal prep"),
      chatStep("2:0", "library", "done"),
      chatStep("3:0", "card", "active"),
    ]);
    expect(state.steps).toEqual([
      { id: "tool:1:0", words: "Read a page", status: "done", evidence: { pages: ["nytimes.com"] } },
      { id: "tool:2:0", words: "Looked through proven videos", status: "done", evidence: { query: "meal prep" } },
      { id: "tool:3:0", words: "Putting it in a card", status: "active" },
    ]);
  });

  it("a page read's sources join its own chips, never a second step", () => {
    const { state } = run("chat", [
      chatStep("1:0", "page", "active", "nytimes.com"),
      chatStep("1:0", "page", "done"),
      { type: "web-sources", urls: ["https://www.nytimes.com/a", "https://apnews.com/b"] },
    ]);
    expect(state.steps).toEqual([{ id: "tool:1:0", words: "Read a page", status: "done", evidence: { pages: ["nytimes.com", "apnews.com"] } }]);
  });

  it("web sources with no lookup before them, or with no http link, make no step", () => {
    expect(run("chat", [{ type: "web-sources", urls: ["https://later.com/x"] }]).state.steps).toEqual([]);
    expect(run("chat", [chatStep("1:0", "web", "done"), { type: "web-sources", urls: ["ftp://x"] }]).state.steps).toHaveLength(1);
  });
});

describe("a chat that dispatches", () => {
  it("tools first, then the skill's own steps; a second dispatch never overwrites the first's", () => {
    const { state } = run("chat", [
      { type: "chat-step", frame: { id: "1:0", kind: "web", status: "active", detail: "q" } },
      { type: "dispatch", skill: "hooks" },
      stage(GROUNDING_STAGE, "active"),
      { type: "dispatch", skill: "script" },
      stage("Generating", "active"),
    ]);
    expect(state.skill).toBe("script");
    expect(state.steps.map((s) => s.id)).toEqual(["tool:1:0", "find", "2:write"]);
  });

  it("read_concept (skill read): one step from its dispatch to the run's end (owner §0.9)", () => {
    const ok = run("chat", [
      { type: "dispatch", skill: "read" },
      { type: "skill-end", skill: "read", ok: true },
    ]);
    expect(ok.sent).toEqual([
      ["run", "active", "Reading it past your audience"],
      ["run", "done", "Read it past your audience"],
    ]);
    const failed = run("chat", [
      { type: "dispatch", skill: "read" },
      { type: "skill-end", skill: "read", ok: false },
    ]);
    expect(failed.state.steps).toEqual([{ id: "run", words: "Reading it past your audience", status: "failed" }]);
  });

  it("a skill's end means nothing for a skill whose stages speak for it", () => {
    expect(run("chat", [{ type: "dispatch", skill: "hooks" }, { type: "skill-end", skill: "hooks", ok: true }]).state.steps).toEqual([]);
  });
});

describe("a run that fails", () => {
  it("every step still working gets the cross; finished ones keep their check", () => {
    let state = run("hooks", [stage(GROUNDING_STAGE, "active"), stage(GROUNDING_STAGE, "done"), source(), stage("Generating", "active")]).state;
    const out = deriveSteps(state, { type: "fail" });
    state = out.state;
    expect(out.changed.map((s) => [s.id, s.status])).toEqual([["write", "failed"]]);
    expect(state.steps.map((s) => s.status)).toEqual(["done", "done", "failed"]);
  });
});

describe("honesty", () => {
  it("no word in the tables counts, ranks or claims a simulation of a generation", () => {
    expect(STEP_WORDS.length).toBeGreaterThan(20);
    for (const words of STEP_WORDS) {
      expect(words).not.toMatch(/\d/);
      expect(words).not.toMatch(/Ranking|Simulating/);
    }
  });

  it("the grounding stage's name is the one gather-for-run reports", () => {
    const gather = readFileSync(join(__dirname, "../../grounding/gather-for-run.ts"), "utf8");
    expect(gather).toContain(`GROUNDING_STAGE_NAME = "${GROUNDING_STAGE}"`);
  });
});

describe("domainsOf", () => {
  it("every http(s) link's host, without www., once each, at most five", () => {
    const urls = ["https://a.com/1", "http://www.b.org/x", "https://a.com/2", "ftp://c.net", "https://d.io", "https://e.io", "https://f.io", "https://g.io", "not a url"];
    expect(domainsOf(urls)).toEqual(["a.com", "b.org", "d.io", "e.io", "f.io"]);
    expect(domainsOf([])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/run-steps/__tests__/derive.test.ts`
Expected: FAIL — `Cannot find module '../derive'`.

- [ ] **Step 3: Create `src/lib/run-steps/derive.ts`**

```ts
/**
 * derive.ts — a run's steps, derived from what the server already reports (spec 2026-12-07 §2.3).
 *
 * One table of words for every run, so a step is said the same way on every route: the grounded
 * skills (hooks, ideas, script), the runs whose stages already speak (remix, explore, the account
 * read, the text simulation, a refine), a chat's dispatched `read_concept`, and the chat's own work —
 * read off the chat step progress it already streams (chat-steps.ts `step` frames: a library search, a
 * web lookup, a page, a card) and the `web-sources` block a lookup leaves. Each step comes from a server
 * event at its real boundary and is re-sent with the same id when its status changes; its words change
 * tense ("Searching the web" → "Searched the web").
 *
 * THE GROUNDED ORDER (hooks-runner.ts since b6bc33d06; ideas and script the same): grounding lights
 * and ends inside `gatherCorpusForRun`; the runner announces the run's one video (`source`) only after
 * assembly, from the receipt its cards will carry; then Generating. So grounding's end says nothing:
 * the find step turns done when the source arrives, or closes neutrally when the writing starts
 * without one (the corpus was empty, or the assembler shed the video — not a fault to report).
 *
 * HONESTY (owner rulings 2026-08-05, 2026-08-13, 2026-12-07 §0):
 *  - no step the server did not report: a stage no table names says nothing;
 *  - no step for the sort ("Ranking");
 *  - no number in step words: no count of what was scraped, pulled or read ("Read these pages"), no
 *    count of what the run will make ("Writing hooks on its shape"); the one number is the picked
 *    video's own views, a measured stat of a public video, and it sits in the source chip
 *    (`evidence.source.metric`), never in the words.
 *
 * Pure: no I/O.
 */

import { formatCount } from "@/lib/account-metrics/account-metrics";
import type { StepFrame, StepKind } from "@/lib/tools/chat-steps";
import { isSafeEvidenceUrl, normalizeHandle, type EvidenceItem, type RunEvidence } from "@/lib/tools/evidence";
import type { RunStep, StepEvidence } from "@/lib/tools/run-steps";
import { hostOf } from "@/lib/tools/web-sources";

export type StepEvent =
  | { type: "stage"; name: string; status: "active" | "done" }
  | { type: "evidence"; evidence: RunEvidence }
  | { type: "source"; handle: string; image: string | null; href: string | null; views: number | null }
  /**
   * What the find step looked through (decision 24), reported by the grounding seam through the route's
   * recorder only (never an `evidence` frame): the covers of the rows the pick compared, or `carried`
   * when the run builds on the video a carried line was built on. A later report replaces an earlier one.
   */
  | { type: "find"; carried: boolean; items: EvidenceItem[] }
  | { type: "dispatch"; skill: string }
  /** The chat's own work, as its step progress streams it (chat-agent-loop.ts `onStep`, a `step` frame). */
  | { type: "chat-step"; frame: StepFrame }
  /** The pages a lookup kept (its `web-sources` block, sent right after the lookup's step ends). */
  | { type: "web-sources"; urls: string[] }
  /** A dispatched skill's run returned (ok) or threw (not ok). Not fired for a run cancelled by Stop. */
  | { type: "skill-end"; skill: string; ok: boolean }
  | { type: "fail" };

export interface StepsState {
  /** The run's kind; a chat turn's becomes the skill it dispatched. */
  skill: string;
  /** A second dispatch in one turn prefixes its ids ("2:write"), so it never overwrites the first's steps. */
  prefix: string;
  dispatches: number;
  /** A `source` frame arrived for the current run: its writing is "on its shape". */
  sourced: boolean;
  /** The current run builds on a carried line's video (a `find` report said so). */
  carried: boolean;
  /** The last web search or page read: the pages a `web-sources` block names are that lookup's. */
  lastLookup: { id: string; kind: "web" | "page" } | null;
  steps: RunStep[];
}

export function initialSteps(skill: string): StepsState {
  return { skill, prefix: "", dispatches: 0, sourced: false, carried: false, lastLookup: null, steps: [] };
}

/**
 * The stage every hooks / ideas / script run reports while it finds its proven video
 * (`GROUNDING_STAGE_NAME` in gather-for-run.ts; not imported, that module pulls the retrieval graph in —
 * derive.test.ts reads the source to keep the two equal).
 */
export const GROUNDING_STAGE = "Finding proven outliers";

/** The text simulation's three phases, as `/api/tools/react` reports them (spec §5). */
export const REACT_PHASES = {
  build: "Building your audience",
  watch: "Your viewers are watching",
  count: "Counting who stops",
} as const;

type Words = readonly [active: string, done: string];

/**
 * The find step (decision 25). No "on this": hooks retrieval is structural, not topical. A carried run
 * looked nothing through: it fetched the video its line was built on.
 */
const FIND = { active: "Looking through proven videos", done: "Looked through proven videos", none: "No proven video to build on" } as const;
const FIND_CARRIED: Words = ["Finding the video it was built on", "Found the video it was built on"];
/** The source step. Never "proven": the pick can fall back under the 3× bar. Its views live in the chip. */
const SOURCE = { picked: "Picked the video to build on", carried: "Building on the same video" } as const;
/** Covers on the find step: a row of pictures says they were looked through, and no more. */
const MAX_FIND_COVERS = 5;

/** The writing step of each grounded skill: on the picked video, or plain when there is none. */
const WRITE: Readonly<Record<string, { plain: Words; onSource: Words }>> = {
  hooks: { plain: ["Writing hooks", "Wrote hooks"], onSource: ["Writing hooks on its shape", "Wrote hooks on its shape"] },
  ideas: { plain: ["Finding ideas", "Found ideas"], onSource: ["Finding ideas in its format", "Found ideas in its format"] },
  script: { plain: ["Writing your script", "Wrote your script"], onSource: ["Writing your script on its beats", "Wrote your script on its beats"] },
};

/** Stage → step for the runs whose stages already speak (run-status.ts STAGE_WORDS), by stage name. */
const STAGES: Readonly<Record<string, Readonly<Record<string, { id: string; words: Words }>>>> = {
  remix: {
    Resolving: { id: "get", words: ["Getting the video", "Got the video"] },
    Decoding: { id: "decode", words: ["Working out why it worked", "Worked out why it worked"] },
    Adapting: { id: "adapt", words: ["Reworking it for your audience", "Reworked it for your audience"] },
  },
  explore: {
    "Pulling outliers": { id: "find", words: ["Finding videos", "Found videos"] },
    "Scoring for your audience": { id: "check", words: ["Checking them against your audience", "Checked them against your audience"] },
  },
  account: {
    "Finding your profile": { id: "profile", words: ["Finding your profile", "Found your profile"] },
    "Reading your recent posts": { id: "posts", words: ["Reading your recent posts", "Read your recent posts"] },
  },
  react: {
    [REACT_PHASES.build]: { id: "build", words: [REACT_PHASES.build, "Built your audience"] },
    [REACT_PHASES.watch]: { id: "watch", words: [REACT_PHASES.watch, "Your viewers watched it"] },
    [REACT_PHASES.count]: { id: "count", words: [REACT_PHASES.count, "Counted who stops"] },
  },
  // A refine rewrites ONE card (refine/route.ts): never "Writing hooks" for a one-card rewrite.
  "refine:hooks": { Generating: { id: "write", words: ["Rewriting the hook", "Rewrote the hook"] } },
  "refine:ideas": { Generating: { id: "write", words: ["Rewriting the idea", "Rewrote the idea"] } },
};

/**
 * A dispatched skill whose own stages are not reported yet (owner §0.9: they come in the next PR)
 * gets ONE step, from its `dispatch` to its run's end (the loop's `skill` end event).
 */
const DISPATCH_STEP: Readonly<Record<string, Words>> = {
  read: ["Reading it past your audience", "Read it past your audience"],
};

/**
 * The chat's own work, by its step kind (chat-steps.ts). Its step frames carry no failure (a lookup
 * that failed still ends `done`), so a checkpoint says what was done, never that it succeeded: "Searched
 * the web", not "Found …". The model's argument (the frame's `detail`) is the evidence.
 */
const TOOL_WORDS: Readonly<Record<StepKind, Words>> = {
  library: ["Looking through proven videos", "Looked through proven videos"],
  web: ["Searching the web", "Searched the web"],
  page: ["Reading a page", "Read a page"],
  card: ["Putting it in a card", "Put it in a card"],
};
/** No count (owner 2026-08-05, §0.3): the pages are drawn as chips beside it. */
const READ_PAGES = "Read these pages";

/** Every word a step can be given from the tables (derive.test.ts holds them to the honesty rules). */
export const STEP_WORDS: readonly string[] = [
  ...Object.values(FIND),
  ...FIND_CARRIED,
  ...Object.values(SOURCE),
  ...Object.values(WRITE).flatMap((w) => [...w.plain, ...w.onSource]),
  ...Object.values(STAGES).flatMap((table) => Object.values(table).flatMap((e) => [...e.words])),
  ...Object.values(DISPATCH_STEP).flatMap((w) => [...w]),
  ...Object.values(TOOL_WORDS).flatMap((w) => [...w]),
  READ_PAGES,
];

/** A step frame's id as part of a step id: the client refuses ids past 64 characters. */
const MAX_FRAME_ID = 40;

type Derived = { state: StepsState; changed: RunStep[] };
const nothing = (state: StepsState): Derived => ({ state, changed: [] });
const tense = (words: Words, status: "active" | "done") => (status === "active" ? words[0] : words[1]);

/** Put a step in (new: at the end; known: in place), keeping the evidence it had unless it brings its own. */
function put(state: StepsState, step: RunStep): Derived {
  const i = state.steps.findIndex((s) => s.id === step.id);
  const before: StepEvidence | undefined = i === -1 ? undefined : state.steps[i]!.evidence;
  const evidence = before && step.evidence ? { ...before, ...step.evidence } : (step.evidence ?? before);
  const next: RunStep = { id: step.id, words: step.words, status: step.status, ...(evidence ? { evidence } : {}) };
  const steps = i === -1 ? [...state.steps, next] : state.steps.map((s, j) => (j === i ? next : s));
  return { state: { ...state, steps }, changed: [next] };
}

/** Replace a step whole, evidence included (`put` keeps the evidence a step had; this drops it). */
function replace(state: StepsState, step: RunStep): Derived {
  const steps = state.steps.some((s) => s.id === step.id) ? state.steps.map((s) => (s.id === step.id ? step : s)) : [...state.steps, step];
  return { state: { ...state, steps }, changed: [step] };
}

/** A second step put after the first, both reported as changed. */
function andPut(first: Derived, step: RunStep): Derived {
  const second = put(first.state, step);
  return { state: second.state, changed: [...first.changed, ...second.changed] };
}

/** The current run's find step, while it still works. */
function workingFind(state: StepsState): RunStep | undefined {
  return state.steps.find((s) => s.id === `${state.prefix}find` && s.status === "active");
}

/** The pages a lookup kept, by site: each http(s) link's host without "www.", once each, at most five. */
export function domainsOf(urls: readonly string[]): string[] {
  const out: string[] = [];
  for (const url of urls) {
    const host = typeof url === "string" ? hostOf(url) : null;
    if (host && !out.includes(host)) out.push(host);
    if (out.length === 5) break;
  }
  return out;
}

function fromStage(state: StepsState, name: string, status: "active" | "done"): Derived {
  const { skill, prefix } = state;
  const write = WRITE[skill];
  if (write) {
    if (name === GROUNDING_STAGE) {
      // Lit: the find step works. Ended: nothing yet — the source is announced after assembly.
      return status === "active" ? put(state, { id: `${prefix}find`, words: FIND.active, status: "active" }) : nothing(state);
    }
    if (name === "Generating") {
      let out = nothing(state);
      // The writing starts with no video announced: the find step closes, neutrally (decision 5), and
      // drops its covers — no picture beside a "no video" claim (decision 25).
      if (status === "active" && !state.sourced && workingFind(state)) {
        out = replace(state, { id: `${prefix}find`, words: FIND.none, status: "done" });
      }
      return andPut(out, { id: `${prefix}write`, words: tense(state.sourced ? write.onSource : write.plain, status), status });
    }
    return nothing(state);
  }
  const entry = STAGES[skill]?.[name];
  return entry ? put(state, { id: `${prefix}${entry.id}`, words: tense(entry.words, status), status }) : nothing(state);
}

function fromEvidence(state: StepsState, evidence: RunEvidence): Derived {
  // A grounded skill's one picture is its source step (decision 4): the evidence frame is the same video.
  if (WRITE[state.skill]) return nothing(state);
  const named = evidence.step ? STAGES[state.skill]?.[evidence.step] : undefined;
  const id = named ? `${state.prefix}${named.id}` : state.steps[state.steps.length - 1]?.id;
  const target = id ? state.steps.find((s) => s.id === id) : undefined;
  if (!target) return nothing(state);
  return put(state, { ...target, evidence: { ...target.evidence, items: evidence.items } });
}

function fromSource(state: StepsState, e: Extract<StepEvent, { type: "source" }>): Derived {
  const handle = normalizeHandle(e.handle);
  if (!handle) return nothing(state);
  const sourced = { ...state, sourced: true };
  // The find step, if this run lit one, is done now: its video is picked. Never invented.
  const doneWords = state.carried ? FIND_CARRIED[1] : FIND.done;
  const found = workingFind(state) ? put(sourced, { id: `${state.prefix}find`, words: doneWords, status: "done" }) : nothing(sourced);
  // The one number a step carries: the picked video's own views, in its chip (decision 3).
  const metric = typeof e.views === "number" && Number.isFinite(e.views) && e.views > 0 ? `${formatCount(e.views)} views` : null;
  return andPut(found, {
    id: `${state.prefix}source`,
    words: state.carried ? SOURCE.carried : SOURCE.picked,
    status: "done",
    evidence: {
      source: {
        handle,
        ...(isSafeEvidenceUrl(e.image) ? { image: e.image.trim() } : {}),
        ...(isSafeEvidenceUrl(e.href) ? { href: e.href.trim() } : {}),
        ...(metric ? { metric } : {}),
      },
    },
  });
}

function fromFind(state: StepsState, e: Extract<StepEvent, { type: "find" }>): Derived {
  const step = workingFind(state);
  if (!step) return nothing(state);
  const next = { ...state, carried: e.carried };
  // Pictures only: a compared row's handle, stat and link are not what this step claims.
  const covers = e.carried
    ? []
    : e.items
        .filter((item) => item.kind === "video" && isSafeEvidenceUrl(item.image))
        .slice(0, MAX_FIND_COVERS)
        .map((item) => ({ kind: "video" as const, image: item.image!.trim() }));
  return replace(next, {
    id: step.id,
    words: e.carried ? FIND_CARRIED[0] : FIND.active,
    status: "active",
    ...(covers.length > 0 ? { evidence: { items: covers } } : {}),
  });
}

function fromDispatch(state: StepsState, skill: string): Derived {
  const dispatches = state.dispatches + 1;
  const next: StepsState = { ...state, skill, dispatches, prefix: dispatches > 1 ? `${dispatches}:` : "", sourced: false, carried: false };
  const words = DISPATCH_STEP[skill];
  return words ? put(next, { id: `${next.prefix}run`, words: words[0], status: "active" }) : nothing(next);
}

function fromChatStep(state: StepsState, frame: StepFrame): Derived {
  const id = `tool:${frame.id.slice(0, MAX_FRAME_ID)}`;
  const detail = frame.detail?.trim();
  // The model's own argument: a library query or web question is the step's query; a page's site its chip.
  const evidence: StepEvidence | undefined = !detail
    ? undefined
    : frame.kind === "library" || frame.kind === "web"
      ? { query: detail }
      : frame.kind === "page"
        ? { pages: [detail] }
        : undefined;
  const next = frame.kind === "web" || frame.kind === "page" ? { ...state, lastLookup: { id, kind: frame.kind } } : state;
  return put(next, { id, words: tense(TOOL_WORDS[frame.kind], frame.status), status: frame.status, ...(evidence ? { evidence } : {}) });
}

function fromWebSources(state: StepsState, urls: readonly string[]): Derived {
  // A lookup's pages (web-tool.ts `sourcesOf`; both web tools leave them). No lookup before them, or no
  // page to name: nothing.
  const lookup = state.lastLookup;
  const pages = domainsOf(urls);
  if (!lookup || pages.length === 0) return nothing(state);
  const step = state.steps.find((s) => s.id === lookup.id);
  // A page read already names its site: the sites its answer drew on join that chip row, no second step.
  if (lookup.kind === "page") {
    if (!step) return nothing(state);
    const merged = [...new Set([...(step.evidence?.pages ?? []), ...pages])].slice(0, 5);
    return put(state, { ...step, evidence: { pages: merged } });
  }
  // A search's pages, said once beside it.
  return put(state, { id: `${lookup.id}:read`, words: READ_PAGES, status: "done", evidence: { pages } });
}

function fromSkillEnd(state: StepsState, skill: string, ok: boolean): Derived {
  const words = DISPATCH_STEP[skill];
  const id = `${state.prefix}run`;
  if (!words || skill !== state.skill || !state.steps.some((s) => s.id === id)) return nothing(state);
  return put(state, { id, words: ok ? words[1] : words[0], status: ok ? "done" : "failed" });
}

/** One event applied: the new state, and the steps that changed (the `run-step` frames to send). */
export function deriveSteps(state: StepsState, event: StepEvent): Derived {
  switch (event.type) {
    case "stage":
      return fromStage(state, event.name, event.status);
    case "evidence":
      return fromEvidence(state, event.evidence);
    case "source":
      return fromSource(state, event);
    case "find":
      return fromFind(state, event);
    case "dispatch":
      return fromDispatch(state, event.skill);
    case "chat-step":
      return fromChatStep(state, event.frame);
    case "web-sources":
      return fromWebSources(state, event.urls);
    case "skill-end":
      return fromSkillEnd(state, event.skill, event.ok);
    case "fail": {
      let out = nothing(state);
      for (const s of state.steps) if (s.status === "active") out = andPut(out, { ...s, status: "failed" });
      return out;
    }
  }
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/run-steps/__tests__/derive.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/run-steps/derive.ts src/lib/run-steps/__tests__/derive.test.ts
git commit -m "feat(steps): one table of step words, derived from real server events in their real order

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The recorder

**Files:**
- Create: `src/lib/run-steps/recorder.ts`
- Test: `src/lib/run-steps/__tests__/recorder.test.ts` (create)

**Interfaces:**
- Consumes: `deriveSteps`, `initialSteps`, `StepEvent`, `StepsState` (Task 2); `RunStep`, `StoredRun` (Task 1); `parseRunEvidence` (`evidence.ts`); `parseStepFrame` (`chat-steps.ts`).
- Produces: `type Send = (event: string, data: unknown) => void`; `interface RunRecorder { send: Send; found: (find: { carried: boolean; items: EvidenceItem[] }) => void; skillEnd: (skill: string, ok: boolean) => void; steps: () => RunStep[]; forAnswer: () => { steps: RunStep[] } | undefined; close: () => { steps: RunStep[] } | undefined; flush: () => Promise<void> }`; `createRunRecorder(input: { skill: string; send: Send; persist?: (run: StoredRun) => Promise<void>; live?: () => boolean; now?: () => Date }): RunRecorder`. The frame it adds: `run-step` (a `RunStep`), never `step` — that name is the chat step progress's live line (decision 22).

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/run-steps/__tests__/recorder.test.ts
/**
 * The recorder wraps a route's `send`: frames go out as before, and the run's steps go out beside them
 * (`run-step`), are kept on the question row as they change, ride the answer, and close on an early end.
 * Behind a live gate (the chat's Stop) nothing goes out at all. The deriver is real; the question row
 * is a function the test holds (the database is the I/O edge, tested in question-run).
 */
import { describe, it, expect, vi } from "vitest";
import { createRunRecorder } from "../recorder";
import type { StoredRun } from "@/lib/tools/run-steps";

const NOW = () => new Date("2026-12-07T10:00:00.000Z");

function harness(skill = "hooks", opts: { persist?: (run: StoredRun) => Promise<void>; live?: () => boolean } = {}) {
  const frames: Array<[string, unknown]> = [];
  const recorder = createRunRecorder({ skill, send: (event, data) => frames.push([event, data]), now: NOW, ...opts });
  const steps = () => frames.filter(([event]) => event === "run-step").map(([, data]) => data as { id: string; status: string; words: string });
  return { recorder, frames, steps };
}

describe("createRunRecorder", () => {
  it("every frame goes out as before; a stage also goes out as its step, right after it", () => {
    const { recorder, frames } = harness();
    recorder.send("status", { message: "Generating hooks…" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.send("content", { blocks: [] });
    expect(frames.map(([event]) => event)).toEqual(["status", "stage", "run-step", "content"]);
    expect(frames[2]![1]).toEqual({ id: "find", words: "Looking through proven videos", status: "active" });
  });

  it("the source frame (a HookProof) closes the find step and becomes the picked step, with its cover", () => {
    const { recorder, steps } = harness();
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.send("stage", { name: "Finding proven outliers", status: "done" });
    recorder.send("source", { handle: "nia.makes", coverUrl: "https://cdn.example/c.jpg", videoUrl: null, views: 2_100_000, multiplier: 14 });
    expect(steps()).toEqual([
      { id: "find", words: "Looking through proven videos", status: "active" },
      { id: "find", words: "Looked through proven videos", status: "done" },
      { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", image: "https://cdn.example/c.jpg", metric: "2.1M views" } } },
    ]);
  });

  it("found (the compared videos, decision 24): the find step's covers, and NO frame of its own beyond the run-step", () => {
    const { recorder, frames } = harness();
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.found({ carried: false, items: [{ kind: "video", image: "https://cdn.example/a.jpg", label: "creator_a" }] });
    expect(frames.map(([event]) => event)).toEqual(["stage", "run-step", "run-step"]);
    expect(frames[2]![1]).toEqual({
      id: "find",
      words: "Looking through proven videos",
      status: "active",
      evidence: { items: [{ kind: "video", image: "https://cdn.example/a.jpg" }] },
    });
    // Never an `evidence` frame: the old look's rail must not change.
    expect(frames.some(([event]) => event === "evidence")).toBe(false);
  });

  it("found behind a closed live gate does nothing", () => {
    let live = true;
    const { recorder, frames } = harness("chat", { live: () => live });
    recorder.send("dispatch", { skill: "hooks" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    live = false;
    const before = frames.length;
    recorder.found({ carried: true, items: [] });
    expect(frames).toHaveLength(before);
    expect(recorder.steps()[0]!.words).toBe("Looking through proven videos");
  });

  it("a malformed stage, evidence or source frame passes through and makes no step", () => {
    const { recorder, frames, steps } = harness();
    recorder.send("stage", { name: 3, status: "active" });
    recorder.send("evidence", { headline: "" });
    recorder.send("source", { nope: true });
    recorder.send("stage", null);
    expect(frames).toHaveLength(4);
    expect(steps()).toEqual([]);
  });

  it("an error marks every working step failed, and the stored run ended", async () => {
    const writes: StoredRun[] = [];
    const { recorder, steps } = harness("hooks", { persist: async (run) => void writes.push(run) });
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.send("error", { message: "boom" });
    await recorder.flush();
    expect(steps().map((s) => s.status)).toEqual(["active", "failed"]);
    expect(writes.at(-1)).toMatchObject({ skill: "hooks", ended: "failed", steps: [{ id: "write", status: "failed" }] });
  });

  it("names its run on the question at once, then keeps it as it goes; a burst while a write is out costs one more write", async () => {
    const writes: StoredRun[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const persist = vi.fn(async (run: StoredRun) => {
      writes.push(run);
      await gate;
    });
    const { recorder } = harness("hooks", { persist });
    await Promise.resolve(); // the first write starts: the run named, no step yet
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    recorder.send("stage", { name: "Finding proven outliers", status: "done" });
    recorder.send("source", { handle: "nia.makes", coverUrl: null, videoUrl: null, views: null });
    recorder.send("stage", { name: "Generating", status: "active" });
    release();
    await recorder.flush();
    expect(persist).toHaveBeenCalledTimes(2);
    expect(writes[0]).toEqual({ skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: [] });
    expect(writes[1]!.steps.map((s) => s.id)).toEqual(["find", "source", "write"]);
  });

  it("a write that throws is logged and the run goes on", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { recorder, steps } = harness("hooks", {
      persist: async () => {
        throw new Error("db down");
      },
    });
    recorder.send("stage", { name: "Generating", status: "active" });
    await recorder.flush();
    expect(steps()).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("the answer takes the steps once; a run with none gives the answer nothing", () => {
    expect(harness().recorder.forAnswer()).toBeUndefined();
    const { recorder } = harness();
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.send("stage", { name: "Generating", status: "done" });
    expect(recorder.forAnswer()).toEqual({ steps: [{ id: "write", words: "Wrote hooks", status: "done" }] });
    expect(recorder.forAnswer()).toBeUndefined();
  });

  it("the chat's own step frames go out untouched (the live line) and become its checkpoints; a lookup's web-sources block names its pages", () => {
    const { recorder, frames, steps } = harness("chat");
    recorder.send("step", { id: "1:0", kind: "web", status: "active", detail: "best time to post" });
    recorder.send("step", { id: "1:0", kind: "web", status: "done" });
    recorder.send("block", { block: { type: "web-sources", props: { sources: [{ url: "https://www.later.com/x", title: "Later" }] } } });
    recorder.send("block", { block: { type: "hook-card", props: {} } });
    expect(frames.filter(([event]) => event === "step")).toEqual([
      ["step", { id: "1:0", kind: "web", status: "active", detail: "best time to post" }],
      ["step", { id: "1:0", kind: "web", status: "done" }],
    ]);
    expect(steps()).toEqual([
      { id: "tool:1:0", words: "Searching the web", status: "active", evidence: { query: "best time to post" } },
      { id: "tool:1:0", words: "Searched the web", status: "done", evidence: { query: "best time to post" } },
      { id: "tool:1:0:read", words: "Read these pages", status: "done", evidence: { pages: ["later.com"] } },
    ]);
    // A malformed step frame still goes out (the client's own parse decides) and makes no checkpoint.
    recorder.send("step", { id: 3 });
    expect(frames.at(-1)).toEqual(["step", { id: 3 }]);
    expect(steps()).toHaveLength(3);
  });

  it("a chat's tools, then its dispatch: the stored skill follows the dispatch", async () => {
    const writes: StoredRun[] = [];
    const { recorder, steps } = harness("chat", { persist: async (run) => void writes.push(run) });
    recorder.send("step", { id: "1:0", kind: "web", status: "active", detail: "q" });
    recorder.send("dispatch", { skill: "hooks" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    await recorder.flush();
    expect(steps().map((s) => s.id)).toEqual(["tool:1:0", "find"]);
    expect(writes.at(-1)!.skill).toBe("hooks");
  });

  it("a dispatched read's end closes its one step", () => {
    const { recorder, steps } = harness("chat");
    recorder.send("dispatch", { skill: "read" });
    recorder.skillEnd("read", true);
    expect(steps().map((s) => [s.id, s.status, s.words])).toEqual([
      ["run", "active", "Reading it past your audience"],
      ["run", "done", "Read it past your audience"],
    ]);
  });

  it("behind a closed live gate (the chat's Stop) nothing goes out, nothing is derived, nothing is kept", async () => {
    let live = true;
    const writes: StoredRun[] = [];
    const { recorder, frames } = harness("chat", { live: () => live, persist: async (run) => void writes.push(run) });
    recorder.send("dispatch", { skill: "hooks" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    await recorder.flush();
    const before = frames.length;
    const writesBefore = writes.length;
    live = false;
    recorder.send("stage", { name: "Generating", status: "active" });
    recorder.send("source", { handle: "nia.makes", coverUrl: null, videoUrl: null, views: null });
    recorder.send("step", { id: "1:0", kind: "web", status: "active" });
    recorder.skillEnd("hooks", true);
    await recorder.flush();
    expect(frames).toHaveLength(before);
    expect(writes).toHaveLength(writesBefore);
    expect(recorder.steps().map((s) => s.id)).toEqual(["find"]);
  });

  it("close (an early end): the working steps get the cross without a frame, the run is stored as ended, the list goes to the saved row once", async () => {
    const writes: StoredRun[] = [];
    let live = true;
    const { recorder, frames } = harness("chat", { live: () => live, persist: async (run) => void writes.push(run) });
    recorder.send("dispatch", { skill: "hooks" });
    recorder.send("stage", { name: "Finding proven outliers", status: "active" });
    live = false;
    const sent = frames.length;
    expect(recorder.close()).toEqual({ steps: [{ id: "find", words: "Looking through proven videos", status: "failed" }] });
    await recorder.flush();
    expect(frames).toHaveLength(sent);
    expect(writes.at(-1)).toMatchObject({ ended: "failed", steps: [{ id: "find", status: "failed" }] });
    expect(recorder.close()).toBeUndefined();
    expect(recorder.forAnswer()).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/run-steps/__tests__/recorder.test.ts`
Expected: FAIL — `Cannot find module '../recorder'`.

- [ ] **Step 3: Create `src/lib/run-steps/recorder.ts`**

```ts
/**
 * recorder.ts — a route's run, reported as steps (spec 2026-12-07 §2.3, §4).
 *
 * Wraps the route's own `send`: every frame goes out exactly as before (the old look reads `stage` and
 * `evidence`; the new look's live line reads the chat's `step`), and `stage`, `evidence`, `source`,
 * `dispatch`, `step` (the chat step progress), a `web-sources` `block` and `error` frames are also turned
 * into the run's steps (derive.ts) and sent as `run-step` frames right after them. A dispatched skill's
 * end comes in through `skillEnd`. As the steps change the run is kept on its question row (`persist`,
 * question-run.ts) so a reload or another device reads it; the answer's stored row takes the finished
 * list (`forAnswer`), or, when the turn ends early, the list closed with its crosses (`close`).
 *
 * The frame is `run-step`, never `step`: `step` is the chat step progress's live line (chat-steps.ts,
 * `{ id, kind, detail?, status }`), which this file reads and never re-sends.
 *
 * `live` is the route's own gate (the chat's `fromLoop`: false once the turn ended early, at Stop or
 * the deadline). Behind a closed gate nothing is sent, derived or kept — a step never reaches the
 * creator after Stop, and a run still out after Stop changes nothing stored.
 *
 * Never throws into the route: a deriver or a write that fails is logged and the run goes on.
 */

import { parseStepFrame } from "@/lib/tools/chat-steps";
import { parseRunEvidence, type EvidenceItem } from "@/lib/tools/evidence";
import type { RunStep, StoredRun } from "@/lib/tools/run-steps";
import { deriveSteps, initialSteps, type StepEvent, type StepsState } from "./derive";

export type Send = (event: string, data: unknown) => void;

export interface RunRecorder {
  /** The route's `send`, wrapped. Every frame goes through it. */
  send: Send;
  /**
   * What the find step looked through (decision 24: the grounding seam's `onFind`). Derived into the
   * find step and sent as `run-step` only — never as a frame of its own, so the old look's rail does
   * not change. Behind the live gate.
   */
  found: (find: { carried: boolean; items: EvidenceItem[] }) => void;
  /** A dispatched skill's run returned (`ok`) or threw (the chat loop's `onSkillEnd`). Behind the live gate. */
  skillEnd: (skill: string, ok: boolean) => void;
  /** The steps so far. */
  steps: () => RunStep[];
  /** The steps for the answer's stored row (`insertMessage` extras), once; undefined after, or with none. */
  forAnswer: () => { steps: RunStep[] } | undefined;
  /**
   * The turn ended early (Stop, the deadline, an error the route saves as cut off): every working step
   * gets the cross (no frame: the creator's screen already says so), the stored run is marked ended,
   * and the closed list is returned for the turn's last saved row — once, shared with `forAnswer`.
   * Works whatever the live gate says.
   */
  close: () => { steps: RunStep[] } | undefined;
  /** Resolves once the last progress write has landed. Await it before closing the stream. */
  flush: () => Promise<void>;
}

export interface RunRecorderInput {
  /** The run's kind as the thread names it ("hooks", "ideas", "script", "chat", "remix", "explore", "account", "react", "refine:hooks"). */
  skill: string;
  send: Send;
  /** Keep the run on its question row. Absent: steps go out live only (a route that holds no question row). */
  persist?: (run: StoredRun) => Promise<void>;
  /** The route's gate: false once the run must reach no one (the chat's Stop). Absent: always live. */
  live?: () => boolean;
  /** Injected in tests. */
  now?: () => Date;
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A `web-sources` block's links (blocks.ts `webSourcesBlock`); null for any other block. */
function webSourceUrls(block: unknown): string[] | null {
  const b = block && typeof block === "object" ? (block as { type?: unknown; props?: { sources?: unknown } }) : null;
  if (b?.type !== "web-sources" || !Array.isArray(b.props?.sources)) return null;
  return b.props.sources.map((s) => (s && typeof s === "object" ? str((s as { url?: unknown }).url) : null)).filter((u): u is string => !!u);
}

export function createRunRecorder(input: RunRecorderInput): RunRecorder {
  let state: StepsState = initialSteps(input.skill);
  let ended: StoredRun["ended"];
  let answered = false;
  const startedAt = (input.now ?? (() => new Date()))().toISOString();
  const isLive = () => (input.live ? input.live() : true);

  // Progress writes go one at a time. A change while one is out queues ONE more, which reads the
  // latest snapshot when it starts: a burst of steps costs at most two writes, and they never race.
  let chain: Promise<void> = Promise.resolve();
  let queued = false;
  const snapshot = (): StoredRun => ({ skill: state.skill, startedAt, steps: state.steps, ...(ended ? { ended } : {}) });
  const persist = () => {
    const write = input.persist;
    if (!write || queued) return;
    queued = true;
    chain = chain.then(async () => {
      queued = false;
      try {
        await write(snapshot());
      } catch (err) {
        console.warn(`[run-steps] progress write failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
      }
    });
  };

  /** Derive; send the changed steps unless `silent`; keep the run. */
  const apply = (event: StepEvent, silent = false) => {
    let changed: RunStep[] = [];
    try {
      const out = deriveSteps(state, event);
      state = out.state;
      changed = out.changed;
    } catch (err) {
      console.warn(`[run-steps] step derive failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    if (!silent) for (const step of changed) input.send("run-step", step);
    if (changed.length > 0 || event.type === "dispatch" || event.type === "fail") persist();
  };

  const send: Send = (event, data) => {
    if (!isLive()) return;
    input.send(event, data);
    const d = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    if (event === "stage") {
      if (typeof d.name === "string" && (d.status === "active" || d.status === "done")) apply({ type: "stage", name: d.name, status: d.status });
    } else if (event === "evidence") {
      const evidence = parseRunEvidence(data);
      if (evidence) apply({ type: "evidence", evidence });
    } else if (event === "source") {
      if (typeof d.handle === "string") apply({ type: "source", handle: d.handle, image: str(d.coverUrl), href: str(d.videoUrl), views: num(d.views) });
    } else if (event === "dispatch") {
      if (typeof d.skill === "string") apply({ type: "dispatch", skill: d.skill });
    } else if (event === "step") {
      const frame = parseStepFrame(data);
      if (frame) apply({ type: "chat-step", frame });
    } else if (event === "block") {
      const urls = webSourceUrls(d.block);
      if (urls) apply({ type: "web-sources", urls });
    } else if (event === "error") {
      ended = "failed";
      apply({ type: "fail" });
    }
  };

  // The question names its run at once (spec §4): a reload before the first step already waits on it.
  persist();

  const takeForRow = (): { steps: RunStep[] } | undefined => {
    if (answered) return undefined;
    answered = true;
    return state.steps.length > 0 ? { steps: state.steps } : undefined;
  };

  return {
    send,
    found: (find) => {
      if (isLive()) apply({ type: "find", carried: find.carried, items: find.items });
    },
    skillEnd: (skill, ok) => {
      if (isLive()) apply({ type: "skill-end", skill, ok });
    },
    steps: () => state.steps,
    forAnswer: takeForRow,
    close: () => {
      if (answered) return undefined;
      ended = "failed";
      apply({ type: "fail" }, true);
      return takeForRow();
    },
    flush: () => chain,
  };
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/run-steps/__tests__/recorder.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/run-steps/recorder.ts src/lib/run-steps/__tests__/recorder.test.ts
git commit -m "feat(steps): a recorder that sends a run's steps (run-step) behind the route's own gate

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Stored progress — the run on its question row, the steps on the answer

**Files:**
- Create: `src/lib/run-steps/question-run.ts`
- Modify: `src/lib/threads/messages.ts` (imports ~L25-29; `HydratedMessage` ~L52-58; `insertMessage` ~L73-97; `insertMessageOnce` ~L134-156; `loadMessages` ~L298-315)
- Test: `src/lib/run-steps/__tests__/question-run.test.ts` (create)

**Interfaces:**
- Consumes: `RunStep`, `StoredRun`, `parseRunSteps`, `parseStoredRun` (Task 1).
- Produces (messages.ts): `interface MessageExtras { steps?: readonly RunStep[]; run?: StoredRun }`; `insertMessage(threadId, role, blocks, kcGenVersion?, extras?: MessageExtras)`; `insertMessageOnce(id, threadId, role, blocks, kcGenVersion?, extras?: MessageExtras)`; `HydratedMessage.run?: StoredRun`, `HydratedMessage.steps?: RunStep[]` (present only when stored).
- Produces (question-run.ts): `withRun(body: unknown, run: StoredRun): Record<string, unknown> | null`; `questionRunWriter(row: { id?: unknown; body?: unknown } | null | undefined): ((run: StoredRun) => Promise<void>) | undefined`; `RECENT_QUESTION_MS = 120_000`; `interface RecentQuestion { id: string; body: unknown; run: StoredRun }`; `findRecentQuestion(threadId: string, skill: string, withinMs: number, now?: number): Promise<RecentQuestion | null>`; `recentQuestionRunWriter(threadId: string, skill: string, withinMs?: number): (run: StoredRun) => Promise<void>`; `writeAnswerSteps(row: { id?: unknown; body?: unknown } | null | undefined, steps: readonly RunStep[]): Promise<void>`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/run-steps/__tests__/question-run.test.ts
/**
 * A run's progress on its question row, and an answer's steps on its own row (spec 2026-12-07 §1.3,
 * §4). The database is the in-memory stand-in; the message helpers and validation run for real.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createServiceClient } from "@/lib/supabase/service";
import { createClient } from "@/lib/supabase/server";
import { insertMessage, insertMessageOnce, insertUserTurnUnlessRepeat, loadMessages } from "@/lib/threads/messages";
import { findRecentQuestion, questionRunWriter, recentQuestionRunWriter, withRun, writeAnswerSteps } from "../question-run";
import type { RunStep, StoredRun } from "@/lib/tools/run-steps";

const THREAD = "thread-1";
const ask = (text: string) => ({ type: "markdown", props: { text } });
const STEP: RunStep = { id: "find", words: "Looked through proven videos", status: "done" };
const RUN: StoredRun = { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: [STEP] };
const agoIso = (ms: number) => new Date(Date.now() - ms).toISOString();

let db: FakeMessagesDb;
beforeEach(() => {
  vi.clearAllMocks();
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
  (createClient as Mock).mockResolvedValue(db.client);
});

describe("withRun", () => {
  it("sets the run on either body form and never touches the blocks", () => {
    expect(withRun({ kcGenVersion: "gen.1.0.0", blocks: [ask("x")] }, RUN)).toEqual({ kcGenVersion: "gen.1.0.0", blocks: [ask("x")], run: RUN });
    expect(withRun([ask("x")], RUN)).toEqual({ blocks: [ask("x")], run: RUN });
    expect(withRun({ kcGenVersion: "gen.1.0.0", blocks: [ask("x")], run: { skill: "old" } }, RUN)).toMatchObject({ run: RUN });
  });

  it("refuses a body with no blocks", () => {
    expect(withRun(null, RUN)).toBeNull();
    expect(withRun({ kcGenVersion: "gen.1.0.0" }, RUN)).toBeNull();
  });
});

describe("questionRunWriter", () => {
  it("keeps the run on the question row; the thread reads it back on that message, its blocks intact", async () => {
    const question = await insertUserTurnUnlessRepeat(THREAD, ask("3 hooks for meal prep"), "gen.1.0.0");
    await questionRunWriter(question)!(RUN);
    const [message] = await loadMessages(THREAD);
    expect(message!.blocks).toEqual([ask("3 hooks for meal prep")]);
    expect(message!.run).toEqual(RUN);
  });

  it("a later write replaces the earlier run", async () => {
    const question = await insertUserTurnUnlessRepeat(THREAD, ask("q"), "gen.1.0.0");
    const write = questionRunWriter(question)!;
    await write(RUN);
    await write({ ...RUN, ended: "failed" });
    expect((await loadMessages(THREAD))[0]!.run).toEqual({ ...RUN, ended: "failed" });
  });

  it("no row, or a row without its body, gives no writer", () => {
    expect(questionRunWriter(null)).toBeUndefined();
    expect(questionRunWriter(undefined)).toBeUndefined();
    expect(questionRunWriter({ id: "m-1" })).toBeUndefined();
  });

  it("a failed write is logged, not thrown", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const question = await insertUserTurnUnlessRepeat(THREAD, ask("q"), "gen.1.0.0");
    db.failOn("messages", "update");
    await expect(questionRunWriter(question)!(RUN)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("a question the client stored (remix, explore): found, then kept", () => {
  const remixRun = (startedAt: string): StoredRun => ({ skill: "remix", startedAt, steps: [] });

  it("findRecentQuestion: the chat's latest question, when its run is this skill's and started inside the window", async () => {
    await insertMessage(THREAD, "user", [ask("https://www.tiktok.com/@x/video/1")], undefined, { run: remixRun(agoIso(5_000)) });
    expect(await findRecentQuestion(THREAD, "remix", 120_000)).toMatchObject({ run: { skill: "remix" } });
    expect(await findRecentQuestion(THREAD, "explore", 120_000)).toBeNull();
    expect(await findRecentQuestion(THREAD, "remix", 1_000)).toBeNull();
    expect(await findRecentQuestion("thread-other", "remix", 120_000)).toBeNull();
  });

  it("findRecentQuestion: a newer question without a run is not mistaken for the run's", async () => {
    await insertMessage(THREAD, "user", [ask("remix this")], undefined, { run: remixRun(agoIso(5_000)) });
    await insertMessage(THREAD, "user", [ask("and something else")]);
    expect(await findRecentQuestion(THREAD, "remix", 120_000)).toBeNull();
  });

  it("recentQuestionRunWriter: a first write before the question lands does nothing; once it lands the run is kept, on the row's own start", async () => {
    const write = recentQuestionRunWriter(THREAD, "remix");
    await write({ skill: "remix", startedAt: agoIso(0), steps: [] });
    expect(db.tables.messages).toHaveLength(0);
    const startedAt = agoIso(2_000);
    await insertMessage(THREAD, "user", [ask("remix this")], undefined, { run: remixRun(startedAt) });
    const step: RunStep = { id: "get", words: "Got the video", status: "done" };
    await write({ skill: "remix", startedAt: agoIso(0), steps: [step] });
    const [message] = await loadMessages(THREAD);
    expect(message!.blocks).toEqual([ask("remix this")]);
    expect(message!.run).toEqual({ skill: "remix", startedAt, steps: [step] });
  });
});

describe("insertMessage / insertMessageOnce / loadMessages carry steps and runs", () => {
  it("an answer stored with its steps reads them back; one stored without has no steps key", async () => {
    await insertMessage(THREAD, "assistant", [ask("Here are three.")], "gen.1.0.0", { steps: [STEP] });
    await insertMessage(THREAD, "assistant", [ask("And one more.")], "gen.1.0.0");
    const [withSteps, without] = await loadMessages(THREAD);
    expect(db.tables.messages![0]!.body).toEqual({ kcGenVersion: "gen.1.0.0", blocks: [ask("Here are three.")], steps: [STEP] });
    expect(withSteps!.steps).toEqual([STEP]);
    expect(without).not.toHaveProperty("steps");
    expect(without).not.toHaveProperty("run");
    expect(db.tables.messages![1]!.body).toEqual({ kcGenVersion: "gen.1.0.0", blocks: [ask("And one more.")] });
  });

  it("a row written once at a chosen id (the chat's turn rows) carries steps the same way", async () => {
    await insertMessageOnce("row-1", THREAD, "assistant", [ask("Five hooks are up.")], "gen.1.0.0", { steps: [STEP] });
    expect((await loadMessages(THREAD))[0]!.steps).toEqual([STEP]);
  });

  it("a question stored with a run and no stamp keeps the object form", async () => {
    const run: StoredRun = { skill: "remix", startedAt: RUN.startedAt, steps: [] };
    await insertMessage(THREAD, "user", [ask("remix this")], undefined, { run });
    expect(db.tables.messages![0]!.body).toEqual({ blocks: [ask("remix this")], run });
    expect((await loadMessages(THREAD))[0]!.run).toEqual(run);
  });

  it("no extras, or empty steps: the body is exactly as before", async () => {
    await insertMessage(THREAD, "user", [ask("hi")]);
    await insertMessage(THREAD, "assistant", [ask("x")], "gen.1.0.0", { steps: [] });
    expect(db.tables.messages![0]!.body).toEqual([ask("hi")]);
    expect(db.tables.messages![1]!.body).toEqual({ kcGenVersion: "gen.1.0.0", blocks: [ask("x")] });
  });

  it("writeAnswerSteps: steps attached to a row already written (a chat turn with no text row)", async () => {
    const { row } = await insertMessageOnce("run-row", THREAD, "assistant", [ask("cards")], "gen.1.0.0");
    await writeAnswerSteps(row, [STEP]);
    const [message] = await loadMessages(THREAD);
    expect(message!.blocks).toEqual([ask("cards")]);
    expect(message!.steps).toEqual([STEP]);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/run-steps/__tests__/question-run.test.ts`
Expected: FAIL — `Cannot find module '../question-run'` (and `insertMessage` ignores its extras).

- [ ] **Step 3: Let `messages.ts` store and read steps and runs**

Add to the imports (after the `validateBlock` imports, ~L27):

```ts
import { parseRunSteps, parseStoredRun, type RunStep, type StoredRun } from "@/lib/tools/run-steps";
```

Add after `HydratedBlock` (~L46):

```ts
/** What a message may carry beside its blocks (spec 2026-12-07 §1.3, §4), in the object body form. */
export interface MessageExtras {
  /** An answer's steps: the folded line a reloaded thread draws. Empty: nothing is stored. */
  steps?: readonly RunStep[];
  /** A question's run: its skill, its start, its steps so far. */
  run?: StoredRun;
}
```

In `HydratedMessage` (~L52-58), after `created_at: string;` add:

```ts
  /** A question's run, as stored while it ran. Absent on every other message. */
  run?: StoredRun;
  /** An answer's steps. Absent on a message stored without them. */
  steps?: RunStep[];
```

`insertMessage`'s signature (~L73-78) gains the extras:

```ts
export async function insertMessage(
  threadId: string,
  role: "user" | "assistant" | "tool",
  blocks: unknown[],
  kcGenVersion?: string,
  extras?: MessageExtras,
): Promise<MessageRow> {
```

and its body computation (~L91-97, the comment and `const body: Json = kcGenVersion ? … : …;`) becomes:

```ts
  // Body is canonically the blocks array. With a KC provenance stamp (T-03-12) or extras (an answer's
  // steps, a question's run) it is the object form instead; loadMessages unwraps both. The blocks are
  // the validated payload either way; the rest is message-level metadata, never validated as a block.
  const body = bodyOf(blocks, kcGenVersion, extras);
```

`insertMessageOnce` (~L134) gains the same last parameter, `extras?: MessageExtras,` after `kcGenVersion?: string,`, and its `const body: Json = kcGenVersion ? … : …;` line becomes `const body = bodyOf(blocks, kcGenVersion, extras);`.

Add these two helpers right above `// ─── loadMessages` (~L270):

```ts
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
```

In `loadMessages`' row map (~L298-315), after the `blocks: unwrapBody(row.body).map(…)` property, add:

```ts
    ...extrasOf(row.body),
```

- [ ] **Step 4: Create `src/lib/run-steps/question-run.ts`**

```ts
/**
 * question-run.ts — a run's progress, kept on its question row (spec 2026-12-07 §4, fix B), and an
 * answer's steps on a row already written.
 *
 * A creator who reloads mid-run, or opens the chat on another device, has no stream to read: the
 * thread's 3-second reopen poll (composer.tsx) reads the question row instead. The row's body gains
 * `run: { skill, startedAt, steps, ended?, analysisId? }` in the object form; its blocks are never
 * touched, so every reader of the blocks (`unwrapBody`) is unchanged.
 *
 * WHO WRITES A QUESTION ROW, and why whole-body rewrites are safe:
 *  - `questionRunWriter` (the routes that store their own question: hooks, ideas, script, chat, the
 *    account read) rewrites the whole body from the row as it was stored. Safe because nothing else
 *    writes that row while its run is out: its blocks never change after insert, and its `run` is this
 *    writer's alone (one recorder per request; a Retry gets a new writer from the re-returned row).
 *  - `recentQuestionRunWriter` (remix, explore: the client stored the question) reads the row once,
 *    when it finds it, then owns its `run` the same way; the row's own start and skill are kept.
 *  - `stampRecentVideoRun` (Task 10) writes only `test` rows, which no recorder writes (a video's run
 *    is not recorded here). The two kinds never meet, so they cannot clobber each other.
 *
 * Writes use the service client (the caller holds a row of the session's own chat). A failed write is
 * logged and the run goes on: progress is a courtesy, the answer is the product.
 */

import { createServiceClient } from "@/lib/supabase/service";
import { parseStoredRun, type RunStep, type StoredRun } from "@/lib/tools/run-steps";
import type { Json } from "@/types/database.types";

/** The window a client-stored question's run is looked for in: the reopened wait's (composer.tsx REOPENED_WAIT_MS). */
export const RECENT_QUESTION_MS = 2 * 60_000;
/** A server clock a little behind the client's must not hide a question just stored. */
const CLOCK_SKEW_MS = 5_000;

/** The body in the object form, or null when it holds no blocks. */
function objectBody(body: unknown): Record<string, unknown> | null {
  if (Array.isArray(body)) return { blocks: body };
  if (body && typeof body === "object" && Array.isArray((body as { blocks?: unknown }).blocks)) return { ...(body as Record<string, unknown>) };
  return null;
}

/** The body with its run set (either stored form in, the object form out), or null for a body with no blocks. */
export function withRun(body: unknown, run: StoredRun): Record<string, unknown> | null {
  const base = objectBody(body);
  return base ? { ...base, run } : null;
}

async function writeBody(id: string, body: Record<string, unknown>, what: string): Promise<void> {
  const { error } = await createServiceClient()
    .from("messages")
    .update({ body: body as unknown as Json })
    .eq("id", id);
  if (error) console.warn(`[run-steps] ${what} write failed for ${id}: ${error.message}`);
}

/**
 * The writer for one question row the route just stored: each call stores the run as it stands then.
 * Undefined when there is no row to write to (a chat resume, a chat with no thread) or the row came
 * back without its body.
 */
export function questionRunWriter(
  row: { id?: unknown; body?: unknown } | null | undefined,
): ((run: StoredRun) => Promise<void>) | undefined {
  if (!row || typeof row.id !== "string" || !objectBody(row.body)) return undefined;
  const id = row.id;
  const body = row.body;
  return async (run) => {
    const next = withRun(body, run);
    if (next) await writeBody(id, next, "question run");
  };
}

export interface RecentQuestion {
  id: string;
  body: unknown;
  run: StoredRun;
}

/**
 * The chat's latest question, when its run is `skill`'s and began inside `withinMs` — else null. The
 * latest only: a newer question (with another run, or none) means this run's question is not the one
 * on screen, and a stamp there would hit the wrong row.
 */
export async function findRecentQuestion(
  threadId: string,
  skill: string,
  withinMs: number,
  now: number = Date.now(),
): Promise<RecentQuestion | null> {
  const { data, error } = await createServiceClient()
    .from("messages")
    .select("*")
    .eq("thread_id", threadId)
    .eq("role", "user")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as { id: string; body: unknown };
  const run = parseStoredRun((row.body as { run?: unknown } | null)?.run);
  if (!run || run.skill !== skill) return null;
  const age = now - Date.parse(run.startedAt);
  return age >= -CLOCK_SKEW_MS && age <= withinMs ? { id: row.id, body: row.body, run } : null;
}

/**
 * The writer for a question the CLIENT stored (`/api/threads/user-turn` with `skill`: remix, explore).
 * The client's store races the route's first step, so each call looks for the row until it finds it
 * (a call before then writes nothing); once found, the row is kept and its run rewritten on each call,
 * on the row's own skill and start. Never throws.
 */
export function recentQuestionRunWriter(
  threadId: string,
  skill: string,
  withinMs: number = RECENT_QUESTION_MS,
): (run: StoredRun) => Promise<void> {
  let found: RecentQuestion | null = null;
  return async (run) => {
    try {
      found ??= await findRecentQuestion(threadId, skill, withinMs);
      if (!found) return;
      const next = withRun(found.body, { ...run, skill: found.run.skill, startedAt: found.run.startedAt });
      if (next) await writeBody(found.id, next, "client question run");
    } catch (err) {
      console.warn(`[run-steps] client question run write failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
    }
  };
}

/**
 * An answer's steps on a row already written (a chat turn whose rows were written before its last step:
 * its run rows, when it wrote no text row). Never throws.
 */
export async function writeAnswerSteps(
  row: { id?: unknown; body?: unknown } | null | undefined,
  steps: readonly RunStep[],
): Promise<void> {
  if (!row || typeof row.id !== "string" || steps.length === 0) return;
  const base = objectBody(row.body);
  if (!base) return;
  try {
    await writeBody(row.id, { ...base, steps }, "answer steps");
  } catch (err) {
    console.warn(`[run-steps] answer steps write failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
  }
}
```

- [ ] **Step 5: Run to verify they pass, and the message suites stay green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/run-steps src/lib/threads`
Expected: PASS (question-run, recorder, derive, messages, insert-user-turn and the rest of `src/lib/threads`).

- [ ] **Step 6: Typecheck**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

- [ ] **Step 7: Commit**

```bash
git add src/lib/run-steps/question-run.ts src/lib/run-steps/__tests__/question-run.test.ts src/lib/threads/messages.ts
git commit -m "feat(steps): a run kept on its question row, an answer's steps on its own row

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4a: The grounding seam reports the videos the pick compared (decision 24)

**Files:**
- Modify: `src/lib/grounding/gather-for-run.ts` (the `GatherCorpusInput` interface, after `pinnedSourceId`; a `reportFind` helper after `emitEvidence`; `nearestProven`; `finalize`'s `if (input.single)`; right after `input.onStage?.(GROUNDING_STAGE_NAME, "active")`)
- Modify: `src/lib/tools/runners/hooks-runner.ts`, `ideas-runner.ts`, `script-runner.ts` (each input type beside `onSource`; each `gatherCorpusForRun({` call beside `onEvidence: input.onEvidence,`)
- Modify: `src/lib/tools/skill-dispatch.ts` (`SkillRunContext` beside `onSource`; the three runner calls beside `onSource: ctx.onSource,`)
- Test: `src/lib/grounding/__tests__/gather-find.test.ts` (create)

**Interfaces:**
- Consumes: `EvidenceItem`, `isSafeEvidenceUrl` (`evidence.ts`); `pickSource` (#674).
- Produces: `GatherCorpusInput.onFind?: (find: FindReport) => void`; `export interface FindReport { carried: boolean; items: EvidenceItem[] }` (in `gather-for-run.ts`); the same optional `onFind` on `HooksPipelineInput`, `IdeasPipelineInput`, `ScriptPipelineInput` and on `SkillRunContext`. Tasks 5 and 6 wire it to `recorder.found`.

Rules (spec §2.2): in single mode only; reported once per retrieval the pick chooses from, BEFORE the pick, so a later report (the `nearestProven` fallback's wide rows) replaces an earlier one; `carried: true` with no items the moment a carried run starts (before its fetch); a carried run whose pin fails then reports the rows it retrieved with `carried: false`. Items are pictures only (`{ kind: "video", image }`, a safe cover, at most 5, retrieval order). A callback that throws is logged and ignored. Never an `evidence` frame.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/grounding/__tests__/gather-find.test.ts
/**
 * The find step's pictures (spec 2026-12-07 §2.2): the seam reports the rows the pick compared, before
 * the pick, through `onFind` — never through `onEvidence`. The seam, the pick and the corpus block are
 * real; retrieval, the distiller and the fetch-by-id are the I/O edges.
 */
import { describe, it, expect, vi } from "vitest";
import { gatherCorpusForRun, type FindReport } from "../gather-for-run";
import type { RetrievedExample } from "../types";
import type { retrieveCachedExamples } from "../retrieve";

type Retrieve = typeof retrieveCachedExamples;

function example(id: string, over: Partial<RetrievedExample> = {}): RetrievedExample {
  return {
    teardownId: id,
    handle: "maker",
    videoUrl: `https://tiktok.com/@maker/video/${id}`,
    coverUrl: `https://cdn.example/${id}.jpg`,
    platform: "tiktok",
    multiplier: 12,
    views: 1_000_000,
    baselineLabel: "vs followers",
    fitLabel: "adjacent",
    hookArchetype: "contrarian",
    format: "listicle",
    visualSetting: "studio_set",
    editingStyle: "office-room-yap",
    hookTechniques: [],
    niche: "health-fitness",
    similarity: 0.71,
    spokenHook: "Stop buying protein bars.",
    hookTemplate: "Stop buying [product category].",
    template: null,
    idea: null,
    whyItWorks: null,
    sourcePool: "scraped",
    trustWeight: 0.6,
    fromPersonal: false,
    ...over,
  };
}

const stats = { matched: 5, good: 2, minRows: 2, minSimilarity: 0.5, rank: "topical" as const, archetypes: 2 };
const base = { enabled: true, skill: "hooks" as const, platform: "tiktok", queryCandidates: ["meal prep for students"], niche: null, single: true };
const noDistill = { distill: async (q: string) => q };

describe("gatherCorpusForRun — onFind", () => {
  it("reports the compared rows' covers once, before the pick, pictures only, at most five, unsafe covers skipped", async () => {
    const order: string[] = [];
    const reports: FindReport[] = [];
    const rows = [
      example("a"),
      example("b", { coverUrl: "javascript:alert(1)" }),
      example("c"),
      example("d"),
      example("e"),
      example("f"),
      example("g"),
    ];
    const retrieve: Retrieve = async () => ({ examples: rows, enough: true, stats });
    const r = await gatherCorpusForRun(
      {
        ...base,
        warnings: [],
        onFind: (find) => {
          order.push("find");
          reports.push(find);
        },
        onEvidence: () => order.push("evidence"),
      },
      { retrieve, ...noDistill },
    );
    expect(r.source).toBeTruthy();
    expect(reports).toEqual([
      {
        carried: false,
        items: ["a", "c", "d", "e", "f"].map((id) => ({ kind: "video", image: `https://cdn.example/${id}.jpg` })),
      },
    ]);
    // Before the pick's own evidence: the compared rows are what the find step looked through.
    expect(order).toEqual(["find", "evidence"]);
  });

  it("the fallback's wide rows replace the first report (they are what the pick chose from)", async () => {
    const reports: FindReport[] = [];
    const retrieve = vi.fn(async (_input: unknown, deps?: { config?: unknown }) =>
      deps?.config
        ? { examples: [example("wide")], enough: true, stats }
        : { examples: [example("closed", { handle: null, videoUrl: null })], enough: true, stats },
    ) as unknown as Retrieve;
    await gatherCorpusForRun({ ...base, warnings: [], onFind: (f) => reports.push(f) }, { retrieve, ...noDistill });
    expect(reports.map((f) => f.items.map((i) => i.image))).toEqual([["https://cdn.example/closed.jpg"], ["https://cdn.example/wide.jpg"]]);
  });

  it("a carried run says so at once, and reports nothing else when its pin holds", async () => {
    const reports: FindReport[] = [];
    const retrieve = vi.fn() as unknown as Retrieve;
    const r = await gatherCorpusForRun(
      { ...base, skill: "script" as const, warnings: [], pinnedSourceId: "td-pin", onFind: (f) => reports.push(f) },
      { retrieve, ...noDistill, fetchById: async () => example("td-pin") },
    );
    expect(r.source?.teardownId).toBe("td-pin");
    expect(reports).toEqual([{ carried: true, items: [] }]);
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("a carried run whose pin fails retrieves, and its report says it was not carried", async () => {
    const reports: FindReport[] = [];
    const retrieve: Retrieve = async () => ({ examples: [example("own")], enough: true, stats });
    await gatherCorpusForRun(
      { ...base, skill: "script" as const, warnings: [], pinnedSourceId: "td-gone", onFind: (f) => reports.push(f) },
      { retrieve, ...noDistill, fetchById: async () => null },
    );
    expect(reports).toEqual([
      { carried: true, items: [] },
      { carried: false, items: [{ kind: "video", image: "https://cdn.example/own.jpg" }] },
    ]);
  });

  it("not in single mode: nothing is reported", async () => {
    const onFind = vi.fn();
    const retrieve: Retrieve = async () => ({ examples: [example("a"), example("b")], enough: true, stats });
    await gatherCorpusForRun({ ...base, single: false, warnings: [], onFind }, { retrieve, ...noDistill });
    expect(onFind).not.toHaveBeenCalled();
  });

  it("a callback that throws costs the run nothing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const retrieve: Retrieve = async () => ({ examples: [example("a")], enough: true, stats });
    const r = await gatherCorpusForRun(
      {
        ...base,
        warnings: [],
        onFind: () => {
          throw new Error("listener died");
        },
      },
      { retrieve, ...noDistill },
    );
    expect(r.grounded).toBe(true);
    expect(r.source?.teardownId).toBe("a");
    warn.mockRestore();
  });
});
```

The seam's deps are `retrieve`, `distill` and `fetchById` (`gather-for-run.ts`); the first retrieval passes no `config` and the no-floor fallback passes one, which is how the fallback test tells the two calls apart (as `gather-single-source.test.ts` does).

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/grounding/__tests__/gather-find.test.ts`
Expected: FAIL — `FindReport` is not exported; `onFind` is never called.

- [ ] **Step 3: Add `onFind` to the seam** — in `src/lib/grounding/gather-for-run.ts`:

Import `type EvidenceItem` from `@/lib/tools/evidence` beside the existing `buildVideoEvidence, evidenceMetric, type RunEvidence` import, and `isSafeEvidenceUrl` with them.

Above `export interface GatherCorpusInput`, add:

```ts
/**
 * What the find step looked through (loading steps spec 2026-12-07 §2.2): the covers of the rows the
 * one-source pick compared, or `carried` when the run builds on the video a carried line was built on.
 * Pictures only — a compared row's handle, stat and link are not what that step claims.
 */
export interface FindReport {
  carried: boolean;
  items: EvidenceItem[];
}
```

In the input interface, after `pinnedSourceId?: string | null;`:

```ts
  /**
   * Single mode only: the rows the pick chose from, reported before the pick (a later report — the
   * no-floor fallback's — replaces an earlier one); `carried` the moment a carried run starts. For the
   * route's step recorder ONLY — never an `evidence` frame, so the old look's rail does not change.
   */
  onFind?: (find: FindReport) => void;
```

After `emitEvidence`'s closing brace:

```ts
/** At most this many covers on the find step. */
const MAX_FIND_COVERS = 5;

/** Report the find step's pictures. Degrade-safe: a listener that throws never touches the run. */
function reportFind(onFind: ((find: FindReport) => void) | undefined, carried: boolean, rows: readonly RetrievedExample[]): void {
  if (!onFind) return;
  try {
    const items: EvidenceItem[] = [];
    for (const ex of rows) {
      if (items.length === MAX_FIND_COVERS) break;
      if (isSafeEvidenceUrl(ex.coverUrl)) items.push({ kind: "video", image: ex.coverUrl.trim() });
    }
    onFind({ carried, items });
  } catch (err) {
    console.warn(`[grounding] find report failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
  }
}
```

Right after `input.onStage?.(GROUNDING_STAGE_NAME, "active");`:

```ts
  // A carried run looks nothing through: it fetches the video its line was built on (spec §2.2).
  if (input.single && input.pinnedSourceId) reportFind(input.onFind, true, []);
```

In `nearestProven`, after `const wide = await retrieve(…);` and before `return pickSource(wide.examples);`:

```ts
      reportFind(input.onFind, false, wide.examples);
```

In `finalize`, the block `if (input.single) { const own = pickSource(examples); …` becomes:

```ts
    if (input.single) {
      reportFind(input.onFind, false, examples);
      const own = pickSource(examples);
```

(the rest of the block unchanged).

- [ ] **Step 4: Pass it through the runners and the dispatch**

In each of `hooks-runner.ts` (`HooksPipelineInput`), `ideas-runner.ts` (`IdeasPipelineInput`), `script-runner.ts` (`ScriptPipelineInput`): after the `onSource?: (proof: HookProof) => void;` member:

```ts
  /** The find step's pictures (loading steps spec §2.2): the route hands them to its step recorder only. */
  onFind?: (find: FindReport) => void;
```

with `import type { FindReport } from "@/lib/grounding/gather-for-run";` (merge into the existing import from that module when there is one), and in its `gatherCorpusForRun({` call, after `onEvidence: input.onEvidence,`:

```ts
    onFind: input.onFind,
```

In `src/lib/tools/skill-dispatch.ts`: in `SkillRunContext`, after `onSource?: (proof: HookProof) => void;`:

```ts
  /** The find step's pictures (loading steps spec §2.2): the chat route hands them to its recorder only. */
  onFind?: (find: FindReport) => void;
```

(import `type FindReport` from `@/lib/grounding/gather-for-run`), and in each of the three runner calls (hooks, ideas, script), after `onSource: ctx.onSource,`:

```ts
        onFind: ctx.onFind,
```

- [ ] **Step 5: Run to verify they pass, and the seam's and runners' suites stay green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/grounding src/lib/tools/runners src/lib/tools/__tests__/skill-dispatch-source.test.ts`
Expected: PASS.

- [ ] **Step 6: Typecheck**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

- [ ] **Step 7: Commit**

```bash
git add src/lib/grounding/gather-for-run.ts src/lib/grounding/__tests__/gather-find.test.ts src/lib/tools/runners/hooks-runner.ts src/lib/tools/runners/ideas-runner.ts src/lib/tools/runners/script-runner.ts src/lib/tools/skill-dispatch.ts
git commit -m "feat(grounding): report the videos the one-source pick compared, for the find step only

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The hooks, ideas and script routes send their steps and keep them on their question

**Files:**
- Modify: `src/app/api/tools/hooks/route.ts` (the `insertUserTurnUnlessRepeat(` call ~L218; `const send = ` ~L245; the cards' `insertMessage(` ~L348; the stream's `finally` ~L438)
- Modify: `src/app/api/tools/ideas/route.ts` (~L189, ~L200, ~L300, ~L380)
- Modify: `src/app/api/tools/script/route.ts` (~L200, ~L227, ~L312, ~L400)
- Test: `src/app/api/tools/hooks/__tests__/route-steps.test.ts` (create), `src/lib/run-steps/__tests__/routes-wired.test.ts` (create)

**Interfaces:**
- Consumes: `createRunRecorder` (Task 3, with `found`); `questionRunWriter`, `insertMessage(…, extras)` (Task 4); the runners' `onFind` (Task 4a).
- Produces: SSE `run-step` frames on `/api/tools/{hooks,ideas,script}`, in the order their runners report, the find step carrying the compared covers; `body.run` on their question rows; `body.steps` on each run's cards row.

Before editing each route: `git log -1 --format=%h -- <route>` and re-read it (other sessions edit these files; anchor on the quoted code).

- [ ] **Step 1: Write the failing hooks route test — the REAL runner, so the event order is measured**

```ts
// src/app/api/tools/hooks/__tests__/route-steps.test.ts
/**
 * /api/tools/hooks reports its run as steps (spec 2026-12-07 §2.3), in the order the REAL runner reports
 * its boundaries: grounding lights and ends inside the seam, the runner announces the run's one video
 * (`source`) after assembly, then the writing. Qwen, retrieval, the query distiller and the database are
 * the I/O edges; the route, the runner, the grounding seam, the pick, the recorder and the deriver are
 * real. The question row lives in the in-memory store, so the progress write is read back.
 */
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import type { RetrievedExample } from "@/lib/grounding/types";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

const shed = vi.hoisted(() => ({ corpus: false }));

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/threads/messages", () => ({
  insertMessage: vi.fn(),
  insertUserTurnUnlessRepeat: vi.fn(),
  loadMessages: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/threads/threads", () => ({
  createOpenThreadLazy: vi.fn(),
  getOpenThread: vi.fn(),
  setThreadTitleIfEmpty: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(),
  QWEN_SEED: 7,
  QWEN_REASONING_MODEL: "qwen-test",
  QWEN_FAST_MODEL: "qwen-test-fast",
}));
vi.mock("@/lib/engine/flash/run-flash-text-mode", () => ({ runFlashTextMode: vi.fn(), runFlashTextModeBatch: vi.fn() }));
vi.mock("@/lib/audience/characterize-content", () => ({ characterizeContent: vi.fn() }));
vi.mock("@/lib/tools/runners/predicted-pin", () => ({ pinPredictedSignature: vi.fn().mockResolvedValue(true) }));
// The assembler as the runner's single-source tests stub it: the corpus rides the bundle unless a test
// sheds it (an over-cap bundle drops the corpus first; then the runner announces no source).
vi.mock("@/lib/kc/assembler", () => ({
  assembleBundle: vi.fn((input: { corpus?: string }) =>
    shed.corpus ? "PROFILE\n\nASK" : `PROFILE\n\nGrounded examples:\n<<<USER_CONTENT>>>\n${input.corpus ?? ""}\n<<<END_USER_CONTENT>>>\n\nASK`,
  ),
}));
vi.mock("@/lib/grounding/distill-query", () => ({ distillSearchQuery: vi.fn(async (q: string) => q) }));
vi.mock("@/lib/grounding/retrieve", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/grounding/retrieve")>()),
  retrieveCachedExamples: vi.fn(),
}));
vi.mock("@/lib/kc/kc-stamp", () => ({
  kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })),
  withKcStamp: vi.fn((o: Record<string, unknown>) => ({ ...o, kcGenVersion: "gen.1.0.0" })),
  KC_PROVENANCE_FIELD: "kcGenVersion",
}));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { insertMessage, insertUserTurnUnlessRepeat } from "@/lib/threads/messages";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { getQwenClient } from "@/lib/engine/qwen/client";
import { retrieveCachedExamples } from "@/lib/grounding/retrieve";
import { POST } from "@/app/api/tools/hooks/route";

const SOURCE: RetrievedExample = {
  teardownId: "td-1",
  handle: "nia.makes",
  videoUrl: "https://www.tiktok.com/@nia.makes/video/7300000000000000001",
  coverUrl: "https://cdn.example/cover.jpg",
  platform: "tiktok",
  multiplier: 14,
  views: 2_100_000,
  baselineLabel: "vs followers",
  fitLabel: "adjacent",
  hookArchetype: "confession",
  format: "talking-head",
  visualSetting: "studio_set",
  editingStyle: "office-room-yap",
  hookTechniques: [],
  niche: "education",
  similarity: 0.66,
  spokenHook: "I spent $40 on meal prep and regretted it.",
  hookTemplate: "I spent [amount] on [thing] and regretted it.",
  template: null,
  idea: null,
  whyItWorks: null,
  sourcePool: "scraped",
  trustWeight: 1,
  fromPersonal: false,
};
const hook = (i: number) => ({
  hookLine: `Hook line number ${i} about cheap student meals`,
  mechanism: "Confession first, then the fix.",
  seedHook: `Seed ${i}`,
  channel: "spoken",
  needsTake: false,
  personaStops: 8 - i,
  stopQuote: "Wait, how much?",
  sourceIndex: 1,
});

async function readAll(res: Response): Promise<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out;
    out += decoder.decode(value, { stream: true });
  }
}
const framesOf = (raw: string, name: string) =>
  raw
    .split("\n\n")
    .filter((f) => f.startsWith(`event: ${name}\n`))
    .map((f) => JSON.parse(f.split("\n").find((l) => l.startsWith("data: "))!.slice(6)) as Record<string, unknown>);
const request = () =>
  new Request("http://localhost/api/tools/hooks", { method: "POST", body: JSON.stringify({ ask: "3 hooks for meal prep", platform: "tiktok", count: 3 }), headers: { "Content-Type": "application/json" } });

let db: FakeMessagesDb;
const QUESTION = {
  id: "q-1",
  thread_id: "thread-steps",
  role: "user",
  body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "markdown", props: { text: "3 hooks for meal prep" } }] },
  created_at: "2026-12-07T10:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("GROUNDING_HOOKS_ENABLED", "true");
  shed.corpus = false;
  db = fakeMessagesDb();
  db.tables.messages!.push(structuredClone(QUESTION));
  (createServiceClient as Mock).mockReturnValue(db.client);
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-123" } } }) },
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: "thread-steps", user_id: "user-123", active_audience_id: null });
  (insertUserTurnUnlessRepeat as Mock).mockResolvedValue(structuredClone(QUESTION));
  (insertMessage as Mock).mockResolvedValue({ id: "a-1" });
  (retrieveCachedExamples as Mock).mockResolvedValue({
    examples: [SOURCE],
    enough: true,
    stats: { matched: 1, good: 1, minRows: 1, minSimilarity: 0, rank: "structural", archetypes: 1 },
  });
  const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ hooks: [hook(1), hook(2), hook(3)] }) } }] });
  (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create } } });
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/tools/hooks — its steps, in the runner's real order", () => {
  it("found, picked, writing on its shape; the cards row carries the list; the question row keeps the run", async () => {
    const raw = await readAll(await POST(request()));

    expect(framesOf(raw, "run-step").map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "active", "Writing hooks on its shape"],
      ["write", "done", "Wrote hooks on its shape"],
    ]);
    // The compared video's cover on the find step (Task 4a, through the real seam); the views in the chip.
    const steps = framesOf(raw, "run-step");
    expect(steps[1]!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/cover.jpg" }] });
    expect((steps[3]!.evidence as { source: { metric?: string } }).source.metric).toBe("2.1M views");
    // The compared covers never ride an evidence frame: the old look's rail is unchanged.
    expect(framesOf(raw, "evidence").every((e) => (e.items as unknown[]).length === 1)).toBe(true);
    // The old look's frames still flow, unchanged.
    expect(framesOf(raw, "stage").length).toBeGreaterThanOrEqual(4);
    expect(framesOf(raw, "source")).toHaveLength(1);
    // Never a cross on a run that found its video.
    expect(framesOf(raw, "run-step").some((s) => s.status === "failed")).toBe(false);

    const answer = (insertMessage as Mock).mock.calls.find((c) => c[1] === "assistant")!;
    expect((answer[4] as { steps: Array<{ id: string }> }).steps.map((s) => s.id)).toEqual(["find", "source", "write"]);

    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as { blocks: unknown[]; run: { skill: string; steps: unknown[] } };
    expect(stored.blocks).toEqual(QUESTION.body.blocks);
    expect(stored.run.skill).toBe("hooks");
    expect(stored.run.steps).toHaveLength(3);
  });

  it("the old look's evidence frame is byte-identical with and without the recorder's find report", async () => {
    const raw = await readAll(await POST(request()));
    const evidence = framesOf(raw, "evidence");
    expect(evidence).toHaveLength(1);
    expect(evidence[0]!.items).toEqual([expect.objectContaining({ kind: "video", label: "nia.makes" })]);
  });

  it("the assembler sheds the video: no source is announced, and the find step closes neutrally, never with a cross", async () => {
    shed.corpus = true;
    const raw = await readAll(await POST(request()));
    expect(framesOf(raw, "run-step").map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "No proven video to build on"],
      ["write", "active", "Writing hooks"],
      ["write", "done", "Wrote hooks"],
    ]);
    // No picture beside a "no video" claim.
    expect(framesOf(raw, "run-step")[2]!.evidence).toBeUndefined();
    expect(framesOf(raw, "source")).toHaveLength(0);
  });

  it("the writing fails: its cross streams, and the question's run is stored as failed", async () => {
    (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create: vi.fn().mockRejectedValue(new Error("qwen down")) } } });
    const raw = await readAll(await POST(request()));
    expect(framesOf(raw, "run-step").at(-1)).toMatchObject({ id: "write", status: "failed" });
    const stored = db.tables.messages!.find((m) => m.id === "q-1")!.body as { run: { ended?: string } };
    expect(stored.run.ended).toBe("failed");
  });
});
```

(A Qwen failure reaches the route as a throw — `generateHooksStructured` rethrows `call failed — …`, hooks-runner.ts ~L509 — so the route's `catch` sends `error`, which the recorder turns into the cross.)

- [ ] **Step 2: Write the failing wiring guard** (a guard only: the behaviour is proven by the route tests of each family — Task 5 hooks, Task 6 chat, Task 8 explore, Task 11 react)

```ts
// src/lib/run-steps/__tests__/routes-wired.test.ts
/**
 * A guard, not a proof: every route that runs a skill sends through a recorder named for its run, its
 * answer's row takes the steps, and it waits for the last progress write before it closes. Read from
 * the sources so a new route or a refactor that drops the wrapper fails here. What each family DOES is
 * proven by its route test: hooks (holds its question), chat (holds its question, behind Stop),
 * explore (finds the question the client stored), react (live only).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "../../../..");
type Persist = "holds" | "finds" | "none";
const ROUTES: Array<[file: string, recorder: string, persist: Persist]> = [
  ["src/app/api/tools/hooks/route.ts", 'createRunRecorder({ skill: "hooks", send: sendFrame', "holds"],
  ["src/app/api/tools/ideas/route.ts", 'createRunRecorder({ skill: "ideas", send: sendFrame', "holds"],
  ["src/app/api/tools/script/route.ts", 'createRunRecorder({ skill: "script", send: sendFrame', "holds"],
  ["src/app/api/tools/chat/route.ts", "createRunRecorder({", "holds"],
  ["src/app/api/tools/remix/run/route.ts", 'createRunRecorder({ skill: "remix", send: sendFrame', "finds"],
  ["src/app/api/tools/explore/route.ts", 'createRunRecorder({ skill: "explore", send: sendFrame', "finds"],
  ["src/app/api/tools/refine/route.ts", 'createRunRecorder({ skill: skill === "hooks" ? "refine:hooks" : "refine:ideas", send: sendFrame', "none"],
  ["src/app/api/account-read/route.ts", 'createRunRecorder({ skill: "account", send: sendFrame', "holds"],
];

describe.each(ROUTES)("%s", (file, recorder, persist) => {
  const source = readFileSync(join(ROOT, file), "utf8");

  it("sends through a recorder named for its run", () => {
    expect(source).toContain(recorder);
  });

  it("its answer takes the steps, and it waits for the last write before closing", () => {
    expect(source).toMatch(/recorder\.(forAnswer|close)\(\)/);
    expect(source).toMatch(/await recorder\.flush\(\);\s*try \{\s*controller\.close\(\);/);
  });

  it("hands the find step's pictures to its recorder (hooks, ideas, script, chat)", () => {
    if (!/tools\/(hooks|ideas|script|chat)\//.test(file)) return;
    expect(source).toContain("onFind: (find) => recorder.found(find)");
  });

  it(`keeps its run: ${persist}`, () => {
    expect(source.includes("questionRunWriter(")).toBe(persist === "holds");
    expect(source.includes("recentQuestionRunWriter(")).toBe(persist === "finds");
  });
});
```

(The chat, remix, explore, refine and account-read rows go green in Tasks 6, 8 and 9; run only the hooks / ideas / script rows in this task with `-t`.)

- [ ] **Step 3: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/hooks/__tests__/route-steps.test.ts src/lib/run-steps/__tests__/routes-wired.test.ts -t "hooks|ideas|script|its steps"`
Expected: FAIL — no `run-step` frames (`[]` vs the expected list); the guard finds no `createRunRecorder(`.

- [ ] **Step 4: Wire the hooks route**

Imports (beside the other `@/lib` imports):

```ts
import { createRunRecorder } from "@/lib/run-steps/recorder";
import { questionRunWriter } from "@/lib/run-steps/question-run";
```

Capture the question row — the call that today reads `await insertUserTurnUnlessRepeat(` (~L218) becomes:

```ts
  // The question row also keeps the run's progress (spec 2026-12-07 §4): a reload mid-run reads it.
  const question = await insertUserTurnUnlessRepeat(
```

(its arguments unchanged). Inside `start(controller)`, rename `const send = (event: string, data: unknown) => {` (~L245) to `const sendFrame = (event: string, data: unknown) => {` (its body unchanged) and add right after its closing `};`:

```ts
      // Every frame goes out as before; stage, source and error frames also become the run's steps
      // (`run-step` frames), kept on the question row as they happen (spec 2026-12-07 §2.3).
      const recorder = createRunRecorder({ skill: "hooks", send: sendFrame, persist: questionRunWriter(question) });
      const send = recorder.send;
```

In the `runHooksPipeline({` call, after `onSource: (proof) => send("source", proof),`:

```ts
          // The find step's pictures (spec 2026-12-07 §2.2): the recorder only, never an evidence frame.
          onFind: (find) => recorder.found(find),
```

The cards' `insertMessage(` (the one whose blocks start with `runHeaderBlock({ skill: "hooks", …`, ~L348) gains a fifth argument after `kcStamp().kcGenVersion,`:

```ts
            recorder.forAnswer(),
```

The stream's `finally` (~L438) becomes:

```ts
      } finally {
        await recorder.flush();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
```

- [ ] **Step 5: Wire the ideas and script routes the same way**

`src/app/api/tools/ideas/route.ts`: the same two imports; `const question = await insertUserTurnUnlessRepeat(` (~L189); rename `send` → `sendFrame` (~L200) and add after it:

```ts
      // Every frame goes out as before; stage, source and error frames also become the run's steps
      // (`run-step` frames), kept on the question row as they happen (spec 2026-12-07 §2.3).
      const recorder = createRunRecorder({ skill: "ideas", send: sendFrame, persist: questionRunWriter(question) });
      const send = recorder.send;
```

and in its runner call, after `onSource: (proof) => send("source", proof),`, the same `onFind: (find) => recorder.found(find),` with its comment;

the cards' `insertMessage(` whose blocks start with `runHeaderBlock({ skill: "ideas", …` (~L300) gains `recorder.forAnswer(),` as its fifth argument; the `finally` (~L380) gains `await recorder.flush();` before its `try { controller.close();`.

`src/app/api/tools/script/route.ts`: the same two imports; `const question = await insertUserTurnUnlessRepeat(` (~L200); rename `send` → `sendFrame` (~L227) and add after it:

```ts
      // Every frame goes out as before; stage, source and error frames also become the run's steps
      // (`run-step` frames), kept on the question row as they happen (spec 2026-12-07 §2.3).
      const recorder = createRunRecorder({ skill: "script", send: sendFrame, persist: questionRunWriter(question) });
      const send = recorder.send;
```

and in `runScriptPipeline({`, after `onSource: (proof) => send("source", proof),`, the same `onFind: (find) => recorder.found(find),` with its comment;

the script card's `insertMessage(` (~L312, the first in the stream, not the follow-up's ~L384) gains `recorder.forAnswer(),` as its fifth argument; the `finally` (~L400) gains `await recorder.flush();` before its `try { controller.close();`.

- [ ] **Step 6: Run to verify they pass, and the route suites stay green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/hooks src/app/api/tools/ideas src/app/api/tools/script && NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/run-steps/__tests__/routes-wired.test.ts -t "hooks|ideas|script"`
Expected: PASS — the new tests, and every existing hooks / ideas / script suite: their mocked `insertMessage` calls are read by position (`mock.calls[i]` destructured), so the added fifth argument changes nothing they read.

- [ ] **Step 7: Typecheck**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

- [ ] **Step 8: Commit**

```bash
git add src/app/api/tools/hooks/route.ts src/app/api/tools/ideas/route.ts src/app/api/tools/script/route.ts src/app/api/tools/hooks/__tests__/route-steps.test.ts src/lib/run-steps/__tests__/routes-wired.test.ts
git commit -m "feat(steps): hooks, ideas and script stream their steps and keep them on their question

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The chat route sends its steps behind the turn's own gate

**Files:**
- Modify: `src/app/api/tools/chat/route.ts` (the messages import ~L49; the user turn ~L574-582; `fromLoop` ~L629-636; `endEarly`'s save loop ~L651-656; `let runWrite` ~L805 and `persistRun`'s write ~L941-950; the done rows ~L1010-1032; the (8b) `insertMessage` ~L1055; the stream's `finally` ~L1069-1077)
- Modify: `src/app/api/tools/chat/__tests__/turn-harness.ts` (additive: `reportRun`)
- Test: `src/app/api/tools/chat/__tests__/route-steps.test.ts` (create)

**Interfaces:**
- Consumes: `createRunRecorder` (with `live`, `close` and `found`, Task 3); `questionRunWriter`, `writeAnswerSteps`, `insertMessageOnce(…, extras)` (Task 4); `SkillRunContext.onFind` (Task 4a).
- Produces: the chat's loop frames (stage, evidence, source, dispatch, credit-wall, revised) go through `recorder.send`, which IS the turn's `fromLoop` gate; `run-step` frames never go out after Stop or the deadline; `body.run` on the turn's question row (not on a resume); `body.steps` on the turn's text row, else its blocks row, else its last run row; on an early end, on its last saved row (the status row) with the working steps crossed. `recorder` is in scope for Task 7's `onSkillEnd`.

Before editing: `git log -1 --format=%h -- src/app/api/tools/chat/route.ts` and re-read the turn-durability parts (`TurnControl`, `TurnRecord`, `fromLoop`, `endEarly`, `persistRun`).

- [ ] **Step 1: Let the harness's hooks run report its boundaries** — in `src/app/api/tools/chat/__tests__/turn-harness.ts`:

In the `vi.hoisted` `shared` object, add:

```ts
  /** What the next hooks runs report through their context, before and after their hold (`reportRun`). */
  runReport: { before: null as ((ctx: RunContext) => void) | null, after: null as ((ctx: RunContext) => void) | null },
```

and above `const shared = vi.hoisted(…)`:

```ts
/** The slice of a skill run's context the harness's runs report through. */
type RunContext = {
  onStage?: (name: string, status: "active" | "done") => void;
  onSource?: (proof: unknown) => void;
};
```

The fake hooks `run` becomes:

```ts
    run: async (_args: unknown, ctx: RunContext) => {
      shared.onRun?.();
      shared.runReport.before?.(ctx);
      const held = shared.runHold;
      if (held) {
        shared.runHold = null;
        held.reached();
        await held.gate;
      }
      shared.runReport.after?.(ctx);
      return { blocks: [shared.HOOK_CARD], warnings: [] };
    },
```

In `beforeEach`, beside `shared.runHold = null;`, add `shared.runReport.before = null; shared.runReport.after = null;`. And export:

```ts
/**
 * What the next hooks runs report through their context: `before` as the run starts, `after` once its
 * hold (if any) is released. Use the order the real runner reports (Task 5 of the steps plan measures
 * it): grounding active, grounding done, source, Generating active, Generating done.
 */
export function reportRun(before: (ctx: RunContext) => void, after?: (ctx: RunContext) => void): void {
  shared.runReport.before = before;
  shared.runReport.after = after ?? null;
}
```

- [ ] **Step 2: Write the failing tests**

```ts
// src/app/api/tools/chat/__tests__/route-steps.test.ts
/**
 * The chat route reports its turn as steps (spec 2026-12-07 §2.3): a dispatched run's boundaries become
 * `run-step` frames through the turn's own gate, the question row keeps the run, the turn's last row keeps
 * the list; after Stop no step goes out and the stopped row keeps the list with the working step
 * crossed. The real route and loop, with only the I/O faked (turn-harness.ts).
 */
import { describe, expect, it } from "vitest";
import { callRound, db, holdRun, kept, post, readAll, reportRun, script, settle, textRound } from "./turn-harness";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { setStopFlag } from "@/lib/threads/stop-flags";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const PROOF = {
  handle: "nia.makes",
  videoUrl: "https://www.tiktok.com/@nia.makes/video/1",
  coverUrl: "https://cdn.example/c.jpg",
  hookTemplate: null,
  archetype: null,
  multiplier: 14,
  views: 2_100_000,
  baselineLabel: "vs followers",
  fitLabel: null,
  teardownId: "td-1",
  spokenHook: null,
};
const assistantRows = () => db().tables.messages!.filter((r) => r.role === "assistant");
const question = () => db().tables.messages!.find((r) => r.role === "user")!;
const stepsOf = (sse: string) =>
  sse
    .split("\n\n")
    .filter((f) => f.startsWith("event: run-step\n"))
    .map((f) => JSON.parse(f.split("\n").find((l) => l.startsWith("data: "))!.slice(6)) as { id: string; status: string; words: string });
const rowSteps = (id: string) => ((assistantRows().find((r) => r.id === id)!.body as { steps?: Array<{ id: string; status: string }> }).steps ?? []);
/** The real runner's order (measured in the hooks route's route-steps test). */
const reportAll = () =>
  reportRun((ctx) => {
    ctx.onStage?.("Finding proven outliers", "active");
    ctx.onStage?.("Finding proven outliers", "done");
    ctx.onSource?.(PROOF);
    ctx.onStage?.("Generating", "active");
    ctx.onStage?.("Generating", "done");
  });

describe("chat turn steps", () => {
  it("a hooks turn: its steps stream in order, ride the turn's text row, and the question row keeps the run", async () => {
    reportAll();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const sse = await readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    expect(stepsOf(sse).map((s) => [s.id, s.status])).toEqual([
      ["find", "active"],
      ["find", "done"],
      ["source", "done"],
      ["write", "active"],
      ["write", "done"],
    ]);
    expect(rowSteps(deriveRowId(TURN, "text")).map((s) => s.id)).toEqual(["find", "source", "write"]);
    expect(rowSteps(deriveRowId(TURN, "run:0"))).toEqual([]);
    const run = (question().body as { run: { skill: string; steps: unknown[]; ended?: string } }).run;
    expect(run.skill).toBe("hooks");
    expect(run.steps).toHaveLength(3);
    expect(run.ended).toBeUndefined();
  });

  it("a turn whose last round writes nothing still keeps its steps, on exactly one of its rows (the text row if any, else its last run row)", async () => {
    reportAll();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("")]);
    await readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    const holders = assistantRows().filter((r) => ((r.body as { steps?: unknown[] }).steps ?? []).length > 0);
    expect(holders).toHaveLength(1);
    const hasText = assistantRows().some((r) => r.id === deriveRowId(TURN, "text"));
    expect(holders[0]!.id).toBe(deriveRowId(TURN, hasText ? "text" : "run:0"));
    expect(rowSteps(holders[0]!.id as string).map((s) => s.id)).toEqual(["find", "source", "write"]);
  });

  it("Stop mid-run: no step goes out after Stop; the stopped row keeps the steps reached, the working one crossed", async () => {
    reportRun(
      (ctx) => ctx.onStage?.("Finding proven outliers", "active"),
      (ctx) => {
        ctx.onStage?.("Finding proven outliers", "done");
        ctx.onSource?.(PROOF);
        ctx.onStage?.("Generating", "active");
      },
    );
    const run = holdRun();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const stop = new AbortController();
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }, { signal: stop.signal })).catch(() => "");
    await run.reached;
    await setStopFlag("u1", TURN);
    stop.abort();
    const sse = await reading;
    await Promise.all(kept);
    run.release();
    await settle();
    expect(sse).not.toContain("Picked the video to build on");
    expect(sse).not.toContain("Writing hooks");
    expect(rowSteps(deriveRowId(TURN, "status"))).toEqual([expect.objectContaining({ id: "find", status: "failed" })]);
    const stored = (question().body as { run: { steps: Array<{ id: string }>; ended?: string } }).run;
    expect(stored.ended).toBe("failed");
    expect(stored.steps.map((s) => s.id)).toEqual(["find"]);
  });

  it("a plain answer: no run-step frame; nothing but the run's name is kept", async () => {
    script([textRound("Post at 7.")]);
    const sse = await readAll(await post({ ask: "when should I post?", turnId: TURN }));
    expect(stepsOf(sse)).toEqual([]);
    expect(rowSteps(deriveRowId(TURN, "text"))).toEqual([]);
    expect((question().body as { run: { skill: string; steps: unknown[] } }).run).toMatchObject({ skill: "chat", steps: [] });
  });
});
```

- [ ] **Step 3: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/chat/__tests__/route-steps.test.ts`
Expected: FAIL — no `run-step` frames; no `run` on the question row; no `steps` on any row.

- [ ] **Step 4: Wire the route**

Imports: beside the other `@/lib` imports,

```ts
import { createRunRecorder } from "@/lib/run-steps/recorder";
import { questionRunWriter, writeAnswerSteps } from "@/lib/run-steps/question-run";
```

and `type MessageRow` in the existing messages import:

```ts
import { insertMessage, insertMessageOnce, insertUserTurnUnlessRepeat, loadMessages, type MessageRow } from "@/lib/threads/messages";
```

The user turn (~L574-582) becomes:

```ts
  // The question row also keeps the turn's progress (spec 2026-12-07 §4): a reload mid-run reads it.
  // A resume stores no question, so its steps are live only.
  let question: MessageRow | null = null;
  if (openThread && !resumeOf) {
    const userBlock = personaGrounding
      ? { type: "persona-chat-turn", props: { archetype: personaGrounding.archetype, role: "user", text: rawAsk } }
      : { type: "markdown", props: { text: rawAsk } };
    // Not stored again when it is already the thread's last message (a Retry of a failed run).
    question = await insertUserTurnUnlessRepeat(openThread.id, userBlock, kcStamp().kcGenVersion);
    // First typed question titles the thread (write-once; best-effort).
    await setThreadTitleIfEmpty(user.id, openThread.id, rawAsk);
  }
```

Replace the `fromLoop` definition (~L629-636) — today

```ts
      const fromLoop = (event: string, data: unknown) => {
        if (control.reason() === null) send(event, data);
      };
```

with (its doc comment above it kept, and extended by the paragraph below):

```ts
      //
      // Through the turn's recorder (spec 2026-12-07 §2.3): stage, source and dispatch frames, and the
      // chat's own step frames and web sources, also become the turn's steps, kept on the question row. The same gate
      // holds for them: after Stop or the deadline no step is sent, derived or kept.
      const recorder = createRunRecorder({
        skill: "chat",
        send,
        live: () => control.reason() === null,
        persist: questionRunWriter(question),
      });
      const fromLoop = recorder.send;
```

In the skill context the loop dispatches with (the object holding `onSource: (proof) => fromLoop("source", proof),`, ~L861), after that line:

```ts
                  // The find step's pictures (spec 2026-12-07 §2.3): the recorder only, behind the same gate.
                  onFind: (find) => recorder.found(find),
```

`endEarly`'s save loop (~L651-656) becomes:

```ts
        if (openThread) {
          try {
            const rows = record.rowsFor(exit, turnId);
            // The turn's steps ride its last saved row (the status row), the ones still working crossed.
            const steps = recorder.close();
            for (const [i, row] of rows.entries()) {
              await insertMessageOnce(row.id, openThread.id, "assistant", row.blocks, kcStamp().kcGenVersion, i === rows.length - 1 ? steps : undefined);
            }
            saved = true;
```

(the `catch (saveErr)` that follows is unchanged).

Next to `let runWrite: Promise<void> = Promise.resolve();` (~L805) add:

```ts
            // The last run row this turn wrote: a turn that writes no text row keeps its steps there.
            let lastRunRow: MessageRow | null = null;
```

and in `persistRun`, the line `await insertMessageOnce(deriveRowId(turnId, \`run:${n}\`), openThread.id, "assistant", stamped, kcStamp().kcGenVersion);` becomes:

```ts
                    const { row } = await insertMessageOnce(deriveRowId(turnId, `run:${n}`), openThread.id, "assistant", stamped, kcStamp().kcGenVersion);
                    if (row) lastRunRow = row;
```

The done rows (~L1010-1032, the `if (openThread) { … }` that writes the ui blocks and the text) become:

```ts
            if (openThread) {
              const text = agentResult.text.trim();
              // The turn's steps ride its last row: the text when there is one, else the blocks row, else
              // the last run row (written before the turn's last steps, so they are attached to it now).
              const answer = recorder.forAnswer();
              // UI affordance blocks (an input-request field from request_link) — persisted so the field
              // survives the post-turn reload; without this it would render live then vanish (D-14 revalidates).
              if (agentResult.uiBlocks.length > 0) {
                await insertMessageOnce(
                  deriveRowId(turnId, "blocks"),
                  openThread.id,
                  "assistant",
                  agentResult.uiBlocks,
                  kcStamp().kcGenVersion,
                  text.length === 0 ? answer : undefined,
                );
              }
              if (text.length > 0) {
                // origin:"chat-agent" makes the thread reload as ONE ordered stream in the chat view when
                // the turn produced any blocks (skill cards OR a field), not just skill cards.
                const producedBlocks = agentResult.skillRuns.length > 0 || agentResult.uiBlocks.length > 0;
                const props = producedBlocks ? { text, origin: "chat-agent" } : { text };
                await insertMessageOnce(
                  deriveRowId(turnId, "text"),
                  openThread.id,
                  "assistant",
                  [{ type: "markdown", props }],
                  kcStamp().kcGenVersion,
                  answer,
                );
              } else if (agentResult.uiBlocks.length === 0 && answer) {
                await writeAnswerSteps(lastRunRow, answer.steps);
              }
            }
```

The (8b) path's `insertMessage(openThread.id, "assistant", [assistantBlock], kcStamp().kcGenVersion)` (~L1055) gains `recorder.forAnswer()` as its fifth argument.

The stream's `finally` (~L1069-1077) becomes:

```ts
        } finally {
          control.dispose();
          request.signal.removeEventListener("abort", noteDisconnect);
          await recorder.flush();
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        }
```

- [ ] **Step 5: Run to verify they pass, and every chat suite stays green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/chat && NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/run-steps/__tests__/routes-wired.test.ts -t chat`
Expected: PASS — the new tests; `route-turn-durability`, `route-resume`, `route-keep-alive`, `route.test` and the rest unchanged (their rows are read by id and block, never by exact body; a `stopped` / `cut-off` row now may also carry `steps`).

- [ ] **Step 6: Typecheck**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/tools/chat/route.ts src/app/api/tools/chat/__tests__/turn-harness.ts src/app/api/tools/chat/__tests__/route-steps.test.ts
git commit -m "feat(steps): a chat turn streams its steps behind Stop and keeps them on its rows

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The chat's own work as steps — its tool steps, its web sources, a dispatched read

**Files:**
- Modify: `src/lib/tools/chat-agent-loop.ts` (`ChatAgentStreamInput` after `onStep` ~L359; a `skillEnded` helper beside `createStepTracker(…)` ~L1239; the skill run's success ~L1939 and its `catch` ~L1996)
- Modify: `src/app/api/tools/chat/route.ts` (the loop input's `onBlock` ~L870 and a new `onSkillEnd` beside `onStep` ~L882)
- Test: `src/lib/tools/__tests__/chat-agent-loop-steps.test.ts` (create); `src/lib/run-steps/__tests__/routes-wired.test.ts` (append)

**Interfaces:**
- Consumes: the chat step progress already on this branch: the loop's `onStep` `step` frames (`StepFrame`, `src/lib/tools/chat-steps.ts`, sent by the route through `fromLoop`) and its `web-sources` block (`onBlock`, after a lookup that kept a source); the recorder's `step` / `block` interception and `skillEnd` (Task 3); the deriver's `chat-step`, `web-sources`, `skill-end` events (Task 2).
- Produces: `ChatAgentStreamInput.onSkillEnd?: (skill: string, ok: boolean) => void`, fired when a dispatched skill's run returns (ok) or throws (not ok), never for a run cancelled by Stop; the chat route's `onBlock` goes through `fromLoop` (the same gate it applied by hand) so the recorder sees `web-sources`.

No new frame from the loop for its tools: the existing `step` frames already mark each search, lookup, page and card at its real boundary (step progress spec §4.2). The recorder turns them into `run-step` checkpoints.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/tools/__tests__/chat-agent-loop-steps.test.ts
/**
 * A chat turn's own work as checkpoints (spec 2026-12-07 §2.3): the loop's existing step frames and web
 * sources, through the real recorder, become "Searched the web: …", "Read these pages"; a dispatched
 * read reports its end (`onSkillEnd`). The streamed model, the web runner and the skills' engines are the
 * loop's I/O edges and are scripted; the loop and the recorder are real.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { runChatAgentStream, type ChatAgentStreamInput, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import type { SkillTool } from "@/lib/tools/skill-dispatch";
import type { WebRunner } from "@/lib/tools/web-tool";
import { createRunRecorder } from "@/lib/run-steps/recorder";

afterEach(() => vi.unstubAllEnvs());

/** A generator: a turn that binds one can make things, so it is not `unbound`. */
const hooks: SkillTool = {
  name: "generate_hooks",
  skillKey: "hooks",
  schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [], warnings: [] })),
};
const read = (run: SkillTool["run"]): SkillTool => ({
  name: "read_concept",
  skillKey: "read",
  schema: { type: "function", function: { name: "read_concept", parameters: { type: "object", properties: { draft: { type: "string" } } } } },
  run,
});
const textChunk = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const toolCall = (index: number, id: string, name: string, args: string): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, id, function: { name, arguments: args } }] } }],
});
function scripted(rounds: StreamChunk[][]) {
  let i = 0;
  const fn = vi.fn(async (_params: Record<string, unknown>) => {
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const c of chunks) yield c;
    })();
  });
  return fn as typeof fn & StreamingChatComplete;
}
const input = (over: Partial<ChatAgentStreamInput> = {}): ChatAgentStreamInput => ({
  ask: "when should I post this week?",
  context: { platform: "tiktok", profileRow: null, audience: null },
  systemPrompt: "sys",
  onToken: vi.fn(),
  onBlock: vi.fn(),
  ...over,
});

describe("a chat turn's own work, through the real recorder", () => {
  it("a web lookup: 'Searched the web' with its question, then 'Read these pages' with the domains its sources name", async () => {
    const stream = scripted([[toolCall(0, "w1", "web_search", '{"question":"best time to post on TikTok"}')], [textChunk("Mornings.")]]);
    const web: WebRunner = async () => ({ ok: true as const, answer: "Mornings.", sources: [{ url: "https://www.later.com/blog/x", title: "Later" }] });
    const frames: string[] = [];
    const recorder = createRunRecorder({ skill: "chat", send: (event) => frames.push(event) });
    await runChatAgentStream(
      input({ onStep: (f) => recorder.send("step", f), onBlock: (b) => recorder.send("block", { block: b }) }),
      { streamComplete: stream, model: "test-model", seed: 1, skills: [hooks], web },
    );
    expect(recorder.steps().map((s) => [s.words, s.status])).toEqual([
      ["Searched the web", "done"],
      ["Read these pages", "done"],
    ]);
    expect(recorder.steps()[0]!.evidence).toEqual({ query: "best time to post on TikTok" });
    expect(recorder.steps()[1]!.evidence).toEqual({ pages: ["later.com"] });
    // The live line's own frames still go out, beside the checkpoints.
    expect(frames).toContain("step");
    expect(frames).toContain("run-step");
  });

  it("a dispatched read reports its run's end: ok, then not ok", async () => {
    const ended: Array<[string, boolean]> = [];
    const okStream = scripted([[toolCall(0, "r1", "read_concept", '{"draft":"I spent $40 on meal prep."}')], [textChunk("It lands.")]]);
    await runChatAgentStream(input({ onSkillEnd: (skill, ok) => ended.push([skill, ok]) }), {
      streamComplete: okStream,
      model: "test-model",
      seed: 1,
      skills: [hooks, read(vi.fn(async () => ({ blocks: [], warnings: [] })))],
      web: null,
    });
    const failStream = scripted([[toolCall(0, "r1", "read_concept", '{"draft":"x"}')], [textChunk("That did not run.")]]);
    await runChatAgentStream(input({ onSkillEnd: (skill, ok) => ended.push([skill, ok]) }), {
      streamComplete: failStream,
      model: "test-model",
      seed: 1,
      skills: [hooks, read(vi.fn(async () => { throw new Error("engine down"); }))],
      web: null,
    });
    expect(ended).toEqual([
      ["read", true],
      ["read", false],
    ]);
  });

  it("the dispatched read as one checkpoint, through the recorder", async () => {
    const stream = scripted([[toolCall(0, "r1", "read_concept", '{"draft":"I spent $40 on meal prep."}')], [textChunk("It lands.")]]);
    const recorder = createRunRecorder({ skill: "chat", send: () => {} });
    await runChatAgentStream(
      input({ onDispatch: (skill) => recorder.send("dispatch", { skill }), onSkillEnd: (skill, ok) => recorder.skillEnd(skill, ok) }),
      { streamComplete: stream, model: "test-model", seed: 1, skills: [hooks, read(vi.fn(async () => ({ blocks: [], warnings: [] })))], web: null },
    );
    expect(recorder.steps()).toEqual([{ id: "run", words: "Read it past your audience", status: "done" }]);
  });

  it("a listener that throws never stops the turn", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const stream = scripted([[toolCall(0, "r1", "read_concept", '{"draft":"x"}')], [textChunk("It lands.")]]);
    const res = await runChatAgentStream(
      input({
        onSkillEnd: () => {
          throw new Error("listener down");
        },
      }),
      { streamComplete: stream, model: "test-model", seed: 1, skills: [hooks, read(vi.fn(async () => ({ blocks: [], warnings: [] })))], web: null },
    );
    expect(res.text).toBe("It lands.");
    warn.mockRestore();
  });
});
```

Append to `src/lib/run-steps/__tests__/routes-wired.test.ts`:

```ts
describe("the chat route feeds its own work to the recorder", () => {
  const source = readFileSync(join(ROOT, "src/app/api/tools/chat/route.ts"), "utf8");
  it("its blocks go through the turn's gate (so a web-sources block becomes 'Read these pages'), and a dispatched skill's end is told", () => {
    expect(source).toContain('fromLoop("block", { block })');
    expect(source).toContain("onSkillEnd: (skill, ok) => recorder.skillEnd(skill, ok)");
    expect(source).toContain("const fromLoop = recorder.send;");
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/chat-agent-loop-steps.test.ts src/lib/run-steps/__tests__/routes-wired.test.ts -t "own work"`
Expected: FAIL — `onSkillEnd` is never called; the route sends blocks around the recorder.

- [ ] **Step 3: `onSkillEnd` in the loop**

In `ChatAgentStreamInput`, after the `onStep?: …;` member (~L359):

```ts
  /**
   * A dispatched skill's run ended: returned (`ok`) or threw (not `ok`). Not fired for a run Stop
   * cancelled. The route turns it into the end of a skill's one dispatch-level checkpoint (spec
   * 2026-12-07 §0.9: the chat's read_concept until its own phases stream). A listener that throws is
   * logged and ignored.
   */
  onSkillEnd?: (skill: string, ok: boolean) => void;
```

Right after `const steps = createStepTracker((frame) => input.onStep?.(frame));` (~L1239):

```ts
  // A dispatched skill's end, told to the route (`onSkillEnd`). A listener's failure never costs the turn.
  const skillEnded = (skill: string, ok: boolean) => {
    try {
      input.onSkillEnd?.(skill, ok);
    } catch (err) {
      console.warn(`[chat-agent] onSkillEnd failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
    }
  };
```

Right after `skillRuns.push({ name: skill.name, skillKey: skill.skillKey, blocks, warnings });` (~L1939):

```ts
        skillEnded(skill.skillKey, true);
```

and in that `try`'s `catch (err) {`, right after `if (writing) throw err;` (~L1996):

```ts
        skillEnded(skill.skillKey, false);
```

- [ ] **Step 4: The chat route feeds the recorder** — in the `runChatAgentStream({ … })` input:

`onBlock` (~L870) becomes (the same gate it applied by hand, now the recorder's):

```ts
                onBlock: (block) => {
                  if (control.reason() !== null) return;
                  record.block(block);
                  // Through the recorder: a `web-sources` block becomes the lookup's "Read these pages".
                  fromLoop("block", { block });
                },
```

and beside `onStep: (frame) => fromLoop("step", frame),` (~L882) add:

```ts
                // A dispatched skill's end: the read's one checkpoint closes (spec 2026-12-07 §0.9).
                onSkillEnd: (skill, ok) => recorder.skillEnd(skill, ok),
```

Update `onStep`'s comment from "live only, so never recorded" to: "live, and through the recorder (`fromLoop`) also the turn's checkpoints (spec 2026-12-07 §2.3)".

- [ ] **Step 5: Run to verify they pass, and the loop's and chat's suites stay green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools src/app/api/tools/chat src/lib/run-steps`
Expected: PASS (the new tests; every `chat-agent-loop*.test.ts` and chat route suite unchanged).

- [ ] **Step 6: Typecheck**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

- [ ] **Step 7: Commit**

```bash
git add src/lib/tools/chat-agent-loop.ts src/app/api/tools/chat/route.ts src/lib/tools/__tests__/chat-agent-loop-steps.test.ts src/lib/run-steps/__tests__/routes-wired.test.ts
git commit -m "feat(steps): a chat turn's searches, pages and dispatched read become its checkpoints

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Remix, explore and refine send their steps; the client-stored question names its run

**Files:**
- Modify: `src/app/api/threads/user-turn/route.ts` (the body type ~L43; the insert ~L59)
- Modify: `src/app/api/tools/remix/run/route.ts` (imports; `const send = …` ~L201; the answer's `insertMessage(` with `result.blocks` ~L353; the stream's `finally` ~L384)
- Modify: `src/app/api/tools/explore/route.ts` (imports; `const send = …` ~L366; the answer's `insertMessage(` with `runHeaderBlock({ skill: "explore", …` ~L469; `finally` ~L490)
- Modify: `src/app/api/tools/refine/route.ts` (imports; `const send = …` ~L200; the card's `insertMessage(` with `[topBlock]` ~L343; `finally` ~L413)
- Modify: `src/components/app/home/composer.tsx` (`storeUserTurn` ~L352-363; the `USER_TURN_TOOLS` comment and `captureUserTurn` ~L2895-2918)
- Test: `src/app/api/threads/user-turn/__tests__/route.test.ts` (create); `src/app/api/tools/explore/__tests__/route-steps.test.ts` (create); `src/components/app/home/__tests__/composer-remix-from.flag-on.test.tsx` (~L127)

**Interfaces:**
- Consumes: `createRunRecorder` (Task 3); `recentQuestionRunWriter`, `insertMessage(…, extras)` (Task 4).
- Produces: `POST /api/threads/user-turn` body `{ text, skill?: "remix" | "explore" | "test" }` — with a `skill`, the stored question carries `body.run = { skill, startedAt, steps: [] }`; `run-step` frames on `/api/tools/remix/run`, `/api/tools/explore`, `/api/tools/refine`; remix and explore keep their run on the question the client stored (owner §0.4); refine is live only (it holds no question: a refine is a tap on a card).

- [ ] **Step 1: Write the failing tests**

Create `src/app/api/threads/user-turn/__tests__/route.test.ts`:

```ts
/**
 * /api/threads/user-turn stores a client-sent question; with `skill` (remix, explore, a video test) it
 * names the run the question starts, at once (spec 2026-12-07 §4), so a reload mid-run waits on the
 * right run. The database is the in-memory stand-in; the message helpers run for real.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/http/csrf-guard", () => ({ csrfGuard: vi.fn(() => null) }));
vi.mock("@/lib/threads/threads", () => ({
  createOpenThreadLazy: vi.fn().mockResolvedValue({ id: "t1" }),
  setThreadTitleIfEmpty: vi.fn().mockResolvedValue(false),
}));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { POST } from "../route";

let db: FakeMessagesDb;
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/threads/user-turn", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));

beforeEach(() => {
  vi.clearAllMocks();
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
  (createClient as Mock).mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } } }) } });
});

describe("POST /api/threads/user-turn", () => {
  it("a question with a skill names its run at once", async () => {
    const res = await post({ text: "https://www.tiktok.com/@x/video/1", skill: "remix" });
    expect(res.status).toBe(200);
    const body = db.tables.messages![0]!.body as { blocks: unknown[]; run: { skill: string; startedAt: string; steps: unknown[] } };
    expect(body.blocks).toEqual([{ type: "markdown", props: { text: "https://www.tiktok.com/@x/video/1" } }]);
    expect(body.run.skill).toBe("remix");
    expect(body.run.steps).toEqual([]);
    expect(Number.isFinite(Date.parse(body.run.startedAt))).toBe(true);
  });

  it("without a skill, or with one this door does not start, the body is exactly as before", async () => {
    await post({ text: "plain" });
    await post({ text: "hooks please", skill: "hooks" });
    expect(db.tables.messages!.map((m) => m.body)).toEqual([
      [{ type: "markdown", props: { text: "plain" } }],
      [{ type: "markdown", props: { text: "hooks please" } }],
    ]);
  });
});
```

Create `src/app/api/tools/explore/__tests__/route-steps.test.ts` — the "finds the question the client stored" family, through the real route and the real explore runner (the same I/O edges `route.search-term.test.ts` stands in for, with the database as the in-memory store so the question row is read back):

```ts
/**
 * POST /api/tools/explore reports its run as steps (spec 2026-12-07 §2.3) and keeps them on the question
 * the CLIENT stored (`/api/threads/user-turn` with `skill: "explore"`, owner §0.4), so a reload
 * mid-run waits on the run's steps. The route, the runner, the ranking and the recorder are real; the
 * model client, the Apify provider and the database (the in-memory store) are the I/O edges.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { VideoData } from "@/lib/scraping/types";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

const mockModelCreate = vi.fn();
vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: () => ({ chat: { completions: { create: mockModelCreate } } }),
}));
const mockScrapeVideos = vi.fn();
vi.mock("@/lib/scraping", () => ({
  createScrapingProvider: () => ({ scrapeVideos: (...args: unknown[]) => mockScrapeVideos(...args) }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn() }));
vi.mock("@/lib/audience/audience-repo", () => ({
  GENERAL_AUDIENCE: { id: "general", is_general: true, personas: [] },
  getAudience: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));
vi.mock("@/lib/http/csrf-guard", () => ({ csrfGuard: vi.fn(() => null) }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { insertMessage, loadMessages } from "@/lib/threads/messages";
import { __resetDiscoverCacheForTest } from "@/lib/discover/discover-cache";

const THREAD = "thread-1";
let db: FakeMessagesDb;

function video(id: string): VideoData {
  return {
    platformVideoId: id,
    videoUrl: `https://www.tiktok.com/@maker/video/${id}`,
    caption: "this app saves founders ten hours every week",
    views: 80_000,
    likes: 4_000,
    comments: 100,
    shares: 200,
    saves: 300,
    hashtags: ["saas"],
    durationSeconds: 21,
    postedAt: new Date(),
    author: { handle: "maker", fans: 4_000, heart: 50_000, videoCount: 40 },
  };
}
async function explore(body: unknown): Promise<string> {
  const { POST } = await import("@/app/api/tools/explore/route");
  const res = await POST(new Request("http://localhost/api/tools/explore", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));
  expect(res.status).toBe(200);
  return res.text();
}
/** The `run-step` frames, each change once (a re-send that only adds evidence is folded). */
function transitions(raw: string): Array<[string, string, string]> {
  const out: Array<[string, string, string]> = [];
  for (const frame of raw.split("\n\n")) {
    if (!frame.startsWith("event: run-step\n")) continue;
    const s = JSON.parse(frame.split("\ndata: ")[1]!) as { id: string; status: string; words: string };
    const last = out[out.length - 1];
    if (!last || last[0] !== s.id || last[1] !== s.status || last[2] !== s.words) out.push([s.id, s.status, s.words]);
  }
  return out;
}
const ask = (text: string) => [{ type: "markdown", props: { text } }];

beforeEach(() => {
  vi.clearAllMocks();
  __resetDiscoverCacheForTest();
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
  mockScrapeVideos.mockResolvedValue([video("v1"), video("v2")]);
  const noRow = () => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) });
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    from: vi.fn(noRow),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: THREAD, user_id: "user-1", active_audience_id: null });
});

describe("POST /api/tools/explore — its steps, kept on the question the client stored", () => {
  it("finding, then checking; the client's question keeps the run on its own start, and the answer carries the list", async () => {
    const startedAt = new Date(Date.now() - 1_000).toISOString();
    await insertMessage(THREAD, "user", ask("app promo"), undefined, { run: { skill: "explore", startedAt, steps: [] } });

    const raw = await explore({ niche: "app promo" });

    expect(transitions(raw)).toEqual([
      ["find", "active", "Finding videos"],
      ["find", "done", "Found videos"],
      ["check", "active", "Checking them against your audience"],
      ["check", "done", "Checked them against your audience"],
    ]);
    const [question, answer] = await loadMessages(THREAD);
    expect(question!.run).toMatchObject({ skill: "explore", startedAt });
    expect(question!.run!.steps.map((s) => [s.id, s.status])).toEqual([
      ["find", "done"],
      ["check", "done"],
    ]);
    expect(question!.run!.ended).toBeUndefined();
    expect(answer!.steps!.map((s) => s.words)).toEqual(["Found videos", "Checked them against your audience"]);
  });

  it("a latest question that is not this run's (another run, or none named) is never written", async () => {
    const remixRun = { skill: "remix", startedAt: new Date().toISOString(), steps: [] };
    await insertMessage(THREAD, "user", ask("remix this"), undefined, { run: remixRun });
    await explore({ niche: "app promo" });
    const [question, answer] = await loadMessages(THREAD);
    expect(question!.run).toEqual(remixRun);
    expect(answer!.steps).toHaveLength(2);
  });

  it("a search that finds nothing: its steps go out, the question's run is stored as failed, no answer", async () => {
    mockScrapeVideos.mockResolvedValue([{ ...video("weak"), views: 208, author: { handle: "small", fans: 325, heart: 1, videoCount: 1 } }]);
    await insertMessage(THREAD, "user", ask("app promo"), undefined, { run: { skill: "explore", startedAt: new Date().toISOString(), steps: [] } });
    const raw = await explore({ niche: "app promo" });
    expect(raw).toContain("event: error");
    const rows = await loadMessages(THREAD);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.run!.ended).toBe("failed");
  });
});
```

In `src/components/app/home/__tests__/composer-remix-from.flag-on.test.tsx` (~L127) the expectation becomes:

```ts
    expect(calls.filter((c) => c.url.includes("/api/threads/user-turn")).map((c) => c.body)).toEqual([{ text: LINK, skill: "remix" }]);
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/threads/user-turn src/app/api/tools/explore/__tests__/route-steps.test.ts src/components/app/home/__tests__/composer-remix-from.flag-on.test.tsx`
Expected: FAIL — the user-turn route stores no `run`; explore sends no `run-step` frames and writes no `run`; the remix send posts `{ text }` only.

- [ ] **Step 3: Let `/api/threads/user-turn` name the run**

Below `MAX_TURN_LENGTH`:

```ts
/**
 * The runs a client-stored question starts (spec 2026-12-07 §4): their routes never hold the
 * question row, so the composer names the run here, and a reload mid-run waits on it, not on "Thinking".
 */
const RUN_SKILLS: ReadonlySet<string> = new Set(["remix", "explore", "test"]);
```

The body type becomes `let body: { text?: unknown; skill?: unknown } = {};`, and the insert becomes:

```ts
  const skill = typeof body.skill === "string" && RUN_SKILLS.has(body.skill) ? body.skill : null;
  await insertMessage(
    openThread.id,
    "user",
    [{ type: "markdown", props: { text } }],
    undefined,
    skill ? { run: { skill, startedAt: new Date().toISOString(), steps: [] } } : undefined,
  );
```

- [ ] **Step 4: Wire remix, explore and refine**

Each: add `import { createRunRecorder } from "@/lib/run-steps/recorder";` (remix and explore also `import { recentQuestionRunWriter } from "@/lib/run-steps/question-run";`); rename the stream's `const send = (event: string, data: unknown) => {` to `const sendFrame = …`; add the lines below after its closing `};`; add `recorder.forAnswer()` as the fifth argument of the answer's `insertMessage(`; add `await recorder.flush();` as the first line of the stream's `finally`, before its `try { controller.close();`.

`src/app/api/tools/remix/run/route.ts` (the answer is the `insertMessage(` with `result.blocks`):

```ts
      // Every frame goes out as before; its stages and its post also become the run's steps, kept on the
      // question the composer stored (spec 2026-12-07 §2.3, owner §0.4).
      const recorder = createRunRecorder({ skill: "remix", send: sendFrame, persist: recentQuestionRunWriter(openThread.id, "remix") });
      const send = recorder.send;
```

`src/app/api/tools/explore/route.ts` (the answer is the `insertMessage(` with `runHeaderBlock({ skill: "explore", …`):

```ts
      // Every frame goes out as before; its stages and its posts also become the run's steps, kept on the
      // question the composer stored (spec 2026-12-07 §2.3, owner §0.4).
      const recorder = createRunRecorder({ skill: "explore", send: sendFrame, persist: recentQuestionRunWriter(openThread.id, "explore") });
      const send = recorder.send;
```

`src/app/api/tools/refine/route.ts` (the card is the `insertMessage(` with `[topBlock]`; the closing note's `insertMessage(` takes nothing). `skill` there is `"hooks" | "idea"`:

```ts
      // Every frame goes out as before; its one stage also becomes its step, live only: a refine is a tap
      // on a card and holds no question row. It rewrites one card, so it says so (decision 20).
      const recorder = createRunRecorder({ skill: skill === "hooks" ? "refine:hooks" : "refine:ideas", send: sendFrame });
      const send = recorder.send;
```

- [ ] **Step 5: The composer names the run when it stores the question**

In `src/components/app/home/composer.tsx`, `storeUserTurn` (~L352) becomes:

```ts
// Store a question as the open chat's message, for the skills whose route does not (USER_TURN_TOOLS),
// naming the run it starts when the thread can wait on it after a reload (new look; spec 2026-12-07
// §4). Fire-and-forget: the live turn draws it from `lastUserTurn` meanwhile.
function storeUserTurn(text: string, skill?: "remix" | "explore" | "test"): void {
  void fetch("/api/threads/user-turn", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(skill ? { text, skill } : { text }),
  }).catch(() => {
    /* best-effort — a missed persist only loses the restored question bubble */
  });
}
// The run a client-stored question starts, named on its row (spec 2026-12-07 §4).
const RUN_OF_TOOL: Partial<Record<ToolId, "remix" | "explore" | "test">> = { remix: "remix", explore: "explore", test: "test" };
```

and in `captureUserTurn` (~L2917):

```ts
      if (t && USER_TURN_TOOLS.includes(tool)) storeUserTurn(t, NEW_LOOK_ENABLED ? RUN_OF_TOOL[tool] : undefined);
```

(Flag off posts `{ text }` exactly as before.)

- [ ] **Step 6: Run to verify they pass, and every route suite stays green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/threads src/app/api/tools/remix src/app/api/tools/explore src/app/api/tools/refine src/lib/run-steps src/components/app/home/__tests__/composer-remix-from.flag-on.test.tsx`
Expected: PASS — the new tests; the `remix`, `explore` and `refine` rows of `routes-wired.test.ts` (Task 5); every existing route suite unchanged (their mocked `insertMessage` calls are read by position, so the added fifth argument changes nothing they read; their mocked service clients answer the question lookup with no row, so nothing is written).

- [ ] **Step 7: Typecheck**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

- [ ] **Step 8: Commit**

```bash
git add src/app/api/threads/user-turn/route.ts src/app/api/threads/user-turn/__tests__/route.test.ts src/app/api/tools/remix/run/route.ts src/app/api/tools/explore/route.ts src/app/api/tools/explore/__tests__/route-steps.test.ts src/app/api/tools/refine/route.ts src/components/app/home/composer.tsx src/components/app/home/__tests__/composer-remix-from.flag-on.test.tsx
git commit -m "feat(steps): remix, explore and refine send their steps; a client-stored question names its run

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: The account read stores its question at the start (new look), and sends its steps

**Files:**
- Modify: `src/app/api/account-read/route.ts` (imports ~L27-39; after the handle is resolved ~L126; the stream ~L131-289)
- Modify: `src/lib/threads/__tests__/fake-messages-db.ts` (the in-memory store learns `delete`; additive)
- Modify: `src/components/app/home/composer.tsx` (the `USER_TURN_TOOLS` comment ~L2903-2904 only)
- Test: `src/app/api/account-read/__tests__/route-question.test.ts` (create)

**Interfaces:**
- Consumes: `createRunRecorder` (Task 3); `questionRunWriter`, `insertMessage(…, extras)` (Task 4); `deleteMessage` (`messages.ts`, unchanged); `NEW_LOOK_ENABLED` (`@/lib/flags/new-look`).
- Produces: new look — the read's question row stored before the scrape with `body.run = { skill: "account", … }`, its two phases as steps on it, the read under it with `body.steps`; every exit that delivers no read sends its frame first, then takes the question back out (no row left). Flag off — exactly today's store-with-read path. `run-step` frames in both (additive; the old look ignores them).

- [ ] **Step 1: The in-memory store learns `delete`**

In `src/lib/threads/__tests__/fake-messages-db.ts`: `type Op = "select" | "insert" | "update" | "delete";`; in the header comment's list of calls add `delete`; in `run`, before `let hit = …`:

```ts
      if (op === "delete") {
        const gone = rows.filter((r) => filters.every((f) => f(r)));
        tables[table] = rows.filter((r) => !gone.includes(r));
        return { data: gone, error: null };
      }
```

and in `builder`, after `update`:

```ts
      delete: () => {
        op = "delete";
        return builder;
      },
```

(`failOn(table, "delete")` then works like the other operations. `userRows` reads `tables.messages` afresh, so it sees the delete.)

- [ ] **Step 2: Write the failing test**

```ts
// src/app/api/account-read/__tests__/route-question.test.ts
/**
 * The account read's question (spec 2026-12-07 §4): new look, stored at the start, so a creator who
 * leaves mid-read comes back to its wait and its steps; taken back out, after its frame, on every exit
 * that delivers no read, so no question is ever left with no answer. Flag off, stored with the read as
 * before. The real route, the real read (`generateAccountRead`), the real recorder and message helpers;
 * the scrape (Apify), billing, the audience and reconciliation repos and the database (the in-memory
 * store) are the I/O edges.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { ProfileData, VideoData } from "@/lib/scraping/types";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

const flags = vi.hoisted(() => ({ newLook: true }));
vi.mock("@/lib/flags/new-look", () => ({
  get NEW_LOOK_ENABLED() {
    return flags.newLook;
  },
}));
const scrape = vi.hoisted(() => ({ profile: vi.fn(), videos: vi.fn() }));
vi.mock("@/lib/scraping/apify-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scraping/apify-provider")>()),
  ApifyScrapingProvider: class {
    scrapeProfile = scrape.profile;
    scrapeVideos = scrape.videos;
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/billing/credit-gate", () => ({ creditGate: vi.fn(), billUsage: vi.fn() }));
vi.mock("@/lib/audience/audience-repo", () => ({ listAudiences: vi.fn() }));
vi.mock("@/lib/flywheel/reconciliation-repo", () => ({ listReconciliations: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn(), setThreadTitleIfEmpty: vi.fn() }));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "test" })) }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { creditGate } from "@/lib/billing/credit-gate";
import { listAudiences } from "@/lib/audience/audience-repo";
import { listReconciliations } from "@/lib/flywheel/reconciliation-repo";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { loadMessages } from "@/lib/threads/messages";
import { POST } from "../route";

let db: FakeMessagesDb;
const THREAD = "t1";

const PROFILE: ProfileData = {
  handle: "nia.makes",
  displayName: "Nia",
  bio: "",
  avatarUrl: "https://cdn.example/me.jpg",
  verified: false,
  followerCount: 48_000,
  followingCount: 10,
  heartCount: 0,
  videoCount: 40,
};
const post = (i: number): VideoData => ({
  platformVideoId: `v${i}`,
  videoUrl: `https://www.tiktok.com/@nia.makes/video/${i}`,
  caption: `meal prep day ${i}: what I cook for the week`,
  views: 10_000 + i * 1_000,
  likes: 500,
  comments: 20,
  shares: 10,
  saves: 30,
  hashtags: ["mealprep"],
  durationSeconds: 24,
  postedAt: new Date(Date.UTC(2026, 10, i + 1)),
  coverUrl: `https://cdn.example/p${i}.jpg`,
});
const POSTS = Array.from({ length: 12 }, (_, i) => post(i));

const persistReq = () =>
  new Request("http://localhost/api/account-read", { method: "POST", body: JSON.stringify({ persist: true }), headers: { "Content-Type": "application/json" } });
const read = async () => (await POST(persistReq())).text();
const events = (raw: string) => raw.split("\n\n").filter(Boolean).map((f) => f.split("\n")[0]!.slice(7));

beforeEach(() => {
  vi.clearAllMocks();
  flags.newLook = true;
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
  (createClient as Mock).mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1", is_anonymous: false } }, error: null }) } });
  (creditGate as Mock).mockResolvedValue({ refusal: null, verdict: { tier: "pro" } });
  (listAudiences as Mock).mockResolvedValue([{ id: "aud_1", type: "personal", calibration: { handle: "nia.makes" } }]);
  (listReconciliations as Mock).mockResolvedValue([]);
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: THREAD });
  scrape.profile.mockResolvedValue(PROFILE);
  scrape.videos.mockResolvedValue(POSTS);
});

describe("new look: the read's question is stored at the start", () => {
  it("before the scrape; its two phases are kept on it as steps; the read lands under it with the list", async () => {
    let rowsAtScrape = -1;
    scrape.profile.mockImplementation(async () => {
      rowsAtScrape = db.userRows(THREAD).length;
      return PROFILE;
    });
    const raw = await read();
    expect(rowsAtScrape).toBe(1);
    expect(events(raw)).toContain("run-step");
    expect(events(raw).at(-1)).toBe("done");
    const [question, answer] = await loadMessages(THREAD);
    expect(question!.role).toBe("user");
    expect(question!.run).toMatchObject({ skill: "account" });
    expect(question!.run!.steps.map((s) => [s.id, s.status, s.words])).toEqual([
      ["profile", "done", "Found your profile"],
      ["posts", "done", "Read your recent posts"],
    ]);
    expect(question!.run!.ended).toBeUndefined();
    expect(answer!.role).toBe("assistant");
    expect(answer!.steps!.map((s) => s.id)).toEqual(["profile", "posts"]);
  });

  it.each([
    ["a thin history", () => scrape.videos.mockResolvedValue(POSTS.slice(0, 3)), "fallback", { ...PROFILE, followerCount: 0 }],
    ["a scrape failure", () => scrape.videos.mockRejectedValue(new Error("boom")), "error", PROFILE],
  ] as const)("%s: its frame goes out, then the question is taken back out — no row is left", async (_name, arrange, frame, profile) => {
    scrape.profile.mockResolvedValue(profile);
    arrange();
    const raw = await read();
    expect(events(raw)).toContain(frame);
    expect(db.tables.messages).toEqual([]);
  });

  it("no personal audience: nothing is stored at all", async () => {
    (listAudiences as Mock).mockResolvedValue([]);
    await read();
    expect(db.tables.messages).toEqual([]);
  });

  it("the read fails to store: the question is taken back out too", async () => {
    // The question is in before the scrape; the next insert (the read's) fails.
    scrape.profile.mockImplementation(async () => {
      db.failOn("messages", "insert");
      return PROFILE;
    });
    await read();
    expect(db.tables.messages).toEqual([]);
  });
});

describe("flag off: exactly as before", () => {
  it("nothing is stored before the read; the question and the read are stored together, with no run and no steps", async () => {
    flags.newLook = false;
    let rowsAtScrape = -1;
    scrape.profile.mockImplementation(async () => {
      rowsAtScrape = db.userRows(THREAD).length;
      return PROFILE;
    });
    await read();
    expect(rowsAtScrape).toBe(0);
    const rows = await loadMessages(THREAD);
    expect(rows.map((r) => r.role)).toEqual(["user", "assistant"]);
    expect(rows[0]!.run).toBeUndefined();
    expect(rows[1]!.steps).toBeUndefined();
  });

  it("a thin history stores nothing, as before", async () => {
    flags.newLook = false;
    scrape.profile.mockResolvedValue({ ...PROFILE, followerCount: 0 });
    scrape.videos.mockResolvedValue(POSTS.slice(0, 3));
    await read();
    expect(db.tables.messages).toEqual([]);
  });
});
```

(If the success test's read does not store because the real block registry refuses a fixture field, fix the fixture to a real scrape's shape — never stand in for the registry. If `importOriginal` of `apify-provider` pulls a client that needs env, mock only `ApifyScrapingProvider` and re-export `apifyFailureKind` / `ApifyRunError` from the original, as above.)

- [ ] **Step 3: Run to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/account-read`
Expected: FAIL — new look: the question is stored only with the read (`rowsAtScrape` is 0), no `run-step` frames, no `run`. The existing `route.test.ts` stays green (its env has no `NEXT_PUBLIC_NEW_LOOK`: flag off).

- [ ] **Step 4: The route**

Imports: add

```ts
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { createRunRecorder } from "@/lib/run-steps/recorder";
import { questionRunWriter } from "@/lib/run-steps/question-run";
```

and `type MessageRow` to the existing `@/lib/threads/messages` import (`import { deleteMessage, insertMessage, type MessageRow } from "@/lib/threads/messages";`).

After the `try { const audiences = … } catch { … }` block that resolves `ownHandle` (~L126):

```ts
  // New look: the read's question, stored now rather than with the read (spec 2026-12-07 §4), so a
  // creator who leaves mid-read and comes back sees its wait and its steps. Never a question with no read
  // under it: every exit below that delivers no read takes it back out (`takeBack`). Only when a read can
  // start (a handle on file). Flag off: stored with the read, below, exactly as before.
  let question: MessageRow | null = null;
  if (NEW_LOOK_ENABLED && targetThreadId && ownHandle) {
    try {
      question = await insertMessage(targetThreadId, "user", [{ type: "markdown", props: { text: ACCOUNT_READ_ASK } }], kcStamp().kcGenVersion);
    } catch {
      question = null; // a read still streams; it is not stored (`question` is null below)
    }
  }
```

Inside `start(controller)`: rename `const send = (event: string, data: unknown) => {` to `const sendFrame = …` and add after its closing `};`:

```ts
      // Every frame goes out as before; its two phases (and their pictures) also become steps, kept on
      // the read's question while it runs (new look; spec 2026-12-07 §2.3).
      const recorder = createRunRecorder({ skill: "account", send: sendFrame, persist: questionRunWriter(question) });
      const send = recorder.send;
      /**
       * An exit that delivers no read: its question goes back out, after the exit's own frame (the
       * creator's screen says why first) and the last progress write. A no-op once answered or flag off.
       */
      const takeBack = async () => {
        const row = question;
        question = null;
        if (!row) return;
        await recorder.flush();
        await deleteMessage(row.id).catch(() => {
          /* best-effort — the streamed outcome still reaches the creator */
        });
      };
```

Add `await takeBack();` right before each `return;` of the exits that deliver no read, after that exit's `send(…)`: the two `send("error", …)` in the `"error" in result` branch (~L189-202) and the `send("fallback", …)` in the thin-history branch (~L207-211). (The `!ownHandle` branch stored nothing.)

Replace the persist block (~L236-259, from `const readBlocks = …` through the end of its `if`) with:

```ts
        const readBlocks = [runHeaderBlock({ skill: "account" }), block];
        const storable = targetThreadId !== null && readBlocks.every((b) => validateBlock(b).ok);
        if (NEW_LOOK_ENABLED) {
          // New look: the question was stored at the start; the read goes under it with its steps, or
          // the question goes back out (a read that would not store, or failed to).
          const asked = question;
          if (storable && asked) {
            try {
              await insertMessage(targetThreadId!, "assistant", readBlocks, kcStamp().kcGenVersion, recorder.forAnswer());
              question = null; // answered: nothing to take back
              await setThreadTitleIfEmpty(user.id, targetThreadId!, ACCOUNT_READ_ASK);
            } catch {
              /* non-fatal — the streamed block still reaches the client */
            }
          }
          await takeBack();
        } else if (storable) {
          // Flag off, exactly as before: the question and the read stored together, only on a delivered
          // read; a read that fails to store takes its question back out.
          try {
            const asked = await insertMessage(
              targetThreadId!,
              "user",
              [{ type: "markdown", props: { text: ACCOUNT_READ_ASK } }],
              kcStamp().kcGenVersion,
            );
            try {
              await insertMessage(targetThreadId!, "assistant", readBlocks, kcStamp().kcGenVersion);
            } catch (err) {
              await deleteMessage(asked.id).catch(() => {
                /* best-effort — the streamed read still reaches the creator */
              });
              throw err;
            }
            await setThreadTitleIfEmpty(user.id, targetThreadId!, ACCOUNT_READ_ASK);
          } catch {
            /* non-fatal — the streamed block still reaches the client */
          }
        }
```

(The flag-off branch is the old block verbatim, its `targetThreadId` check folded into `storable`; keep the old comment above it.)

In the outer `catch {` (~L274), after its `send("error", …)` add `await takeBack();`. The `finally` becomes:

```ts
      } finally {
        await recorder.flush();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
```

In `src/components/app/home/composer.tsx`, the two comment lines above `USER_TURN_TOOLS` that begin "Not `account`: its route stores its message together with the read" become:

```ts
    // Not `account`: its route stores its message (new look: at the start of the read, taken back out on
    // every exit that delivers no read; flag off: together with the read), so no message is left with no answer.
```

- [ ] **Step 5: Run to verify it passes, with every suite that uses the store**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/account-read src/lib/threads src/app/api/tools/chat src/lib/run-steps`
Expected: PASS (the new file, the existing `route.test.ts`, every suite on `fakeMessagesDb`, the `account-read` row of `routes-wired.test.ts`).

- [ ] **Step 6: Typecheck**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/account-read/route.ts src/app/api/account-read/__tests__/route-question.test.ts src/lib/threads/__tests__/fake-messages-db.ts src/components/app/home/composer.tsx
git commit -m "feat(steps): the account read keeps its question from the start (new look), never one left unanswered

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: A video test's question names its run's id

**Files:**
- Modify: `src/lib/run-steps/question-run.ts` (append `stampRecentVideoRun`)
- Modify: `src/app/api/analyze/route.ts` (import; right after the full pipeline's `send("started", { id: analysisId });` ~L1139)
- Test: `src/lib/run-steps/__tests__/question-run.test.ts` (append); `src/lib/run-steps/__tests__/routes-wired.test.ts` (append)

**Interfaces:**
- Consumes: `findRecentQuestion`, `withRun` (Task 4); the `test` run the composer names on the question it stores (Task 8).
- Produces: `VIDEO_STAMP_WINDOW_MS = 60_000`; `stampRecentVideoRun(threadId: string, analysisId: string, opts?: { withinMs?: number; retryMs?: number; now?: () => number }): Promise<boolean>` — true when it stamped.

Owner (§0, MUST-FIX C): stamp only when the chat's latest question is a `test` run that began within 60 s; the client's store races the `started` frame, so one retry after ~2 s. Never another row: a newer question, an older run, or a run already stamped is left alone.

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/run-steps/__tests__/question-run.test.ts` (add `stampRecentVideoRun`, `VIDEO_STAMP_WINDOW_MS` to its `../question-run` import):

```ts
describe("stampRecentVideoRun", () => {
  const testRun = (agoMs: number) => ({ skill: "test", startedAt: new Date(Date.now() - agoMs).toISOString(), steps: [] });

  it("the latest question, a video test begun inside the window: its run gets the id", async () => {
    await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run: testRun(5_000) });
    expect(await stampRecentVideoRun(THREAD, "an-1", { retryMs: 0 })).toBe(true);
    expect((await loadMessages(THREAD))[0]!.run).toMatchObject({ skill: "test", analysisId: "an-1" });
  });

  it("the question lands after the first look: one retry finds it", async () => {
    const stamping = stampRecentVideoRun(THREAD, "an-2", { retryMs: 30 });
    await new Promise((r) => setTimeout(r, 5));
    await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run: testRun(0) });
    expect(await stamping).toBe(true);
    expect((await loadMessages(THREAD))[0]!.run!.analysisId).toBe("an-2");
  });

  it("never stamps: a run older than the window, a latest question that is not a video test, a run already stamped, no question", async () => {
    expect(await stampRecentVideoRun(THREAD, "an-0", { retryMs: 0 })).toBe(false);
    await insertMessage(THREAD, "user", [ask("old take")], undefined, { run: testRun(VIDEO_STAMP_WINDOW_MS + 5_000) });
    expect(await stampRecentVideoRun(THREAD, "an-3", { retryMs: 0 })).toBe(false);
    await insertMessage(THREAD, "user", [ask("hooks")], "gen.1.0.0", { run: RUN });
    expect(await stampRecentVideoRun(THREAD, "an-4", { retryMs: 0 })).toBe(false);
    await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run: { ...testRun(1_000), analysisId: "an-5" } });
    expect(await stampRecentVideoRun(THREAD, "an-6", { retryMs: 0 })).toBe(false);
    const runs = (await loadMessages(THREAD)).map((m) => m.run?.analysisId ?? null);
    expect(runs).toEqual([null, null, "an-5"]);
  });
});
```

Append to `src/lib/run-steps/__tests__/routes-wired.test.ts`:

```ts
describe("the analyze route names its run on the video's question", () => {
  const source = readFileSync(join(ROOT, "src/app/api/analyze/route.ts"), "utf8");
  it("right after the full pipeline's started frame, in the card's chat, never awaited", () => {
    const at = source.lastIndexOf('send("started", { id: analysisId });');
    expect(at).toBeGreaterThan(-1);
    expect(source.slice(at, at + 400)).toContain("if (cardThread) void stampRecentVideoRun(cardThread.id, analysisId);");
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/run-steps/__tests__/question-run.test.ts src/lib/run-steps/__tests__/routes-wired.test.ts -t "stampRecentVideoRun|analyze"`
Expected: FAIL — `stampRecentVideoRun` is not exported; the analyze route does not call it.

- [ ] **Step 3: `stampRecentVideoRun`**

Append to `src/lib/run-steps/question-run.ts`:

```ts
/** A video test's question is stamped only while its run is this fresh (owner 2026-12-07, MUST-FIX C). */
export const VIDEO_STAMP_WINDOW_MS = 60_000;
/** The composer stores the question as the run starts; one more look after this long. */
const VIDEO_STAMP_RETRY_MS = 2_000;

/**
 * A video test's run, named on its question once it has an id (spec 2026-12-07 §4): a creator who
 * leaves and comes back sees the run's own card (`VideoRunning`), not "Thinking". The question is the
 * chat's LATEST user row, stored by the composer as the run was sent (`/api/threads/user-turn`,
 * `skill: "test"`), and only while its run began inside `VIDEO_STAMP_WINDOW_MS`. The client's store
 * races the `started` frame, so a miss is looked at once more after `retryMs`. Any other row — a newer
 * question, an older run, one already stamped — is left alone. Never throws; true when it stamped.
 */
export async function stampRecentVideoRun(
  threadId: string,
  analysisId: string,
  opts: { withinMs?: number; retryMs?: number; now?: () => number } = {},
): Promise<boolean> {
  const withinMs = opts.withinMs ?? VIDEO_STAMP_WINDOW_MS;
  const retryMs = opts.retryMs ?? VIDEO_STAMP_RETRY_MS;
  const now = opts.now ?? Date.now;
  try {
    let found = await findRecentQuestion(threadId, "test", withinMs, now());
    if (!found && retryMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, retryMs));
      found = await findRecentQuestion(threadId, "test", withinMs, now());
    }
    if (!found || found.run.analysisId) return false;
    const next = withRun(found.body, { ...found.run, analysisId });
    if (!next) return false;
    await writeBody(found.id, next, "video run stamp");
    return true;
  } catch (err) {
    console.warn(`[run-steps] video run stamp failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}
```

- [ ] **Step 4: The analyze route calls it**

Confirm the anchor is in `POST`'s scope with `cardThread` defined above it:

Run: `grep -n 'let cardThread\|send("started", { id: analysisId });' src/app/api/analyze/route.ts`
Expected: `let cardThread` (~L675) prints before the second `send("started"` (~L1139); the first (~L306) is the remix decode path, which never sets `cardThread` — leave it alone.

Add `import { stampRecentVideoRun } from "@/lib/run-steps/question-run";` and, right after the second `send("started", { id: analysisId });`:

```ts
          // The video's question names its run (spec 2026-12-07 §4): a creator who leaves and comes
          // back sees this run's card, not "Thinking". Best-effort and never awaited: its one retry waits
          // ~2 s for the composer's store, which must not hold the run.
          if (cardThread) void stampRecentVideoRun(cardThread.id, analysisId);
```

- [ ] **Step 5: Run to verify they pass, and the analyze suites stay green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/run-steps src/app/api/analyze`
Expected: PASS. (The analyze suites mock the service client; `stampRecentVideoRun` reads no row there and returns false after its retry, off the run's path. If a suite asserts on the service client's exact calls, add `vi.mock("@/lib/run-steps/question-run", …)` there — the stamp is not what that suite tests.)

- [ ] **Step 6: Typecheck, then commit**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

```bash
git add src/lib/run-steps/question-run.ts src/lib/run-steps/__tests__/question-run.test.ts src/lib/run-steps/__tests__/routes-wired.test.ts src/app/api/analyze/route.ts
git commit -m "feat(steps): a video test's question names its run (60 s window, one retry)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: The text simulation streams its phases

**Files:**
- Modify: `src/app/api/tools/react/route.ts` (imports; `POST` from `// ── (3) Load creator profile` ~L209 to the end ~L518)
- Modify: `src/components/thread-next/text-sim.tsx` (`TextSimApi` ~L42-59; `runOne` ~L194-216; the provider ~L222-313)
- Modify: `src/components/thread-next/sheet-body.tsx` (`SheetGauge` ~L38-47; the running label ~L83-90)
- Modify: `src/components/thread-next/pack-sheet.tsx` (the `gauge` object ~L88-94)
- Test: `src/app/api/tools/react/__tests__/route-stream.test.ts` (create); `src/components/thread-next/__tests__/text-sim.test.tsx` (modify the stub ~L25-54; append a describe); `src/components/thread-next/__tests__/sheet-body.test.tsx` (append)

**Interfaces:**
- Consumes: `REACT_PHASES` (Task 2); `createRunRecorder` (Task 3); `applyStepFrame`, `activeStepWords`, `RunStep` (Task 1).
- Produces: `POST /api/tools/react` with `Accept: text/event-stream` → SSE `run-step` frames, then `done` whose data equals the JSON body (or `error` `{ error, status }`); `TextSimApi.stepsOf(text: string): readonly RunStep[] | null` (non-null only for the text running now); `SheetGauge.steps?: readonly RunStep[] | null`.

- [ ] **Step 1: Write the failing route test**

```ts
// src/app/api/tools/react/__tests__/route-stream.test.ts
/**
 * /api/tools/react streams its run when asked (spec 2026-12-07 §5): with `Accept: text/event-stream`
 * its three phases arrive as steps, and its last frame carries the same body the JSON answer does, so a
 * text simulation seals the same way either way. Without the header nothing changes. Flash and the
 * content characterizer are the I/O edges (mocked); the aggregate, the route and the recorder are real.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn() }));
vi.mock("@/lib/engine/flash/run-flash-text-mode", () => ({ runFlashTextMode: vi.fn() }));
vi.mock("@/lib/tools/runners/predicted-pin", () => ({ pinPredictedSignature: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/audience/characterize-content", () => ({ characterizeContent: vi.fn() }));
vi.mock("@/lib/threads/messages", () => ({ insertMessage: vi.fn().mockResolvedValue(undefined) }));

import { createClient } from "@/lib/supabase/server";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { runFlashTextMode } from "@/lib/engine/flash/run-flash-text-mode";
import { characterizeContent } from "@/lib/audience/characterize-content";
import { POST } from "@/app/api/tools/react/route";

const personas = (stops: number) =>
  Array.from({ length: 10 }, (_, i) => ({ archetype: `arch_${i}`, verdict: i < stops ? "stop" : "scroll", quote: `Quote ${i}` }));
const request = (accept?: string, body: unknown = { text: "what if I open with a question?", framing: "hook" }) =>
  new Request("http://localhost/api/tools/react", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", ...(accept ? { Accept: accept } : {}) },
  });
function framesOf(raw: string): Array<{ event: string; data: Record<string, unknown> }> {
  return raw
    .split("\n\n")
    .filter(Boolean)
    .map((f) => {
      const lines = f.split("\n");
      return {
        event: lines.find((l) => l.startsWith("event: "))!.slice(7),
        data: JSON.parse(lines.find((l) => l.startsWith("data: "))!.slice(6)) as Record<string, unknown>,
      };
    });
}

beforeEach(() => {
  vi.clearAllMocks();
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { niche_primary: "fitness" }, error: null }),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: "thread-1", active_audience_id: null });
  (runFlashTextMode as Mock).mockResolvedValue({ result: { personas: personas(6) }, warnings: [] });
  (characterizeContent as Mock).mockResolvedValue(null);
});

describe("POST /api/tools/react — the stream", () => {
  it("asked for a stream: its three phases as steps, then a done frame whose body is the JSON answer's", async () => {
    const json = await (await POST(request())).json();
    const res = await POST(request("text/event-stream"));
    expect(res.headers.get("Content-Type")).toContain("text/event-stream");
    const frames = framesOf(await res.text());
    expect(frames.filter((f) => f.event === "run-step").map((f) => [f.data.id, f.data.status, f.data.words])).toEqual([
      ["build", "active", "Building your audience"],
      ["build", "done", "Built your audience"],
      ["watch", "active", "Your viewers are watching"],
      ["watch", "done", "Your viewers watched it"],
      ["count", "active", "Counting who stops"],
      ["count", "done", "Counted who stops"],
    ]);
    const last = frames[frames.length - 1]!;
    expect(last.event).toBe("done");
    expect(last.data).toEqual(json);
    expect(last.data.fraction).toBe("6/10 stop");
  });

  it("the reaction failing mid-stream: the working step's cross, and an error frame, never a done", async () => {
    (runFlashTextMode as Mock).mockRejectedValue(new Error("flash down"));
    const frames = framesOf(await (await POST(request("text/event-stream"))).text());
    expect(frames.find((f) => f.event === "error")!.data).toEqual({ error: "reaction_failed", status: 502 });
    expect(frames.filter((f) => f.event === "run-step").at(-1)!.data).toMatchObject({ id: "watch", status: "failed" });
    expect(frames.some((f) => f.event === "done")).toBe(false);
  });

  it("not asked: the JSON answer exactly as before", async () => {
    const res = await POST(request("application/json"));
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(await res.json()).toMatchObject({ fraction: "6/10 stop", population: null, slice: null });
  });

  it("a refusal before the run is still a plain JSON status, asked for a stream or not", async () => {
    const res = await POST(request("text/event-stream", { text: "" }));
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Write the failing client tests**

In `src/components/thread-next/__tests__/text-sim.test.tsx`, record each request's headers: add `headers: Headers;` to the `Call` interface (~L25-32) and `headers: new Headers(init?.headers),` to the object pushed in the `beforeEach` stub (~L41-49). Then append:

```tsx
// ─── A run that streams (spec 2026-12-07 §5) ──────────────────────────────

describe("a run that streams its phases", () => {
  function StepRows({ text }: { text: string }) {
    const sim = useTextSim()!;
    const steps = sim.stepsOf(text);
    return (
      <div>
        <p data-testid="state">{sim.stateOf(text).kind}</p>
        <p data-testid="failed">{String(sim.failed(text))}</p>
        <p data-testid="steps">{steps ? steps.map((s) => `${s.status}:${s.words}`).join("|") : "none"}</p>
        <button type="button" onClick={() => sim.fire(text, "hook")}>
          fire
        </button>
      </div>
    );
  }
  function StreamHarness({ text }: { text: string }) {
    const [seals, setSeals] = useState<WireSimSealMap>({});
    return (
      <TextSimProvider seals={seals} onSealed={(key, seal) => setSeals((m) => ({ ...m, [key]: seal }))}>
        <StepRows text={text} />
      </TextSimProvider>
    );
  }
  function sse() {
    const encoder = new TextEncoder();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    return {
      response: new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
      push: (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)),
      end: () => controller.close(),
    };
  }
  const steps = () => screen.getByTestId("steps").textContent;
  const state = () => screen.getByTestId("state").textContent;

  it("asks for the stream; the running text shows its steps as they land; the done frame seals it", async () => {
    render(<StreamHarness text={A} />);
    tap("fire");
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.headers.get("Accept")).toBe("text/event-stream");
    const s = sse();
    await answer(0, s.response);
    expect(steps()).toBe("");
    await act(async () => {
      s.push("run-step", { id: "build", words: "Building your audience", status: "active" });
    });
    await waitFor(() => expect(steps()).toBe("active:Building your audience"));
    await act(async () => {
      s.push("run-step", { id: "build", words: "Built your audience", status: "done" });
      s.push("run-step", { id: "watch", words: "Your viewers are watching", status: "active" });
    });
    await waitFor(() => expect(steps()).toBe("done:Built your audience|active:Your viewers are watching"));
    expect(state()).toBe("running");
    await act(async () => {
      s.push("done", ok(45));
      s.end();
    });
    await waitFor(() => expect(state()).toBe("done"));
    expect(steps()).toBe("none");
  });

  it("an error frame: the text failed, nothing sealed, no steps left", async () => {
    render(<StreamHarness text={A} />);
    tap("fire");
    await waitFor(() => expect(calls).toHaveLength(1));
    const s = sse();
    await answer(0, s.response);
    await act(async () => {
      s.push("run-step", { id: "watch", words: "Your viewers are watching", status: "failed" });
      s.push("error", { error: "reaction_failed", status: 502 });
      s.end();
    });
    await waitFor(() => expect(screen.getByTestId("failed").textContent).toBe("true"));
    expect(state()).toBe("empty");
    expect(steps()).toBe("none");
  });

  it("a JSON answer still seals as before", async () => {
    render(<StreamHarness text={A} />);
    tap("fire");
    await waitFor(() => expect(calls).toHaveLength(1));
    await answer(0, json(200, ok(45)));
    await waitFor(() => expect(state()).toBe("done"));
  });
});
```

Append to `src/components/thread-next/__tests__/sheet-body.test.tsx`:

```tsx
describe("the gauge while its run works (spec 2026-12-07 §5)", () => {
  it("says the working step, not \"Simulating\"", () => {
    render(
      <HookSheetBody
        hook={HOOK}
        gauge={gauge({
          state: { kind: "running" },
          steps: [
            { id: "build", words: "Built your audience", status: "done" },
            { id: "watch", words: "Your viewers are watching", status: "active" },
          ],
        })}
        actions={actions}
      />,
    );
    expect(screen.getByText("Your viewers are watching")).toBeInTheDocument();
    expect(screen.queryByText("Simulating")).toBeNull();
  });

  it("before its first step, and while it waits its turn: \"Simulating\", as before", () => {
    render(<HookSheetBody hook={HOOK} gauge={gauge({ state: { kind: "waiting" }, steps: null })} actions={actions} />);
    expect(screen.getByText("Simulating")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/react src/components/thread-next/__tests__/text-sim.test.tsx src/components/thread-next/__tests__/sheet-body.test.tsx`
Expected: FAIL — the route answers JSON to a stream request; `stepsOf` is not a function; the sheet still says "Simulating".

- [ ] **Step 4: Stream the react route**

Imports in `src/app/api/tools/react/route.ts`:

```ts
import { REACT_PHASES } from "@/lib/run-steps/derive";
import { createRunRecorder } from "@/lib/run-steps/recorder";
```

Above `export async function POST`, add the types and the stream:

```ts
type ReactBody = z.infer<typeof ReactBodySchema>;
type Send = (event: string, data: unknown) => void;
/** The reaction's answer: the 200 body every caller has always read, or the honest 502. */
type ReactionOutcome =
  | { status: 200; body: Record<string, unknown> }
  | { status: 502; body: { error: "reaction_failed" } };

const sseHeaders = { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } as const;

/**
 * The reaction as a stream (spec 2026-12-07 §5): its phases as `run-step` frames (and `stage` frames, the
 * recorder's), then `done` carrying exactly the body the JSON answer carries, so the text-sim queue seals
 * the same way; a failure is an `error` frame `{ error, status }`. Steps are live only: a text
 * simulation stores no message of its own.
 */
function reactionStream(run: (send: Send) => Promise<ReactionOutcome>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const sendFrame: Send = (event, data) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          /* stream cancelled — drop frame */
        }
      };
      const recorder = createRunRecorder({ skill: "react", send: sendFrame });
      try {
        const out = await run(recorder.send);
        if (out.status === 200) sendFrame("done", out.body);
        else recorder.send("error", { ...out.body, status: out.status });
      } catch {
        recorder.send("error", { error: "reaction_failed", status: 502 });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(stream, { headers: sseHeaders });
}
```

Move the reaction out of `POST` into a function placed right above `POST`:

```ts
/**
 * The reaction itself, sections (3) to (8) — moved out of POST unchanged, so the JSON answer and the
 * stream share it. `send` reports the three real phases as stages (REACT_PHASES); the JSON answer
 * passes a no-op.
 */
async function runReaction(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  tier: Parameters<typeof billUsage>[0]["tier"],
  input: ReactBody,
  send: Send,
): Promise<ReactionOutcome> {
  const { text, framing, intent: bodyIntent, pin: wantPin, persist: wantPersist, card: wantCard, cardKind, lens = "stop", scene, segment, segmentLabel } = input;
  send("stage", { name: REACT_PHASES.build, status: "active" });
```

followed by the existing code from `// ── (3) Load creator profile` (~L209) through the line before `await billUsage(` (~L517), moved verbatim, with exactly these changes inside it:

1. Every `user.id` in the moved code becomes `userId`.
2. Right before `let personas: FlashPersona[];` (the Flash call, ~L297):
   ```ts
  send("stage", { name: REACT_PHASES.build, status: "done" });
  send("stage", { name: REACT_PHASES.watch, status: "active" });
   ```
3. In that `try { … } catch { return Response.json({ error: "reaction_failed" }, { status: 502 }); }`, the `catch` body becomes:
   ```ts
    return { status: 502, body: { error: "reaction_failed" } };
   ```
4. Right after that `try/catch` (before `// ── (7) Aggregate`):
   ```ts
  send("stage", { name: REACT_PHASES.watch, status: "done" });
  send("stage", { name: REACT_PHASES.count, status: "active" });
   ```
5. Right after the `const slice = ((): … => { … })();` statement (before `// ── (7b″) THE ＋ DOOR'S CARD`):
   ```ts
  send("stage", { name: REACT_PHASES.count, status: "done" });
   ```

and the function ends:

```ts
  await billUsage({ userId, action: "react", tier });
  return { status: 200, body: { fraction, scrollQuote, personas, population, slice } };
}
```

`POST` keeps sections (1) to (2) as they are (auth, the wall, the mock, CSRF, rate limit, credit gate, body parse); everything after the `parsed.success` check is replaced by:

```ts
  // Asked for a stream (the text-sim queue, spec 2026-12-07 §5): the phases as steps, then the same
  // body. Every other caller (the legacy door, onboarding) keeps the JSON it has always read.
  const wantsStream = (request.headers.get("accept") ?? "").includes("text/event-stream");
  const run = (send: Send) => runReaction(supabase, user.id, creditVerdict.tier, parsed.data, send);
  if (wantsStream) return reactionStream(run);
  const out = await run(() => {});
  return out.status === 200 ? Response.json(out.body) : Response.json(out.body, { status: out.status });
}
```

Update the file's header comment line "This route returns JSON { fraction, scrollQuote } — no streaming, no markdown, no event-stream." to: "This route returns JSON { fraction, scrollQuote } — or, when the caller asks with `Accept: text/event-stream`, the same body as the last frame of a stream of its phases (spec 2026-12-07 §5). Never markdown."

- [ ] **Step 5: The text-sim queue reads the stream**

In `src/components/thread-next/text-sim.tsx`, imports:

```ts
import { applyStepFrame, type RunStep } from "@/lib/tools/run-steps";
```

In `TextSimApi`, after `progress(…)`:

```ts
  /**
   * The steps of the run in flight for `text` (spec 2026-12-07 §5): `[]` until its first step lands,
   * null for a text that is not running. The detail sheet's gauge reads them.
   */
  stepsOf(text: string): readonly RunStep[] | null;
```

Replace `runOne` (~L194-216) with:

```ts
/** A stream that ended without a `done` frame (an `error` frame, or a cut connection). */
const STREAM_FAILED = Symbol("stream failed");

/** Read the react route's stream: its steps as they land (`onSteps`), then the body its `done` frame carries. */
async function readReaction(body: ReadableStream<Uint8Array>, onSteps: (steps: RunStep[]) => void): Promise<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let steps: RunStep[] = [];
  let result: unknown = STREAM_FAILED;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      let event = "message";
      let data = "";
      for (const line of frame.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice(7).trim();
        else if (line.startsWith("data: ")) data = line.slice(6);
      }
      if (!data) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(data);
      } catch {
        continue;
      }
      if (event === "run-step") {
        const next = applyStepFrame(steps, parsed);
        if (next !== steps) {
          steps = next;
          onSteps(steps);
        }
      } else if (event === "done") {
        result = parsed;
      } else if (event === "error") {
        result = STREAM_FAILED;
      }
    }
  }
  return result;
}

async function runOne(
  item: Item,
  signal: AbortSignal,
  onSteps: (steps: RunStep[]) => void,
): Promise<{ outcome: Outcome; seal: SimSeal | null }> {
  try {
    const res = await fetch("/api/tools/react", {
      method: "POST",
      // The stream (spec 2026-12-07 §5): the run's phases as steps, then the same body the JSON carries.
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(reactRequestBody({ text: item.key, kind: item.kind })),
      signal,
    });
    if (res.status === 402) {
      reportCredit402(res.status, await res.json().catch(() => null));
      return { outcome: "stop", seal: null };
    }
    if (!res.ok) {
      reportSession401(res.status);
      return { outcome: "failed", seal: null };
    }
    const streamed = (res.headers?.get("content-type") ?? "").includes("text/event-stream") && res.body !== null;
    const data = streamed ? await readReaction(res.body!, onSteps) : await res.json().catch(() => null);
    if (data === STREAM_FAILED) return { outcome: "failed", seal: null };
    // A billed 200 with no number: the next ones would be billed the same way, so stop.
    const seal = sealOf(data);
    return { outcome: seal ? "sealed" : "stop", seal };
  } catch {
    return { outcome: "failed", seal: null };
  }
}
```

In `TextSimProvider`, after `const inflightRef = …;`:

```ts
  // The steps of the run in flight, by its key (spec 2026-12-07 §5); null when none runs.
  const [runSteps, setRunSteps] = useState<{ key: string; steps: RunStep[] } | null>(null);
```

In `drain`, the loop body from `commit({ ...s, running: item, queue: rest });` to the end of the iteration becomes:

```ts
      commit({ ...s, running: item, queue: rest });
      setRunSteps({ key: item.key, steps: [] });
      const controller = new AbortController();
      inflightRef.current = controller;
      const { outcome, seal } = await runOne(item, controller.signal, (steps) => {
        if (aliveRef.current && !controller.signal.aborted) setRunSteps({ key: item.key, steps });
      });
      if (controller.signal.aborted || !aliveRef.current) return;
      inflightRef.current = null;
      setRunSteps(null);
      // One commit: the composer's map gets the seal as the row leaves "running".
      if (seal) onSealedRef.current(item.key, seal);
      commit(finished(simRef.current, item, outcome));
```

In the `api` memo add, after `progress: …,`:

```ts
      stepsOf(text) {
        const key = sealKey(text);
        return runSteps && runSteps.key === key ? runSteps.steps : null;
      },
```

and add `runSteps` to its dependency list: `[seals, sim, fire, fireAll, runSteps]`.

- [ ] **Step 6: The sheet's running label reads the steps**

`src/components/thread-next/sheet-body.tsx`: import `activeStepWords` and `type RunStep` from `@/lib/tools/run-steps`; add to `SheetGauge` after `onSimulate?: () => void;`:

```ts
  /** The run's steps while it works (the text-sim stream); its label says the working one. */
  steps?: readonly RunStep[] | null;
```

In `SheetGaugeControl`, the running branch's label `<span>Simulating</span>` becomes:

```tsx
        <span>{activeStepWords(gauge.steps) ?? "Simulating"}</span>
```

`src/components/thread-next/pack-sheet.tsx`: in the `gauge: SheetGauge = { … }` object, after `onSimulate: …,` add:

```ts
    steps: sim?.stepsOf(text) ?? null,
```

- [ ] **Step 7: Run to verify they pass, and the react and thread-next suites stay green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/react src/components/thread-next src/components/app/home/v8`
Expected: PASS (the legacy door's `fire-sim` tests unchanged: it sends no `Accept` header).

- [ ] **Step 8: Typecheck**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

- [ ] **Step 9: Commit**

```bash
git add src/app/api/tools/react/route.ts src/app/api/tools/react/__tests__/route-stream.test.ts src/components/thread-next/text-sim.tsx src/components/thread-next/sheet-body.tsx src/components/thread-next/pack-sheet.tsx src/components/thread-next/__tests__/text-sim.test.tsx src/components/thread-next/__tests__/sheet-body.test.tsx
git commit -m "feat(steps): a text simulation streams its phases; the sheet says the working one

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: The stream hooks keep a run's steps, and a run let go keeps writing them

**Files:**
- Create: `src/lib/thread-next/left-runs.ts`
- Modify: `src/hooks/queries/use-let-go-run.ts` (whole file)
- Modify: `src/hooks/queries/use-chat-stream.ts`, `use-ideas-stream.ts`, `use-hooks-stream.ts`, `use-script-stream.ts`, `use-remix-stream.ts`, `use-explore-stream.ts`, `use-account-read-stream.ts`
- Test: `src/lib/thread-next/__tests__/left-runs.test.ts` (create), `src/hooks/queries/__tests__/stream-steps.test.ts` (create)

**Interfaces:**
- Consumes: `applyStepFrame`, `RunStep` (Task 1).
- Produces (left-runs.ts): `interface LeftRun { threadId: string; skill: string; startedAt: number; steps: RunStep[] }`; `interface LeftRunSink { steps: (steps: RunStep[]) => void; end: () => void }`; `leaveRun(run: LeftRun): LeftRunSink`; `leftRunFor(threadId: string | null | undefined): LeftRun | null` (one per chat, decision 12; stable identity between changes); `subscribeLeftRuns(listener: () => void): () => void`; `forgetLeftRuns(): void`.
- Produces (use-let-go-run.ts): `interface LeftRunHandoff { steps: RunStep[]; startedAt: number }`; `interface LetGoOptions { setSteps?: (steps: RunStep[]) => void; onLeave?: (handoff: LeftRunHandoff) => LeftRunSink | null }`; `interface StreamHookOptions { onLeave?: LetGoOptions["onLeave"] }`; `interface StepFeed { frame: (data: unknown) => void; wanted: () => boolean }`; `useLetGoRun(abortRef, isMountedRef, opts?: LetGoOptions)`, whose `begin()` now returns `{ gen, isLive, steps: StepFeed }`.
- Produces (each hook): an optional first parameter `streamOpts: StreamHookOptions = {}`, and `steps: RunStep[]` on its return.

- [ ] **Step 1: Write the failing store tests**

```ts
// src/lib/thread-next/__tests__/left-runs.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { forgetLeftRuns, leaveRun, leftRunFor, subscribeLeftRuns } from "../left-runs";
import type { RunStep } from "@/lib/tools/run-steps";

const FIND: RunStep = { id: "find", words: "Looking through proven videos", status: "active" };
const FOUND: RunStep = { id: "find", words: "Looked through proven videos", status: "done" };
const run = (over: Partial<Parameters<typeof leaveRun>[0]> = {}) => ({ threadId: "t1", skill: "hooks", startedAt: 1_000, steps: [FIND], ...over });

beforeEach(() => forgetLeftRuns());

describe("left runs", () => {
  it("a run let go is found by its chat, whatever words its question was stored in; no other chat finds it", () => {
    leaveRun(run());
    expect(leftRunFor("t1")).toMatchObject({ skill: "hooks", steps: [FIND], startedAt: 1_000 });
    expect(leftRunFor("t2")).toBeNull();
    expect(leftRunFor(null)).toBeNull();
  });

  it("its later steps replace the earlier ones and tell every listener; the snapshot keeps its identity between changes", () => {
    const sink = leaveRun(run());
    const heard = vi.fn();
    const stop = subscribeLeftRuns(heard);
    const before = leftRunFor("t1");
    expect(leftRunFor("t1")).toBe(before);
    sink.steps([FOUND]);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(leftRunFor("t1")!.steps).toEqual([FOUND]);
    expect(leftRunFor("t1")).not.toBe(before);
    stop();
    sink.steps([FIND]);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("its end removes it; a write after the end does nothing", () => {
    const sink = leaveRun(run());
    sink.end();
    expect(leftRunFor("t1")).toBeNull();
    sink.steps([FOUND]);
    expect(leftRunFor("t1")).toBeNull();
  });

  it("a newer run in the same chat takes its place: the older one can neither write nor end it", () => {
    const older = leaveRun(run());
    leaveRun(run({ skill: "script", steps: [] }));
    older.steps([FOUND]);
    older.end();
    expect(leftRunFor("t1")).toMatchObject({ skill: "script", steps: [] });
  });
});
```

- [ ] **Step 2: Write the failing hook tests**

```ts
// src/hooks/queries/__tests__/stream-steps.test.ts
// @vitest-environment happy-dom
/**
 * Every stream the composer's live turn is built from keeps its run's steps (spec 2026-12-07 §3): each
 * `run-step` frame drawn as it lands, upserted by id, a malformed one dropped while the run goes on. A run
 * let go (a thread switch; the account read's reset; the composer unmounting as the creator leaves /home)
 * is handed over with the steps it reached, and when a left-run sink takes it, every later step is
 * written there and nothing is drawn; its end ends the sink. The chat's own live line (`step` frames) is
 * not touched. The real hooks; the network is the only stand-in (an SSE body the test writes into).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useChatStream } from "@/hooks/queries/use-chat-stream";
import { useIdeasStream } from "@/hooks/queries/use-ideas-stream";
import { useHooksStream } from "@/hooks/queries/use-hooks-stream";
import { useScriptStream } from "@/hooks/queries/use-script-stream";
import { useRemixStream } from "@/hooks/queries/use-remix-stream";
import { useExploreStream } from "@/hooks/queries/use-explore-stream";
import { useAccountReadStream } from "@/hooks/queries/use-account-read-stream";
import type { LeftRunHandoff, StreamHookOptions } from "@/hooks/queries/use-let-go-run";
import type { LeftRunSink } from "@/lib/thread-next/left-runs";
import type { RunStep } from "@/lib/tools/run-steps";

let push: (event: string, data: unknown) => void = () => {};
let end: () => void = () => {};

beforeEach(() => {
  global.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        push = (event, data) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        end = () => controller.close();
        init?.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
      },
    });
    return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
  }) as typeof fetch;
});

interface Stepped {
  steps: RunStep[];
  isStreaming: boolean;
}
type Entry = { name: string; use: (o: StreamHookOptions) => Stepped; start: (h: never) => Promise<void>; leave: (h: never) => void };
const STREAMS: Entry[] = [
  { name: "chat", use: (o) => useChatStream(o), start: ((h: ReturnType<typeof useChatStream>) => h.start("what should I post?", "tiktok")) as never, leave: ((h: ReturnType<typeof useChatStream>) => h.detach()) as never },
  { name: "ideas", use: (o) => useIdeasStream(o), start: ((h: ReturnType<typeof useIdeasStream>) => h.start("gym myths", "tiktok")) as never, leave: ((h: ReturnType<typeof useIdeasStream>) => h.detach()) as never },
  { name: "hooks", use: (o) => useHooksStream(o), start: ((h: ReturnType<typeof useHooksStream>) => h.start("meal prep", "tiktok")) as never, leave: ((h: ReturnType<typeof useHooksStream>) => h.detach()) as never },
  { name: "script", use: (o) => useScriptStream(o), start: ((h: ReturnType<typeof useScriptStream>) => h.start("meal prep", "tiktok")) as never, leave: ((h: ReturnType<typeof useScriptStream>) => h.detach()) as never },
  { name: "remix", use: (o) => useRemixStream(o), start: ((h: ReturnType<typeof useRemixStream>) => h.start("https://www.tiktok.com/@x/video/1", "tiktok")) as never, leave: ((h: ReturnType<typeof useRemixStream>) => h.detach()) as never },
  { name: "explore", use: (o) => useExploreStream(o), start: ((h: ReturnType<typeof useExploreStream>) => h.start({ niche: "fitness" })) as never, leave: ((h: ReturnType<typeof useExploreStream>) => h.detach()) as never },
  { name: "account", use: (o) => useAccountReadStream(o), start: ((h: ReturnType<typeof useAccountReadStream>) => h.start({ persist: true })) as never, leave: ((h: ReturnType<typeof useAccountReadStream>) => h.reset()) as never },
];

const FIND = { id: "find", words: "Looking through proven videos", status: "active" };
const FOUND = { id: "find", words: "Looked through proven videos", status: "done" };
const PICKED = { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } };

async function tick() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });
}

describe("chat stream: Stop", () => {
  it("after Stop no step is drawn or handed anywhere, though the request is still read until the route hears", async () => {
    // The stop call is held, so the run's request stays open (Stop aborts it only once the route has
    // heard, `STOP_TELL_MS` at most): the frames that still arrive in that window are the ones under test.
    const base = global.fetch;
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("/api/tools/chat/stop") ? new Promise<Response>(() => {}) : base(input, init),
    ) as typeof fetch;
    const sink: LeftRunSink = { steps: vi.fn(), end: vi.fn() };
    const { result } = renderHook(() => useChatStream({ onLeave: () => sink }));
    act(() => {
      void result.current.start("what should I post?", "tiktok");
    });
    await tick();
    push("run-step", FIND);
    await tick();
    expect(result.current.steps).toEqual([FIND]);
    act(() => result.current.stop());
    push("run-step", FOUND);
    await tick();
    expect(result.current.steps).toEqual([FIND]);
    expect(sink.steps).not.toHaveBeenCalled();
  });

  it("the chat's live line (`step` frames) is untouched: it still names what the chat is doing", async () => {
    const { result } = renderHook(() => useChatStream({}));
    act(() => {
      void result.current.start("what should I post?", "tiktok");
    });
    await tick();
    push("step", { id: "1:0", kind: "web", status: "active", detail: "best time to post" });
    await tick();
    expect(result.current.step).toEqual({ kind: "web", detail: "best time to post" });
    expect(result.current.steps).toEqual([]);
    end();
    await tick();
  });
});

describe.each(STREAMS)("$name stream: the run's steps", ({ use, start, leave }) => {
  it("draws each step frame as it lands, upserted by id; a malformed one is dropped and the run goes on", async () => {
    const { result } = renderHook(() => use({}));
    act(() => {
      void start(result.current as never);
    });
    await waitFor(() => expect(result.current.isStreaming).toBe(true));
    await tick();
    push("run-step", FIND);
    await tick();
    expect(result.current.steps).toEqual([FIND]);
    push("run-step", { id: "x" });
    push("run-step", "garbage");
    push("run-step", FOUND);
    push("run-step", PICKED);
    await tick();
    expect(result.current.steps).toEqual([FOUND, PICKED]);
    end();
    await tick();
    expect(result.current.isStreaming).toBe(false);
    expect(result.current.steps).toEqual([FOUND, PICKED]);
  });

  it("let go into a left run: handed the steps it reached, writes every later one there, draws nothing; its end ends it", async () => {
    const sink: LeftRunSink = { steps: vi.fn(), end: vi.fn() };
    const onLeave = vi.fn((_handoff: LeftRunHandoff) => sink);
    const { result } = renderHook(() => use({ onLeave }));
    act(() => {
      void start(result.current as never);
    });
    await tick();
    push("run-step", FIND);
    await tick();
    act(() => leave(result.current as never));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onLeave.mock.calls[0]![0].steps).toEqual([FIND]);
    expect(typeof onLeave.mock.calls[0]![0].startedAt).toBe("number");
    push("run-step", FOUND);
    push("stage", { name: "Generating", status: "active" });
    await tick();
    expect(sink.steps).toHaveBeenLastCalledWith([FOUND]);
    expect(result.current.steps.some((s) => s.status === "done")).toBe(false);
    end();
    await tick();
    expect(sink.end).toHaveBeenCalledTimes(1);
  });

  it("unmounted mid-run (the creator leaves /home): handed to its left run, which takes every later step", async () => {
    const sink: LeftRunSink = { steps: vi.fn(), end: vi.fn() };
    const onLeave = vi.fn((_handoff: LeftRunHandoff) => sink);
    const { result, unmount } = renderHook(() => use({ onLeave }));
    act(() => {
      void start(result.current as never);
    });
    await tick();
    push("run-step", FIND);
    await tick();
    unmount();
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(onLeave.mock.calls[0]![0].steps).toEqual([FIND]);
    push("run-step", FOUND);
    push("run-step", PICKED);
    await tick();
    expect(sink.steps).toHaveBeenLastCalledWith([FOUND, PICKED]);
    end();
    await tick();
    expect(sink.end).toHaveBeenCalledTimes(1);
  });

  it("let go with nowhere to write: reads to the end, draws nothing, throws nothing", async () => {
    const { result } = renderHook(() => use({}));
    act(() => {
      void start(result.current as never);
    });
    await tick();
    act(() => leave(result.current as never));
    push("run-step", FOUND);
    end();
    await tick();
    expect(result.current.steps.some((s) => s.status === "done")).toBe(false);
  });
});
```

- [ ] **Step 3: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/thread-next/__tests__/left-runs.test.ts src/hooks/queries/__tests__/stream-steps.test.ts`
Expected: FAIL — `Cannot find module '../left-runs'`; `result.current.steps` is `undefined`.

- [ ] **Step 4: Create `src/lib/thread-next/left-runs.ts`**

```ts
/**
 * left-runs.ts — the runs this tab let go mid-way, and the steps each has reached since
 * (spec 2026-12-07 §4, fix A).
 *
 * A thread switch (or leaving /home) lets a run go on in the background (`detach`, `use-let-go-run`):
 * its request stays open so its route stores the answer in the chat it was asked in. Its reader used to
 * drop every frame, so a creator who came back to that chat mid-run saw "Thinking" with no steps. Now
 * the reader keeps writing the run's steps here, keyed by the CHAT (decision 12: an anchored hooks or
 * script run and the account read store words the composer never typed, so the question's words cannot
 * key it), and the composer's reopened wait draws them (`useSyncExternalStore`). One per chat: a newer run
 * let go in that chat replaces it. An entry ends when its request ends; the chat's 3-second read then
 * brings the answer in.
 *
 * Module state, on purpose (as `let-go-runs.ts`, `runs-ended-here.ts`): it outlives the composer's
 * mounts for the tab's life. No React.
 */

import type { RunStep } from "@/lib/tools/run-steps";

export interface LeftRun {
  threadId: string;
  /** The run's kind as the thread names it, when it was let go. */
  skill: string;
  /** When its request began (ms): the returning wait's "about N s" counts from it. */
  startedAt: number;
  steps: RunStep[];
}

/** Where a let-go run's reader writes. */
export interface LeftRunSink {
  steps: (steps: RunStep[]) => void;
  end: () => void;
}

const runs = new Map<string, LeftRun>();
const listeners = new Set<() => void>();
const tell = () => {
  for (const listener of [...listeners]) listener();
};

/** Keep a run let go; a newer run in the same chat takes its place. */
export function leaveRun(run: LeftRun): LeftRunSink {
  const key = run.threadId;
  let entry: LeftRun = { ...run };
  runs.set(key, entry);
  tell();
  let ended = false;
  return {
    steps(steps) {
      if (ended || runs.get(key) !== entry) return;
      entry = { ...entry, steps };
      runs.set(key, entry);
      tell();
    },
    end() {
      if (ended) return;
      ended = true;
      if (runs.get(key) === entry) {
        runs.delete(key);
        tell();
      }
    },
  };
}

/** The run let go in this chat, or null. The same object until it changes. */
export function leftRunFor(threadId: string | null | undefined): LeftRun | null {
  if (!threadId) return null;
  return runs.get(threadId) ?? null;
}

/** Hear every change. Returns the way to stop. */
export function subscribeLeftRuns(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** For tests: forget every run. */
export function forgetLeftRuns(): void {
  runs.clear();
  tell();
}
```

- [ ] **Step 5: Replace `src/hooks/queries/use-let-go-run.ts`**

```ts
"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { holdLetGo, reportLetGoRunEnded } from "@/lib/thread-next/let-go-runs";
import type { LeftRunSink } from "@/lib/thread-next/left-runs";
import { applyStepFrame, type RunStep } from "@/lib/tools/run-steps";

/**
 * The let-go machinery of the chat's stream hooks, in one place: a run the creator leaves (a thread
 * switch, or leaving /home mid-run) goes on in the background, its request open to its end so its
 * route stays alive to store the result in the chat it was started in (`let-go-runs`). Stop is what
 * ends a run.
 *
 * The hook keeps its own `abortRef` (the request in flight; null once its stream has ended) and
 * `isMountedRef`, and calls this right after declaring them. Per request:
 * - `begin()`, right after the request's controller is put in `abortRef`: its number, `isLive` (which
 *   every frame and every state update of that request reads: mounted, and still the live one), and its
 *   step feed (`steps`);
 * - `finish(gen)`, in the request's `finally`: a request that was let go has its hold released and its
 *   end told (`reportLetGoRunEnded`), so the chat list is read again; its left run ends.
 * `detach()` lets the request in flight go (a thread switch).
 *
 * Steps (spec 2026-12-07 §4, fix A): each request keeps the steps its `run-step` frames report, drawn
 * through `setSteps` while it is the live run. A run let go is handed to `onLeave` with the steps it
 * reached; when that returns a sink (the composer's left-runs entry), the reader goes on decoding,
 * writes every later step there and draws nothing else. With no sink (no `onLeave`, flag off) it reads
 * on to the end and drops every frame, as before.
 *
 * The mount effect also owns `isMountedRef`. Unmounted mid-run, the run is let go as a switch lets it
 * go. Mounted again, the same hook (a dev remount: Fast Refresh re-runs effects), it takes back the run
 * its cleanup let go a moment ago, so its frames draw again and its end clears `isStreaming`; its left
 * run, if any, ends. A real unmount never comes back.
 */

export interface LeftRunHandoff {
  steps: RunStep[];
  /** When the request began (ms): a returning thread's "about N s" counts from it. */
  startedAt: number;
}

export interface LetGoOptions {
  /** The hook's steps setter: the live request's steps are drawn through it. */
  setSteps?: (steps: RunStep[]) => void;
  /** Asked once per run let go: where its later steps are written (null: nowhere, drop them). */
  onLeave?: (handoff: LeftRunHandoff) => LeftRunSink | null;
}

/** What a stream hook takes from the composer. */
export interface StreamHookOptions {
  onLeave?: LetGoOptions["onLeave"];
}

/** One request's steps. */
export interface StepFeed {
  /** A `run-step` frame's data: applied; drawn while live; written to the left run once let go. */
  frame: (data: unknown) => void;
  /** Still worth decoding: live, or let go into a left run. */
  wanted: () => boolean;
}

export interface LetGoRun {
  begin: () => { gen: number; isLive: () => boolean; steps: StepFeed };
  finish: (gen: number) => void;
  detach: () => void;
}

type Feed = { steps: RunStep[]; startedAt: number; sink: LeftRunSink | null };

/** Hand the request numbered `gen` to its left run, once. A failing `onLeave` hands it to nowhere. */
function handOff(feeds: Map<number, Feed>, gen: number, onLeave: LetGoOptions["onLeave"]): void {
  const feed = feeds.get(gen);
  if (!feed || feed.sink || !onLeave) return;
  try {
    feed.sink = onLeave({ steps: feed.steps, startedAt: feed.startedAt });
  } catch {
    feed.sink = null;
  }
}

export function useLetGoRun(
  abortRef: RefObject<AbortController | null>,
  isMountedRef: RefObject<boolean>,
  opts: LetGoOptions = {},
): LetGoRun {
  // The live request's number: bumped by each start and by each let-go.
  const genRef = useRef(0);
  // The requests let go while still out, by number, each with its hold (`holdLetGo`: ended at the
  // limit, or as the oldest of too many), so their end can be told.
  const letGoRef = useRef(new Map<number, () => void>());
  // The run the unmount let go, for a remount of this same hook to take back (dev only).
  const remountRef = useRef<{ gen: number; controller: AbortController } | null>(null);
  // Each request's steps, by number, until it ends.
  const feedsRef = useRef(new Map<number, Feed>());
  // The latest options (a new object each render), for the requests and the cleanup.
  const optsRef = useRef(opts);
  useLayoutEffect(() => {
    optsRef.current = opts;
  });

  useEffect(() => {
    isMountedRef.current = true;
    // The same Maps and ref for the hook's life (never replaced), held here for the cleanup.
    const letGo = letGoRef.current;
    const feeds = feedsRef.current;
    const options = optsRef;
    const back = remountRef.current;
    if (back && genRef.current === back.gen + 1) {
      remountRef.current = null;
      const hold = letGo.get(back.gen);
      if (hold) {
        letGo.delete(back.gen);
        hold();
      }
      // Taken back: drawn again, so its left run ends here.
      const feed = feeds.get(back.gen);
      if (feed?.sink) {
        feed.sink.end();
        feed.sink = null;
      }
      genRef.current = back.gen;
      abortRef.current = back.controller;
    }
    return () => {
      isMountedRef.current = false;
      if (abortRef.current) {
        handOff(feeds, genRef.current, options.current.onLeave);
        letGo.set(genRef.current, holdLetGo(abortRef.current));
        remountRef.current = { gen: genRef.current, controller: abortRef.current };
      }
      genRef.current += 1;
      abortRef.current = null;
    };
  }, [abortRef, isMountedRef]);

  return useMemo<LetGoRun>(
    () => ({
      begin: () => {
        const gen = ++genRef.current;
        const feed: Feed = { steps: [], startedAt: Date.now(), sink: null };
        feedsRef.current.set(gen, feed);
        const isLive = () => isMountedRef.current && genRef.current === gen;
        optsRef.current.setSteps?.([]);
        return {
          gen,
          isLive,
          steps: {
            frame: (data) => {
              const next = applyStepFrame(feed.steps, data);
              if (next === feed.steps) return;
              feed.steps = next;
              if (isLive()) optsRef.current.setSteps?.(next);
              else feed.sink?.steps(next);
            },
            wanted: () => isLive() || feed.sink !== null,
          },
        };
      },
      finish: (gen) => {
        const feed = feedsRef.current.get(gen);
        feedsRef.current.delete(gen);
        feed?.sink?.end();
        const hold = letGoRef.current.get(gen);
        if (hold) {
          letGoRef.current.delete(gen);
          hold();
          reportLetGoRunEnded();
        }
        // Ended: nothing left for a remount to take back.
        if (remountRef.current?.gen === gen) remountRef.current = null;
      },
      detach: () => {
        if (abortRef.current) {
          handOff(feedsRef.current, genRef.current, optsRef.current.onLeave);
          letGoRef.current.set(genRef.current, holdLetGo(abortRef.current));
        }
        genRef.current += 1;
        abortRef.current = null;
      },
    }),
    [abortRef, isMountedRef],
  );
}
```

- [ ] **Step 6: Give each of the seven hooks its steps**

The same changes in every hook file; the line numbers are each file's anchors as read on 2026-12-07.

(a) Imports — replace the `useLetGoRun` import line with these two:

```ts
import { useLetGoRun, type StreamHookOptions } from '@/hooks/queries/use-let-go-run';
import type { RunStep } from '@/lib/tools/run-steps';
```

(use double quotes in `use-account-read-stream.ts`, as the file does).

(b) In the hook's return interface (`Use…StreamReturn`), after its `stages` member (account: after `evidence`):

```ts
  /**
   * The run's steps (`run-step` SSE frames, spec 2026-12-07 §3): each checkpoint the server reported,
   * upserted by id. Cleared by every start and by reset(). A run let go keeps writing them to its left run
   * instead. (Not the chat's `step`, its live line, which stays as it is.)
   */
  steps: RunStep[];
```

(c) The hook's signature takes the composer's options:

```ts
export function useHooksStream(streamOpts: StreamHookOptions = {}): UseHooksStreamReturn {
```

(the same for `useChatStream`, `useIdeasStream`, `useScriptStream`, `useRemixStream`, `useExploreStream`, `useAccountReadStream`, each with its own return type).

(d) State, next to `const [stages, setStages] = …` (account: next to `const [evidence, …]`). In `use-chat-stream.ts` the names `step` / `stepsRef` are the live line's (chat step progress); these are new, beside them:

```ts
  const [steps, setSteps] = useState<RunStep[]>([]);
```

(e) The let-go call becomes:

```ts
  const letGo = useLetGoRun(abortRef, isMountedRef, { setSteps, onLeave: streamOpts.onLeave });
```

(f) In `reset()`, beside `setStages([]);`, add `setSteps([]);`.

(g) In EVERY SSE loop of the six hooks other than chat — ideas (begin ~L288, loop head ~L350; and ~L546/~L594), hooks (~L319/~L382 and ~L584/~L632), script (~L274/~L332), remix (~L255/~L307), explore (~L166/~L212), account (~L116/~L167) — three edits:

1. `const { gen, isLive } = letGo.begin();` becomes:
   ```ts
    const { gen, isLive, steps: feed } = letGo.begin();
   ```
2. The loop head `if (!isLive()) continue; // detached: read on to the end, draw nothing` becomes:
   ```ts
        if (!feed.wanted()) continue; // let go, kept by no left run: read on to the end, draw nothing
   ```
3. Right after the `try { data = JSON.parse(dataLine) … } catch { continue; }` block, before the loop's first `if (eventType === …)`:
   ```ts
          // The run's steps (spec 2026-12-07 §3): drawn while live; a run let go keeps writing them to its
          // left run (`left-runs`) and draws nothing else.
          if (eventType === 'run-step') {
            feed.frame(data);
            continue;
          }
          if (!isLive()) continue;
   ```

(In the two files with two loops — ideas and hooks — edits 1 and 2 match twice: apply them with the Edit tool's `replace_all`, then add edit 3 in each loop. In `use-account-read-stream.ts` write `"run-step"` with double quotes, as that file does.)

(g′) `use-chat-stream.ts` has one loop (begin ~L379, loop head ~L468) and its own gate, `ours()` (live, and not stopped: Stop takes the request out of `abortRef` before the route has heard, and frames arriving in between are read and dropped). A step must never be drawn or kept after Stop (MUST-FIX A), while a run let go must still feed its left run. Three edits:

1. `const { gen, isLive } = letGo.begin();` becomes `const { gen, isLive, steps: feed } = letGo.begin();`, and right after the `const ours = () => …;` line add:
   ```ts
    // Still worth decoding: the run on screen, or a run let go into a left run (never one stopped here).
    const keeps = () => ours() || (!isLive() && feed.wanted());
   ```
2. The loop head `if (!ours()) continue; // detached or stopped: read on to the end, draw nothing` becomes:
   ```ts
        if (!keeps()) continue; // stopped, or let go into no left run: read on to the end, draw nothing
   ```
3. Right after its `try { data = JSON.parse(dataLine) … } catch { continue; }` block, before `if (eventType === 'meta') {`:
   ```ts
          // The run's checkpoints (spec 2026-12-07 §3): drawn while ours; a run let go keeps writing them to
          // its left run. Not the live line's `step` frame, read below as before.
          if (eventType === 'run-step') {
            feed.frame(data);
            continue;
          }
          if (!ours()) continue;
   ```

(`feed.frame` draws only while `isLive()`; while stopped `keeps()` is false, so it is never reached.)

(h) Add `steps,` to the object the hook returns.

- [ ] **Step 7: Run to verify they pass, and every stream suite stays green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/thread-next src/hooks/queries`
Expected: PASS (the new tests; `stream-stop-retry`, `use-threads-let-go`, `use-chat-stream`, the chat step progress suites, `every-stream-classifies` and the rest unchanged).

- [ ] **Step 8: Typecheck**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

- [ ] **Step 9: Commit**

```bash
git add src/lib/thread-next/left-runs.ts src/lib/thread-next/__tests__/left-runs.test.ts src/hooks/queries/use-let-go-run.ts src/hooks/queries/use-chat-stream.ts src/hooks/queries/use-ideas-stream.ts src/hooks/queries/use-hooks-stream.ts src/hooks/queries/use-script-stream.ts src/hooks/queries/use-remix-stream.ts src/hooks/queries/use-explore-stream.ts src/hooks/queries/use-account-read-stream.ts src/hooks/queries/__tests__/stream-steps.test.ts
git commit -m "feat(steps): the stream hooks keep a run's steps, and a run let go keeps writing them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: `RunSteps` and `StepsLine`

**Files:**
- Create: `src/components/thread-next/run-steps.tsx`
- Test: `src/components/thread-next/__tests__/run-steps.test.tsx` (create)

**Interfaces:**
- Consumes: `RunStep`, `StepEvidence`, `StepSource`, `StepStatus`, `stepsSummary` (Task 1); `EvidenceItem`, `isSafeEvidenceUrl` (`evidence.ts`); `AudienceMark` (`./audience-mark`); `CheckIcon` (`./answer-icons`), `ChevronIcon`, `CloseIcon` (`./field-icons`).
- Produces: `RunSteps({ steps: readonly RunStep[]; note?: string | null; live?: boolean })`; `StepsLine({ steps: readonly RunStep[]; defaultOpen?: boolean })`. DOM hooks: `[data-part="run-steps"]`, `[data-part="run-step"][data-status]`, `[data-part="step-words"]`, `[data-part="step-note"]`, `[data-part="step-covers"]`, `[data-part="step-cover"]`, `[data-part="step-chip"][data-kind="video"|"profile"]`, `[data-part="step-chip-picture"]`, `[data-part="step-page"]`, `[data-part="steps-line"]`; the working mark keeps its own `[data-part="audience-mark"]`.

Geometry (spec §1.1, §1.2; decisions 26, 27): an icon column 14 wide (the working mark at 14, as `RunStatus` draws it; check and cross 14, muted ink), 3.5 down to sit on the words' 21 line; 10 between icon and words; 10 between steps; evidence 6 under the words. Several videos: covers 28 × 50, radius 4 (`rounded-xs`), 4 apart, pictures only. One video with a label (the source, remix's post): a chip, cover 36 × 64, radius 6 (`rounded-sm`), then `@handle` (13 / 18, primary ink, 520) over one stat (13 / 18, muted), 10 between; a link to the original in a new tab when its address is safe. One profile with a label: a chip, round avatar 28, `@handle` and one stat. Pages: chips 18 tall, radius 6, `surface-sunken`, the site's icon 12 and the domain (13 / 18, secondary). At most 5 pictures, 4 pages. `frame` items are drawn as covers in their `idx` order: on a step they are the account read's recent post covers (`account-read.ts` builds them with `buildFrameEvidence`); the video test's keyframes never reach a step (its running card keeps them). A picture that fails becomes a plain `surface-sunken` tile and keeps its slot. A chip reads "@handle · stat" to a screen reader (an `sr-only` " · " between its two lines).

- [ ] **Step 1: Write the failing tests**

```tsx
// src/components/thread-next/__tests__/run-steps.test.tsx
/** @vitest-environment happy-dom */
/**
 * RunSteps and StepsLine (loading steps spec 2026-12-07 §1): a run's steps as checkpoint lines, each with
 * what it touched as chips at the old rail's size; one quiet line once the answer is in. Real
 * components; nothing is stood in for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { RunSteps, StepsLine } from "../run-steps";
import type { RunStep } from "@/lib/tools/run-steps";

afterEach(cleanup);

const FOUND: RunStep = {
  id: "find",
  words: "Looked through proven videos",
  status: "done",
  evidence: { items: ["a", "b", "c"].map((x) => ({ kind: "video" as const, image: `https://cdn.example/${x}.jpg` })) },
};
const PICKED: RunStep = {
  id: "source",
  words: "Picked the video to build on",
  status: "done",
  evidence: { source: { handle: "nia.makes", image: "https://cdn.example/c.jpg", href: "https://www.tiktok.com/@nia.makes/video/1", metric: "2.1M views" } },
};
const WRITING: RunStep = { id: "write", words: "Writing hooks on its shape", status: "active" };
const SEARCHED: RunStep = { id: "tool:1:0", words: "Searched the web", status: "done", evidence: { query: "best time to post on TikTok" } };
const READ: RunStep = { id: "tool:1:0:read", words: "Read these pages", status: "done", evidence: { pages: ["later.com", "sproutsocial.com"] } };
const POST: RunStep = { id: "get", words: "Got the video", status: "done", evidence: { items: [{ kind: "video", image: "https://cdn.example/p.jpg", label: "creator_one", metric: "154K views", href: "https://www.tiktok.com/@creator_one/video/2" }] } };
const PROFILE: RunStep = { id: "profile", words: "Found your profile", status: "done", evidence: { items: [{ kind: "profile", image: "https://cdn.example/me.jpg", label: "nia.makes", metric: "48K followers" }] } };
const POSTS: RunStep = { id: "posts", words: "Reading your recent posts", status: "active", evidence: { items: [1, 2, 3, 4, 5, 6, 7].map((i) => ({ kind: "video" as const, image: `https://cdn.example/p${i}.jpg`, label: "nia.makes", metric: "1K views" })) } };
const FRAMES: RunStep = {
  id: "posts",
  words: "Read your recent posts",
  status: "done",
  evidence: { items: [{ kind: "frame", image: "https://cdn.example/f1.jpg", idx: 1 }, { kind: "frame", image: "https://cdn.example/f0.jpg", idx: 0 }] },
};
const FAILED: RunStep = { id: "write", words: "Writing hooks on its shape", status: "failed" };

const rows = () => [...document.querySelectorAll<HTMLElement>('[data-part="run-step"]')];
const words = (row: HTMLElement) => row.querySelector('[data-part="step-words"]')!.textContent;

describe("RunSteps", () => {
  it("one checkpoint line per step, in order; the working one carries the chat's working mark; a polite live region", () => {
    render(<RunSteps steps={[FOUND, PICKED, WRITING]} note="about 20 s" />);
    expect(rows().map((r) => r.dataset.status)).toEqual(["done", "done", "active"]);
    expect(rows().map(words)).toEqual(["Looked through proven videos", "Picked the video to build on", "Writing hooks on its shape"]);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(rows()[2]!.querySelector('[data-part="audience-mark"]')).toHaveAttribute("data-state", "working");
    expect(rows()[0]!.querySelector('[data-part="audience-mark"]')).toBeNull();
    expect(rows()[0]).toHaveTextContent(/^Done: Looked through proven videos/);
    expect(rows()[2]).toHaveTextContent(/^Now: Writing hooks on its shape/);
  });

  it("the usual length on the step being worked on only", () => {
    render(<RunSteps steps={[FOUND, WRITING]} note="about 20 s" />);
    expect(rows()[0]!.querySelector('[data-part="step-note"]')).toBeNull();
    expect(rows()[1]!.querySelector('[data-part="step-note"]')).toHaveTextContent("about 20 s");
  });

  it("two steps working at once (the account read's phases): each carries the mark, the note on the later one", () => {
    render(
      <RunSteps
        steps={[
          { id: "profile", words: "Finding your profile", status: "active" },
          { id: "posts", words: "Reading your recent posts", status: "active" },
        ]}
        note="taking longer"
      />,
    );
    expect(document.querySelectorAll('[data-part="audience-mark"]')).toHaveLength(2);
    expect(document.querySelectorAll('[data-part="step-note"]')).toHaveLength(1);
    expect(rows()[1]!.querySelector('[data-part="step-note"]')).toHaveTextContent("taking longer");
  });

  it("the compared videos: a row of 28 × 50 covers, pictures only, no handle, no number", () => {
    render(<RunSteps steps={[FOUND]} note={null} />);
    const covers = [...rows()[0]!.querySelectorAll<HTMLElement>('[data-part="step-cover"]')];
    expect(covers).toHaveLength(3);
    expect(covers[0]!.className).toContain("h-[50px]");
    expect(covers[0]!.className).toContain("w-[28px]");
    expect(covers[0]!.className).toContain("rounded-xs");
    expect(rows()[0]).toHaveTextContent(/^Done: Looked through proven videos$/);
  });

  it("the picked video: a 36 × 64 chip with its handle and its views, a link to the original in a new tab", () => {
    render(<RunSteps steps={[PICKED]} note={null} />);
    const chip = rows()[0]!.querySelector<HTMLElement>('[data-part="step-chip"]')!;
    expect(chip.dataset.kind).toBe("video");
    expect(chip).toHaveTextContent("@nia.makes · 2.1M views");
    const picture = chip.querySelector<HTMLElement>('[data-part="step-chip-picture"]')!;
    expect(picture.className).toContain("h-16");
    expect(picture.className).toContain("w-9");
    expect(picture.className).toContain("rounded-sm");
    const link = chip.closest("a")!;
    expect(link).toHaveAttribute("href", "https://www.tiktok.com/@nia.makes/video/1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("a source with an unsafe link is a chip, never a link", () => {
    render(<RunSteps steps={[{ ...PICKED, evidence: { source: { handle: "nia.makes", href: "javascript:alert(1)" } } }]} note={null} />);
    expect(rows()[0]!.querySelector("a")).toBeNull();
    expect(rows()[0]!.querySelector('[data-part="step-chip"]')).toHaveTextContent("@nia.makes");
  });

  it("one post (remix's) is a video chip; one profile a round 28 avatar chip", () => {
    const { unmount } = render(<RunSteps steps={[POST]} note={null} />);
    expect(rows()[0]!.querySelector('[data-part="step-chip"]')).toHaveTextContent("@creator_one · 154K views");
    expect(rows()[0]!.querySelector("a")).toHaveAttribute("href", "https://www.tiktok.com/@creator_one/video/2");
    unmount();
    render(<RunSteps steps={[PROFILE]} note={null} />);
    const chip = rows()[0]!.querySelector<HTMLElement>('[data-part="step-chip"]')!;
    expect(chip.dataset.kind).toBe("profile");
    expect(chip).toHaveTextContent("@nia.makes · 48K followers");
    const avatar = chip.querySelector<HTMLElement>('[data-part="step-chip-picture"]')!;
    expect(avatar.className).toContain("size-7");
    expect(avatar.className).toContain("rounded-full");
  });

  it("several posts are covers, at most five; the account read's post covers (frames) are covers too, in their order", () => {
    const { unmount } = render(<RunSteps steps={[POSTS]} note={null} />);
    expect(rows()[0]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(5);
    expect(rows()[0]!.querySelector('[data-part="step-chip"]')).toBeNull();
    unmount();
    render(<RunSteps steps={[FRAMES]} note={null} />);
    const imgs = [...rows()[0]!.querySelectorAll<HTMLImageElement>('[data-part="step-cover"] img')];
    expect(imgs.map((i) => i.getAttribute("src"))).toEqual(["https://cdn.example/f0.jpg", "https://cdn.example/f1.jpg"]);
  });

  it("a picture that fails to load becomes a plain tile and keeps its slot", () => {
    render(<RunSteps steps={[FOUND, PICKED]} note={null} />);
    const cover = rows()[0]!.querySelector<HTMLImageElement>('[data-part="step-cover"] img')!;
    fireEvent.error(cover);
    expect(rows()[0]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(3);
    expect(rows()[0]!.querySelectorAll('[data-part="step-cover"] img')).toHaveLength(2);
    const chipImg = rows()[1]!.querySelector<HTMLImageElement>('[data-part="step-chip-picture"] img')!;
    fireEvent.error(chipImg);
    expect(rows()[1]!.querySelector('[data-part="step-chip-picture"] img')).toBeNull();
    expect(rows()[1]!.querySelector('[data-part="step-chip-picture"]')).not.toBeNull();
  });

  it("a search's question after a colon, as the live line says it; its pages by domain, each with the site's own icon, fetched with no referrer", () => {
    render(<RunSteps steps={[SEARCHED, READ]} note={null} />);
    expect(rows()[0]).toHaveTextContent(/^Done: Searched the web: best time to post on TikTok$/);
    const pages = [...rows()[1]!.querySelectorAll('[data-part="step-page"]')];
    expect(pages.map((p) => p.textContent)).toEqual(["later.com", "sproutsocial.com"]);
    const icon = pages[0]!.querySelector("img")!;
    expect(icon.getAttribute("src")).toBe("https://later.com/favicon.ico");
    // The sites a creator searched are not told which page asked (decision 14).
    expect(icon.getAttribute("referrerpolicy")).toBe("no-referrer");
    fireEvent.error(icon);
    expect(pages[0]!.querySelector("img")).toBeNull();
  });

  it("a failed step reads as one, and nothing is ever drawn in the accent", () => {
    const { container } = render(<RunSteps steps={[FOUND, PICKED, FAILED]} note={null} />);
    expect(rows()[2]).toHaveTextContent(/^Didn't finish: Writing hooks on its shape$/);
    for (const el of container.querySelectorAll("*")) expect(el.getAttribute("class") ?? "").not.toMatch(/accent|coral/);
  });

  it("not live (a list reopened after the answer): no live region", () => {
    render(<RunSteps steps={[FOUND]} note={null} live={false} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("StepsLine", () => {
  it("open from the start when asked (a stored list holding a failed step, decision 17)", () => {
    render(<StepsLine steps={[FOUND, FAILED]} defaultOpen />);
    expect(screen.getByRole("button", { name: "Looked through proven videos · 2 steps" })).toHaveAttribute("aria-expanded", "true");
    expect(rows().map((r) => r.dataset.status)).toEqual(["done", "failed"]);
  });

  it("one quiet line, 'Built on @handle · N steps'; a tap opens the list in place, another folds it", () => {
    render(<StepsLine steps={[FOUND, PICKED, { ...WRITING, words: "Wrote hooks on its shape", status: "done" }]} />);
    const line = screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" });
    expect(line).toHaveAttribute("aria-expanded", "false");
    expect(rows()).toHaveLength(0);
    fireEvent.click(line);
    expect(line).toHaveAttribute("aria-expanded", "true");
    expect(rows()).toHaveLength(3);
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.click(line);
    expect(rows()).toHaveLength(0);
  });

  it("a chat's line names its first step", () => {
    render(<StepsLine steps={[SEARCHED, READ]} />);
    expect(screen.getByRole("button", { name: "Searched the web · 2 steps" })).toBeInTheDocument();
  });

  it("no steps, no line", () => {
    const { container } = render(<StepsLine steps={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next/__tests__/run-steps.test.tsx`
Expected: FAIL — `Cannot find module '../run-steps'`.

- [ ] **Step 3: Create `src/components/thread-next/run-steps.tsx`**

```tsx
"use client";

import { useState, type ReactNode } from "react";

import { isSafeEvidenceUrl, type EvidenceItem } from "@/lib/tools/evidence";
import { stepsSummary, type RunStep, type StepEvidence, type StepStatus } from "@/lib/tools/run-steps";
import { cn } from "@/lib/utils";

import { CheckIcon } from "./answer-icons";
import { AudienceMark } from "./audience-mark";
import { ChevronIcon, CloseIcon } from "./field-icons";

/**
 * The run's steps (loading steps spec 2026-12-07 §1): the new look's wait, as on Claude and
 * Perplexity — the checkpoints a run has reported, in order, each staying once reached, each with the
 * real material it touched. No result card, outline or skeleton is drawn while a run works (owner
 * 2026-12-07); this list is the wait.
 *
 * - `RunSteps`: one line per step: the chat's working mark while it works (owner 2026-12-04 made it
 *   the mark of a working run), a check when done, a quiet cross when it did not finish; its words as a
 *   checkpoint subheadline (the working one in the primary ink, the rest in the secondary); a search's
 *   question after a colon, as the live line says it (step-words.ts, decision 23); and under them, at
 *   the old rail's size (owner 2026-12-07): a row of covers (several videos, pictures only), a chip (one
 *   video: cover, @handle, its one stat, a link to the original; one profile: a round avatar), or the
 *   pages a search read, by domain, each with the site's own icon. "about N s" on the working step
 *   only. A polite live region while the run works; a list reopened after the answer is not one.
 * - `StepsLine`: once the answer is in, the list folds to one quiet line ("Built on @handle · 4 steps",
 *   "Searched the web · 3 steps") and a chevron; a tap opens the list in place. `defaultOpen` starts it
 *   open (a stored list holding a failed step: the cross shows where the run stopped).
 *
 * Monochrome by rule (CLAUDE.md "Accent dosage"): ink and muted ink only. Every string and picture comes
 * off the payload; nothing is computed or counted here. Geometry: decision 26 of the plan.
 */

/** At most this many pictures on a step: a wall of thumbnails stops saying anything. */
const MAX_PICTURES = 5;
/** At most this many pages on a step. */
const MAX_PAGES = 4;

/** Read before each step's words, so a screen reader hears the checkpoint's state. */
const STATUS_WORD: Readonly<Record<StepStatus, string>> = { active: "Now", done: "Done", failed: "Didn't finish" };

function StepIcon({ status }: { status: StepStatus }) {
  // 14 on the words' 21 line: 3.5 down.
  if (status === "active") return <AudienceMark state="working" className="mt-[3.5px]" />;
  if (status === "done") return <CheckIcon size={14} strokeWidth={2.2} aria-hidden className="mt-[3.5px] shrink-0 text-foreground-muted" />;
  return <CloseIcon size={14} strokeWidth={2.2} aria-hidden className="mt-[3.5px] shrink-0 text-foreground-muted" />;
}

/** A picture the run sent (its address can expire): a failure keeps the slot as a plain tile. */
function Picture({ src, className, part }: { src: string | null | undefined; className: string; part: string }) {
  // The address that failed, so a later address is tried again (as `ProofCover`).
  const [failed, setFailed] = useState<string | null>(null);
  const show = !!src && failed !== src;
  return (
    <span data-part={part} className={cn("relative block shrink-0 overflow-hidden bg-surface-sunken", className)}>
      {show && (
        // eslint-disable-next-line @next/next/no-img-element -- an address the run sent (it can expire); next/image has nothing to optimise
        <img src={src} alt="" onError={() => setFailed(src)} className="block size-full object-cover" />
      )}
    </span>
  );
}

/** Several videos (or accounts): pictures only, 28 × 50 covers (a profile 28 round), 4 apart. */
function Covers({ items }: { items: readonly EvidenceItem[] }) {
  return (
    <span data-part="step-covers" aria-hidden="true" className="flex flex-wrap gap-1">
      {items.slice(0, MAX_PICTURES).map((item, i) => (
        <Picture
          key={i}
          part="step-cover"
          src={item.image}
          className={item.kind === "profile" ? "size-7 rounded-full" : "h-[50px] w-[28px] rounded-xs"}
        />
      ))}
    </span>
  );
}

/** One video or one account: its picture beside its @handle and its one stat; a link when safe. */
function Chip({ kind, image, handle, metric, href }: { kind: "video" | "profile"; image?: string | null; handle: string; metric?: string | null; href?: string | null }) {
  const body: ReactNode = (
    <span data-part="step-chip" data-kind={kind} className="flex min-w-0 items-center gap-2.5">
      <Picture
        part="step-chip-picture"
        src={image}
        className={kind === "profile" ? "size-7 rounded-full" : "h-16 w-9 rounded-sm"}
      />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-meta font-[520] leading-[18px] text-foreground">@{handle}</span>
        {metric ? (
          <span className="truncate text-meta leading-[18px] text-foreground-muted tabular-nums">
            {/* Read as "@handle · stat"; the two lines are the separator on screen. */}
            <span className="sr-only"> · </span>
            {metric}
          </span>
        ) : null}
      </span>
    </span>
  );
  if (!isSafeEvidenceUrl(href)) return body;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="w-fit min-w-0 rounded-md transition-opacity duration-150 hover:opacity-80">
      {body}
    </a>
  );
}

function PageChip({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span data-part="step-page" className="inline-flex h-[18px] min-w-0 items-center gap-1.5 rounded-sm bg-surface-sunken px-1.5 text-meta leading-[18px] text-foreground-secondary">
      <span aria-hidden="true" className="block size-3 shrink-0 overflow-hidden rounded-xs bg-surface">
        {!failed && (
          // eslint-disable-next-line @next/next/no-img-element -- the site's own icon (no third-party favicon service: the domains a creator searched stay theirs)
          <img
            src={`https://${domain}/favicon.ico`}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="block size-full object-cover"
          />
        )}
      </span>
      <span className="truncate">{domain}</span>
    </span>
  );
}

function StepEvidenceRow({ evidence }: { evidence: StepEvidence | undefined }) {
  if (!evidence) return null;
  // Frames on a step are the account read's recent post covers (buildFrameEvidence), drawn in their order;
  // the video test's keyframes never reach a step.
  const items = [...(evidence.items ?? [])].sort((a, b) => (a.kind === "frame" && b.kind === "frame" ? (a.idx ?? 0) - (b.idx ?? 0) : 0));
  const pages = (evidence.pages ?? []).slice(0, MAX_PAGES);
  const one = items.length === 1 && items[0]!.kind !== "frame" && items[0]!.label ? items[0]! : null;
  const parts: ReactNode[] = [];
  if (evidence.source) {
    const s = evidence.source;
    parts.push(<Chip key="source" kind="video" image={s.image} handle={s.handle} metric={s.metric} href={s.href} />);
  }
  if (one) {
    parts.push(<Chip key="one" kind={one.kind === "profile" ? "profile" : "video"} image={one.image} handle={one.label!} metric={one.metric} href={one.href} />);
  } else if (items.length > 0) {
    parts.push(<Covers key="covers" items={items} />);
  }
  if (pages.length > 0) {
    parts.push(
      <span key="pages" className="flex min-w-0 flex-wrap gap-1.5">
        {pages.map((domain) => (
          <PageChip key={domain} domain={domain} />
        ))}
      </span>,
    );
  }
  if (parts.length === 0) return null;
  return (
    <div data-part="step-evidence" className="flex min-w-0 flex-col gap-2">
      {parts}
    </div>
  );
}

function StepRow({ step, note }: { step: RunStep; note: string | null }) {
  const query = step.evidence?.query;
  return (
    <li data-part="run-step" data-status={step.status} className="flex min-w-0 items-start gap-2.5">
      <StepIcon status={step.status} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <p className="min-w-0 text-ui leading-[21px] text-foreground-secondary">
            <span className="sr-only">{STATUS_WORD[step.status]}: </span>
            <span data-part="step-words" className={step.status === "active" ? "font-[520] text-foreground" : undefined}>
              {step.words}
            </span>
            {query ? <span className="text-foreground-muted">: {query}</span> : null}
          </p>
          {note ? (
            <span data-part="step-note" className="shrink-0 whitespace-nowrap text-meta font-[430] leading-[21px] text-foreground-muted tabular-nums">
              {note}
            </span>
          ) : null}
        </div>
        <StepEvidenceRow evidence={step.evidence} />
      </div>
    </li>
  );
}

export function RunSteps({ steps, note = null, live = true }: { steps: readonly RunStep[]; note?: string | null; live?: boolean }) {
  // The note sits on the step being worked on: the latest active one.
  let noteAt = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i]!.status === "active") {
      noteAt = i;
      break;
    }
  }
  return (
    <div data-part="run-steps" role={live ? "status" : undefined} aria-live={live ? "polite" : undefined}>
      <ol className="flex flex-col gap-2.5">
        {steps.map((step, i) => (
          <StepRow key={step.id} step={step} note={i === noteAt ? note : null} />
        ))}
      </ol>
    </div>
  );
}

export function StepsLine({ steps, defaultOpen = false }: { steps: readonly RunStep[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const summary = stepsSummary(steps);
  if (!summary) return null;
  return (
    <div data-part="steps-line" className="flex flex-col gap-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-fit cursor-pointer items-center gap-1 rounded-md text-meta leading-[18px] text-foreground-muted transition-colors duration-150 hover:text-foreground-secondary"
      >
        <span>{summary}</span>
        <ChevronIcon size={13} strokeWidth={2.1} aria-hidden className={open ? "rotate-90 transition-transform duration-150" : "transition-transform duration-150"} />
      </button>
      {open && <RunSteps steps={steps} live={false} />}
    </div>
  );
}
```

Note the class strings that hold a custom `text-*` role and a colour together are written plain, never through `cn()` (tailwind-merge strips custom `text-*` roles); `cn()` above only merges size and radius classes.

- [ ] **Step 4: Run to verify they pass, and the thread-next guard stays green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next/__tests__/run-steps.test.tsx src/components/thread-next/__tests__/thread-next-guard.test.ts src/app/__tests__/design-token-drift.test.ts`
Expected: PASS (no colour literal, no blur class, no palette colour). If the guard rejects an arbitrary size class (`h-[50px]`, `w-[28px]`), read its rule and use the nearest scale it allows (`h-12.5`, `w-7`), updating the test's class assertions to match.

- [ ] **Step 5: Commit**

```bash
git add src/components/thread-next/run-steps.tsx src/components/thread-next/__tests__/run-steps.test.tsx
git commit -m "feat(steps): RunSteps and StepsLine — checkpoints with cover chips at the old rail's size, then one folded line

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 14: Steps through the thread's types — a stored turn's, a failed run's, the active run's

**Files:**
- Modify: `src/components/thread/thread-turn.tsx` (`LiveRun` ~L107-148; `ThreadTurnProps` ~L150-178)
- Modify: `src/components/thread/persisted-thread-stream.tsx` (the persisted `<ThreadTurn …>` ~L173)
- Modify: `src/components/app/home/rehydrate-thread.ts` (`RehydrateMessage` ~L22-32; `RehydrateTurn` ~L94-112; `orderedTurns` ~L121-153)
- Modify: `src/components/app/home/use-active-run.ts` (`ActiveRun` ~L35-80; `RunCandidate` ~L85-120; `normalize` ~L126)
- Test: `src/components/app/home/__tests__/rehydrate-thread.test.ts` (append); `src/components/app/home/__tests__/use-active-run.test.ts` (append)

**Interfaces:**
- Consumes: `parseRunSteps`, `parseStoredRun`, `RunStep` (Task 1); `body.steps` / `body.run` as `loadMessages` returns them (Task 4).
- Produces: `LiveRun.steps?: readonly RunStep[]`, `LiveRun.startedAt?: number | null`, `LiveRun.videoRun?: { analysisId: string; startedAt: number } | null`; `ThreadTurnProps.steps?: readonly RunStep[]`; `RehydrateMessage.steps?: unknown`, `RehydrateMessage.run?: unknown`; `RehydrateTurn.steps?: RunStep[]` — the turn's first answer's stored steps, else (owner §0.5) the steps of a run kept as failed on its question when no answer followed; `ActiveRun.steps: readonly RunStep[]`, `ActiveRun.startedAt: number | null`, `ActiveRun.videoRun: { analysisId: string; startedAt: number } | null` (the same three, optional, on `RunCandidate`).

Plumbing only: nothing draws these until Task 15, so this task changes nothing on screen.

- [ ] **Step 1: Write the failing tests**

Append to `src/components/app/home/__tests__/rehydrate-thread.test.ts` (with `orderedTurns` already imported there):

```ts
describe("a turn's steps (spec 2026-12-07 §1.3, §0.5)", () => {
  const md = (text: string) => ({ type: "markdown", props: { text } });
  const steps = [{ id: "tool:1:0", words: "Searched the web", status: "done" }];
  const failedSteps = [
    { id: "find", words: "Looked through proven videos", status: "done" },
    { id: "write", words: "Writing hooks on its shape", status: "failed" },
  ];

  it("come from the turn's first answer that stored them; a turn without any has none", () => {
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("when should I post?")] },
      { id: "a1", role: "assistant", blocks: [md("Mornings.")], steps },
      { id: "a2", role: "assistant", blocks: [md("Want a plan?")], steps: [{ id: "x", words: "Other", status: "done" }] },
      { id: "u2", role: "user", blocks: [md("thanks")] },
      { id: "a3", role: "assistant", blocks: [md("Any time.")] },
    ]);
    expect(turns[0]!.steps).toEqual(steps);
    expect(turns[1]).not.toHaveProperty("steps");
  });

  it("a run kept as failed on its question, with no answer: the steps it reached, the cross where it stopped", () => {
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("3 hooks on meal prep")], run: { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: failedSteps, ended: "failed" } },
    ]);
    expect(turns[0]!.blocks).toEqual([]);
    expect(turns[0]!.steps).toEqual(failedSteps);
  });

  it("a run still going (not ended), or one whose answer came after all, never shows the question's own list", () => {
    const going = orderedTurns([{ id: "u1", role: "user", blocks: [md("q")], run: { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: failedSteps } }]);
    expect(going[0]).not.toHaveProperty("steps");
    const answered = orderedTurns([
      { id: "u1", role: "user", blocks: [md("q")], run: { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: failedSteps, ended: "failed" } },
      { id: "a1", role: "assistant", blocks: [md("Here.")], steps },
    ]);
    expect(answered[0]!.steps).toEqual(steps);
  });

  it("malformed stored steps or runs are dropped, never thrown", () => {
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("q")], run: "nope" },
      { id: "a1", role: "assistant", blocks: [md("a")], steps: "nope" },
    ]);
    expect(turns[0]).not.toHaveProperty("steps");
  });
});
```

Append to `src/components/app/home/__tests__/use-active-run.test.ts` (add `vi` to its `vitest` import):

```ts
describe("the active run's steps", () => {
  it("a candidate's steps, start and video run reach the active run; absent ones read as none", () => {
    const step = { id: "find", words: "Looking through proven videos", status: "active" as const };
    const { result } = renderHook(() =>
      useActiveRun([{ skill: "hooks", isStreaming: true, stop: vi.fn(), reset: vi.fn(), steps: [step], startedAt: 5, videoRun: { analysisId: "an-1", startedAt: 5 } }]),
    );
    expect(result.current.activeRun!.steps).toEqual([step]);
    expect(result.current.activeRun!.startedAt).toBe(5);
    expect(result.current.activeRun!.videoRun).toEqual({ analysisId: "an-1", startedAt: 5 });
    const bare = renderHook(() => useActiveRun([{ skill: "chat", isStreaming: true, stop: vi.fn(), reset: vi.fn() }]));
    expect(bare.result.current.activeRun!.steps).toEqual([]);
    expect(bare.result.current.activeRun!.startedAt).toBeNull();
    expect(bare.result.current.activeRun!.videoRun).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/rehydrate-thread.test.ts src/components/app/home/__tests__/use-active-run.test.ts`
Expected: FAIL — no `steps` on turns; `activeRun.steps` is `undefined`.

- [ ] **Step 3: The thread's types**

`src/components/thread/thread-turn.tsx`: import `type { RunStep } from '@/lib/tools/run-steps';` and add to `LiveRun`, after `evidence?: …;`:

```ts
  /**
   * The run's checkpoints so far (spec 2026-12-07 §3): its `run-step` frames; a run left and come back
   * to, its left run's (this tab) or its question row's (a reload). The new look's wait draws them. Not
   * `step`, the chat's live line below.
   */
  steps?: readonly RunStep[];
  /** When the run began, for a wait drawn after the send (a reopened chat): its "about N s" counts from it. */
  startedAt?: number | null;
  /** A video test reopened mid-run: its running card (`VideoRunning`) in the wait's place. */
  videoRun?: { analysisId: string; startedAt: number } | null;
```

and to `ThreadTurnProps`, after `blockOrigins?: …;`:

```ts
  /**
   * A stored turn's steps (its answer's `body.steps`; a run kept as failed with no answer, its question's):
   * the new look draws them above the answer, folded to one line, or open when one failed.
   */
  steps?: readonly RunStep[];
```

`src/components/thread/persisted-thread-stream.tsx`: on the persisted `<ThreadTurn` (inside `persistedTurns.map`), after `blockOrigins={turn.blockOrigins}`, add `steps={turn.steps}`.

- [ ] **Step 4: A stored turn's steps**

`src/components/app/home/rehydrate-thread.ts`: import `{ parseRunSteps, parseStoredRun, type RunStep } from "@/lib/tools/run-steps"`; add to `RehydrateMessage` after `blocks?: RehydrateBlock[];`:

```ts
  /** An answer's stored steps (`body.steps`, spec 2026-12-07 §1.3), unparsed off the wire. */
  steps?: unknown;
  /** A question's run (`body.run`, spec 2026-12-07 §4), unparsed off the wire. */
  run?: unknown;
```

to `RehydrateTurn` after `blockOrigins?: BlockOrigin[];`:

```ts
  /**
   * The turn's steps: its first answer's that stored any; with no answer, a run kept as failed on its
   * question (the steps it reached, the cross where it stopped: owner 2026-12-07 §0.5). Absent for a
   * turn with none.
   */
  steps?: RunStep[];
```

In `orderedTurns`, below `let current: BuildingTurn | null = null;` add:

```ts
  // The turns whose steps came from an answer: a later answer's never replace them.
  const answered = new Set<BuildingTurn>();
```

in the `if (m.role === "user")` branch, replace `turns.push(current);` with:

```ts
      // A run kept as failed on its question (it ended with no answer): the steps it reached. An answer
      // that follows after all brings its own, which win (below).
      const run = parseStoredRun(m.run);
      if (run?.ended && run.steps.length > 0) current.steps = run.steps;
      turns.push(current);
```

and in the `else` branch, right after `current.blocks.push(...blocks);`:

```ts
      if (!answered.has(current)) {
        const steps = parseRunSteps(m.steps);
        if (steps.length > 0) {
          current.steps = steps;
          answered.add(current);
        }
      }
```

- [ ] **Step 5: The active run's steps**

`src/components/app/home/use-active-run.ts`: import `type { RunStep } from '@/lib/tools/run-steps';`; add to `ActiveRun` after `evidence`:

```ts
  /** The run's steps (spec 2026-12-07 §3). Empty for a stream that has none yet. */
  steps: readonly RunStep[];
  /** When the run began, for a wait drawn after the send (a reopened chat); null: from the send. */
  startedAt: number | null;
  /** A video test reopened mid-run: its running card. */
  videoRun: { analysisId: string; startedAt: number } | null;
```

to `RunCandidate` after `evidence?: …;`:

```ts
  steps?: readonly RunStep[];
  startedAt?: number | null;
  videoRun?: { analysisId: string; startedAt: number } | null;
```

and to `normalize`, after `evidence: c.evidence ?? null,`:

```ts
    steps: c.steps ?? NO_STEPS,
    startedAt: c.startedAt ?? null,
    videoRun: c.videoRun ?? null,
```

with, above `normalize`:

```ts
/** No steps: one array, so a run without any does not hand a new one down each render. */
const NO_STEPS: readonly RunStep[] = [];
```

- [ ] **Step 6: Run to verify they pass, and the thread suites stay green**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/rehydrate-thread.test.ts src/components/app/home/__tests__/use-active-run.test.ts src/components/thread src/components/thread-next`
Expected: PASS (nothing draws the new fields yet).

- [ ] **Step 7: Typecheck, then commit**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

```bash
git add src/components/thread/thread-turn.tsx src/components/thread/persisted-thread-stream.tsx src/components/app/home/rehydrate-thread.ts src/components/app/home/use-active-run.ts src/components/app/home/__tests__/rehydrate-thread.test.ts src/components/app/home/__tests__/use-active-run.test.ts
git commit -m "feat(steps): a turn's steps through the thread's types — stored, failed, active

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 15: The thread waits on steps, never on an outline, and folds them once the answer is in

**Files:**
- Modify: `src/components/thread-next/thread-turn-next.tsx` (imports ~L51-108; `useUsualNote` ~L466-486; `RunWait` ~L488-513; `ThreadTurnNext` ~L556-692)
- Test: `src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx` (the `while a run is live` describe ~L849-1100; the account-read landing test ~L1289; append a describe)

**Interfaces:**
- Consumes: `RunSteps`, `StepsLine` (Task 13); `LiveRun.steps / startedAt / videoRun`, `ThreadTurnProps.steps` (Task 14); `VideoRunning` (`./video-running`); the chat's live line (`live.step`, `stepWords`) as it is.
- Produces: the new look's wait is `VideoRunning` (a reopened video test), else `RunSteps` once a step exists, else today's line (`RunStatus`: the chat's step words or the run's stage words, "Thinking" before a run is named) with what it reads under it; never an `AnswerOutline`. After the wait the steps sit above the answer: open while a step works, on a live error, or when a stored step failed; else folded (`StepsLine`). The chat's live line under words already written shows only when there is no list (decision 22).

- [ ] **Step 1: Update the turn tests to the new wait, and add the steps' tests**

In `src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx` add `import type { RunStep } from "@/lib/tools/run-steps";` to the imports. In `describe("while a run is live")`:

Replace the test `a hooks run shows the pack's outline, its line "Writing hooks", no card rows and no chips; then the card` (~L853-889) with:

```tsx
  it("a hooks run with no step yet waits on its line \"Writing hooks\": no outline, no card, no chips; then the card", () => {
    const live = { skill: "hooks" as const, isStreaming: true, stages: [{ name: "Generating", status: "active" as const }] };
    const { container, rerender } = renderTurn({ userTurn: ASK, blocks: [runHeader("hooks"), preamble, ...MEAL_PREP_HOOKS], live });
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Writing hooks");
    expect(status).toHaveTextContent("about 20 s");
    // No result card, outline or skeleton while a run works (owner 2026-12-07).
    expect(outline()).toBeNull();
    expect(cards(container)).toHaveLength(0);
    expect(container.querySelectorAll("li")).toHaveLength(0);
    expect(gauges()).toHaveLength(0);
    expect(screen.queryByText(HOOK_1)).toBeNull();
    expect(screen.queryByRole("button", { name: /Simulate all/ })).toBeNull();
    expect(screen.queryByText("On it, generating a few angles.")).toBeNull();
    expect(screen.queryByTestId("followup-row")).toBeNull();
    expectNoNarration();

    // The stages are done: the card comes in while the stream stays open for the closing line.
    rerender({
      userTurn: ASK,
      blocks: [runHeader("hooks"), preamble, ...MEAL_PREP_HOOKS],
      live: { ...live, stages: [{ name: "Generating", status: "done" }] },
    });
    expect(screen.queryByRole("status")).toBeNull();
    expect(outline()).toBeNull();
    expect(cards(container)).toHaveLength(1);
    expect(gauges()).toHaveLength(3);
    expect(screen.getByText("3 hooks")).toBeInTheDocument();
    expect(screen.queryByText("On it, generating a few angles.")).toBeNull();

    rerender({ userTurn: ASK, blocks: [runHeader("hooks"), preamble, ...MEAL_PREP_HOOKS, md(OUTRO)], live: { ...live, isStreaming: false, stages: [] } });
    expect(cards(container)).toHaveLength(1);
    expect(screen.getByTestId("followup-row")).toBeInTheDocument();
    expectNoNarration();
  });
```

Replace the test `what the run reads shows under the line, its headline word for word` (~L908-922) with:

```tsx
  it("before its first step, what the run reads shows under the line, its headline word for word; no outline", () => {
    const evidence = {
      headline: "Reading 3 real videos matched to this subject",
      items: [1, 2, 3].map((n) => ({ kind: "video" as const, image: `/covers/c${n}.jpg`, label: `creator_${n}`, metric: `${n}K views` })),
    };
    renderTurn({
      userTurn: ASK,
      blocks: [runHeader("hooks")],
      live: { skill: "hooks", isStreaming: true, stages: [{ name: "Finding proven outliers", status: "done" }], evidence },
    });
    expect(outline()).toBeNull();
    expect(screen.getByText("Reading 3 real videos matched to this subject")).toBeInTheDocument();
    expect(document.querySelectorAll('[data-part="evidence-cover"] img')).toHaveLength(3);
    expect(screen.queryByText(/creator_/)).toBeNull();
  });
```

In `stages done but no card in yet: …` (~L944) and `a fresh dispatch with no stages yet is live too` (~L951), replace `expect(outline("pack")).not.toBeNull();` with `expect(outline()).toBeNull();`, and rename the first `stages done but no card in yet: the line stays, no outline, no chips (never an empty flash)`.

Replace the `it.each([…])("a live %s run says \"%s\"", …)` block (~L957-980) with:

```tsx
  it.each([
    ["ideas", "Finding ideas", "about 30 s"],
    ["script", "Writing your script", "about 30 s"],
    ["remix", "Reworking the video", null],
    ["account", "Reading your account", null],
    ["explore", "Scanning for outliers", null],
    // Not one of the named runs: the honest "Thinking" (never "Testing your video").
    ["test", "Thinking", null],
    ["predict", "Thinking", null],
  ] as const)("a live %s run with no step yet says \"%s\", and draws no card and no outline", (skill, words, note) => {
    const { container } = renderTurn({ userTurn: "go", blocks: [md("preamble text")], live: { skill, isStreaming: true, stages: [] } });
    expect(screen.getByRole("status")).toHaveTextContent(new RegExp(`^${words}${note ?? ""}$`));
    expect(outline()).toBeNull();
    expect(cards(container)).toHaveLength(0);
    expect(screen.queryByText("preamble text")).toBeNull();
    expect(screen.queryByText(/Testing/)).toBeNull();
  });
```

Replace `the account read's outline takes the real profile, then the posts, as they land (loading audit L5)` (~L982-998) with:

```tsx
  it("the account read's steps take its profile picture, then its posts, as they land", () => {
    const finding: RunStep = { id: "profile", words: "Finding your profile", status: "active" };
    const found: RunStep = { id: "profile", words: "Found your profile", status: "done", evidence: { items: [{ kind: "profile", image: "/fixtures/me.jpg", label: "nia.tests", metric: "12K followers" }] } };
    const reading: RunStep = { id: "posts", words: "Reading your recent posts", status: "active" };
    const read: RunStep = { id: "posts", words: "Read your recent posts", status: "done", evidence: { items: [{ kind: "frame", image: "/fixtures/p0.jpg", idx: 0 }, { kind: "frame", image: "/fixtures/p1.jpg", idx: 1 }] } };
    const live = (steps: RunStep[]) => ({ skill: "account" as const, isStreaming: true, stages: [], steps });
    const { rerender } = renderTurn({ userTurn: "Read my account", blocks: [], live: live([finding, reading]) });
    expect(screen.getByRole("status")).toHaveTextContent("Finding your profile");
    rerender({ userTurn: "Read my account", blocks: [], live: live([found, reading]) });
    expect(screen.getByRole("status")).toHaveTextContent("@nia.tests · 12K followers");
    rerender({ userTurn: "Read my account", blocks: [], live: live([found, read]) });
    const rows = document.querySelectorAll('[data-part="run-step"]');
    expect(rows[1]!.querySelectorAll('[data-part="step-cover"] img')).toHaveLength(2);
    expect(outline()).toBeNull();
  });
```

In `a guessed ask whose prose streamed, then the run is named: …` (~L1032) and `a typed ask, then the run is named: …` (~L1047), replace `expect(outline("pack")).not.toBeNull();` with `expect(outline()).toBeNull();`, and change "the run's outline" to "the run's wait" in both names. In `it.each(…)("%s with every stage done and no card yet: the outline only", …)` (~L1079), replace `expect(outline("pack")).not.toBeNull();` with `expect(outline()).toBeNull();` and rename it `… the line only`.

In `the account read waits on its card's outline, then its card's parts come in one after another, the chips 3 after` (~L1289), replace `expect(container.querySelector('[data-outline="account"]')).not.toBeNull();` with `expect(container.querySelector("[data-outline]")).toBeNull();` and rename it `the account read waits on its line, then its card's parts come in one after another, the chips 3 after`.

Append a new describe at the end of the file:

```tsx
describe("the run's steps (spec 2026-12-07 §3)", () => {
  const FOUND: RunStep = { id: "find", words: "Looked through proven videos", status: "done" };
  const PICKED: RunStep = { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", image: "https://cdn.example/c.jpg", metric: "2.1M views" } } };
  const WRITING: RunStep = { id: "write", words: "Writing hooks on its shape", status: "active" };
  const WROTE: RunStep = { id: "write", words: "Wrote hooks on its shape", status: "done" };
  const rows = () => [...document.querySelectorAll<HTMLElement>('[data-part="run-step"]')];

  it("while the run works: its steps replace the line, the note on the working step only; no outline, no card, no evidence row", () => {
    const evidence = { headline: "Reading 1 real video", items: [{ kind: "video" as const, image: "/covers/c1.jpg", label: "creator_1", metric: "1K views" }] };
    renderTurn({ userTurn: ASK, blocks: [runHeader("hooks")], live: { skill: "hooks", isStreaming: true, stages: [{ name: "Generating", status: "active" }], evidence, steps: [FOUND, PICKED, WRITING] } });
    expect(rows().map((r) => r.dataset.status)).toEqual(["done", "done", "active"]);
    expect(screen.getByRole("status")).toHaveTextContent("Picked the video to build on");
    expect(document.querySelector('[data-part="run-status"]')).toBeNull();
    expect(rows()[2]!.querySelector('[data-part="step-note"]')).toHaveTextContent("about 20 s");
    expect(rows()[0]!.querySelector('[data-part="step-note"]')).toBeNull();
    // What a run touched is on its steps: the evidence frame draws nothing more.
    expect(document.querySelector('[data-part="evidence"]')).toBeNull();
    expect(document.querySelector("[data-outline]")).toBeNull();
    expect(cards()).toHaveLength(0);
  });

  it("once the cards are in: one line above the card, 'Built on @nia.makes · 3 steps'; a tap reopens the list in place", () => {
    renderTurn({ userTurn: ASK, blocks: [runHeader("hooks"), ...MEAL_PREP_HOOKS], live: { skill: "hooks", isStreaming: true, stages: [{ name: "Generating", status: "done" }], steps: [FOUND, PICKED, WROTE] } });
    const line = screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" });
    expect(line).toHaveAttribute("aria-expanded", "false");
    expect(rows()).toHaveLength(0);
    expect(cards()).toHaveLength(1);
    expect(line.compareDocumentPosition(cards()[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(line);
    expect(rows().map((r) => r.querySelector('[data-part="step-words"]')!.textContent)).toEqual([
      "Looked through proven videos",
      "Picked the video to build on",
      "Wrote hooks on its shape",
    ]);
  });

  it("a reloaded turn draws its stored steps as the one line; a turn stored without steps draws none", () => {
    const { unmount } = renderTurn({ userTurn: ASK, blocks: HOOKS_TURN, steps: [FOUND, PICKED, WROTE] });
    expect(screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" })).toBeInTheDocument();
    unmount();
    renderTurn({ userTurn: ASK, blocks: HOOKS_TURN });
    expect(document.querySelector('[data-part="steps-line"]')).toBeNull();
  });

  it("a stored run that failed with no answer (owner §0.5): its steps open, the cross where it stopped, no wait", () => {
    const failed: RunStep = { ...WRITING, status: "failed" };
    renderTurn({ userTurn: ASK, blocks: [], steps: [FOUND, PICKED, failed] });
    expect(rows().map((r) => r.dataset.status)).toEqual(["done", "done", "failed"]);
    expect(screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a chat answer begun before its search ended: the list stays open while a step works, the live line under the words gives way to it, then it folds", () => {
    const searching: RunStep = { id: "tool:1:0", words: "Searching the web", status: "active", evidence: { query: "best time to post" } };
    const searched: RunStep = { ...searching, words: "Searched the web", status: "done" };
    const read: RunStep = { id: "tool:1:0:read", words: "Read these pages", status: "done", evidence: { pages: ["later.com"] } };
    const live = (steps: RunStep[], step: { kind: "web"; detail: string } | null) => ({ skill: "chat" as const, isStreaming: true, stages: [], steps, step });
    const { rerender } = renderTurn({ userTurn: "when should I post?", blocks: [md("Let me check.")], live: live([searching], { kind: "web", detail: "best time to post" }) });
    expect(rows()).toHaveLength(1);
    expect(document.querySelector(".md")).toHaveTextContent("Let me check.");
    // One place says what it is doing: the list, not also the live line under the words.
    expect(screen.getAllByText(/Searching the web/)).toHaveLength(1);
    rerender({ userTurn: "when should I post?", blocks: [md("Let me check. Mornings.")], live: live([searched, read], null) });
    expect(rows()).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Searched the web · 2 steps" })).toBeInTheDocument();
  });

  it("with no list (a run from before this change), the chat's live line under the words is as it was", () => {
    renderTurn({ userTurn: "when should I post?", blocks: [md("Let me check.")], live: { skill: "chat", isStreaming: true, stages: [], step: { kind: "web", detail: "best time to post" } } });
    expect(screen.getByRole("status")).toHaveTextContent("Searching the web: best time to post");
  });

  it("a failed run keeps its list open, the cross where it stopped, above the error", () => {
    renderTurn({
      userTurn: ASK,
      blocks: [],
      live: { skill: "hooks", isStreaming: false, stages: [], error: "boom", onRetry: vi.fn(), steps: [FOUND, { ...WRITING, status: "failed" }] },
    });
    expect(rows().map((r) => r.dataset.status)).toEqual(["done", "failed"]);
    const alert = screen.getByRole("alert");
    expect(rows()[1]!.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a wait drawn after the send (a reopened chat) counts its usual length from the run's own start", () => {
    vi.useFakeTimers({ now: new Date("2026-12-07T10:00:00Z") });
    try {
      renderTurn({ userTurn: ASK, blocks: [], live: { skill: "hooks", isStreaming: true, stages: [], startedAt: Date.now() - 45_000, steps: [WRITING] } });
      expect(document.querySelector('[data-part="step-note"]')).toHaveTextContent("taking longer");
    } finally {
      vi.useRealTimers();
    }
  });

  it("a video test reopened mid-run draws its running card in the wait's place", () => {
    renderTurn({ userTurn: "take.mp4", blocks: [], live: { skill: "test", isStreaming: true, stages: [], videoRun: { analysisId: "an-1", startedAt: Date.now() - 41_000 } } });
    expect(screen.getByRole("link", { name: /Watch it run/ })).toBeInTheDocument();
    expect(screen.queryByText("Thinking")).toBeNull();
  });
});
```

(`HOOKS_TURN`, `MEAL_PREP_HOOKS`, `runHeader`, `md`, `ASK`, `cards` are the file's existing fixtures and helpers. Before writing the video test, read `video-running.tsx` for its link's accessible name and match it.)

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx`
Expected: FAIL — outlines are still drawn while a run works; no `run-step` rows; no folded line.

- [ ] **Step 3: The wait is the steps (or the line before the first), and the steps follow the answer**

`src/components/thread-next/thread-turn-next.tsx` — imports: remove `import { AnswerOutline } from "./answer-outline";`; drop `outlineOf` from the `run-status` import (it becomes `import { USUAL_S, fieldWaitWords, statusWords, usualNote } from "@/lib/thread-next/run-status";`); add:

```ts
import type { RunStep } from "@/lib/tools/run-steps";
import { RunSteps, StepsLine } from "./run-steps";
import { VideoRunning } from "./video-running";
```

Below `const EMPTY: GaugeState = …;` add:

```ts
/** No steps: one array, so a turn without any does not draw a new one each render. */
const NO_STEPS: readonly RunStep[] = [];
```

Replace `useUsualNote` and `RunWait` (~L466-513) with:

```tsx
/**
 * The usual length's note (§4.2), from the seconds since the wait began — the send, or the run's own
 * start when the wait is drawn later (a reopened chat): one timer, set for the one moment the note
 * changes ("about 20 s" to "taking longer", past twice the usual length in whole seconds), and none for
 * a run whose length is not known. No counting clock (rulings 4).
 */
function useUsualNote(skill: string, startedAt?: number | null): string | null {
  const [since] = useState(() => startedAt ?? Date.now());
  const [elapsedS, setElapsedS] = useState(() => Math.max(0, Math.floor((Date.now() - since) / 1000)));
  const usual = USUAL_S[skill];
  useEffect(() => {
    if (usual === undefined) return;
    const changeAtS = 2 * usual + 1;
    if (elapsedS >= changeAtS) return;
    const timer = setTimeout(
      () => setElapsedS(Math.floor((Date.now() - since) / 1000)),
      Math.max(0, since + changeAtS * 1000 - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [usual, elapsedS, since]);
  return usualNote(skill, elapsedS);
}

/**
 * The wait under the label (spec 2026-12-07 §1.1): the run's steps as they arrive, the usual length on
 * the working one; before the first step, the one line that says what the run is doing (the chat's step
 * words, step progress §4.6, or the run's stage words; "Thinking" before it is named), with what it reads
 * under it. Never a result card, outline or skeleton (owner 2026-12-07). A video test reopened mid-run
 * draws its own running card instead. Mounted from the send until the answer shows.
 */
function RunWait({
  skill,
  stages,
  evidence,
  step = null,
  steps,
  startedAt,
  videoRun,
}: {
  skill: string;
  stages: readonly StageState[];
  evidence: RunEvidence | null | undefined;
  /** The chat's step (step progress §4.6): its words replace "Thinking" while the run is not named. */
  step?: ActiveStep | null;
  steps: readonly RunStep[];
  startedAt?: number | null;
  videoRun?: { analysisId: string; startedAt: number } | null;
}) {
  const note = useUsualNote(skill, startedAt);
  if (videoRun) return <VideoRunning file={null} analysisId={videoRun.analysisId} startedAt={videoRun.startedAt} />;
  if (steps.length > 0) return <RunSteps steps={steps} note={note} />;
  return (
    <>
      <RunStatus words={step ? stepWords(step) : statusWords(skill, stages)} note={note} />
      <EvidenceRow evidence={evidence} />
    </>
  );
}
```

In `ThreadTurnNext`: the props become

```tsx
export function ThreadTurnNext({
  userTurn,
  blocks,
  live,
  blockOrigins,
  steps: storedSteps,
  showFollowups = true,
  offerResume = false,
}: ThreadTurnProps) {
```

after `const retryCutOff = useOncePerBurst(live?.onRetry);` add:

```tsx
  // The run's steps: the live run's, else the stored turn's (its answer's `body.steps`, or a run kept as
  // failed on its question). After the wait they stay open while one still works, on a live error, or
  // when one failed (the cross shows where the run stopped); else they fold to one line (spec §1.3).
  const steps = live?.steps ?? storedSteps ?? NO_STEPS;
  const stepsActive = steps.some((s) => s.status === "active");
  const stepsOpen = stepsActive || hasError || steps.some((s) => s.status === "failed");
```

`hasAssistantContent` becomes:

```tsx
  const hasAssistantContent = shown.length > 0 || waitFor !== null || hasError || steps.length > 0;
```

and the two lines inside `<NextAssistantTurn>`

```tsx
          {hasError && !cutOff && <RunError live={live} skill={skill} />}
          {waitFor !== null && <RunWait skill={waitFor} stages={stages} evidence={live?.evidence} step={step} />}
```

become:

```tsx
          {waitFor !== null ? (
            <RunWait
              skill={waitFor}
              stages={stages}
              evidence={live?.evidence}
              step={step}
              steps={steps}
              startedAt={live?.startedAt}
              videoRun={live?.videoRun}
            />
          ) : steps.length > 0 ? (
            stepsOpen && stepsActive ? (
              <RunSteps steps={steps} note={null} />
            ) : (
              <StepsLine steps={steps} defaultOpen={stepsOpen} />
            )
          ) : null}
          {hasError && !cutOff && <RunError live={live} skill={skill} />}
```

(A list still working is the live region; a finished one that stays open — a failure — is the folded line, open, so a tap can fold it.)

The live line under words already written becomes the fallback where there is no list (decision 22): replace `{writing && step ? (` with `{writing && step && steps.length === 0 ? (`.

Update the file's header comment bullet "→ while the run is live …" to: "→ while the run is live (spec 2026-12-07 §1.1): its steps as they arrive (`RunSteps`), or before the first one the line that says what it is doing ("Thinking" before the run is named, the chat's step words while it searches); never a card, outline or skeleton. A plain chat answer's text as it streams, word by word (`StreamedAnswer`); once the answer is in, the steps fold to one line above it (`StepsLine`), open while one works or when one failed".

After the edit, `grep -n "RunEvidence\|AnswerOutline\|outlineOf" src/components/thread-next/thread-turn-next.tsx` prints `RunEvidence` only (still used by `RunWait`).

- [ ] **Step 4: Run to verify they pass, with the thread-next suites**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread-next src/components/thread`
Expected: PASS. (`answer-outline.test.tsx` still tests the unused component; decision 15 keeps it until the owner OKs deleting it.)

- [ ] **Step 5: Typecheck, then commit**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

```bash
git add src/components/thread-next/thread-turn-next.tsx src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx
git commit -m "feat(steps): the thread waits on the run's steps, never an outline, and folds them over the answer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 16: The composer — live steps, and coming back mid-run (this tab, a reload, a failed run)

**Files:**
- Modify: `src/components/app/home/composer.tsx` (the react import ~L39; module helpers below `REOPENED_POLL_MS` ~L387; before the stream hooks ~L939; the seven hook calls ~L941-988; `ReopenedWait` ~L1007-1023; the seven candidates in `useActiveRun([…])` ~L1025-1079; after the `lastUserTurnRef` effect ~L1270-1273; the reopen check in `loadPersistedBlocks` ~L1694-1731; the reopen poll's tick ~L2127; `liveTurn` ~L4211)
- Test: `src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx` (the `a chat reopened while its run still goes on, on the server` describe ~L1051-1253; append a describe)

**Interfaces:**
- Consumes: `leaveRun`, `leftRunFor`, `subscribeLeftRuns`, `LeftRunSink` (Task 12); `LeftRunHandoff`, the hooks' `streamOpts` and `steps` (Task 12); `parseStoredRun`, `StoredRun`, `RunStep` (Task 1); `ActiveRun.steps / startedAt / videoRun`, `LiveRun.*` (Task 14); the wait and the open-failed rule (Task 15); a question row's `run` on `/api/threads/open` (Tasks 4-10).
- Produces: each run's steps reach the live turn; a run let go (thread switch, or the composer unmounting as the creator leaves /home) under the new look writes its steps into `left-runs`, keyed by the chat it was sent in; a reopened chat's wait draws the left run's steps, else the question row's `run` (skill, steps, start), refreshed by the 3-second poll; a run kept as failed ends the wait and draws its steps with the cross (owner §0.5); a reopened video test draws `VideoRunning`.

- [ ] **Step 1: Write the failing tests**

In `src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx` add `import { forgetLeftRuns } from "@/lib/thread-next/left-runs";` to the imports.

Append a describe for the live steps:

```tsx
describe("the run's steps (spec 2026-12-07 §3)", () => {
  /** A stream the test writes into: `push` a frame, `end` it. */
  function heldStream() {
    const encoder = new TextEncoder();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    return {
      response: { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response,
      push: (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)),
      end: () => controller.close(),
    };
  }
  const SEARCHING = { id: "tool:1:0", words: "Searching the web", status: "active", evidence: { query: "best time to post on TikTok" } };
  const SEARCHED = { ...SEARCHING, words: "Searched the web", status: "done" };
  const READ = { id: "tool:1:0:read", words: "Read these pages", status: "done", evidence: { pages: ["later.com"] } };

  it("a chat that searches the web shows its steps as they come, then folds them to one line above the answer, and the reload keeps it", async () => {
    const run = heldStream();
    streams["/api/tools/chat"] = () => run.response;
    await renderComposer();
    fireEvent.change(text(), { target: { value: "when should I post this week?" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    await settle();
    expect(threadText()).toContain("Thinking");

    // The live line first (chat step progress), then the checkpoint the recorder derived from it.
    await act(async () => {
      run.push("step", { id: "1:0", kind: "web", status: "active", detail: "best time to post on TikTok" });
    });
    await waitFor(() => expect(threadText()).toContain("Searching the web: best time to post on TikTok"));
    await act(async () => {
      run.push("run-step", SEARCHING);
    });
    await waitFor(() => expect(document.querySelectorAll('[data-part="run-step"]')).toHaveLength(1));
    expect(threadText()).not.toContain("Thinking");

    await act(async () => {
      run.push("step", { id: "1:0", kind: "web", status: "done" });
      run.push("run-step", SEARCHED);
      run.push("run-step", READ);
      run.push("token", { delta: "Weekday mornings." });
    });
    await waitFor(() => expect(threadText()).toContain("Weekday mornings."));
    expect(screen.getByRole("button", { name: "Searched the web · 2 steps" })).toHaveAttribute("aria-expanded", "false");

    // The route stores the answer with its steps; the fold reads them back.
    threadFixture = {
      ...historyThread(),
      messages: [...historyThread().messages, msg("u2", "user", "when should I post this week?"), { ...msg("m2", "assistant", "Weekday mornings."), steps: [SEARCHED, READ] }],
    };
    await act(async () => {
      run.push("done", {});
      run.end();
    });
    await settle();
    await waitFor(() => expect(screen.getByRole("button", { name: "Searched the web · 2 steps" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Searched the web · 2 steps" }));
    expect(threadText()).toContain("Read these pages");
  });
});
```

In `describe("a chat reopened while its run still goes on, on the server", …)`: change its `beforeEach(() => forgetRunsEndedHere());` to

```tsx
  beforeEach(() => {
    forgetRunsEndedHere();
    forgetLeftRuns();
  });
```

and rename the first test to `a question stored with no run on it (before runs were kept) waits on "Thinking", reads the chat again until the answer is in, then draws it once` — its body stays: rows written before this change still wait as they did. Then append, at the end of the describe (before its closing `});`, ~L1253):

```tsx
  // The run kept on the question row as it goes (spec 2026-12-07 §4, fix B).
  const STEPS_SO_FAR = [
    { id: "find", words: "Looked through proven videos", status: "done" },
    { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } },
    { id: "write", words: "Writing hooks on its shape", status: "active" },
  ];
  const STEPS_DONE = STEPS_SO_FAR.map((s) => (s.id === "write" ? { ...s, words: "Wrote hooks on its shape", status: "done" } : s));
  const STEPS_FAILED = STEPS_SO_FAR.map((s) => (s.id === "write" ? { ...s, status: "failed" } : s));
  const askedRun = (ago: number, run: Record<string, unknown> = {}) => ({
    ...asked(ago),
    run: { skill: "hooks", startedAt: new Date(Date.now() - ago).toISOString(), steps: STEPS_SO_FAR, ...run },
  });
  const stepRows = () => [...document.querySelectorAll<HTMLElement>('[data-part="run-step"]')];
  /** The hooks route's stream, held open: `push` a frame, `end` it. */
  function heldHooks() {
    const held = { push: (_e: string, _d: unknown) => {}, end: () => {} };
    streams["/api/tools/hooks"] = () => {
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          held.push = (event, data) => c.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
          held.end = () => c.close();
        },
      });
      return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
    };
    return held;
  }

  it("a question whose run is kept on it: the run's steps under it, followed at each read, then folded to one line above the answer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedRun(3_000)] };
      await renderComposer();
      await waitFor(() => expect(threadText()).toContain("Picked the video to build on"));
      expect(waiting()).toBe(false);
      expect(threadText()).toContain("about 20 s");
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);

      // The next read: the writing is done.
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedRun(6_000, { steps: STEPS_DONE })] };
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(threadText()).toContain("Wrote hooks on its shape"));

      // The route stores the answer with its steps; the next read brings it in, the steps folded.
      threadFixture = {
        ...historyThread(),
        messages: [...historyThread().messages, askedRun(9_000, { steps: STEPS_DONE }), { ...msg("m2", "assistant", "Three hooks for busy students."), steps: STEPS_DONE }],
      };
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(threadText()).toContain("Three hooks for busy students."));
      expect(screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" })).toHaveAttribute("aria-expanded", "false");
      expect(threadText()).not.toContain("Wrote hooks on its shape");
      expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a run kept as failed (owner §0.5): no wait; the steps it reached, open, the cross where it stopped", async () => {
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedRun(3_000, { steps: STEPS_FAILED, ended: "failed" })] };
    await renderComposer();
    await settle();
    expect(waiting()).toBe(false);
    expect(stepRows().map((r) => r.dataset.status)).toEqual(["done", "done", "failed"]);
    expect(screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" })).toHaveAttribute("aria-expanded", "true");
    expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
  });

  it("a run that fails while the chat waits on it: the next read ends the wait and draws its steps with the cross", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedRun(3_000)] };
      await renderComposer();
      await waitFor(() => expect(threadText()).toContain("Writing hooks on its shape"));
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedRun(6_000, { steps: STEPS_FAILED, ended: "failed" })] };
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(stepRows().map((r) => r.dataset.status)).toEqual(["done", "done", "failed"]));
      expect(screen.queryByText("about 20 s")).toBeNull();
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a Retry re-stamps the run: a question stored 3 min ago whose run began 5 s ago still waits, in its own words", async () => {
    threadFixture = {
      ...historyThread(),
      messages: [...historyThread().messages, { ...asked(3 * 60_000), run: { skill: "hooks", startedAt: new Date(Date.now() - 5_000).toISOString(), steps: [] } }],
    };
    await renderComposer();
    await waitFor(() => expect(threadText()).toContain("Writing hooks"));
    expect(waiting()).toBe(false);
  });

  it("a video test reopened mid-run draws its running card, not \"Thinking\"", async () => {
    threadFixture = {
      ...historyThread(),
      messages: [
        ...historyThread().messages,
        { ...askedWith("take.mp4", 60_000), run: { skill: "test", startedAt: new Date(Date.now() - 60_000).toISOString(), steps: [], analysisId: "an-1" } },
      ],
    };
    await renderComposer();
    expect(await screen.findByRole("link", { name: /Watch it run/ })).toBeInTheDocument();
    expect(waiting()).toBe(false);
  });

  it("left for another chat mid-run and back in this tab: the steps it reached while away (fix A)", async () => {
    const run = heldHooks();
    await renderComposer();
    await settle();
    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(1));
    await act(async () => {
      run.push("run-step", { id: "find", words: "Looking through proven videos", status: "active" });
    });
    await waitFor(() => expect(threadText()).toContain("Looking through proven videos"));

    // Leave for another chat; the run goes on and reaches two more steps while away.
    threadFixture = { threadId: "t2", messages: [msg("u9", "user", "another chat"), msg("m9", "assistant", "Another answer.")], simSeals: {} };
    act(() => useBoardStore.getState().switchThread());
    expect(await screen.findByText("Another answer.")).toBeInTheDocument();
    await act(async () => {
      run.push("run-step", { id: "find", words: "Looked through proven videos", status: "done" });
      run.push("run-step", { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(threadText()).not.toContain("Picked the video to build on");

    // Back: the question is stored with no answer yet, and no run on its row — only this tab holds the steps.
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, { ...msg("u2", "user", "meal prep"), created_at: new Date().toISOString() }] };
    act(() => useBoardStore.getState().switchThread());
    await waitFor(() => expect(threadText()).toContain("Picked the video to build on"));
    expect(threadText()).toContain("Looked through proven videos");
    expect(threadText()).not.toContain("Thinking");

    await act(async () => {
      run.end();
      await new Promise((r) => setTimeout(r, 20));
    });
  });

  it("left /home mid-run (the composer unmounts) and back: the steps it reached while away (fix A)", async () => {
    const run = heldHooks();
    const first = renderWithClient(<Composer />);
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(0));
    await screen.findByTestId("next-field-dock");
    await settle();
    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(1));
    await act(async () => {
      run.push("run-step", { id: "find", words: "Looking through proven videos", status: "active" });
    });
    await waitFor(() => expect(threadText()).toContain("Looking through proven videos"));

    // Off /home: the composer unmounts; its run goes on and reaches two more steps.
    first.unmount();
    await act(async () => {
      run.push("run-step", { id: "find", words: "Looked through proven videos", status: "done" });
      run.push("run-step", { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } });
      await new Promise((r) => setTimeout(r, 20));
    });

    // Back on /home: a new composer reads the chat (the question stored, no answer, no run on its row).
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, { ...msg("u2", "user", "meal prep"), created_at: new Date().toISOString() }] };
    await renderComposer();
    await waitFor(() => expect(threadText()).toContain("Picked the video to build on"));
    expect(threadText()).not.toContain("Thinking");

    await act(async () => {
      run.end();
      await new Promise((r) => setTimeout(r, 20));
    });
  });
```

(`asked`, `askedWith`, `waiting`, `ASK` are the describe's own helpers; `Composer`, `renderWithClient`, `useBoardStore`, `ensurePicked`, `msg`, `historyThread` the file's.)

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx`
Expected: FAIL — the composer passes no steps to the live turn; the reopened wait reads "Thinking" for every question (no steps, no video card); a failed run's steps are not drawn; the retried run's window has passed; the left run's steps never reach the returning chat.

- [ ] **Step 3: Module helpers and imports**

Add `useSyncExternalStore` to the `react` import (~L39). Add:

```ts
import { leaveRun, leftRunFor, subscribeLeftRuns, type LeftRunSink } from "@/lib/thread-next/left-runs";
import { parseStoredRun, type RunStep, type StoredRun } from "@/lib/tools/run-steps";
import type { LeftRunHandoff } from "@/hooks/queries/use-let-go-run";
```

Below `const REOPENED_POLL_MS = 3_000;` (~L387):

```ts
/** A reopened run's skill, as stored on its question, in the thread's display namespace; anything else waits as a chat. */
const TURN_KINDS: ReadonlySet<string> = new Set<ChatTurnKind>(["chat", "ideas", "hooks", "script", "remix", "explore", "account", "test", "predict", "profile", "read"]);
function turnKindOf(skill: string | null | undefined): ChatTurnKind {
  return skill && TURN_KINDS.has(skill) ? (skill as ChatTurnKind) : "chat";
}
/** No steps: one array, so a reopened wait without any does not draw a new one each render. */
const NO_STEPS: readonly RunStep[] = [];
```

(`ChatTurnKind` is already imported in `composer.tsx`: `grep -n "ChatTurnKind" src/components/app/home/composer.tsx`; if not, import the type from `@/lib/tools/chat-followups`.)

- [ ] **Step 4: Hand a run let go to the left runs**

Right before `const ideas = useIdeasStream();` (~L941):

```tsx
  // A run the creator leaves mid-way (a thread switch, or leaving /home) keeps writing its steps into
  // this tab's left runs (`left-runs`), so its chat shows them again on return (spec 2026-12-07 §4,
  // fix A). The stream hooks ask this as they let a run go; it names the chat the run was sent in, read
  // when it is asked (set below). New look only: flag off, a run let go drops its frames as before.
  const leaveRunRef = useRef<(handoff: LeftRunHandoff) => LeftRunSink | null>(() => null);
  const onLeaveRun = useCallback((handoff: LeftRunHandoff) => leaveRunRef.current(handoff), []);
  const streamOpts = useMemo(() => (NEW_LOOK_ENABLED ? { onLeave: onLeaveRun } : {}), [onLeaveRun]);
```

and pass it to the seven hooks: `useIdeasStream(streamOpts)`, `useHooksStream(streamOpts)`, `useChatStream(streamOpts)`, `useScriptStream(streamOpts)`, `useRemixStream(streamOpts)`, `useExploreStream(streamOpts)`, `useAccountReadStream(streamOpts)`.

Right after the effect that writes `lastUserTurnRef.current = lastUserTurn;` (~L1272):

```tsx
  // What a run let go belongs to, read as it is let go: the open chat (a thread switch runs `detach`
  // before the chat is cleared; an unmount reads the last chat it had) and the active run's kind.
  const leavingSkill = activeRun?.skill ?? "chat";
  useLayoutEffect(() => {
    leaveRunRef.current = ({ steps, startedAt }) => {
      const threadId = openThreadIdRef.current;
      if (!threadId) return null;
      return leaveRun({ threadId, skill: leavingSkill, startedAt, steps });
    };
  });
```

(`useLayoutEffect` is in the react import; add it if `grep -n useLayoutEffect` finds it missing.)

- [ ] **Step 5: The live turn gets the run's steps**

In the `useActiveRun([...])` list (~L1025-1079), add `steps: <stream>.steps,` to the ideas, hooks, script, remix, explore and chat candidates (`steps: ideas.steps,` … `steps: chat.steps,`), and in the account candidate's new-look spread:

```tsx
      ...(NEW_LOOK_ENABLED ? { stages: account.stages, evidence: account.evidence, steps: account.steps } : {}),
```

In `liveTurn` (~L4211), after `evidence: activeRun.evidence,` add:

```tsx
          steps: activeRun.steps,
          startedAt: activeRun.startedAt,
          videoRun: activeRun.videoRun,
```

- [ ] **Step 6: The reopened wait reads the question row's run, and the left run before it**

The `ReopenedWait` comment and type (~L1007-1010) become:

```tsx
  // The reopened chat's wait (see `REOPENED_WAIT_MS`): the chat it is for, the question's turn (taken
  // out of history while it waits, so the live turn draws it once with the wait under it), until when,
  // when its run began (the run kept on the question, else the question's own time), and that run as
  // kept on the question row (new look; spec 2026-12-07 §4, fix B), refreshed by each read. A ref
  // holds the same, for the handlers that end it (`endReopenedWait`, the poll).
  type ReopenedWait = { threadId: string; turn: RehydrateTurn; until: number; startedAt: number; run: StoredRun | null };
```

Right before `const { activeRun, isAnyStreaming, stopActive } = useActiveRun([` (~L1025):

```tsx
  // The reopened chat's run, while this tab still holds it (let go here, fix A): its steps are fresher
  // than the question row's (fix B, read every few seconds), so they win.
  const leftRun = useSyncExternalStore(subscribeLeftRuns, () => leftRunFor(reopenedWait?.threadId), () => null);
  const reopenedRun = reopenedWait?.run ?? null;
  const reopenedVideo =
    reopenedWait && reopenedRun?.skill === "test" && reopenedRun.analysisId
      ? { analysisId: reopenedRun.analysisId, startedAt: reopenedWait.startedAt }
      : null;
```

The reopened candidate (~L1074-1078) becomes:

```tsx
    // A chat reopened while its run goes on, on the server: no stream of ours, its wait only. Named by
    // the run kept on its question (new look), else a chat turn not yet named ("Thinking"); its steps
    // from the left run in this tab, else from the question row. It never holds the field (`waitOnly`):
    // a send ends it and goes on.
    { skill: turnKindOf(leftRun?.skill ?? reopenedRun?.skill), stream: "reopened", isStreaming: reopenedWait !== null, waitOnly: true,
      steps: leftRun?.steps ?? reopenedRun?.steps ?? NO_STEPS,
      startedAt: leftRun?.startedAt ?? reopenedWait?.startedAt ?? null,
      videoRun: reopenedVideo,
      stop: endReopenedWait, reset: () => setReopenedWait(null) },
```

In `loadPersistedBlocks`, the reopen check (~L1694-1731): replace the three lines from `const last = messages[messages.length - 1] as { role?: string; created_at?: string } | undefined;` through `const askedAt = Math.min(storedAt, Date.now());` with:

```tsx
        const last = messages[messages.length - 1] as { role?: string; created_at?: string; run?: unknown } | undefined;
        // New look: the run the question names, kept on it as it ran (spec 2026-12-07 §4, fix B): its
        // skill, its steps so far, when it began (a Retry re-stamps it), and whether it already failed (a
        // failed run waits on nothing: `orderedTurns` gives its turn the steps it reached).
        const storedRun = NEW_LOOK_ENABLED && last?.role === "user" ? parseStoredRun(last.run) : null;
        const storedAt = storedRun
          ? Date.parse(storedRun.startedAt)
          : last?.role === "user"
            ? Date.parse(last.created_at ?? "")
            : Number.NaN;
        const askedAt = Math.min(storedAt, Date.now());
```

the `const waitWindow = …` line with:

```tsx
        const waitWindow =
          storedRun?.skill === "test" || isSimulationTurn(lastTurn?.userTurn) ? REOPENED_SIM_WAIT_MS : REOPENED_WAIT_MS;
```

add `&& !storedRun?.ended` as the last condition of the `else if (chatId && lastTurn?.userTurn && … && !runEndedHere(chatId, lastTurn.userTurn))`, and its `setReopenedWait({ threadId: chatId, turn: lastTurn, until: askedAt + waitWindow });` becomes:

```tsx
          setReopenedWait({ threadId: chatId, turn: lastTurn, until: askedAt + waitWindow, startedAt: askedAt, run: storedRun });
```

(The `sentMeanwhile` branch and the final `else` stay as they are.)

In the reopen poll's `tick` (~L2127), replace

```tsx
          if (read.messages[read.messages.length - 1]?.role === "user") return;
```

with

```tsx
          const lastRead = read.messages[read.messages.length - 1] as { role?: string; run?: unknown } | undefined;
          if (lastRead?.role === "user") {
            // Still the question: its run as kept so far (new look). A run kept as failed ends the wait as
            // an answer does: the chat goes on screen, its last turn the steps it reached (owner §0.5).
            const run = NEW_LOOK_ENABLED ? parseStoredRun(lastRead.run) : null;
            if (!run?.ended) {
              if (run) setReopenedWait({ ...wait, run });
              return;
            }
          }
```

(The lines after it — `applyChatThread(read.messages); setReopenedWait(null); …` — then put the chat on screen for an answer and for a failed run alike.)

- [ ] **Step 7: Run to verify they pass, with the flag-off suite unchanged**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx src/components/app/home/__tests__/composer-stop-retry.flag-off.test.tsx`
Expected: PASS — the flag-off suite reads no `run` (`NEW_LOOK_ENABLED` gates it) and passes no `onLeave`, so its reopened wait is "Thinking" from `created_at`, exactly as before.

- [ ] **Step 8: Every composer suite, and typecheck**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home && node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: PASS; tsc exits 0. (A `composer-*.tsx` failure under load: re-run that file alone before reading it as real, memory `suite-flakes-scraping-omni`.)

- [ ] **Step 9: Commit**

```bash
git add src/components/app/home/composer.tsx src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx
git commit -m "fix(steps): a chat left mid-run shows its steps again — from this tab, after a reload, or failed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 17: `/dev/answers` waits on the new steps

**Files:**
- Modify: `src/app/(app)/dev/answers/dev-answers.tsx` (imports ~L10, ~L62; header comment ~L74-77; `DevAnswersState` ~L80-118; the wait fixtures ~L211-253; `turnOf`'s wait cases ~L383-401; `DevLanding` ~L414-436)
- Modify: `src/app/(app)/dev/answers/page.tsx` (`STATES` ~L64; the doc comment ~L50-53)
- Modify: `src/app/(app)/dev/gallery/catalog.ts` (the `waits` and `landing` sections ~L191-215)
- Test: `src/app/(app)/dev/answers/__tests__/dev-answers.test.tsx` (the `/dev/answers: the wait` describe ~L334-420)

**Interfaces:**
- Consumes: `RunSteps`, `StepsLine` (Task 13); `RunStep` (Task 1); `StreamedAnswer` (already imported).
- Produces: `DevAnswersState` gains `"w7" | "wc"`; w1–w6, w7, wa, wap, wl, wc drawn from step fixtures; no `AnswerOutline` on the page.

- [ ] **Step 1: Write the failing tests**

Replace `describe("/dev/answers: the wait", …)` in `src/app/(app)/dev/answers/__tests__/dev-answers.test.tsx` with:

```tsx
// The wait and the landing (spec 2026-12-07 §3), for looking at: nothing is sent.
describe("/dev/answers: the wait", () => {
  const steps = () => [...document.querySelectorAll<HTMLElement>('[data-part="run-step"]')];
  const wordsOf = () => steps().map((s) => s.querySelector('[data-part="step-words"]')!.textContent);
  const statusesOf = () => steps().map((s) => s.dataset.status);
  const outline = () => document.querySelector("[data-outline]");
  const cards = () => document.querySelectorAll('[data-answer="card"]');

  it("w1: before any step, the line \"Thinking\" alone; no step, no card", () => {
    render(<DevAnswers state="w1" skin="light" frames={null} />);
    expect(screen.getByRole("heading", { name: "Attila" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/^Thinking$/);
    expect(steps()).toHaveLength(0);
    expect(outline()).toBeNull();
    expect(cards()).toHaveLength(0);
  });

  it("w2: the first step, working, with the usual length on it", () => {
    render(<DevAnswers state="w2" skin="light" frames={null} />);
    expect(wordsOf()).toEqual(["Looking through proven videos"]);
    expect(statusesOf()).toEqual(["active"]);
    expect(steps()[0]!.querySelector('[data-part="step-note"]')).toHaveTextContent("about 20 s");
    expect(outline()).toBeNull();
    expect(cards()).toHaveLength(0);
  });

  it("w3: found, picked with its cover, writing on its shape — the drawing of spec §1.1", () => {
    render(<DevAnswers state="w3" skin="light" frames={null} />);
    expect(wordsOf()).toEqual(["Looked through proven videos", "Picked the video to build on", "Writing hooks on its shape"]);
    expect(statusesOf()).toEqual(["done", "done", "active"]);
    expect(steps()[1]!.querySelector('[data-part="step-chip-picture"] img')).not.toBeNull();
    expect(steps()[2]!.querySelector('[data-part="step-note"]')).toHaveTextContent("about 20 s");
    expect(document.querySelectorAll('[data-part="step-note"]')).toHaveLength(1);
  });

  it("w4: the script on its beats, about 30 s", () => {
    render(<DevAnswers state="w4" skin="light" frames={null} />);
    expect(wordsOf()[2]).toBe("Writing your script on its beats");
    expect(steps()[2]!.querySelector('[data-part="step-note"]')).toHaveTextContent("about 30 s");
  });

  it("w5: the remix's post on its step — cover, @handle and views — then working out why it worked", () => {
    render(<DevAnswers state="w5" skin="light" frames={null} />);
    expect(wordsOf()).toEqual(["Got the video", "Working out why it worked"]);
    expect(steps()[0]).toHaveTextContent("@creator_one · 154K views");
  });

  it("w6: explore's first step", () => {
    render(<DevAnswers state="w6" skin="light" frames={null} />);
    expect(wordsOf()).toEqual(["Finding videos"]);
    expect(cards()).toHaveLength(0);
  });

  it("w7: a chat that searched the web — its question after a colon, the pages by domain — then looks through proven videos", () => {
    render(<DevAnswers state="w7" skin="light" frames={null} />);
    expect(wordsOf()).toEqual(["Searched the web", "Read these pages", "Looking through proven videos"]);
    expect(steps()[0]).toHaveTextContent("Searched the web: best time to post on TikTok this week");
    expect([...steps()[1]!.querySelectorAll('[data-part="step-page"]')].map((p) => p.textContent)).toEqual(["later.com", "sproutsocial.com", "buffer.com"]);
  });

  it("wa / wap: the account read's two phases; the profile picture once found", () => {
    const { unmount } = render(<DevAnswers state="wa" skin="light" frames={null} />);
    expect(statusesOf()).toEqual(["active", "active"]);
    unmount();
    render(<DevAnswers state="wap" skin="light" frames={null} />);
    expect(wordsOf()[0]).toBe("Found your profile");
    expect(steps()[0]).toHaveTextContent("@nia.makes · 48K followers");
  });

  it("wl: starts as w3, then the p3 pack lands with its steps folded to one line above it; nothing is sent", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.useFakeTimers();
    try {
      render(<DevAnswers state="wl" skin="light" frames={null} />);
      expect(statusesOf()).toEqual(["done", "done", "active"]);
      expect(document.querySelector("[data-thread-landing]")).toBeNull();
      act(() => {
        vi.advanceTimersByTime(2_499);
      });
      expect(steps()).toHaveLength(3);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(steps()).toHaveLength(0);
      expect(outline()).toBeNull();
      const line = screen.getByRole("button", { name: "Built on @study.with.nia · 3 steps" });
      const group = document.querySelector<HTMLElement>("[data-thread-landing]")!;
      expect(line.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(group.style.getPropertyValue("--landed")).toBe("0ms");
      expect(screen.getByText("3 hooks")).toBeInTheDocument();
      const rows = [...group.querySelectorAll<HTMLElement>("li")];
      expect(rows.map((r) => r.style.getPropertyValue("--i"))).toEqual(["0", "1", "2"]);
      expect(screen.getByRole("button", { name: /Simulate all 3/ }).closest<HTMLElement>(".land")!.style.getPropertyValue("--i")).toBe("3");
      expect(screen.getByTestId("followup-row").closest<HTMLElement>(".land")!.style.getPropertyValue("--i")).toBe("6");
      // Attila's pick comes in after the button and before the chips.
      expect(document.querySelector<HTMLElement>('[data-part="pack-pick"]')!.style.getPropertyValue("--i")).toBe("4");
      fireEvent.click(line);
      expect(wordsOf()).toEqual(["Looked through proven videos", "Picked the video to build on", "Wrote hooks on its shape"]);
      fireEvent.click(screen.getByRole("button", { name: /Simulate all 3/ }));
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("wc: an answered chat — one line, \"Searched the web · 2 steps\", above the answer", () => {
    render(<DevAnswers state="wc" skin="light" frames={null} />);
    const line = screen.getByRole("button", { name: "Searched the web · 2 steps" });
    expect(line).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector(".md")).toHaveTextContent("Weekday mornings");
    expect(steps()).toHaveLength(0);
  });

  it.each(["w1", "w2", "w3", "w4", "w5", "w6", "w7", "wa", "wap", "wl", "wc"] as const)("%s: no accent, and no count of what was pulled", (state) => {
    const { container } = render(<DevAnswers state={state} skin="dark" frames={null} />);
    for (const el of container.querySelectorAll("*")) expect(el.getAttribute("class") ?? "").not.toMatch(/accent|coral/);
    expect(container.textContent).not.toMatch(/\b\d+\s+(videos|pages|outliers|posts|sources)\b/i);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run "src/app/(app)/dev/answers" "src/app/(app)/dev/gallery"`
Expected: FAIL — the waits still draw outlines; `w7` and `wc` are not states (and the gallery's drift guard is fine until Step 3 adds them).

- [ ] **Step 3: Rebuild the wait fixtures**

In `src/app/(app)/dev/answers/dev-answers.tsx`: remove `import { AnswerOutline } from "@/components/thread-next/answer-outline";` (~L10); change the `run-status` import (~L62) to `import { statusWords, usualNote } from "@/lib/thread-next/run-status";`; add:

```ts
import { RunSteps, StepsLine } from "@/components/thread-next/run-steps";
import type { RunStep } from "@/lib/tools/run-steps";
```

(and drop `type RunEvidence` from its import if nothing else uses it after this step — `grep -n RunEvidence` the file).

Add `| "w7"` after `| "w6"` and `| "wc"` after `| "wl"` in `DevAnswersState`.

Replace the header paragraph "The wait (thread feel §4.2, §4.3): …" with:

```ts
 * The wait (spec 2026-12-07 §3): the real `RunSteps` on step fixtures written as the server sends them,
 * the note from the real `usualNote` (as it reads at the start of a run); before the first step the real
 * `RunStatus` line. No outline. `wl` plays a landing: w3's steps, then the p3 pack in its place inside
 * the real `LandingGroup`, its steps folded to one line above it (`StepsLine`); `wc` is an answered chat.
```

Replace everything from `const done = (name: string) => …` through the end of `function waitOf(…) { … }` (~L211-253) with:

```tsx
/** A grounded hooks run's steps as the server sends them (spec 2026-12-07 §1.1; a made-up creator). */
const FIND_DONE: RunStep = { id: "find", words: "Looked through proven videos", status: "done" };
const PICKED: RunStep = {
  id: "source",
  words: "Picked the video to build on",
  status: "done",
  evidence: { source: { handle: "study.with.nia", image: "https://picsum.photos/id/1062/90/160", metric: "2.1M views" } },
};
const W2_STEPS: RunStep[] = [{ id: "find", words: "Looking through proven videos", status: "active" }];
const W3_STEPS: RunStep[] = [FIND_DONE, PICKED, { id: "write", words: "Writing hooks on its shape", status: "active" }];
const W3_DONE: RunStep[] = [FIND_DONE, PICKED, { id: "write", words: "Wrote hooks on its shape", status: "done" }];
const W4_STEPS: RunStep[] = [FIND_DONE, PICKED, { id: "write", words: "Writing your script on its beats", status: "active" }];
/** The post a remix run fetched (made up), on its step. */
const W5_STEPS: RunStep[] = [
  { id: "get", words: "Got the video", status: "done", evidence: { items: [{ kind: "video", image: "https://picsum.photos/id/1025/90/160", label: "creator_one", metric: "154K views" }] } },
  { id: "decode", words: "Working out why it worked", status: "active" },
];
const W6_STEPS: RunStep[] = [{ id: "find", words: "Finding videos", status: "active" }];
/** A chat that searched the web (made-up query and pages). */
const WEB_DONE: RunStep[] = [
  { id: "tool:1:0", words: "Searched the web", status: "done", evidence: { query: "best time to post on TikTok this week" } },
  { id: "tool:1:0:read", words: "Read these pages", status: "done", evidence: { pages: ["later.com", "sproutsocial.com", "buffer.com"] } },
];
const W7_STEPS: RunStep[] = [...WEB_DONE, { id: "tool:2:0", words: "Looking through proven videos", status: "active", evidence: { query: "posting time" } }];
const WEB_ANSWER = "Weekday mornings did best for creators your size this month. Try Tuesday first, then compare.";
/** An account read's two phases, as the stream sends them (made up). */
const WA_STEPS: RunStep[] = [
  { id: "profile", words: "Finding your profile", status: "active" },
  { id: "posts", words: "Reading your recent posts", status: "active" },
];
const PROFILE_DONE: RunStep = {
  id: "profile",
  words: "Found your profile",
  status: "done",
  evidence: { items: [{ kind: "profile", image: "https://picsum.photos/id/64/96/96", label: "nia.makes", metric: "48K followers" }] },
};
const POSTS_DONE: RunStep = {
  id: "posts",
  words: "Read your recent posts",
  status: "done",
  evidence: { items: [0, 1, 2, 3, 4, 5].map((idx) => ({ kind: "frame" as const, image: `https://picsum.photos/id/${30 + idx}/60/80`, idx })) },
};

/** The account wait with its profile found, then (after a moment) its posts read, as the stream sends them. */
function AccountWaitPreview() {
  const [posts, setPosts] = useState<RunStep>(WA_STEPS[1]!);
  useEffect(() => {
    const timer = setTimeout(() => setPosts(POSTS_DONE), 600);
    return () => clearTimeout(timer);
  }, []);
  return <>{waitOf("account", [PROFILE_DONE, posts])}</>;
}

/** The wait of a run, as the turn draws it: its steps, or before the first one the line. */
function waitOf(skill: string, steps: RunStep[]): React.ReactNode {
  const note = usualNote(skill, 0);
  return steps.length > 0 ? <RunSteps steps={steps} note={note} /> : <RunStatus words={statusWords(skill, [])} note={note} />;
}
```

Replace the wait cases of `turnOf` (~L383-401, `case "w1":` through the `case "wap":` return) with:

```tsx
    case "w1":
      return { ask: "What should I post this week?", answer: waitOf("chat", []), chips: null };
    case "w2":
      return { ask: HOOKS_ASK, answer: waitOf("hooks", W2_STEPS), chips: null };
    case "w3":
    case "wl":
      return { ask: HOOKS_ASK, answer: waitOf("hooks", W3_STEPS), chips: null };
    case "w4":
      return { ask: "Write the script for hook 2.", answer: waitOf("script", W4_STEPS), chips: null };
    case "w5":
      return { ask: "Remix this video", answer: waitOf("remix", W5_STEPS), chips: null };
    case "w6":
      return { ask: "Find outliers in my niche", answer: waitOf("explore", W6_STEPS), chips: null };
    case "w7":
      return { ask: "When should I post on TikTok this week?", answer: waitOf("chat", W7_STEPS), chips: null };
    case "wc":
      return {
        ask: "When should I post on TikTok this week?",
        answer: (
          <>
            <StepsLine steps={WEB_DONE} />
            <StreamedAnswer text={WEB_ANSWER} live={false} />
          </>
        ),
        chips: "chat",
      };
    case "wa":
      // The account read's two phases, both running, the profile not in yet.
      return { ask: "Read my account", answer: waitOf("account", WA_STEPS), chips: null };
    case "wap":
      // The profile found (its picture), then the posts read after a moment.
      return { ask: "Read my account", answer: <AccountWaitPreview />, chips: null };
```

In `DevLanding`, the landed branch becomes:

```tsx
        {landed ? (
          <>
            <StepsLine steps={W3_DONE} />
            <LandingGroup sinceMs={0}>
              {pack.answer}
              {pack.sentence}
              <div className="land -mt-0.5" style={landStyle(packLastLand(MEAL_PREP_HOOKS.length) + 3)}>
                <FollowupChips followups={nextFollowups("hooks")} onPick={noop} />
              </div>
            </LandingGroup>
          </>
        ) : (
```

and its doc comment becomes: "wl: w3's steps, then after `LANDING_AFTER_MS` the p3 pack in its place, landing as a live turn's does, its steps folded to one line above it: inside `LandingGroup` from 0 ms, the rows one after another, the button, the chips 3 after."

In `src/app/(app)/dev/answers/page.tsx`, add `"w7"` after `"w6"` and `"wc"` after `"wl"` in `STATES`, and replace the doc lines for the wait (~L50-53) with:

```ts
 * - The wait (spec 2026-12-07 §3): w1 the line "Thinking" before any step · w2 hooks, the first step ·
 *   w3 hooks found, picked (its cover) and writing on its shape · w4 the script on its beats · w5 the
 *   remix's post on its step · w6 explore's first step · w7 a chat that searched the web · wa / wap the
 *   account read's phases, then its picture · wl w3, then after 2,500 ms the p3 pack lands with its steps
 *   folded to one line (a reload plays it again) · wc an answered chat, its steps folded above it
```

In `src/app/(app)/dev/gallery/catalog.ts`, the `waits` and `landing` sections become:

```ts
  {
    id: "waits",
    label: "The wait",
    code: "RunSteps · RunStatus",
    note: "Before an answer lands: the run's steps as the server reports them, each with what it touched; before the first step, the one line. No card, outline or skeleton while a run works (owner 2026-12-07).",
    exhibits: [
      answer("w1", "Chat · before a step", "\"Thinking\"."),
      answer("w2", "Hooks · first step", "Finding a proven video, about 20 s."),
      answer("w3", "Hooks · picked and writing", "The picked video's cover on its step."),
      answer("w4", "Script · on its beats"),
      answer("w5", "Remix · working out why", "The post it fetched, on its step."),
      answer("w6", "Explore · first step"),
      answer("w7", "Chat · searched the web", "Its question after a colon, the pages by domain."),
      answer("wa", "Account read · both phases running"),
      answer("wap", "Account read · profile found", "The profile picture, then the posts after 600 ms."),
      part("streamed-live", "Chat · streaming", "The answer arriving word by word; it starts over when whole."),
    ],
  },
  {
    id: "landing",
    label: "Landing",
    code: "LandingGroup · StepsLine",
    note: "The hooks steps, then after 2.5 s the pack lands in their place, row after row, then the chips; the steps fold to one line above it. Replay to see it again.",
    exhibits: [answer("wl", "Steps → pack"), answer("wc", "Chat · answered", "Its steps folded to one line above the answer.")],
  },
```

- [ ] **Step 4: Run to verify they pass**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run "src/app/(app)/dev"`
Expected: PASS (the answers page, the gallery's drift guard, the gallery page).

- [ ] **Step 5: Typecheck, then commit**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exits 0.

```bash
git add "src/app/(app)/dev/answers/dev-answers.tsx" "src/app/(app)/dev/answers/page.tsx" "src/app/(app)/dev/answers/__tests__/dev-answers.test.tsx" "src/app/(app)/dev/gallery/catalog.ts"
git commit -m "feat(dev): /dev/answers waits on the run's steps (w1-w7, wa, wap, wl, wc)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 18: Verify end to end

**Files:** none changed (verification only); `.claude/launch.json` (gitignored) if not present.

- [ ] **Step 1: Full gates**

Run, in order (each must pass before the next):
```bash
node node_modules/typescript/bin/tsc --noEmit -p .
node node_modules/eslint/bin/eslint.js src/lib/tools/run-steps.ts src/lib/tools/evidence.ts src/lib/run-steps src/lib/threads/messages.ts src/lib/threads/__tests__/fake-messages-db.ts src/lib/tools/chat-agent-loop.ts src/lib/thread-next/left-runs.ts src/hooks/queries src/app/api/tools src/app/api/account-read src/app/api/threads/user-turn src/app/api/analyze/route.ts src/components/thread-next src/components/thread/thread-turn.tsx src/components/thread/persisted-thread-stream.tsx src/components/app/home "src/app/(app)/dev/answers" "src/app/(app)/dev/gallery"
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run
node node_modules/next/dist/bin/next build
```
Expected: tsc 0 errors; eslint 0 errors (the React-19 compiler rules are errors here: no ref read during render — every ref this plan adds is read inside callbacks and effects only); the suite green apart from the known pre-existing flakes (memory `suite-flakes-scraping-omni`: ask of any failure whether it can reach this diff, and re-run that file alone); `design-token-drift.test.ts`, `reskin-matte.test.ts` and `thread-next-guard.test.ts` green; the build succeeds. If `next build` fails with "next/font/google queries have exactly one entry", `rm -rf .next` and rebuild. If it fails on a `src/lib/surfaces/*` import into a route, that is memory `surfaces-import-breaks-prod-build` — none of this plan's files import from there.

- [ ] **Step 2: Look at the fixtures first (free)**

Start the dev server per memory `preview-public-pages-without-env` / `signed-in-verification-recipe` (`.claude/launch.json` sourcing `~/virtuna-v1.1/.env.local`, `NEXT_PUBLIC_NEW_LOOK=true`, port 3007; check `lsof -ti:3007 -sTCP:LISTEN` first — never `lsof -ti:PORT | xargs kill`, memory `lsof-port-matches-clients`). `/dev` is open in prod per memory `dev-cards-gallery`; locally it is behind sign-in, so sign in first. Open `/dev/answers?state=w3&skin=dark`, then w2, w5, w7, wap, wl (wait for the landing, then tap the line), wc. Screenshot w3, w7, wl (landed, line open) at 390 and 1440 wide, dark, with raw Playwright (`animations: 'disabled'`, `caret: 'hide'`, a tight `clip` — memory: Playwright screenshots hang on the ambient room otherwise; one browser context per viewport, opened at that size, memory `screenshot-viewport-must-be-native`). Check by eye: no accent anywhere; the working step's mark, the done checks; the compared covers (28 × 50) and the picked video's chip (36 × 64, @handle, views); the note only on the working step; the picked video's cover; the favicons (a missing one a plain tile).

- [ ] **Step 3: Live, signed in — a small paid sample, its list agreed with the owner BEFORE any run** (owner wants small paid samples; dev and prod share ONE Supabase project, so these rows are real)

Propose the list to the owner first (default: 1, 2, 3, 4, 5 below — five paid turns; 4a, 6 and 7 only on the owner's word) and run only what was agreed. Dev server env: `LIVE_SCRAPE_DEFAULT=false ENGINE_GUESS_PIN=false`, `APIFY_TOKEN` unset, `NEXT_PUBLIC_NEW_LOOK=true`, via a launch config that sources `~/virtuna-v1.1/.env.local`; this worktree needs its own `.env.local`/`node_modules` (copy or source the trunk's; never commit it). Sign in with `~/virtuna-v1.1/.claude/worktrees/angry-gauss-9ff0c6/.scratch/step-progress/mint-session.ts` (read it before running). Check the Supabase project is not paused first (memory `vercel-git-disconnected`: `list_projects`). In a new chat, in this order:
1. **A hooks run.** Pick Hooks: "3 hooks for a video about meal prep for busy students". Watch: "Looking through proven videos" with the compared covers → "Picked the video to build on" with the source chip (cover, @handle, views) → "Writing hooks on its shape · about 20 s" → the card lands with "Built on @… · 3 steps ›" above it, folded; tap it: the three steps. No outline at any moment.
2. **Leave mid-run and come back (fix A).** Same as 1, but as soon as "Looking through proven videos" shows, open another chat from the sidebar; wait ~10 s; come back. Expected: the steps it reached while away (Picked, Writing), not "Thinking"; then the answer lands.
3. **Reload mid-run (fix B).** Same as 1, then reload the page during "Writing". Expected: the question, its steps as stored (the poll refreshes them every 3 s), then the answer with its folded line. Also open the same chat on a second browser profile while it runs.
4. **A chat question that searches the web.** "What are TikTok's posting best practices this week? Look it up." Expected: the live line "Searching the web: …" until the first checkpoint, then the list: "Searching the web: …" → "Searched the web: …" → "Read these pages" with domain chips, then the answer, folded to "Searched the web · 2 steps ›" (never the live line and the list saying the same thing at once). Then repeat with a leave-and-return mid-search.
4a. **Stop mid-run.** Ask the chat for hooks ("3 hooks for meal prep, use your library"); press Stop as soon as "Looking through proven videos" shows. Expected: no step appears or changes after Stop; reload: the turn's last row shows the list with the cross on the step that was working (the turn's early-end rows carry it).
4b. **A failed run, on return** (owner §0.5). Hard to force live: if a run fails on its own during these checks, reload and confirm the steps it reached with the cross where it stopped, open, no wait. Otherwise skip and say so (the composer test covers it).
5. **A text test.** On a hook row of run 1, open its sheet, press Simulate. Expected: the sheet's gauge reads "Building your audience" → "Your viewers are watching" → "Counting who stops", then the number. Leave the chat mid-test and come back: the row is running or done (the test's own queue lives above the thread, so a remount keeps it).
6. **Account read and video test, left mid-run** (only if a personal audience is calibrated on the test account; skip and say so otherwise): start "Read my account", leave, return: its two phases as steps with the profile picture. Drop a short video, leave, return: the running video card ("Watch it run"), not "Thinking".
7. **Explore, reloaded mid-run** (owner §0.4). Explore a niche ("app promo"); reload during "Finding videos". Expected: the question, its steps as stored (the run kept on the question the composer stored), then the grid with "Finding videos · 2 steps ›" above it. (Remix the same, if a run is cheap that day: one run, owner wants small samples.)

Screenshots of 1 (waiting and folded), 4 (waiting and folded) and 2 (on return) at 390 and 1440, dark. Stop the dev server the moment you are done looking (memory `stop-dev-server-when-idle`).

- [ ] **Step 4: Measure what was stored** (read-only SQL on project `qyxvxleheckijapurisj`)

```sql
select m.created_at, m.role,
       m.body->'run'->>'skill' as run_skill,
       jsonb_array_length(coalesce(m.body->'run'->'steps', '[]'::jsonb)) as run_steps,
       m.body->'run'->>'ended' as ended,
       m.body->'run'->>'analysisId' as analysis_id,
       jsonb_array_length(coalesce(m.body->'steps', '[]'::jsonb)) as answer_steps
from messages m
where m.created_at > now() - interval '45 minutes'
order by m.created_at;
```
Expected: each question row of runs 1–4 and 7 has its `run_skill` and its steps; each first answer row has `answer_steps` > 0; no `ended` on a delivered run; the stopped turn of 4a has `answer_steps` on its last row; a video question has its `analysis_id`; no account question row is left without its read after a refused or thin read. Paste the rows (no user ids) into the PR description.

- [ ] **Step 5: PR (only once the owner says to push)**

```bash
git fetch -q origin && git rev-list --count HEAD..origin/main
```
If #674 has merged, `git rebase --onto origin/main 5a7e02ebe` (this branch's own commits onto main); if not, merge `origin/main` in and say in the PR that it must merge after #674. Re-run Step 1 after either. Then `git push -u origin claude/loading-steps` and `gh pr create` titled `feat(steps): every run waits on its real checkpoints, and a chat left mid-run shows them again`, body: the spec link, the "Decisions made while planning" list, what changed, the Step 4 rows, the screenshots, and `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Merging deploys to production (~4 min); confirm a Production row afterwards (`vercel ls maven --scope attila16`) and the live HTML (memory: #660 got no prod build).

---

## Self-review against the spec, the owner's rulings and the review

| Spec / ruling / review item | Where |
|---|---|
| §1.1 `RunSteps` replaces `RunStatus` on every new-look wait once a step exists; working mark / check / cross; words as checkpoint subheadlines; evidence inline (the picked video's cover, post covers, the creator's profile picture, the query, domains + favicons) | Task 13 (component), Task 15 (`RunWait`), Task 17 (fixtures) |
| §1.1 steps accumulate and stay; "about N s" on the active step only; "taking longer" past twice | Task 13 (`noteAt`), Task 15 (`useUsualNote` from `startedAt`) |
| §1.1 no result card, outline or skeleton while a run works | Task 15 (`RunWait` never draws `AnswerOutline`; the outline tests rewritten), Task 17 |
| §1.1 / owner §0.3 no numbers in step words; the picked video's views the one number; "Read these pages" with chips | Task 2 (`STEP_WORDS` honesty test, `FIND`, `READ_PAGES`), Task 17 (no-count test) |
| §1.3 fold to one line ("Built on @handle · N steps ›" / "Searched the web · N steps ›"), tap reopens; stored as `body.steps`; reload draws it; no durations | Task 1 (`stepsSummary`), Task 4 (`insertMessage` extras, `loadMessages`), Tasks 5, 6, 8, 9 (`forAnswer()` / `close()`), Task 13 (`StepsLine`), Tasks 14, 15 |
| §2.3 real events only, at real boundaries, in the runners' real order: hooks / ideas / script (find → picked → writing, `source` after grounding ends), remix / explore / account / refine by their stages, react's phases | Task 2 (deriver), Task 5 (hooks through the REAL runner: found, shed → neutral close, failure), Task 8 (explore through the real runner), Task 9 (the account read through the real read), Task 11 (react) |
| §2.3 the chat's own work: web search, page read, library search, card; a dispatched skill in the same list | Task 2 (`chat-step`, `web-sources`, `skill-end`), Task 3 (recorder reads `step` / `block`), Task 7 (`onSkillEnd`; through the real loop and recorder) |
| §2.3 frame contract `{ id, words, status, evidence? }`, total parsing; `stage` keeps flowing — as `run-step`, beside the chat step progress's `step` (decision 22) | Task 1 (contract), Task 3 (every frame passes through) |
| §4 fix A: per-tab store fed by let-go readers (thread switch AND leaving /home), keyed by chat, read by the returning thread | Task 12 (`left-runs`, `use-let-go-run`, unmount test), Task 16 (composer: switch and unmount tests) |
| §4 fix B: the question row names its run at once, its steps kept as they change, read by the 3-second poll; a Retry restamps it | Task 3 (first write), Task 4 (`questionRunWriter`, `recentQuestionRunWriter`), Tasks 5, 6, 8, 9, Task 16 (`parseStoredRun` in load + poll) |
| Owner §0.4 remix and explore keep full steps after a reload | Task 8 (`/api/threads/user-turn` `skill`, `recentQuestionRunWriter`, explore behavioural test), Task 4 (writer retries until the row lands) |
| Owner §0.9 `read_concept`: one dispatch-level step; predict / simulate / profile / read routes next PR | Task 2 (`DISPATCH_STEP`), Task 7; "Out of scope" above |
| Owner §0.5 a failed run on return: the steps reached, the cross where it stopped, open | Task 14 (`orderedTurns`), Task 15 (open when a step failed), Task 16 (load and poll tests) |
| MUST-FIX A: source arrives after grounding; neutral close; real-runner order; chat steps through `fromLoop`; no step after Stop | Task 2, Task 5, Task 6 (recorder IS `fromLoop`; Stop test), Task 12 (chat hook's `keeps()`; Stop test) |
| MUST-FIX B: the account read's early store gated on `NEW_LOOK_ENABLED` | Task 9 (flag-off tests: nothing stored before the read) |
| MUST-FIX C: video stamp only inside 60 s, one retry after ~2 s, both tested | Task 10 |
| SHOULD-FIX: routes-wired guard + a behavioural test per family | Task 5 (guard; hooks), Task 6 (chat), Task 8 (explore), Task 9 (account), Task 10 (analyze guard), Task 11 (react) |
| SHOULD-FIX: account read on `fakeMessagesDb`, no row left; its frame before the take-back | Task 9 |
| SHOULD-FIX: left runs keyed by chat; the /home unmount scenario | Task 12, Task 16 |
| SHOULD-FIX: split the thread task; `questionRunWriter` comment, no clobber; favicon `referrerPolicy="no-referrer"`; refine words; write cost | Tasks 14 / 15 / 16; Task 4 (header comment); Task 13; Task 2 (`refine:*`); decision 8 |
| Chat step progress coexistence (its live line stays; one place says what the chat is doing) | Decision 22; Task 15 (the live line under words only when there is no list); Task 12 (the `step` frame untouched) |
| Spec §2.2 / owner: the find step shows the compared videos; never an `evidence` frame | Task 4a (`onFind` through the real seam), Task 2 (`find` event, covers stripped to pictures, neutral close drops them), Task 3 (`found`), Task 5 (real runner: the cover on the find step; the evidence frame unchanged), Task 6 (chat context) |
| Spec §1.2 / owner: chips at the old rail's size; the source chip holds the views; frames (the account read's posts) as covers | Task 1 (`StepSource.metric`), Task 2 (metric from views; no digit in any step word), Task 13 (sizes, link, avatar, covers, sr-only separator) |
| Spec §1.1: the working mark on the active step | Task 13 (`AudienceMark state="working"`) |
| Spec §0 ruling 9: PR B (predict / simulate / profile / read) | Out of scope above |

**Placeholders:** none — every step names its file, its anchor (quoted code, line numbers as hints read after `031bb32eb` / `ecd16b108`), its code and its command. Two steps tell the implementer to read a file before matching a string they cannot be sure of from here: the video link's accessible name (Task 15) and the analyze suites' service-client mocks (Task 10).

**Type consistency:** `RunStep` / `StepEvidence` / `StoredRun` (Task 1) are the only step types on both halves of the wire; the deriver's `StepEvent` and `StepsState` (Task 2) stay server-side; `StepFrame` is chat-steps.ts's, read, never redefined; the frame is `run-step` everywhere it is sent (Tasks 3, 11) and read (Tasks 11, 12, 16); `RunRecorder` exposes `send`, `found`, `skillEnd`, `steps`, `forAnswer`, `close`, `flush` and nothing else is called on it (Tasks 5-11); `FindReport` (Task 4a) is `{ carried, items }` on every hop (seam → runner → dispatch → route → `recorder.found`); `LeftRun` has no `ask` (Task 12) and the composer passes none (Task 16); `ThreadTurnProps.steps`, `LiveRun.steps / startedAt / videoRun`, `ActiveRun.*`, `RehydrateTurn.steps` (Task 14) are the names Tasks 15 and 16 read.
