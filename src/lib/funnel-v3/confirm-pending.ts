import type { SupabaseClient } from "@supabase/supabase-js";

import { hasPlan } from "./first-run-read";
import { readLead } from "./lead";

/**
 * Settings' confirm line (spec part 2, "The same line sits in Settings"): an anonymous user who pays and gave an
 * email in the funnel. Settings shows an anonymous session nothing else (an account site; spec deviation 4).
 */
export async function confirmPendingFor(
  db: SupabaseClient,
  user: { id: string; is_anonymous?: boolean },
  now: Date,
): Promise<{ email: string } | null> {
  if (user.is_anonymous !== true) return null;
  const lead = await readLead(db, user.id);
  if (!lead?.email) return null;
  const paid = lead.paid_at !== null || (await hasPlan(db, user.id, now));
  return paid ? { email: lead.email } : null;
}
