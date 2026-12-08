/**
 * THE USAGE SCOPE — who and what a model call or scrape is for, without threading ids through
 * 38 call sites.
 *
 * A billing route exports its handler through `metered()`, which opens a scope for the request. The
 * gate (`getCreditQuotaVerdict`) then names the user and action with `noteUsageUser`. Every metered
 * client reads the scope when its call finishes (`currentUsageTag`) and writes one ledger row
 * (cost-ledger.ts). Work started inside the handler — a streaming body's start(), a kept-alive
 * promise — inherits the scope, because AsyncLocalStorage follows async continuations.
 *
 * A chat turn can run a skill: `withUsageAction` opens a CHILD scope for it that shares the request
 * (its id, user, delivered set and write list) but tags calls with the skill.
 *
 * Outside any scope (crons, scripts, a route not yet wrapped) a call is `unattributed`.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

export const UNATTRIBUTED = "unattributed";

interface RequestUsage {
  requestId: string;
  userId: string | null;
  /** The request's own action. The first one named wins. */
  action: string | null;
  /** Actions delivered in this request. */
  delivered: Set<string>;
  /** Ledger writes started in this request, so a delivery can wait for them. */
  writes: Promise<unknown>[];
}

interface UsageScope {
  request: RequestUsage;
  /** Set only in a child scope (`withUsageAction`). */
  action: string | null;
}

const store = new AsyncLocalStorage<UsageScope>();

/** What a call made right now is for. */
export interface UsageTag {
  requestId: string | null;
  userId: string | null;
  action: string;
  /** Whether that action was already delivered in this request. */
  delivered: boolean;
}

/** Wrap a route handler: `export const POST = metered(handlePost)`. */
export function metered<A extends unknown[], R>(handler: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return (...args: A) =>
    store.run(
      {
        request: { requestId: randomUUID(), userId: null, action: null, delivered: new Set(), writes: [] },
        action: null,
      },
      () => handler(...args),
    );
}

/** Name the request's user and action. Later calls never overwrite what is already set. */
export function noteUsageUser(userId: string, action: string): void {
  const scope = store.getStore();
  if (!scope) return;
  scope.request.userId ??= userId;
  scope.request.action ??= action;
}

/** Run `fn` with its calls tagged as `action`, inside the same request. */
export function withUsageAction<T>(action: string, fn: () => Promise<T>): Promise<T> {
  const scope = store.getStore();
  if (!scope) return fn();
  return store.run({ request: scope.request, action }, fn);
}

export function currentUsageTag(): UsageTag {
  const scope = store.getStore();
  if (!scope) return { requestId: null, userId: null, action: UNATTRIBUTED, delivered: false };
  const action = scope.action ?? scope.request.action ?? UNATTRIBUTED;
  return {
    requestId: scope.request.requestId,
    userId: scope.request.userId,
    action,
    delivered: scope.request.delivered.has(action),
  };
}

/** Remember a ledger write so a later delivery waits for it. No-op outside a scope. */
export function trackUsageWrite(write: Promise<unknown>): void {
  store.getStore()?.request.writes.push(write);
}

/**
 * Mark `action` delivered in this request. Returns the request id and the writes to wait for before
 * flipping stored rows, or null outside a scope. Synchronous on purpose: rows written after this call
 * are stored delivered at once.
 */
export function noteDelivered(action: string): { requestId: string; pending: Promise<unknown>[] } | null {
  const scope = store.getStore();
  if (!scope) return null;
  scope.request.delivered.add(action);
  return { requestId: scope.request.requestId, pending: [...scope.request.writes] };
}
