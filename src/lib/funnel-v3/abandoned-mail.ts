import type { SupabaseClient } from "@supabase/supabase-js";

import { appUrl, mailLayout, mailPostalAddress } from "@/lib/email/layout";
import { mailConfigured, sendMail } from "@/lib/email/send";
import { unsubscribeHref } from "@/lib/email/unsubscribe";

import type { CronJob } from "./cron-jobs";
import type { FunnelLeadRow } from "./lead";
import { MAIL_WORDS } from "./mail-words";

const W = MAIL_WORDS.abandoned;
const AFTER_MS = 60 * 60_000;
const BATCH = 50;

/** One mail to a lead who gave an email at step 1 and has not paid an hour later (spec part 1, "Mails"; D2: US rules,
 *  so only with an unsubscribe and the postal address). */
export const abandonedMailJob: CronJob = {
  name: "abandoned",
  async run(db: SupabaseClient, now: Date): Promise<number> {
    if (!mailConfigured() || !mailPostalAddress()) return 0;
    const { data, error } = await db.rpc("claim_abandoned_mails", { p_before: new Date(now.getTime() - AFTER_MS).toISOString(), p_limit: BATCH });
    if (error) throw new Error(`claim_abandoned_mails: ${error.message}`);
    let sent = 0;
    for (const lead of (data ?? []) as FunnelLeadRow[]) {
      if (!lead.email) continue;
      const unsub = unsubscribeHref(lead.user_id);
      const { html, text } = mailLayout({
        preheader: W.preheader,
        title: W.title,
        lines: [...W.lines(lead.no_account)],
        button: { label: W.button, href: appUrl("/start?step=locked") },
        footer: { unsubscribeHref: unsub },
      });
      const r = await sendMail({ to: lead.email, subject: W.subject, html, text, tag: "abandoned", key: `abandoned/${lead.user_id}`, unsubscribeHref: unsub });
      if (r.sent) sent += 1;
      else {
        // Un-stamped, the next run claims it again. A failed un-stamp leaves it stamped for good: say so.
        const { error: unstampError } = await db.from("funnel_leads").update({ abandoned_mail_at: null }).eq("user_id", lead.user_id);
        if (unstampError) console.error("[mail] abandoned: un-stamp failed for", lead.user_id, unstampError.message);
      }
    }
    return sent;
  },
};
