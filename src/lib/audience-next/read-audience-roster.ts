/**
 * read-audience-roster.ts — the overview's, Compare's and `/audience/current`'s one server read (spec
 * 2026-12-05-audience-overview, §4): the creator's audiences, their connected accounts and the audience new
 * chats use. Three calls; no snapshots, posts or topics. SERVER ONLY, through the caller's session client (row
 * level security scopes every table to its owner). The repository functions are handed in as `deps` so the
 * tests can stand in at that boundary; the models are `overview-model.ts` and `compare-model.ts`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { listAudiences, SENTINEL_IDS } from "@/lib/audience/audience-repo";
import type { Audience } from "@/lib/audience/audience-types";
import { resolveUserAudience } from "@/lib/audience/resolve-user-audience";
import { listConnectedAccounts, type ConnectedAccount } from "@/lib/connected-accounts/connected-accounts-repo";
import { ownAudiences, pickAudience, type AccountRef } from "./audience-model";
import { compareHref, resolveCompare, sidesOf, type CompareParams, type CompareRead } from "./compare-model";
import { inviteOf, overviewOf, type OverviewRead } from "./overview-model";

export interface RosterDeps {
  listAudiences(s: SupabaseClient): Promise<Audience[]>;
  listConnectedAccounts(s: SupabaseClient, userId: string): Promise<ConnectedAccount[]>;
  resolveUserAudience(s: SupabaseClient, userId: string): Promise<Audience>;
}

/** The real functions. */
export const ROSTER_DEPS: RosterDeps = { listAudiences, listConnectedAccounts, resolveUserAudience };

export interface Roster {
  audiences: Audience[];
  accounts: AccountRef[];
  defaultId: string | null;
}

const INDEX = "/audience";

/** A connected account as the models read it. */
export const refOf = (a: ConnectedAccount): AccountRef => ({
  id: a.id,
  handle: a.handle,
  platform: a.platform,
  is_primary: a.is_primary,
  picture: a.avatar_url ?? null,
});

/** A call as a promise, also when the function throws before it returns one. */
const call = async <T>(fn: () => Promise<T>): Promise<T> => fn();

/** What a model makes, or null when it throws on what was stored. */
function modelled<T>(make: () => T): T | null {
  try {
    return make();
  } catch {
    return null;
  }
}

/** The three reads; null when the audiences could not be read (the accounts and the default degrade). */
export async function readRoster(s: SupabaseClient, userId: string, deps: RosterDeps = ROSTER_DEPS): Promise<Roster | null> {
  const [listed, connected, lastUsed] = await Promise.allSettled([
    call(() => deps.listAudiences(s)),
    call(() => deps.listConnectedAccounts(s, userId)),
    call(() => deps.resolveUserAudience(s, userId)),
  ]);
  if (listed.status === "rejected") return null;
  // Row level security already scopes the list; this is a second lock, as `read-audience-page.ts` keeps.
  const audiences = listed.value.filter((a) => SENTINEL_IDS.has(a.id) || a.user_id === userId);
  const accounts = connected.status === "fulfilled" ? connected.value.map(refOf) : [];
  const used = lastUsed.status === "fulfilled" ? lastUsed.value : null;
  return { audiences, accounts, defaultId: used && !used.is_general ? used.id : null };
}

export async function readOverview(s: SupabaseClient, userId: string, deps: RosterDeps = ROSTER_DEPS, now: Date = new Date()): Promise<OverviewRead> {
  const roster = await readRoster(s, userId, deps);
  if (!roster) return { kind: "failed" };
  const overview = modelled(() => overviewOf(roster.audiences, roster.accounts, roster.defaultId, now));
  if (!overview) return { kind: "failed" };
  return overview.cards.length === 0 ? { kind: "none" } : { kind: "overview", overview };
}

export async function readCompare(
  s: SupabaseClient,
  userId: string,
  params: CompareParams,
  deps: RosterDeps = ROSTER_DEPS,
): Promise<CompareRead> {
  const roster = await readRoster(s, userId, deps);
  if (!roster) return { kind: "failed" };
  const made = modelled(() => {
    const sides = sidesOf(roster.audiences, roster.accounts, roster.defaultId);
    return { sides, pair: resolveCompare(params, sides, roster.defaultId), invite: inviteOf(ownAudiences(roster.audiences).length) };
  });
  if (!made) return { kind: "failed" };
  if (!made.pair) return { kind: "redirect", to: INDEX };
  // The address names exactly the two shown, or the page is asked for again at the one that does.
  if (params.a !== made.pair.a || params.b !== made.pair.b) return { kind: "redirect", to: compareHref(made.pair) };
  return { kind: "compare", sides: made.sides, pair: made.pair, invite: made.invite };
}

/** `/audience/current`: the page of the audience new chats use (as `/audience` chose before), else the overview. */
export async function readCurrentHref(s: SupabaseClient, userId: string, deps: RosterDeps = ROSTER_DEPS): Promise<string> {
  const roster = await readRoster(s, userId, deps);
  if (!roster) return INDEX;
  const picked = modelled(() => pickAudience(roster.audiences, roster.accounts, roster.defaultId));
  return picked ? `${INDEX}/${picked.id}` : INDEX;
}
