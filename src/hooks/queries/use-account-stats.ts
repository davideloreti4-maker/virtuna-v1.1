"use client";

import { useQuery } from "@tanstack/react-query";

import type { AccountStats } from "@/lib/current-audience/account-stats";
import { queryKeys } from "@/lib/queries/query-keys";

export type { AccountStats } from "@/lib/current-audience/account-stats";

/**
 * The stats line's key: under the profile's (`["profile", "current", "stats"]`). Every audience pick invalidates
 * `queryKeys.profile.current()`, and react-query matches an invalidation by prefix, so a pick reads the new current
 * account's figures with no call of its own.
 */
export const accountStatsKey = () => [...queryKeys.profile.current(), "stats"] as const;

/**
 * QUERY: the figures of Home's stats line for the current account (GET /api/account-stats), or null when there is
 * no line to draw (no account, no snapshot yet). `enabled: false` asks nothing (Home without `?stats=`).
 */
export function useAccountStats({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: accountStatsKey(),
    queryFn: async (): Promise<AccountStats | null> => {
      const res = await fetch("/api/account-stats");
      if (!res.ok) throw new Error("Failed to fetch account stats");
      const body = (await res.json()) as { stats?: AccountStats | null };
      return body.stats ?? null;
    },
    enabled,
  });
}
