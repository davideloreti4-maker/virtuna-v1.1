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
  /**
   * How many pictures the step fills, when its producer knows it before they land (the find step's
   * compared videos, a video test's frames): the ones not in yet are drawn as empty slots (owner
   * 2026-12-08, the old Test filmstrip). Never a count in words.
   */
  slots?: number;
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
  /**
   * The run is over: `failed`, it ended without an answer; `done`, its answer rows are all stored (a chat
   * turn stores one row per dispatched run, then its words, so the first answer row is not the end).
   * A reopened wait waits until this is set (or its window passes). Absent: still running, or a row
   * written before `done` existed.
   */
  ended?: "failed" | "done";
  /** A video simulation's run, once it has one: its running card on return. */
  analysisId?: string;
  /** A chat turn's id: a reopened wait stops the turn on the server with it (`/api/tools/chat/stop`). */
  turnId?: string;
}

const MAX_ID = 64;
const MAX_WORDS = 140;
const MAX_QUERY = 160;
const MAX_HANDLE = 64;
/** A stat longer than this is not a stat: dropped, never clipped into a different number. */
const MAX_METRIC = 40;
const MAX_PAGES = 5;
/** A strip of more slots than this is not a step's pictures (a video test cuts at most a dozen frames). */
export const MAX_SLOTS = 12;
/** A run reports a handful of steps; a list past this is a runaway producer, not a run. */
export const MAX_STEPS = 24;
/**
 * A public site's bare host name: dot-separated labels (letters, digits, inner hyphens), ending in an
 * alphabetic TLD of 2+ letters (or an internationalised one, `xn--…`). Nothing that could steer a URL.
 *
 * A page chip draws the site's icon from `https://<domain>/favicon.ico`, a GET the creator's own browser
 * makes. So the host must be a public site: the TLD rule refuses every IP literal (`127.0.0.1`,
 * `169.254.169.254`; an IPv6 literal never matches the labels), and `PRIVATE_NAME` the names that
 * resolve inside the creator's own network. (A public name that resolves to a private address, as
 * `*.nip.io` does, cannot be told apart without DNS; the browser's own private-network rules are the
 * floor there.)
 */
const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/i;
/**
 * `localhost` (RFC 6761), mDNS `.local`, the private-use `.internal` and `home.arpa` (RFC 8375), and the
 * undelegated names home and office networks use (`.lan`, `.home`, `.corp`, `.localdomain`, `.intranet`,
 * `.private`).
 */
const PRIVATE_NAME = /(?:^|\.)(?:localhost|local|internal|home\.arpa|lan|home|corp|localdomain|intranet|private)$/i;

/** A page a step may draw as a chip (and fetch the icon of): a public site's bare host name. */
export function isPageDomain(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const v = value.trim();
  return DOMAIN.test(v) && !PRIVATE_NAME.test(v);
}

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
    .filter(isPageDomain)
    .map((p) => p.trim().toLowerCase())
    .filter((p, i, all) => all.indexOf(p) === i)
    .slice(0, MAX_PAGES);
  const slots = typeof r.slots === "number" && Number.isInteger(r.slots) && r.slots > 0 && r.slots <= MAX_SLOTS ? r.slots : null;
  const evidence: StepEvidence = {
    ...(items.length > 0 ? { items } : {}),
    ...(source ? { source } : {}),
    ...(query ? { query } : {}),
    ...(pages.length > 0 ? { pages } : {}),
    ...(slots ? { slots } : {}),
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
  const turnId = cleanText(r.turnId, MAX_ID);
  return {
    skill,
    startedAt,
    steps: parseRunSteps(r.steps),
    ...(r.ended === "failed" || r.ended === "done" ? { ended: r.ended } : {}),
    ...(analysisId ? { analysisId } : {}),
    ...(turnId ? { turnId } : {}),
  };
}

/**
 * The folded line (spec §3.2): "Built on @handle · 4 steps" when the run picked a video, else the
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
