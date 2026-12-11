import type { SupabaseClient } from "@supabase/supabase-js";

import { appUrl, mailLayout } from "@/lib/email/layout";
import { mailConfigured, sendMail } from "@/lib/email/send";
import { getPlan, isPaidPlanId } from "@/lib/pricing";
import { fetchWhopMembership, membershipRenews } from "@/lib/whop/membership";

import type { CronJob } from "./cron-jobs";
import { MAIL_WORDS } from "./mail-words";

const W = MAIL_WORDS.reminder;
type Due = { user_id: string; trial_ends_at: string; virtuna_tier: string; email: string | null };

/** One Whop read may not eat the run's 60 s: a slow answer counts as unreachable. */
const WHOP_TIMEOUT_MS = 3_000;
/** Rows one run claims: each can take a 3 s Whop read and a send, and a claimed row is stamped before it is sent, so
 *  a run that passes the route's 60 s loses the rest. 10 stays well inside it; the cron comes back every 15 minutes. */
const BATCH = 10;
const whopFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(WHOP_TIMEOUT_MS) });

/**
 * Whop says this trial will not bill: the membership ended, or it cancels at the period's end. Our row's
 * `cancel_at_period_end` is only caught up when the user opens Settings, so Whop is asked live. Anything unknown
 * (no membership id, a failed read of the row, Whop down or answering 404) is false: the reminder is a promise of the
 * timeline, and an outage must not swallow it. Logs carry the error's message only.
 */
async function cancelledAtWhop(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await db.from("user_subscriptions").select("whop_membership_id").eq("user_id", userId).maybeSingle();
  if (error) {
    console.warn("[mail] trial reminder: membership read failed, sending anyway, for", userId, error.message);
    return false;
  }
  const membershipId = (data as { whop_membership_id?: unknown } | null)?.whop_membership_id;
  if (typeof membershipId !== "string" || membershipId === "") return false;
  try {
    const membership = await fetchWhopMembership(membershipId, whopFetch);
    if (!membership) {
      console.warn("[mail] trial reminder: Whop has no such membership, sending anyway, for", userId);
      return false;
    }
    return !membershipRenews(membership);
  } catch (e) {
    console.warn("[mail] trial reminder: Whop check failed, sending anyway, for", userId, e instanceof Error ? e.message : String(e));
    return false;
  }
}

/** The day before any $1 trial ends (the timeline promises it). Transactional: no unsubscribe. */
export const trialReminderJob: CronJob = {
  name: "trial_reminder",
  async run(db: SupabaseClient, now: Date): Promise<number> {
    if (!mailConfigured()) return 0;
    const { data, error } = await db.rpc("claim_trial_reminders", { p_now: now.toISOString(), p_limit: BATCH });
    if (error) throw new Error(`claim_trial_reminders: ${error.message}`);
    let sent = 0;
    for (const due of (data ?? []) as Due[]) {
      // Un-stamped, the next run claims it again. A failed un-stamp leaves it stamped for good: say so.
      const unstamp = async () => {
        const { error: unstampError } = await db.from("user_subscriptions").update({ trial_reminder_sent_at: null }).eq("user_id", due.user_id);
        if (unstampError) console.error("[mail] trial reminder: un-stamp failed for", due.user_id, unstampError.message);
      };
      if (!due.email) {
        console.warn("[mail] trial reminder: no address for", due.user_id);
        await unstamp();
        continue;
      }
      // Cancelled at Whop: no reminder, and the row stays stamped so no later run sends one.
      if (await cancelledAtWhop(db, due.user_id)) {
        console.info("[mail] trial reminder: cancelled at Whop, not sent, for", due.user_id);
        continue;
      }
      const plan = getPlan(isPaidPlanId(due.virtuna_tier) ? due.virtuna_tier : "starter");
      // Pacific time gives the earliest mainland US date, so "cancel before then" is never late: a trial ending
      // 02:00 UTC Dec 11 bills on the evening of Dec 10 in the US, and the mail says Dec 10.
      const date = new Date(due.trial_ends_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" });
      const { html, text } = mailLayout({
        preheader: W.preheader,
        title: W.title,
        lines: [...W.lines(date, plan.name, `${plan.price}${plan.priceSuffix}`)],
        button: { label: W.button, href: appUrl("/settings?tab=billing") },
        footer: { unsubscribeHref: null },
      });
      const r = await sendMail({ to: due.email, subject: W.subject, html, text, tag: "trial_reminder", key: `trial_reminder/${due.user_id}/${due.trial_ends_at}` });
      if (r.sent) sent += 1;
      else await unstamp();
    }
    return sent;
  },
};
