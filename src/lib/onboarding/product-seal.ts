/**
 * product-seal.ts — the funnel's wall with the plan (spec 2026-12-10 part 2, "Unsealing paid buyers").
 *
 * `isSealedVisitor` is "the session is anonymous" (verdict-seal.ts). A $1 buyer stays anonymous until they confirm an
 * email, and the first run never blocks on that, so at the product's guards (analyze, the analysis and stream reads,
 * thread seals, Discover, Library, After posting, the chat's skill gating, react, simulate) the seal is "anonymous
 * AND no plan": the plan read is the free-build gate's (`payingRow`, free-build.ts:31), once per request. The
 * account's own guards (delete, Earn, Profile's sign-up, onboarding start, Settings) keep `isSealedVisitor`.
 *
 * A failed read seals: an unpaid visitor never gets the verdict by a database hiccup; a buyer's next request reads
 * again.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { payingRow } from "@/lib/billing/free-build";
import { createLogger } from "@/lib/logger";
import { isPaidPlanId } from "@/lib/pricing";

import { isSealedVisitor } from "./verdict-seal";

const log = createLogger({ module: "onboarding.product-seal" });

export async function isProductSealed(
  db: SupabaseClient,
  user: { id: string; is_anonymous?: boolean } | null | undefined,
  now: Date = new Date(),
): Promise<boolean> {
  if (!user || !isSealedVisitor(user)) return false;
  try {
    const { data, error } = await db.from("user_subscriptions").select("*").eq("user_id", user.id).maybeSingle();
    if (error) {
      log.error("plan read failed, sealing", { code: (error as { code?: unknown }).code ?? null });
      return true;
    }
    return !payingRow(data as Record<string, unknown> | null, now);
  } catch (e) {
    log.error("plan read threw, sealing", { err: e instanceof Error ? e.message : String(e) });
    return true;
  }
}

/**
 * The same wall, from the plan the request's credit gate already read. POST /api/analyze calls
 * `getCreditQuotaVerdict` (quota.ts) before its wall, and that reads the same `user_subscriptions` row: taking the
 * verdict's `tier` and `inTrial` keeps the request at one plan read, and the gate and the wall cannot disagree (a
 * buyer admitted and billed as a trialist is never sealed, and never loses the run's Test card). The rule is
 * `payingRow`'s: a paid plan or a running trial. The verdict's failed-read path answers tier `free`, not in a trial,
 * so this fails closed as `isProductSealed` does.
 */
export function isProductSealedByQuota(
  user: { is_anonymous?: boolean } | null | undefined,
  quota: { tier: string; inTrial: boolean },
): boolean {
  return isSealedVisitor(user) && !(isPaidPlanId(quota.tier) || quota.inTrial);
}
