import { userIdOfUnsubscribeToken } from "@/lib/email/unsubscribe";
import { createServiceClient } from "@/lib/supabase/service";

type Outcome = "done" | "bad_link" | "not_written";

/** The signed link's token, and whose it is (null: forged, altered, malformed, missing). */
function tokenOf(request: Request): { t: string; userId: string | null } {
  const t = new URL(request.url).searchParams.get("t") ?? "";
  return { t, userId: userIdOfUnsubscribeToken(t) };
}

/**
 * Sets `funnel_leads.unsubscribed_at` for the signed link's user (service client: RLS lets no user write).
 * A failed write is never reported as done: the person would be told they are out while the mail goes on.
 */
async function unsubscribe(request: Request): Promise<Outcome> {
  const { userId } = tokenOf(request);
  if (!userId) return "bad_link";
  const { error } = await createServiceClient()
    .from("funnel_leads")
    .update({ unsubscribed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("unsubscribed_at", null);
  if (error) {
    console.error("[mail] unsubscribe not written", error.message);
    return "not_written";
  }
  return "done";
}

const STATUS: Record<Outcome, number> = { done: 200, bad_link: 400, not_written: 500 };
const BODY: Record<Outcome, string> = {
  done: "<h1>You're unsubscribed.</h1><p>Attila won't send you reminders about this checkout again.</p>",
  bad_link: "<h1>This link doesn't work.</h1>",
  not_written: "<h1>That didn't go through.</h1><p>Open the link again in a minute.</p>",
};

const PAGE = (body: string) =>
  `<!doctype html><meta name="viewport" content="width=device-width"><title>Attila</title><style>h1{line-height:1.2}</style><body style="font:16px/24px -apple-system,Inter,Arial,sans-serif;padding:40px 20px;max-width:480px;margin:auto">${body}</body>`;

const html = (body: string, status: number) =>
  new Response(PAGE(body), { status, headers: { "content-type": "text/html; charset=utf-8" } });

/** The confirm page: its one button posts the same token to this same address. The token is a checked one (a UUID, a
 *  dot, base64url), and encoded again, so nothing in it can leave the attribute. */
const CONFIRM = (t: string) =>
  `<h1>Unsubscribe from Attila's reminders about this checkout?</h1>` +
  `<form method="post" action="/api/email/unsubscribe?t=${encodeURIComponent(t)}">` +
  `<button type="submit" style="font:inherit;font-weight:600;margin-top:8px;padding:12px 20px;border:0;border-radius:8px;background:#191918;color:#fff;cursor:pointer">Unsubscribe</button>` +
  `</form>`;

/**
 * The mail's link. Mail link scanners open every link in a mail (RFC 8058 §1), so opening it writes nothing: it shows
 * the confirm page, whose button POSTs here.
 */
export async function GET(request: Request): Promise<Response> {
  const { t, userId } = tokenOf(request);
  return userId ? html(CONFIRM(t), 200) : html(BODY.bad_link, STATUS.bad_link);
}

/**
 * Writes: the confirm page's button (a browser's form post, which asks for a page: `Accept: text/html`, and gets the
 * outcome's page) and RFC 8058 one-click (mail clients POST here and get the status alone; a 5xx lets them try again).
 */
export async function POST(request: Request): Promise<Response> {
  const outcome = await unsubscribe(request);
  if (request.headers.get("accept")?.includes("text/html")) return html(BODY[outcome], STATUS[outcome]);
  return new Response(null, { status: STATUS[outcome] });
}
