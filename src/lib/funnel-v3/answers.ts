/** The v3 visitor's answers, kept in this browser across reloads and the Whop round-trip. */
export const FUNNEL_V3_ANSWERS_KEY = "attila.funnel.v3";

export interface FunnelV3Answers {
  /** Whose answers these are (the session's user): another user's are dropped. */
  userId?: string;
  goal?: "grow" | "sell";
  platform?: "tiktok" | "instagram";
  handle?: string;
  /** "I don't have an account yet". */
  noAccount?: true;
  email?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HANDLE = /^[a-z0-9._]{1,50}$/;
export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** The email rule of the checkout's step 1: trimmed, lower-cased, ≤ 254, one @ and a dot after it. */
export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && EMAIL.test(e) ? e : null;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function clean(raw: unknown): FunnelV3Answers {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: FunnelV3Answers = {};
  if (typeof r.userId === "string" && UUID.test(r.userId)) out.userId = r.userId;
  if (r.goal === "grow" || r.goal === "sell") out.goal = r.goal;
  if (r.platform === "tiktok" || r.platform === "instagram") out.platform = r.platform;
  if (typeof r.handle === "string" && HANDLE.test(r.handle)) out.handle = r.handle;
  if (r.noAccount === true) out.noAccount = true;
  const email = cleanEmail(r.email);
  if (email) out.email = email;
  return out;
}

/** What the store gives back; null when it gives nothing: no store (blocked, a private window), a read that throws,
 *  nothing kept (also what a store that refuses every write reads back) or a value that is not JSON. */
function keptIn(store: Pick<Storage, "getItem"> | null): FunnelV3Answers | null {
  if (!store) return null;
  try {
    const raw = store.getItem(FUNNEL_V3_ANSWERS_KEY);
    return raw === null ? null : clean(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function readV3Answers(store: Pick<Storage, "getItem"> | null): FunnelV3Answers {
  return keptIn(store) ?? {};
}

/** Merges a patch: an `undefined` value removes that answer; a value that is not an answer removes it too, and is
 *  logged. A patch carrying another user's valid id starts clean; answers kept with no user id are this browser's
 *  own, written before the session existed, and the first id adopts them. The owner tag stays unless a patch carries
 *  a different valid id (an `undefined` or invalid one never strips it). A store that refuses to write keeps the
 *  answers for this page only, and says so in the log.
 *
 *  `fallback`: the caller's answers in memory, the base when the store gives nothing back (`keptIn`). Without it, a
 *  page with no working store would keep only each write's own patch, and lose the earlier answers. */
export function writeV3Answers(
  store: Store | null,
  patch: Partial<Record<keyof FunnelV3Answers, unknown>>,
  fallback?: FunnelV3Answers,
): FunnelV3Answers {
  const kept = keptIn(store) ?? clean(fallback);
  const valid = clean(patch);
  const otherUser = valid.userId !== undefined && kept.userId !== undefined && kept.userId !== valid.userId;
  const merged: Record<string, unknown> = { ...(otherUser ? {} : kept) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete merged[k];
    else merged[k] = v;
  }
  const next = clean({ ...merged, userId: valid.userId ?? kept.userId });
  const dropped = Object.entries(patch).filter(([k, v]) => v !== undefined && !(k in valid)).map(([k]) => k);
  if (dropped.length) console.warn("[funnel-v3] answers dropped", dropped);
  try {
    store?.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn("[funnel-v3] answers not kept", e);
  }
  return next;
}

export function clearV3Answers(store: Pick<Storage, "removeItem"> | null): void {
  store?.removeItem(FUNNEL_V3_ANSWERS_KEY);
}
