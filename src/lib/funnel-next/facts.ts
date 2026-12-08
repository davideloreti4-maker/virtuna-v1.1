import type { SupabaseClient } from "@supabase/supabase-js";

import { freeBuildRefusal, payingRow } from "@/lib/billing/free-build";

import { peekFreeBuild, type IpBucketAnswer } from "./ip-bucket";

/** What the server knows that decides the funnel's card (spec §1 "Resume"). */
export interface ServerFacts {
  userId: string;
  anonymous: boolean;
  /** A paid plan or a running trial (the free-build gate's own rule). */
  hasPlan: boolean;
  /** The newest audience of their own (not General, not a preset, built). */
  audience: { id: string; createdAt: number } | null;
  /** The newest Test result. */
  latestResult: { id: string; createdAt: number } | null;
  /** Whether the next build may run before payment, read without spending the IP's bucket. */
  freeBuild: "free" | "pay-first";
}

/**
 * A read the facts need returned an error. The state route answers 503, never a confident "nothing": a member
 * answered `hasPlan: false` in another browser would be shown the cards and could pay the $1 twice.
 */
export class FactsUnavailableError extends Error {
  constructor(readonly failed: Partial<Record<"subscription" | "audience" | "result", unknown>>) {
    super(`funnel facts unavailable: the ${Object.keys(failed).join(", ")} read failed`);
    this.name = "FactsUnavailableError";
  }
}

const timed = (row: unknown): { id: string; createdAt: number } | null => {
  const r = row as { id?: unknown; created_at?: unknown } | null;
  if (!r || typeof r.id !== "string" || typeof r.created_at !== "string") return null;
  const createdAt = Date.parse(r.created_at);
  return Number.isFinite(createdAt) ? { id: r.id, createdAt } : null;
};

/** Throws `FactsUnavailableError` when the subscription, audience or result read errors. The free-build gate's own
 *  reads still fail open (`freeBuildRefusal`), and so does the IP bucket. */
export async function loadServerFacts(
  supabase: SupabaseClient,
  user: { id: string; is_anonymous?: boolean },
  ip: string | null,
  deps: { now?: Date; peek?: (ip: string | null) => Promise<IpBucketAnswer> } = {},
): Promise<ServerFacts> {
  const now = deps.now ?? new Date();
  const peek = deps.peek ?? peekFreeBuild;
  const [sub, audience, result] = await Promise.all([
    supabase.from("user_subscriptions").select("*").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("audiences")
      .select("id, created_at")
      .eq("user_id", user.id)
      .eq("is_general", false)
      .eq("is_preset", false)
      .not("signature", "is", null)
      .order("created_at", { ascending: false })
      .limit(1),
    supabase
      .from("analysis_results")
      .select("id, created_at")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      // The column is nullable, and Postgres puts nulls FIRST in a descending order.
      .order("created_at", { ascending: false, nullsFirst: false })
      .limit(1),
  ]);
  const failed: FactsUnavailableError["failed"] = {};
  if (sub.error) failed.subscription = sub.error;
  if (audience.error) failed.audience = audience.error;
  if (result.error) failed.result = result.error;
  if (Object.keys(failed).length > 0) throw new FactsUnavailableError(failed);

  const hasPlan = payingRow(sub.data as Record<string, unknown> | null, now);
  let freeBuild: ServerFacts["freeBuild"] = "free";
  if (!hasPlan) {
    if (await freeBuildRefusal(supabase, user, now)) freeBuild = "pay-first";
    else if ((await peek(ip)) === "over") freeBuild = "pay-first";
  }
  return {
    userId: user.id,
    anonymous: user.is_anonymous === true,
    hasPlan,
    audience: timed(audience.data?.[0] ?? null),
    latestResult: timed(result.data?.[0] ?? null),
    freeBuild,
  };
}
