import { userIdOfUnsubscribeToken } from "@/lib/email/unsubscribe";
import { createServiceClient } from "@/lib/supabase/service";

type Outcome = "done" | "bad_link" | "not_written";

/**
 * Sets `funnel_leads.unsubscribed_at` for the signed link's user (service client: RLS lets no user write).
 * A failed write is never reported as done: the person would be told they are out while the mail goes on.
 */
async function unsubscribe(request: Request): Promise<Outcome> {
  const t = new URL(request.url).searchParams.get("t") ?? "";
  const userId = userIdOfUnsubscribeToken(t);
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
  `<!doctype html><meta name="viewport" content="width=device-width"><title>Attila</title><body style="font:16px/24px -apple-system,Inter,Arial,sans-serif;padding:40px 20px;max-width:480px;margin:auto">${body}</body>`;

export async function GET(request: Request): Promise<Response> {
  const outcome = await unsubscribe(request);
  return new Response(PAGE(BODY[outcome]), {
    status: STATUS[outcome],
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

/** RFC 8058 one-click unsubscribe (mail clients POST here; a 5xx lets them try again). */
export async function POST(request: Request): Promise<Response> {
  return new Response(null, { status: STATUS[await unsubscribe(request)] });
}
