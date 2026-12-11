"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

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
 * no line to draw (no account, no snapshot yet). `enabled: false` asks nothing.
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

/** The browser session's record of the accounts a refresh was asked for (`sessionStorage`). */
export const refreshAskedKey = (accountId: string) => `attila:account-stats-refresh:${accountId}`;

/** Where `sessionStorage` cannot be used (a private window that refuses it): this page's own memory. */
const askedHere = new Set<string>();

/** True the first time in this browser session for this account (and marks it); false after. */
function firstAskThisSession(accountId: string): boolean {
  try {
    const key = refreshAskedKey(accountId);
    if (window.sessionStorage.getItem(key) !== null) return false;
    window.sessionStorage.setItem(key, "1");
    return true;
  } catch {
    if (askedHere.has(accountId)) return false;
    askedHere.add(accountId);
    return true;
  }
}

/**
 * When the figures are stale (the newest snapshot older than yesterday), ask the server once per account per browser
 * session to read the account again (POST /api/account-stats/refresh; it refuses a second read within a day), then
 * read the profile again: the figures sit under its key, and the picture may have come with the refresh. The stored
 * figures show meanwhile; nothing waits for the read, and a failed one changes nothing.
 */
export function useRefreshStaleStats(stats: AccountStats | null | undefined): void {
  const queryClient = useQueryClient();
  const staleAccount = stats?.stale ? stats.accountId : null;
  useEffect(() => {
    if (!staleAccount || !firstAskThisSession(staleAccount)) return;
    void (async () => {
      try {
        const res = await fetch("/api/account-stats/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        if (res.status !== 200) return; // 204: no account any more; anything else: nothing new to read
        await queryClient.invalidateQueries({ queryKey: queryKeys.profile.current() });
      } catch {
        /* the network: the stored figures stay */
      }
    })();
  }, [staleAccount, queryClient]);
}
