import type { FunnelAnswers } from "./step";

/** The visitor's answers, kept in this browser across reloads and the Whop round-trip (not per user:
 *  they must survive the anonymous → account switch). */
export const FUNNEL_ANSWERS_KEY = "attila.funnel.v1";

function clean(raw: unknown): FunnelAnswers {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: FunnelAnswers = {};
  if (r.platform === "tiktok" || r.platform === "instagram") out.platform = r.platform;
  if (typeof r.niche === "string" && /^[a-z0-9-]{1,40}$/.test(r.niche)) out.niche = r.niche;
  if (r.feedSeen === true) out.feedSeen = true;
  if (typeof r.buildStartedAt === "number" && Number.isFinite(r.buildStartedAt)) out.buildStartedAt = r.buildStartedAt;
  if (typeof r.paidAt === "number" && Number.isFinite(r.paidAt)) out.paidAt = r.paidAt;
  return out;
}

export function readAnswers(store: Pick<Storage, "getItem">): FunnelAnswers {
  try {
    return clean(JSON.parse(store.getItem(FUNNEL_ANSWERS_KEY) ?? "null"));
  } catch {
    return {};
  }
}

export function writeAnswers(store: Pick<Storage, "getItem" | "setItem">, patch: FunnelAnswers): FunnelAnswers {
  const next = clean({ ...readAnswers(store), ...patch });
  store.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify(next));
  return next;
}

export function clearAnswers(store: Pick<Storage, "removeItem">): void {
  store.removeItem(FUNNEL_ANSWERS_KEY);
}
