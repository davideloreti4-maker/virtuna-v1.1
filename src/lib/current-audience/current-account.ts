/**
 * resolveCurrentAccount: which of the creator's connected accounts the app is "on" right now.
 *
 * The app follows the audience the creator last picked (`user_settings.last_audience_id`, written by the
 * audience switcher). A personal audience built from one of their accounts (`audiences.source_account_id`)
 * makes that account current, so the picture, handle, platform and stats everywhere are that account's.
 * Anything else keeps the old rule, the account `listConnectedAccounts` puts first (the primary, else the
 * oldest): a target audience (no source account), General (no pick), or a source account since disconnected.
 * No connected account at all is null.
 *
 * Never throws and never blocks a page: a failed settings or audience read falls back to the first account,
 * and a failed account list (read as empty by `listConnectedAccounts`) is null.
 *
 * Security (CR-01): `userId` is the server-resolved session user, never a request value. Row-level security
 * scopes every table to its owner, and each read filters by `user_id` by hand as well, so a stored id can
 * only ever land on the caller's own audience and account.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  listConnectedAccounts,
  type ConnectedAccount,
  type Platform,
} from "@/lib/connected-accounts/connected-accounts-repo";

export interface CurrentAccount {
  id: string;
  platform: Platform;
  /** No leading "@", lower case (as stored). */
  handle: string;
  displayName: string | null;
  /** Our rehosted storage URL (`connected_accounts.avatar_url`), or null. */
  avatar: string | null;
  isPrimary: boolean;
  /** When the account was last read again (`connected_accounts.last_synced_at`), or null. */
  lastSyncedAt: string | null;
}

const toCurrent = (a: ConnectedAccount): CurrentAccount => ({
  id: a.id,
  platform: a.platform,
  handle: a.handle,
  displayName: a.display_name,
  avatar: a.avatar_url,
  isPrimary: a.is_primary,
  lastSyncedAt: a.last_synced_at,
});

/** The connected account the last-picked audience was built from, or null (no pick, no source, any error). */
async function lastPickedSourceAccountId(supabase: SupabaseClient, userId: string): Promise<string | null> {
  try {
    const { data: settings, error: settingsError } = await supabase
      .from("user_settings")
      .select("last_audience_id")
      .eq("user_id", userId)
      .maybeSingle();
    const audienceId = settings?.last_audience_id as string | null | undefined;
    if (settingsError || !audienceId) return null;

    const { data: audience, error: audienceError } = await supabase
      .from("audiences")
      .select("source_account_id")
      .eq("id", audienceId)
      .eq("user_id", userId)
      .maybeSingle();
    if (audienceError) return null;
    return (audience?.source_account_id as string | null | undefined) ?? null;
  } catch {
    // A thrown read (network) is the same as a failed one: keep the old rule.
    return null;
  }
}

/**
 * The creator's current connected account, or null when they have none.
 *
 * @param supabase RLS-scoped session client.
 * @param userId   the server-resolved session user id (never from the request).
 */
export async function resolveCurrentAccount(
  supabase: SupabaseClient,
  userId: string,
): Promise<CurrentAccount | null> {
  try {
    // Both reads start at once: the account list does not depend on the pick.
    const [accounts, sourceId] = await Promise.all([
      listConnectedAccounts(supabase, userId),
      lastPickedSourceAccountId(supabase, userId),
    ]);
    const current = (sourceId && accounts.find((a) => a.id === sourceId)) || accounts[0];
    return current ? toCurrent(current) : null;
  } catch {
    // listConnectedAccounts answers errors as an empty list; a throw (network) is treated the same.
    return null;
  }
}
