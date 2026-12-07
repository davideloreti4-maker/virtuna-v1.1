/**
 * start-steps.ts — /start's steps (funnel spec §3.2): platform → niche → goal → account, one question per
 * screen. Pure. A visitor may go back to any step, never past the first question not yet answered: an
 * address or a stored step that names a later one shows that question instead. The bar counts the three
 * questions; the account step has none.
 *
 * `arrivalOf` is what a visit opens with. The landing's handle field sends its text on in the address
 * (`/start?handle=…`): a TikTok handle answers the first question, so the visit opens on the second.
 */
import {
  answersOf,
  cleanHandle,
  isStartStep,
  nicheAnswered,
  START_STEPS,
  type StartAnswers,
  type StartStep,
  type StoredStart,
} from "./answers";

export const QUESTION_COUNT = 3;

const indexOf = (step: StartStep): number => START_STEPS.indexOf(step);

/** The first step whose question is not answered; the account step once all three are. */
export function firstOpenStep(a: StartAnswers): StartStep {
  if (a.platforms.length === 0) return "platform";
  if (!nicheAnswered(a)) return "niche";
  if (!a.goal) return "goal";
  return "account";
}

/** The step to show: the one asked for when it is not past the first open one; else the first open one. */
export function resolveStep(requested: StartStep | null, a: StartAnswers): StartStep {
  const open = firstOpenStep(a);
  if (requested === null) return open;
  return indexOf(requested) <= indexOf(open) ? requested : open;
}

/** `?step=` as a step, or null. */
export function stepParamOf(value: unknown): StartStep | null {
  return isStartStep(value) ? value : null;
}

export function previousStep(step: StartStep): StartStep | null {
  const i = indexOf(step);
  return i > 0 ? (START_STEPS[i - 1] ?? null) : null;
}

export function nextStep(step: StartStep): StartStep | null {
  const i = indexOf(step);
  return i < START_STEPS.length - 1 ? (START_STEPS[i + 1] ?? null) : null;
}

/** The bar's filled segments: 1 to 3 on the questions; null on the account step (no bar). */
export function barOf(step: StartStep): number | null {
  return step === "account" ? null : indexOf(step) + 1;
}

export const startHref = (step: StartStep): string => `/start?step=${step}`;

/** What a visit opens with. */
export interface Arrival {
  answers: StartAnswers;
  step: StartStep;
  /** The landing's handle text when it cannot be a TikTok handle: the platform step shows it, to be put right. */
  tiktokDraft?: string;
}

/**
 * The stored visit, read with the address it arrives at (`?step=`, and the landing's `?handle=`).
 *
 * - No handle, or one that is empty once the spaces around it and the "@" its field already shows are off
 *   (the landing's form sends an untouched field as `handle=`): the stored answers, at the address's step or
 *   else the stored one.
 * - A TikTok handle (`cleanHandle`, the platform step's own rule: a profile link gives its handle): TikTok
 *   picked with it, over a stored handle; every other stored answer stays. The niche is asked next.
 * - Text that cannot be a handle: the platform step, with nothing answered for the visitor. The text is handed
 *   back as `tiktokDraft` so the step can show it, and say what is wrong when they go on.
 *
 * Every step goes through `resolveStep`; the address's own `?step=` still comes first.
 */
export function arrivalOf(query: URLSearchParams, stored: StoredStart): Arrival {
  const { step: storedStep, ...kept } = stored;
  const asked = stepParamOf(query.get("step"));
  const typed = (query.get("handle") ?? "").trim().replace(/^@/, "").trim();
  if (typed === "") return { answers: kept, step: resolveStep(asked ?? storedStep, kept) };

  const handle = cleanHandle("tiktok", typed);
  if (!handle) return { answers: kept, step: resolveStep("platform", kept), tiktokDraft: typed };

  const answers = answersOf({ ...kept, platforms: [...kept.platforms, "tiktok"], tiktokHandle: handle });
  return { answers, step: resolveStep(asked ?? "niche", answers) };
}
