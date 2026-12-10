/**
 * ready-mail.ts — "Your audience is ready" (spec part 2, "The ready mail"). Sent once when a build ends `done`, only
 * if Home was not seen since the build finished, nor in the last 2 minutes (`pick_ready_mails`:
 * `last_seen_at < least(p_seen_before, finished_at)`; someone watching gets the toast instead). The runner sends its
 * buyer's; the 15-minute cron sends any it missed. Pick and stamp are one SQL statement (`pick_ready_mails`); a failed
 * send un-stamps the lead for the next run. `thin` / `failed` builds send nothing (the function picks `done` only).
 * A pick is bounded as part 1's claims are: at most `READY_MAIL_BATCH` leads, oldest finished first, builds finished
 * in the last 72 hours only. A picked lead is stamped before it is sent, so a run cut off by the route's 60 s limit
 * loses what it had not reached; a batch of 10 (four network calls each) stays well inside it.
 *
 * The button: a confirmed email gets a sign-in link (Supabase admin `generateLink` type `magiclink`, its
 * `hashed_token` → /auth/confirm), so it opens Attila signed in anywhere. An unconfirmed one cannot: `generateLink`
 * needs a user who already has that email, and a magic link for an unknown email makes a NEW user without the plan.
 * Then the button goes to /home (the browser they paid in is still signed in), with one line about the confirm mail.
 * The mail goes to the LEAD's address, so the link is minted only when the confirmed account email is that address
 * (trimmed, any case): a sign-in link for one address never travels in a mail to another.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { appUrl, mailLayout } from "@/lib/email/layout";
import { mailConfigured, sendMail } from "@/lib/email/send";
import { unsubscribeHref } from "@/lib/email/unsubscribe";
import { createLogger } from "@/lib/logger";

import type { CronJob } from "./cron-jobs";
import { FIRST_RUN_WORDS } from "./first-run-words";
import { recordStep } from "./server-steps";

const W = FIRST_RUN_WORDS.mail;
const log = createLogger({ module: "funnel-v3.ready-mail" });

const sameAddress = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Home seen this recently: the buyer is watching; the toast says it, not a mail. */
export const READY_MAIL_QUIET_MS = 2 * 60_000;
/** Leads one pick stamps (`pick_ready_mails`'s `p_limit`); the cron comes back every 15 minutes for the rest. */
export const READY_MAIL_BATCH = 10;

export interface ReadyLead {
  user_id: string;
  email: string;
  handle: string | null;
  no_account: boolean;
  funnel_session_id: string | null;
  build_id: string;
}

export interface ReadyLink {
  href: string;
  signsIn: boolean;
}

export function readyMailContent(
  lead: Pick<ReadyLead, "handle" | "no_account">,
  link: ReadyLink,
  unsubscribe: string | null,
): { subject: string; html: string; text: string } {
  const handle = lead.no_account ? null : lead.handle;
  const lines = [W.built(handle), ...(handle ? [W.latest] : []), ...(link.signsIn ? [] : [W.otherDevice])];
  const { html, text } = mailLayout({
    preheader: W.preheader,
    title: W.title,
    lines,
    button: { label: W.button, href: link.href },
    footer: { unsubscribeHref: unsubscribe },
  });
  return { subject: W.subject, html, text };
}

/** The button for a mail to `leadEmail`: a sign-in link only when the account's confirmed email is that address. A
 *  failed account read or a refused link is logged (never the token) and falls back to /home. */
export async function readyLinkOf(db: SupabaseClient, userId: string, leadEmail: string): Promise<ReadyLink> {
  const home: ReadyLink = { href: appUrl("/home"), signsIn: false };
  try {
    const { data, error } = await db.auth.admin.getUserById(userId);
    if (error) {
      log.warn("ready mail: account read failed, the button goes to /home", { userId, err: error.message });
      return home;
    }
    const user = data.user;
    const email = user && user.is_anonymous !== true && user.email && user.email_confirmed_at ? user.email : null;
    if (!email || !sameAddress(email, leadEmail)) return home;
    const { data: link, error: linkError } = await db.auth.admin.generateLink({ type: "magiclink", email });
    const hashed = link?.properties?.hashed_token;
    if (linkError || !hashed) {
      log.warn("ready mail: sign-in link not minted, the button goes to /home", { userId, err: linkError?.message ?? "no hashed_token" });
      return home;
    }
    return {
      href: appUrl(`/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=magiclink&next=${encodeURIComponent("/home")}`),
      signsIn: true,
    };
  } catch (e) {
    log.warn("ready mail: sign-in link failed, the button goes to /home", { userId, err: e instanceof Error ? e.message : String(e) });
    return home;
  }
}

/** Sends what is due now; `userId` narrows it to one buyer (the runner). Answers how many went out. */
export async function sendReadyMails(db: SupabaseClient, now: Date, userId: string | null = null): Promise<number> {
  if (!mailConfigured()) return 0;
  const { data, error } = await db.rpc("pick_ready_mails", {
    p_seen_before: new Date(now.getTime() - READY_MAIL_QUIET_MS).toISOString(),
    p_user: userId,
    p_limit: READY_MAIL_BATCH,
  });
  if (error) throw new Error(`pick_ready_mails: ${error.message}`);
  let sent = 0;
  for (const lead of (data ?? []) as ReadyLead[]) {
    const link = await readyLinkOf(db, lead.user_id, lead.email);
    const unsubscribe = unsubscribeHref(lead.user_id);
    const { subject, html, text } = readyMailContent(lead, link, unsubscribe);
    // `key`: Resend's idempotency key (part 1's sender), one mail per build even when a run is retried.
    const r = await sendMail({ to: lead.email, subject, html, text, tag: "ready", key: `ready/${lead.user_id}/${lead.build_id}`, unsubscribeHref: unsubscribe });
    if (r.sent) {
      sent += 1;
      await recordStep(db, lead.user_id, lead.funnel_session_id, "ready_mail_sent", { signsIn: link.signsIn });
    } else {
      // Un-stamped, the next run picks it again. A failed un-stamp leaves it stamped for good: say so.
      const { error: unstampError } = await db.from("funnel_leads").update({ ready_mail_at: null }).eq("user_id", lead.user_id);
      if (unstampError) console.error("[mail] ready: un-stamp failed for", lead.user_id, unstampError.message);
    }
  }
  return sent;
}

export const readyMailJob: CronJob = {
  name: "ready",
  run: (db, now) => sendReadyMails(db, now),
};
