import type { SupabaseClient } from "@supabase/supabase-js";

import { recordServerEvent } from "@/lib/analytics/server-event";

import { readLead } from "./lead";

/**
 * A $1 trial was granted (the Whop webhook, after its upsert, once per membership). For a v3 buyer: the lead is paid
 * (no abandoned mail), Whop's buyer email is the lead's (step 2 locked it), which turns on the plan move, and the
 * server records `trial_started`. Part 2 queues the build here. Never throws: the grant already stands.
 *
 * A write the database refuses is logged and the next step still runs: each is independent of the others.
 */
export async function onTrialStarted(db: SupabaseClient, userId: string, now: Date): Promise<void> {
  try {
    const lead = await readLead(db, userId);
    if (!lead) return;
    const at = now.toISOString();
    const paid = await db
      .from("funnel_leads")
      .update({ paid_at: at, updated_at: at })
      .eq("user_id", userId)
      .is("paid_at", null);
    if (paid.error) console.error("[funnel-v3] onTrialStarted: paid_at not stamped", paid.error.message);
    if (lead.email) {
      const email = await db
        .from("user_subscriptions")
        .update({ whop_email: lead.email })
        .eq("user_id", userId)
        .is("whop_email", null);
      if (email.error) console.error("[funnel-v3] onTrialStarted: whop_email not written", email.error.message);
    }
    await recordServerEvent(db, {
      event: "trial_started",
      sessionId: lead.funnel_session_id,
      userId,
      payload: { flow: "v3", goal: lead.goal, platform: lead.platform, noAccount: lead.no_account },
    });
  } catch (e) {
    console.error("[funnel-v3] onTrialStarted failed", e);
  }
}
