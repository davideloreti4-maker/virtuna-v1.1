import type { FunnelAnswers } from "./step";

/** The visitor's answers, kept in this browser across reloads and the Whop round-trip. `v2`: the handle-first
 *  answers (the teaser-first `v1` never shipped). */
export const FUNNEL_ANSWERS_KEY = "attila.funnel.v2";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** TikTok's handle rule (`HANDLE_PATTERN`, posted.ts:32) covers Instagram's (`[a-z0-9._]{1,30}`). */
const HANDLE = /^[a-z0-9._]{1,50}$/;
const time = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function clean(raw: unknown): FunnelAnswers {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: FunnelAnswers = {};
  if (typeof r.userId === "string" && UUID.test(r.userId)) out.userId = r.userId;
  if (typeof r.handle === "string" && HANDLE.test(r.handle)) out.handle = r.handle;
  if (r.platform === "tiktok" || r.platform === "instagram") out.platform = r.platform;
  if (typeof r.isOwn === "boolean") out.isOwn = r.isOwn;
  if (r.lens === "grow" || r.lens === "sell") out.lens = r.lens;
  if (r.unreadable === true) out.unreadable = true;
  if (time(r.buildStartedAt)) out.buildStartedAt = r.buildStartedAt;
  if (typeof r.audienceId === "string" && UUID.test(r.audienceId)) out.audienceId = r.audienceId;
  if (time(r.paidAt)) out.paidAt = r.paidAt;
  if (time(r.testStartedAt)) out.testStartedAt = r.testStartedAt;
  return out;
}

export function readAnswers(store: Pick<Storage, "getItem">): FunnelAnswers {
  let raw: unknown;
  try {
    raw = JSON.parse(store.getItem(FUNNEL_ANSWERS_KEY) ?? "null");
  } catch {
    return {};
  }
  const kept = clean(raw);
  if (raw && typeof raw === "object") {
    const dropped = Object.keys(raw as object).filter((k) => !(k in kept) && (raw as Record<string, unknown>)[k] !== undefined);
    if (dropped.length) console.warn("[funnel] kept answers dropped", dropped);
  }
  return kept;
}

/** Merges a patch (an `undefined` value removes that answer). A store that refuses to write keeps the answers
 *  for this page only, and says so in the log. */
export function writeAnswers(store: Pick<Storage, "getItem" | "setItem">, patch: FunnelAnswers): FunnelAnswers {
  const next = clean({ ...readAnswers(store), ...patch });
  try {
    store.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn("[funnel] answers not kept", e);
  }
  return next;
}

export function clearAnswers(store: Pick<Storage, "removeItem">): void {
  store.removeItem(FUNNEL_ANSWERS_KEY);
}

/** Answers kept for another user are not this user's (a shared browser, another sign-in). */
export function answersFor(answers: FunnelAnswers, userId: string): FunnelAnswers {
  return answers.userId !== undefined && answers.userId !== userId ? {} : answers;
}
