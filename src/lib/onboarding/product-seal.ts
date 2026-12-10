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
