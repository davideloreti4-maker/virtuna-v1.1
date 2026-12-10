import "server-only";

import { Resend } from "resend";

export const MAIL_FROM = "Attila <hello@attilalabs.com>";
export type MailTag = "abandoned" | "trial_reminder" | "ready";
export type SendResult = { sent: true; id: string } | { sent: false; reason: "no_key" | "error" };

let client: Resend | null | undefined;
function resend(): Resend | null {
  if (client === undefined) {
    const key = process.env.RESEND_API_KEY?.trim();
    client = key ? new Resend(key) : null;
  }
  return client;
}
/** Tests only: forget the client so a new env is read. */
export function __resetMailClient(): void {
  client = undefined;
}

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

/** "ada@example.com" → "a…@example.com". Never a full address in the logs; no "@" → nothing of it. */
const redact = (to: string) => {
  const at = to.lastIndexOf("@");
  return at > 0 ? `${to[0]}…${to.slice(at)}` : "…";
};
/** A provider's message may quote the address back: redact anything address-shaped in it. */
const scrub = (s: string) => s.replace(/\S+@\S+/g, redact);

/** One mail through Resend. Never throws. No key (owner setup pending): logs and sends nothing. */
export async function sendMail(m: {
  to: string;
  subject: string;
  html: string;
  text: string;
  tag: MailTag;
  key?: string;
  unsubscribeHref?: string | null;
}): Promise<SendResult> {
  const r = resend();
  if (!r) {
    console.warn(`[mail] RESEND_API_KEY not set: the ${m.tag} mail to ${redact(m.to)} was not sent`);
    return { sent: false, reason: "no_key" };
  }
  try {
    const { data, error } = await r.emails.send(
      {
        from: MAIL_FROM,
        to: [m.to],
        subject: m.subject,
        html: m.html,
        text: m.text,
        tags: [{ name: "kind", value: m.tag }],
        ...(m.unsubscribeHref
          ? { headers: { "List-Unsubscribe": `<${m.unsubscribeHref}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
          : {}),
      },
      m.key ? { idempotencyKey: m.key } : undefined,
    );
    if (error || !data) {
      console.error(`[mail] ${m.tag} to ${redact(m.to)} failed`, scrub(error?.message ?? "no data"));
      return { sent: false, reason: "error" };
    }
    return { sent: true, id: data.id };
  } catch (e) {
    console.error(`[mail] ${m.tag} to ${redact(m.to)} failed`, scrub(e instanceof Error ? e.message : String(e)));
    return { sent: false, reason: "error" };
  }
}
