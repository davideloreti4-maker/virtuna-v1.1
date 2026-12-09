"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { NumenTier } from "@/lib/whop/config";

/**
 * The credit balance: `usage` under the credit meter (`BILLING_METER` unset; phase 4 deletes it). Present whether
 * or not enforcement is switched on (`enforced`). See lib/billing/quota.ts.
 */
export interface CreditUsage {
  used: number;
  /** null = unlimited (Studio, outside a trial). */
  limit: number | null;
  /** null = unlimited. Never negative. */
  remaining: number | null;
  /** Whether hitting the limit would actually block (BILLING_ENFORCE_QUOTA). */
  enforced: boolean;
  /** Whether the 5-Reading $1-trial pool is what's being measured. */
  inTrial: boolean;
  /** When the allowance resets — the renewal date, or the day the trial converts. */
  renewsAt: string | null;
  periodStart: string | null;
}

/**
 * The weekly usage meter: `usage` under `BILLING_METER=usd` (spec 2026-12-08 §2, decision D1). A percentage and
 * a reset time, never dollars or credits.
 */
export interface MeterUsage {
  /** 0–100, floored; 100 exactly when the next metered action is refused. */
  percentUsed: number;
  /** When this usage resets (ISO): next Monday 00:00 UTC, or the trial's end. Null with no plan. */
  resetsAt: string | null;
  /** Whether hitting 100% would actually block (BILLING_ENFORCE_QUOTA). */
  enforced: boolean;
  /** The trial's one pool, not a plan's week. */
  inTrial: boolean;
}

/** Either meter's `usage`. The server sends one shape or the other; tell them apart with `isMeterUsage`. */
export type UsageData = CreditUsage | MeterUsage;

/** Is this the weekly meter's shape? Read by field, as the server decides the meter per deploy. */
export function isMeterUsage(usage: UsageData | null | undefined): usage is MeterUsage {
  return !!usage && typeof (usage as Partial<MeterUsage>).percentUsed === "number";
}

/** The credit meter's balance, or null under the weekly meter (or none). For the credit-only readers. */
export function creditUsage(usage: UsageData | null | undefined): CreditUsage | null {
  return usage && !isMeterUsage(usage) ? usage : null;
}

interface SubscriptionData {
  tier: NumenTier;
  status: string;
  isTrial: boolean;
  trialEndsAt: string | null;
  /**
   * Has this account already spent its one $1 trial? History, not state — it stays true
   * after the trial converts AND after the plan is cancelled. Any CTA that says "$1" must
   * check this first, or it promises a price `/api/whop/checkout` will refuse.
   */
  trialUsed: boolean;
  whopConnected: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  usage: UsageData | null;
}

/**
 * One mapper for both read paths (initial fetch + the post-checkout tier poll) — they were
 * two hand-rolled copies of the same object literal, so a field added to one silently went
 * missing from the other.
 */
function toSubscriptionData(json: Record<string, unknown>): SubscriptionData {
  const usage = json.usage as UsageData | undefined;
  return {
    tier: (json.tier as NumenTier) ?? "free",
    status: (json.status as string) ?? "active",
    isTrial: (json.isTrial as boolean) ?? false,
    trialEndsAt: (json.trialEndsAt as string | null) ?? null,
    trialUsed: (json.trialUsed as boolean) ?? false,
    whopConnected: (json.whopConnected as boolean) ?? false,
    cancelAtPeriodEnd: (json.cancelAtPeriodEnd as boolean) ?? false,
    currentPeriodEnd: (json.currentPeriodEnd as string | null) ?? null,
    usage: usage ?? null,
  };
}

/**
 * The one `GET /api/subscription` out at a time. Every part of a page that shows the plan or the
 * credits mounts this hook (the sidebar or the phone's drawer, the composer, the credit-wall listener,
 * Settings), and each asked on its own: 2-3 identical requests per page, each three database round
 * trips (2026-12-04: Settings on a phone held its Plan card empty until the slowest, at 3.6 s). Those
 * asked at the same moment now share one. Cleared once it settles, so a later mount asks again (as
 * fresh as before); `fresh` (a refetch, after a payment or a spend) never joins one already out,
 * whose answer may predate the change.
 */
let shared: Promise<Record<string, unknown>> | null = null;

function readSubscription(fresh = false): Promise<Record<string, unknown>> {
  if (shared && !fresh) return shared;
  const request: Promise<Record<string, unknown>> = fetch("/api/subscription")
    .then(async (res) => {
      if (!res.ok) throw new Error("Failed to fetch subscription");
      return (await res.json()) as Record<string, unknown>;
    })
    .finally(() => {
      if (shared === request) shared = null;
    });
  shared = request;
  return request;
}

export function useSubscription() {
  const [data, setData] = useState<SubscriptionData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchSubscription = useCallback(async (fresh = false) => {
    try {
      const json = await readSubscription(fresh);
      setData(toSubscriptionData(json));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSubscription();
  }, [fetchSubscription]);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, []);

  const refetch = useCallback(async () => {
    await fetchSubscription(true);
  }, [fetchSubscription]);

  const pollForTierChange = useCallback(
    (currentTier: NumenTier): Promise<NumenTier> => {
      return new Promise((resolve) => {
        setIsPolling(true);
        const startTime = Date.now();

        pollingRef.current = setInterval(async () => {
          try {
            const res = await fetch("/api/subscription");
            if (res.ok) {
              const json = await res.json();
              const newTier = (json.tier ?? "free") as NumenTier;

              if (newTier !== currentTier) {
                if (pollingRef.current) clearInterval(pollingRef.current);
                pollingRef.current = null;
                setData(toSubscriptionData(json));
                setIsPolling(false);
                resolve(newTier);
                return;
              }
            }
          } catch {
            // Continue polling on error
          }

          if (Date.now() - startTime >= 30000) {
            if (pollingRef.current) clearInterval(pollingRef.current);
            pollingRef.current = null;
            setIsPolling(false);
            resolve(currentTier);
          }
        }, 2000);
      });
    },
    []
  );

  const trialDaysRemaining =
    data?.trialEndsAt
      ? Math.max(
          0,
          Math.ceil(
            (new Date(data.trialEndsAt).getTime() - Date.now()) /
              (1000 * 60 * 60 * 24)
          )
        )
      : null;

  return {
    tier: (data?.tier ?? "free") as NumenTier,
    status: data?.status ?? "active",
    isTrial: data?.isTrial ?? false,
    trialEndsAt: data?.trialEndsAt ?? null,
    // Defaults false while the first fetch is in flight: an unloaded hook must not silently
    // withdraw the offer from a genuinely new customer. `isLoading` is exported for callers
    // that would rather show nothing than show the wrong price.
    trialUsed: data?.trialUsed ?? false,
    trialDaysRemaining,
    usage: data?.usage ?? null,
    // The subscription row's own fields. BillingSection used to fetch /api/subscription a
    // SECOND time just to read these three — one hook, one fetch, one shape.
    whopConnected: data?.whopConnected ?? false,
    cancelAtPeriodEnd: data?.cancelAtPeriodEnd ?? false,
    currentPeriodEnd: data?.currentPeriodEnd ?? null,
    isLoading,
    error,
    refetch,
    pollForTierChange,
    isPolling,
  };
}
