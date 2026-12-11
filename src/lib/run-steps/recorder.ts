/**
 * recorder.ts — a route's run, reported as steps (spec 2026-12-07 §3.3, §3.3b).
 *
 * Wraps the route's own `send`: every frame goes out exactly as before (the old look reads `stage` and
 * `evidence`; the new look's live line reads the chat's `step`), and `stage`, `evidence`, `source`,
 * `dispatch`, `step` (the chat step progress), a `web-sources` or `composed-card` `block` and `error` frames
 * are also turned into the run's steps (derive.ts) and sent as `run-step` frames right after them. A
 * `composed-card` block is no step itself: it vouches for the `emit_card` step that ends next, in frame
 * order, so it goes through this same `send` and gate as that step's frames. A dispatched skill's
 * end comes in through `skillEnd`; a run that ends with no result and no `error` frame, through `fail`; what
 * the find step looked through (the grounding seam's `onFind`), through `found` — sent only as that step's
 * `run-step`, never as a frame of its own. As the steps change the run is kept on its question row (`persist`,
 * question-run.ts) so a reload or another device reads it; the answer's stored row takes the finished
 * list (`forAnswer`), or, when the turn ends early, the list closed with its crosses (`close`). Once every
 * answer row is stored the question's run is marked over (`end`), so a reopened wait knows to stop.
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
   * find step and sent as its `run-step` only — never as a frame of its own (never `evidence`), so the
   * old look's rail does not change. Behind the live gate.
   */
  found: (find: { carried: boolean; items: EvidenceItem[] }) => void;
  /**
   * A video's own frames for the step of `stage` (the remix's decode): its slots, then the frames stored
   * so far (derive.ts `frames`). Sent as that step's `run-step` only — never as a frame of its own (never
   * `evidence`), so the old look's rail does not change. Behind the live gate.
   */
  frames: (stage: string, frames: { items: EvidenceItem[]; slots: number }) => void;
  /**
   * A dispatched skill's run ended with its result (`ok`) or without it: it threw, or a generator made no
   * card (the chat loop's `onSkillEnd`). Behind the live gate.
   */
  skillEnd: (skill: string, ok: boolean) => void;
  /**
   * The run ended without its result and without an `error` frame (a runner that caught its own failure,
   * or made nothing, and returned no card): what an `error` frame does to the steps, with no frame of the
   * route's own — every working step gets the cross, sent as its `run-step`, and the stored run is marked
   * ended (spec 2026-12-07 §3.3a.4). Behind the live gate.
   */
  fail: () => void;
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
  /**
   * The run is over and its answer rows are stored (live sample D1, 2026-12-08): a reopened wait reads the
   * question row, and a chat turn stores several answer rows over time, so the first one is not the end.
   * Marks the stored run `ended: "done"` — unless it already ended `failed`, which stands — and keeps it
   * (the same coalesced chain as the steps, so it never lands before a step write still out). Call it
   * AFTER the last answer row is inserted, before `flush`: a `done` that lands before the last row would
   * stop the reopened wait before that row arrives. Once; a second call writes nothing. Sends no frame.
   * Works whatever the live gate says (like `close`): the rows are stored, whoever is reading.
   */
  end: () => void;
  /**
   * Resolves once the last progress write has landed, or after `FLUSH_CAP_MS`, whichever comes first (a
   * hung write must not hold the stream open). Await it before closing the stream.
   */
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
  /**
   * A chat turn's id, kept on its question's run (`StoredRun.turnId`) from the first write, so a reloaded
   * tab can stop the turn on the server (`/api/tools/chat/stop`, live sample D2). Absent: none stored.
   */
  turnId?: string;
  /** Injected in tests. */
  now?: () => Date;
}

/** The most `flush` waits for the progress writes: the stream closes then, the writes go on unawaited. */
export const FLUSH_CAP_MS = 2_000;

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A `block` frame's block type, or null when it has none. */
function blockType(block: unknown): string | null {
  return block && typeof block === "object" ? str((block as { type?: unknown }).type) : null;
}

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
  let warnedPending = false;
  const snapshot = (): StoredRun => ({
    skill: state.skill,
    startedAt,
    steps: state.steps,
    ...(ended ? { ended } : {}),
    ...(input.turnId ? { turnId: input.turnId } : {}),
  });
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

  /** The run ended failed: its working steps get the cross (sent), and the stored run is marked ended. */
  const endFailed = () => {
    ended = "failed";
    apply({ type: "fail" });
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
      // A composed card reached the creator: the card step that ends next made it (derive.ts `card-shown`).
      if (blockType(d.block) === "composed-card") apply({ type: "card-shown" });
      // Sources reached the creator: the library step with no query that ends next is theirs (`sources-shown`).
      if (blockType(d.block) === "corpus-references") apply({ type: "sources-shown" });
      const urls = webSourceUrls(d.block);
      if (urls) apply({ type: "web-sources", urls });
    } else if (event === "error") {
      endFailed();
    }
  };

  // The question names its run at once (spec §3.3b): a reload before the first step already waits on it.
  persist();

  const takeForRow = (): { steps: RunStep[] } | undefined => {
    if (answered) return undefined;
    answered = true;
    return state.steps.length > 0 ? { steps: state.steps } : undefined;
  };

  return {
    send,
    found: (find) => {
      if (isLive()) apply({ type: "find", carried: find?.carried === true, items: Array.isArray(find?.items) ? find.items : [] });
    },
    frames: (stage, frames) => {
      if (isLive()) apply({ type: "frames", stage, items: Array.isArray(frames?.items) ? frames.items : [], slots: frames?.slots ?? 0 });
    },
    skillEnd: (skill, ok) => {
      if (isLive()) apply({ type: "skill-end", skill, ok });
    },
    fail: () => {
      if (isLive()) endFailed();
    },
    steps: () => state.steps,
    forAnswer: takeForRow,
    close: () => {
      if (answered) return undefined;
      ended = "failed";
      apply({ type: "fail" }, true);
      return takeForRow();
    },
    end: () => {
      if (ended) return;
      ended = "done";
      persist();
    },
    flush: () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cap = new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          if (!warnedPending) {
            warnedPending = true;
            console.warn("[run-steps] progress write still pending at close (not awaited)");
          }
          resolve();
        }, FLUSH_CAP_MS);
      });
      return Promise.race([chain, cap]).finally(() => clearTimeout(timer));
    },
  };
}
