/**
 * derive.ts — a run's steps, derived from what the server already reports (spec 2026-12-07 §3.3).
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
 * and ends inside `gatherCorpusForRun`; while it works, the seam reports what the one-source pick
 * compared (`find`: their covers, or that the run is carried on a line's own video); the runner
 * announces the run's one video (`source`) only after assembly, from the receipt its cards will carry;
 * then Generating. So grounding's end says nothing: the find step turns done when the source arrives,
 * or closes neutrally — its covers dropped — when the writing starts without one (the corpus was empty,
 * or the assembler shed the video — not a fault to report).
 *
 * HONESTY (owner rulings 2026-08-05, 2026-08-13, 2026-12-07 §3.3a, decisions 3 and 25):
 *  - no step the server did not report: a stage no table names says nothing;
 *  - no step for the sort ("Ranking");
 *  - no number in step words: no count of what was scraped, pulled or read ("Read these pages"), no
 *    count of what the run will make ("Writing hooks on its shape"), no stat of the picked video. The
 *    one number a step carries is the picked video's own views, a measured stat of a public video, in
 *    its chip (`evidence.source.metric`), never in the words.
 *
 * Pure: no I/O.
 */

import { viewsLabel } from "@/lib/multiple-words";
import type { StepFrame, StepKind } from "@/lib/tools/chat-steps";
import { isSafeEvidenceUrl, normalizeHandle, type EvidenceItem, type RunEvidence } from "@/lib/tools/evidence";
import { MAX_SLOTS, type RunStep, type StepEvidence, type StepSource } from "@/lib/tools/run-steps";
import { hostOf } from "@/lib/tools/web-sources";

export type StepEvent =
  | { type: "stage"; name: string; status: "active" | "done" }
  | { type: "evidence"; evidence: RunEvidence }
  | { type: "source"; handle: string; image: string | null; href: string | null; views: number | null }
  /**
   * What the find step looked through (decision 24: the grounding seam's `onFind`, gather-for-run.ts): the
   * videos the one-source pick compared, or a carried run that fetches the video its line was built on.
   * Reaches the steps only (the recorder's `found`), never an `evidence` frame.
   */
  | { type: "find"; carried: boolean; items: EvidenceItem[] }
  /**
   * A video's own frames, as a run cuts and stores them (the remix's decode, 2026-12-08): `slots` is how
   * many the step will show (drawn empty up front), `items` the frames stored so far, in order. Reaches
   * the steps only (the recorder's `frames`), never an `evidence` frame, so the old look is unchanged.
   */
  | { type: "frames"; stage: string; items: EvidenceItem[]; slots: number }
  | { type: "dispatch"; skill: string }
  /** The chat's own work, as its step progress streams it (chat-agent-loop.ts `onStep`, a `step` frame). */
  | { type: "chat-step"; frame: StepFrame }
  /** The pages a lookup kept (its `web-sources` block, sent right after the lookup's step ends). */
  | { type: "web-sources"; urls: string[] }
  /**
   * A composed card reached the creator: raise one for each `composed-card` block the chat sends (its
   * `onBlock`). Only `emit_card` makes one, and the loop sends its blocks just before that call's step
   * ends (chat-agent-loop.ts: `input.onBlock(block)` … then `steps.done(call.step)`).
   */
  | { type: "card-shown" }
  /**
   * A `corpus-references` block (Sources) reached the creator. It vouches for a library step with no query that ends
   * next: a prefetched answer's step (CHAT_LIBRARY_PREFETCH), which the loop starts, sends its Sources, then ends.
   */
  | { type: "sources-shown" }
  /**
   * A dispatched skill's run ended: with its result (ok), or without (not ok: it threw, or a generator made
   * no card). Not fired for a run cancelled by Stop.
   */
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
  /** The current run's find report said it is carried (built on the video a carried line was built on). */
  carried: boolean;
  /** The last web search or page read: the pages a `web-sources` block names are that lookup's. */
  lastLookup: { id: string; kind: "web" | "page" } | null;
  /** A composed card went out since the last card step started or ended: the next card step to end made it. */
  cardShown: boolean;
  /** Sources went out since the last library step started: a library step with no query that ends next is theirs. */
  sourcesShown: boolean;
  /** The current dispatched run reported its end (`skill-end`): its list is settled, a later failure is the turn's. */
  runEnded: boolean;
  steps: RunStep[];
}

export function initialSteps(skill: string): StepsState {
  return { skill, prefix: "", dispatches: 0, sourced: false, carried: false, lastLookup: null, cardShown: false, sourcesShown: false, runEnded: false, steps: [] };
}

/**
 * The stage every hooks / ideas / script run reports while it finds its proven video
 * (`GROUNDING_STAGE_NAME` in gather-for-run.ts; not imported, that module pulls the retrieval graph in —
 * derive.test.ts reads the source to keep the two equal).
 */
export const GROUNDING_STAGE = "Finding proven outliers";

/** The text simulation's three phases, as `/api/tools/react` reports them (spec §3.4). */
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
/**
 * The source step. Never "proven": the pick can fall back under the 3× bar. The handle and its views
 * live in the chip (`evidence.source`), never in the words (decision 3).
 */
const SOURCE = { picked: "Picked the video to build on", carried: "Building on the same video" } as const;
/**
 * Covers on the find step: a row of pictures says they were looked through, and no more. All six the pick
 * compares (owner 2026-12-08); the same cap as gather-for-run.ts (derive-slots.test.ts keeps them equal).
 * While the step looks, it goes out with this many empty slots (`evidence.slots`), replaced by the covers.
 */
export const MAX_FIND_COVERS = 6;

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
 * A dispatched skill whose own stages are not reported yet (owner §3.3a.3: they come in the next PR)
 * gets ONE step, from its `dispatch` to its run's end (the loop's `skill` end event).
 */
const DISPATCH_STEP: Readonly<Record<string, Words>> = {
  read: ["Reading it past your audience", "Read it past your audience"],
};

/**
 * The chat's own work, by its step kind (chat-steps.ts). A web or page lookup that ran and failed ends
 * `done` with `failed: true` (live sample D6) and is crossed in its working words; any other done step says
 * what was done, never that it succeeded: "Searched the web", not "Found …". The model's argument (the
 * frame's `detail`) is the evidence.
 *
 * A step frame is NOT proof the call ran: the tracker starts a step when the tool's name streams in and
 * ends every one it started, so a library search the governor refuses, a web lookup past the turn's cap
 * and a malformed call left to `closeAll` all end `done`, with no detail (chat-agent-loop.ts). The loop
 * sends the detail exactly when a lookup runs, so a library search, web lookup or page read becomes a step
 * at its first frame with a detail, and a `done` for an id never seen is dropped. A card has no detail:
 * its step is kept, done, only when a composed card went out just before it ended (`card-shown`).
 */
const TOOL_WORDS: Readonly<Record<StepKind, Words>> = {
  library: ["Looking through proven videos", "Looked through proven videos"],
  web: ["Searching the web", "Searched the web"],
  page: ["Reading a page", "Read a page"],
  card: ["Putting it in a card", "Put it in a card"],
  // The live tools (Part 2 §5). The same rule: a live search that finds nothing still "Searched".
  video: ["Reading the video", "Read the video"],
  find: ["Searching live for proven videos", "Searched live for proven videos"],
  creator: ["Reading their recent posts", "Read their recent posts"],
};
/** No count (owner 2026-08-05, §3.3a.1): the pages are drawn as chips beside it. */
const READ_PAGES = "Read these pages";

/** The source step before it lands, on a run that looks through proven videos (it has no working form). */
const PICK_PENDING = "Picking the video to build on";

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
  PICK_PENDING,
];

/** A step not reached yet: drawn dim after the run's real steps. Never sent, never stored. */
export interface PlannedStep {
  id: string;
  words: string;
}

/** The fixed pipelines whose stages speak (remix, explore), in their real order. */
const FIXED_ORDER: Readonly<Record<string, readonly string[]>> = {
  remix: ["Resolving", "Decoding", "Adapting"],
  explore: ["Pulling outliers", "Scoring for your audience"],
};

/** The prefix of the run in progress: the latest dispatch's ("2:"), or none. The chat's own steps are not a run's. */
function currentPrefix(steps: readonly RunStep[]): string {
  for (let i = steps.length - 1; i >= 0; i--) {
    const id = steps[i]!.id;
    if (id.startsWith("tool:")) continue;
    return /^\d+:/.exec(id)?.[0] ?? "";
  }
  return "";
}

/**
 * The steps a run has not reached yet, on a skill whose pipeline is fixed (owner 2026-12-08: hooks, ideas,
 * script, remix, explore; the video test's in PR B). Drawn dim after its real steps, so the creator sees
 * where the run is. Projected from what the server reported, never from a guess at what it will do:
 *
 * - hooks / ideas / script: find → the pick → the writing. No step yet: all three. The find closed with
 *   no video ("No proven video to build on"): the pick is skipped, so it is removed, never left hollow, and
 *   the writing is plain. Grounding off: the writing arrives first, and nothing is left to plan.
 * - remix: get → decode → adapt; explore: find → check. Each stage after the last one reported.
 * - A run with a failed step plans nothing: it stopped there. Any other run (a chat turn, an account read
 *   whose two phases race, a refine, a dispatched read) adds its steps as they happen.
 */
export function plannedSteps(skill: string, steps: readonly RunStep[]): PlannedStep[] {
  const prefix = currentPrefix(steps);
  const run = steps.filter((s) => !s.id.startsWith("tool:") && (prefix ? s.id.startsWith(prefix) : !/^\d+:/.test(s.id)));
  if (run.some((s) => s.status === "failed")) return [];
  const has = (id: string) => run.find((s) => s.id === `${prefix}${id}`);

  const write = WRITE[skill];
  if (write) {
    if (has("write")) return [];
    if (has("source")) return [{ id: `${prefix}write`, words: write.onSource[0] }];
    const writing: PlannedStep = { id: `${prefix}write`, words: write.plain[0] };
    const find = has("find");
    if (find?.words === FIND.none) return [writing];
    const carried = find?.words === FIND_CARRIED[0] || find?.words === FIND_CARRIED[1];
    const pick: PlannedStep = { id: `${prefix}source`, words: carried ? SOURCE.carried : PICK_PENDING };
    return find ? [pick, writing] : [{ id: `${prefix}find`, words: FIND.active }, pick, writing];
  }

  const order = FIXED_ORDER[skill];
  const table = STAGES[skill];
  if (!order || !table) return [];
  const entries = order.map((name) => table[name]!);
  const last = entries.findLastIndex((e) => has(e.id));
  return entries.slice(last + 1).map((e) => ({ id: `${prefix}${e.id}`, words: e.words[0] }));
}

/**
 * A run's finished step → the words it showed while it worked (spec §3.3a.4, owner's honesty rule): a step
 * crossed after it had finished ("Wrote hooks") would still claim a result that does not exist, so it is
 * crossed in its working form ("Writing hooks"). From the run tables only — the chat's own steps are never
 * crossed after they finished. A step with no working form (the picked video, "Picked the video to build
 * on" / "Building on the same video": the pick did happen) keeps its words.
 */
const ATTEMPT_OF: ReadonlyMap<string, string> = new Map(
  [
    [FIND.active, FIND.done] as Words,
    FIND_CARRIED,
    ...Object.values(WRITE).flatMap((w) => [w.plain, w.onSource]),
    ...Object.values(STAGES).flatMap((table) => Object.values(table).map((e) => e.words)),
    ...Object.values(DISPATCH_STEP),
  ].map(([active, done]) => [done, active] as const),
);

/** A finished step's words → the words it showed while it worked (`ATTEMPT_OF`); its own words when it has none. */
export function workingWordsOf(words: string): string {
  return ATTEMPT_OF.get(words) ?? words;
}

/** A step frame's id as part of a step id: the client refuses ids past 64 characters. */
const MAX_FRAME_ID = 40;

type Derived = { state: StepsState; changed: RunStep[] };
const nothing = (state: StepsState): Derived => ({ state, changed: [] });
const tense = (words: Words, status: "active" | "done") => (status === "active" ? words[0] : words[1]);

/**
 * A step's empty slots stand for pictures still to land: a step that stopped working (done, crossed) gets
 * no more, so it draws only the pictures it has (spec §9).
 */
function settled(evidence: StepEvidence | undefined, status: RunStep["status"]): StepEvidence | undefined {
  if (!evidence || status === "active" || evidence.slots === undefined) return evidence;
  const rest: StepEvidence = { ...evidence };
  delete rest.slots;
  return Object.keys(rest).length > 0 ? rest : undefined;
}

/** Put a step in (new: at the end; known: in place), keeping the evidence it had unless it brings its own. */
function put(state: StepsState, step: RunStep): Derived {
  const i = state.steps.findIndex((s) => s.id === step.id);
  const before: StepEvidence | undefined = i === -1 ? undefined : state.steps[i]!.evidence;
  const evidence = settled(before && step.evidence ? { ...before, ...step.evidence } : (step.evidence ?? before), step.status);
  const next: RunStep = { id: step.id, words: step.words, status: step.status, ...(evidence ? { evidence } : {}) };
  const steps = i === -1 ? [...state.steps, next] : state.steps.map((s, j) => (j === i ? next : s));
  return { state: { ...state, steps }, changed: [next] };
}

/**
 * Replace a step already in the list whole, evidence included (`put` keeps the evidence a step had; this
 * drops it). An id not in the list: nothing, so no frame ever reports a step the list does not hold.
 * Exported for its test (both callers pass the working find step).
 */
export function replaceStep(state: StepsState, step: RunStep): Derived {
  if (!state.steps.some((s) => s.id === step.id)) return nothing(state);
  return { state: { ...state, steps: state.steps.map((s) => (s.id === step.id ? step : s)) }, changed: [step] };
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
      // Lit: the find step works, its empty slots drawn up front (the covers replace them, `fromFind`).
      // Ended: nothing yet — the source is announced after assembly.
      return status === "active"
        ? put(state, { id: `${prefix}find`, words: FIND.active, status: "active", evidence: { slots: MAX_FIND_COVERS } })
        : nothing(state);
    }
    if (name === "Generating") {
      let out = nothing(state);
      // The writing starts with no video announced: the find step closes, neutrally (decision 5), and
      // drops its covers — no picture beside a "no video" claim (decision 25).
      if (status === "active" && !state.sourced && workingFind(state)) {
        out = replaceStep(state, { id: `${prefix}find`, words: FIND.none, status: "done" });
      }
      return andPut(out, { id: `${prefix}write`, words: tense(state.sourced ? write.onSource : write.plain, status), status });
    }
    return nothing(state);
  }
  const entry = STAGES[skill]?.[name];
  return entry ? put(state, { id: `${prefix}${entry.id}`, words: tense(entry.words, status), status }) : nothing(state);
}

/**
 * The stage whose one video IS the run's source: a remix is built on the post it resolved. That post's
 * chip is the step's `evidence.source` (not a strip tile), so the folded line reads "Built on @handle"
 * (live run 2026-12-08: it read "Got the video · 3 steps").
 */
const SOURCE_STEP: Readonly<Record<string, string>> = { remix: STAGES.remix!.Resolving!.id };

/** The run's source as an `evidence` frame carries it: one video with its @handle; anything else is not one. */
function postOf(evidence: RunEvidence): StepSource | null {
  if (evidence.items.length !== 1) return null;
  const item = evidence.items[0]!;
  const handle = item.kind === "video" ? normalizeHandle(item.label) : null;
  if (!handle) return null;
  return {
    handle,
    ...(isSafeEvidenceUrl(item.image) ? { image: item.image.trim() } : {}),
    ...(isSafeEvidenceUrl(item.href) ? { href: item.href.trim() } : {}),
    ...(typeof item.metric === "string" && item.metric.trim() ? { metric: item.metric.trim() } : {}),
  };
}

function fromEvidence(state: StepsState, evidence: RunEvidence): Derived {
  // A grounded skill's one picture is its source step (decision 4): the evidence frame is the same video.
  if (WRITE[state.skill]) return nothing(state);
  // The post a remix resolved goes to its get step, whichever step the run is on when it lands.
  const sourceStep = evidence.step ? undefined : SOURCE_STEP[state.skill];
  const post = sourceStep ? postOf(evidence) : null;
  if (sourceStep && post) {
    const target = state.steps.find((s) => s.id === `${state.prefix}${sourceStep}`);
    return target ? put(state, { ...target, evidence: { ...target.evidence, source: post } }) : nothing(state);
  }
  // Named: that step's, or nobody's. A name outside the table never falls back to the newest step.
  const named = evidence.step ? STAGES[state.skill]?.[evidence.step] : undefined;
  if (evidence.step && !named) return nothing(state);
  const id = named ? `${state.prefix}${named.id}` : state.steps[state.steps.length - 1]?.id;
  const target = id ? state.steps.find((s) => s.id === id) : undefined;
  if (!target) return nothing(state);
  return put(state, { ...target, evidence: { ...target.evidence, items: evidence.items } });
}

function fromSource(state: StepsState, e: Extract<StepEvent, { type: "source" }>): Derived {
  const handle = normalizeHandle(e.handle);
  if (!handle) return nothing(state);
  const sourced = { ...state, sourced: true };
  // The find step, if this run lit one, is done now (its covers kept): its video is picked. Never invented.
  const doneWords = state.carried ? FIND_CARRIED[1] : FIND.done;
  const found = workingFind(state) ? put(sourced, { id: `${state.prefix}find`, words: doneWords, status: "done" }) : nothing(sourced);
  // The one number a step carries: the picked video's own views, in its chip (decision 3). Said as the
  // hook cards say the same video's views (`viewsLabel`: "477K", never "477.2K" beside a card's "477K").
  const metric = typeof e.views === "number" && Number.isFinite(e.views) && e.views > 0 ? `${viewsLabel(e.views)} views` : null;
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

/**
 * What the find step looked through (decision 24), while the current run's find step still works: it is
 * replaced whole — its empty slots too, and a later report (the seam's fallback, or a carried pin that
 * failed and retrieved) replaces an earlier one. Pictures only: a compared row's handle, stat and link are
 * not what this step claims. A carried run says so, with no covers and no slots: it looked nothing through.
 */
function fromFind(state: StepsState, e: Extract<StepEvent, { type: "find" }>): Derived {
  const step = workingFind(state);
  if (!step) return nothing(state);
  const next: StepsState = { ...state, carried: e.carried };
  const covers = e.carried
    ? []
    : e.items
        .filter((item) => item.kind === "video" && isSafeEvidenceUrl(item.image))
        .slice(0, MAX_FIND_COVERS)
        .map((item) => ({ kind: "video" as const, image: item.image!.trim() }));
  return replaceStep(next, {
    id: step.id,
    words: e.carried ? FIND_CARRIED[0] : FIND.active,
    status: "active",
    ...(covers.length > 0 ? { evidence: { items: covers } } : {}),
  });
}

/**
 * A video's frames on the step of the stage that names them (the remix's "Working out why it worked"):
 * its empty slots first, then each frame as it is stored, in place. Pictures only: a frame with no safe
 * address is dropped, and no more frames than the slots it named. A step not in the list yet (or a stage
 * no table names) gets nothing. A step already done keeps the frames and draws no empty slot (`settled`).
 */
function fromFrames(state: StepsState, e: Extract<StepEvent, { type: "frames" }>): Derived {
  const entry = STAGES[state.skill]?.[e.stage];
  const target = entry ? state.steps.find((s) => s.id === `${state.prefix}${entry.id}`) : undefined;
  if (!target) return nothing(state);
  const slots = Number.isInteger(e.slots) ? Math.max(0, Math.min(e.slots, MAX_SLOTS)) : 0;
  const items = e.items
    .filter((item) => item.kind === "frame" && isSafeEvidenceUrl(item.image))
    .slice(0, slots)
    .map((item) => ({ kind: "frame" as const, image: item.image!.trim(), ...(Number.isInteger(item.idx) ? { idx: item.idx } : {}) }));
  const next: StepEvidence = { ...target.evidence };
  delete next.items;
  delete next.slots;
  if (items.length > 0) next.items = items;
  if (slots > 0) next.slots = slots;
  // Nothing left to draw (a pass that stored nothing takes its slots back): the step, with no evidence.
  if (Object.keys(next).length === 0) return replaceStep(state, { id: target.id, words: target.words, status: target.status });
  return put(state, { ...target, evidence: next });
}

function fromDispatch(state: StepsState, skill: string): Derived {
  const dispatches = state.dispatches + 1;
  const next: StepsState = { ...state, skill, dispatches, prefix: dispatches > 1 ? `${dispatches}:` : "", sourced: false, carried: false, runEnded: false };
  const words = DISPATCH_STEP[skill];
  return words ? put(next, { id: `${next.prefix}run`, words: words[0], status: "active" }) : nothing(next);
}

function fromChatStep(state: StepsState, frame: StepFrame): Derived {
  const id = `tool:${frame.id.slice(0, MAX_FRAME_ID)}`;
  if (frame.kind === "card") return fromCardStep(state, id, frame.status);
  const detail = frame.detail?.trim();
  if (frame.kind === "library" && !detail && !state.steps.some((s) => s.id === id)) return fromSourcesStep(state, id, frame.status);
  // Not a step until it runs (its first frame with a detail): a refused or unrun call ends `done` with none.
  if (!detail && !state.steps.some((s) => s.id === id)) return nothing(state);
  // The model's own argument: a library query or web question is the step's query; a page's site its chip.
  const evidence: StepEvidence | undefined = !detail ? undefined : frame.kind === "page" ? { pages: [detail] } : { query: detail };
  const next = frame.kind === "web" || frame.kind === "page" ? { ...state, lastLookup: { id, kind: frame.kind } } : state;
  // A lookup that ran and failed (its `done` frame marked, live sample D6): crossed in its working words, its
  // argument kept — "Searching the web", never "Searched the web" over a search that found nothing.
  if (frame.failed) return put(next, { id, words: TOOL_WORDS[frame.kind][0], status: "failed", ...(evidence ? { evidence } : {}) });
  return put(next, { id, words: tense(TOOL_WORDS[frame.kind], frame.status), status: frame.status, ...(evidence ? { evidence } : {}) });
}

/**
 * An `emit_card` call: a step only when it made a card. The loop sends a call's composed cards just before
 * its step ends, and runs one call at a time, so a `card-shown` since the last card step started or ended
 * is this call's. Its start clears the mark: a card that went out earlier was another call's.
 */
function fromCardStep(state: StepsState, id: string, status: "active" | "done"): Derived {
  const next: StepsState = { ...state, cardShown: false };
  if (status === "active" || !state.cardShown) return nothing(next);
  return put(next, { id, words: TOOL_WORDS.card[1], status: "done" });
}

/**
 * A library step with no query, not yet a step: its start clears the Sources mark (Sources sent earlier were another
 * search's); its end is a step only when Sources went out since ("Looked through proven videos", done, no evidence).
 * That is the prefetched answer's step (chat-agent-loop.ts: start, the Sources block, end). A search the governor
 * refused, or one that never ran, ends with no Sources after its start, so it stays no step, as before.
 */
function fromSourcesStep(state: StepsState, id: string, status: "active" | "done"): Derived {
  const next: StepsState = { ...state, sourcesShown: false };
  if (status === "active" || !state.sourcesShown) return nothing(next);
  return put(next, { id, words: TOOL_WORDS.library[1], status: "done" });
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

/** A step of the run now in progress: it carries the current dispatch's prefix; the chat's own steps are not its. */
function ofCurrentRun(state: StepsState, id: string): boolean {
  if (id.startsWith("tool:")) return false;
  return state.prefix ? id.startsWith(state.prefix) : !/^\d+:/.test(id);
}

/**
 * The current run's LAST step, crossed in the words it showed while it worked (`ATTEMPT_OF`), when none
 * of its steps still works — its steps all ended, then it made no result — so a list never claims a
 * result that does not exist (spec §3.3a.4). Null when one still works (that one takes the cross), when
 * it has no step, or when its last is already crossed. Never one of the chat's own steps, never a
 * previous dispatch's (`ofCurrentRun`).
 */
function lastStepCrossed(state: StepsState): RunStep | null {
  const current = state.steps.filter((s) => ofCurrentRun(state, s.id));
  const last = current[current.length - 1];
  if (!last || current.some((s) => s.status === "active") || last.status === "failed") return null;
  return { ...last, status: "failed", words: workingWordsOf(last.words) };
}

function fromSkillEnd(given: StepsState, skill: string, ok: boolean): Derived {
  if (skill !== given.skill) return nothing(given);
  const state: StepsState = { ...given, runEnded: true };
  if (!ok) {
    // It threw, or a generator made no card, and the turn goes on (the loop caught it), so no `fail` comes:
    // the run gets the cross where it stopped, as a failed run does (`fromFail`) — every step of it still
    // working, or its last when all had ended. The chat's own steps and earlier runs' keep theirs.
    let out = nothing(state);
    for (const s of state.steps) if (s.status === "active" && ofCurrentRun(state, s.id)) out = andPut(out, { ...s, status: "failed" });
    const last = lastStepCrossed(state);
    return last ? andPut(out, last) : out;
  }
  // Returned: only a run with no stages of its own has a step to close here.
  const words = DISPATCH_STEP[skill];
  const id = `${state.prefix}run`;
  if (!words || !state.steps.some((s) => s.id === id)) return nothing(state);
  return put(state, { id, words: words[1], status: "done" });
}

/**
 * The run failed (an `error` frame, a run that made nothing, an early end): every step still working gets
 * the cross where it stopped. When nothing of the current run is still working, its LAST step gets the
 * cross in its working words (`lastStepCrossed`, the same cross a dispatched run's failed `skill-end`
 * makes). Never a dispatched run that already ended (`skill-end`): a returned run's list went with its
 * result, a failed one's is already crossed, and a later failure is the turn's. A run with no steps: nothing.
 */
function fromFail(state: StepsState): Derived {
  let out = nothing(state);
  for (const s of state.steps) if (s.status === "active") out = andPut(out, { ...s, status: "failed" });
  if (state.runEnded) return out;
  const last = lastStepCrossed(state);
  return last ? andPut(out, last) : out;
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
    case "frames":
      return fromFrames(state, event);
    case "dispatch":
      return fromDispatch(state, event.skill);
    case "chat-step":
      return fromChatStep(state, event.frame);
    case "web-sources":
      return fromWebSources(state, event.urls);
    case "card-shown":
      return nothing({ ...state, cardShown: true });
    case "sources-shown":
      return nothing({ ...state, sourcesShown: true });
    case "skill-end":
      return fromSkillEnd(state, event.skill, event.ok);
    case "fail":
      return fromFail(state);
    default:
      // An event this build does not know (an older or newer producer): nothing, never a throw in a stream.
      return nothing(state);
  }
}
