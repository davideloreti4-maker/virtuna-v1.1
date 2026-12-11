/**
 * POST /api/audiences/calibrate — SSE calibration route (AUD-02).
 *
 * The pipeline itself is `runCalibration` (src/lib/audience-next/run-calibration.ts), shared with the server's build
 * runner (spec 2026-12-10 part 2). This route keeps what is the browser's: the session, the body, the free-build gate,
 * the funnel's per-IP bucket, and the stream, which writes every event `runCalibration` emits as one SSE frame:
 *
 *   event: status   — { message } — staged copy
 *   event: stage    — { name, status } — the three steps as they begin and end
 *   event: evidence — the account and the videos about to be watched
 *   event: fallback — { reason: 'thin', message }
 *   event: error    — { message, retry, unreadable? }
 *   event: done     — { audience, reveal } — account_posts is written before it
 *
 * Security (STRIDE T-07-01 – T-07-04): auth first; Zod on the body; sanitizeText on handle/name/description; user_id
 * from the session only; generic error copy; maxDuration 300 for Apify latency.
 */

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { runCalibration } from "@/lib/audience-next/run-calibration";
import { freeBuildRefusal, payingNow } from "@/lib/billing/free-build";
import { clientIpOf } from "@/lib/funnel-next/client-ip";
import { PAY_FIRST_REFUSAL, spendFreeBuild } from "@/lib/funnel-next/ip-bucket";
import { funnelModeOf, funnelOnInRequest, funnelV3OnInRequest } from "@/lib/funnel-next/switch";
import { metered, noteUsageUser } from "@/lib/billing/usage-context";

// Apify runs can take 1-3 minutes — allow max 300s for the serverless function.
export const maxDuration = 300;

function sanitizeText(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\x00-\x1F\x7F]/g, "").trim();
}

const CalibrateSchema = z.object({
  // A7: the draft audience the form already created. When present, calibration
  // UPDATEs this row instead of inserting a second one (no orphan dupe).
  audienceId: z.string().uuid().optional(),
  handle: z.string().max(50).transform(sanitizeText).optional(),
  type: z.enum(["personal", "target"]),
  platform: z.enum(["tiktok", "instagram", "youtube", "custom"]),
  goalIntent: z.enum(["grow", "sell", "authority", "nurture"]),
  name: z.string().min(1).max(80).transform(sanitizeText),
  description: z.string().max(500).transform(sanitizeText).optional(),
  nicheFallback: z.boolean().optional(),
});

function sseHeaders(): HeadersInit {
  return {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  };
}

async function handlePost(request: Request): Promise<Response> {
  const supabase = await createClient();

  // ── (1) Auth gate (CR-01 / T-07-03) ──────────────────────────────────────
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  // The free audience build is outside the meter but still logged against the user (spec rule 8).
  noteUsageUser(user.id, "calibrate");

  // ── (2) Parse + validate body ─────────────────────────────────────────────
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = CalibrateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid_calibration_input" }, { status: 400 });
  }

  // ── (2b) One free build per account without trial or plan (funnel spec 3.3) ─
  const refusal = await freeBuildRefusal(supabase, user);
  if (refusal) return Response.json(refusal, { status: 402 });

  // ── (2c) The funnel's per-IP daily free builds (spec 2026-12-07 handle-first). A new anonymous session is a new
  //    user, so the per-user gate above cannot cap a visitor who clears their cookies. Only while either funnel is
  //    on for this browser (v2 answers off while v3 is on, so v3 is asked too: a funnel_v3 cookie is no way around
  //    the cap), and only before payment; every build started spends one, a failed read included (each is a
  //    scrape). Fails open, like rateLimitGuard.
  const cookieHeader = request.headers.get("cookie");
  if (
    (funnelOnInRequest(funnelModeOf(process.env.FUNNEL_V2), cookieHeader) || funnelV3OnInRequest(cookieHeader)) &&
    !(await payingNow(supabase, user.id)) &&
    (await spendFreeBuild(clientIpOf(request.headers))) === "over"
  ) {
    return Response.json(PAY_FIRST_REFUSAL, { status: 402 });
  }

  // ── (3) SSE stream around the shared pipeline ─────────────────────────────
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          /* stream cancelled — drop frame */
        }
      };
      try {
        await runCalibration(supabase, user.id, parsed.data, (e) => send(e.event, e.data));
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, { headers: sseHeaders() });
}

/** Every model call and scrape this request makes lands in the usage ledger (usage-context.ts). */
export const POST = metered(handlePost);
