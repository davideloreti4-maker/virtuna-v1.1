/**
 * POST /api/builds/run — runs one queued audience build (spec part 2, "Run by POST /api/builds/run (internal,
 * CRON_SECRET, maxDuration 300)"). Called by `kickBuild` right after a queue (through `after()`) and by the 15-minute
 * cron for a queued row nobody started.
 *
 * Answers as soon as the claim is decided: 202 when this call took the build (the run goes on after the response,
 * kept alive by `after()` up to maxDuration), 409 when it is not queued (another call has it, or it ended). So a kick
 * costs its caller one short request. Metered: the scrape and the model calls land in the usage ledger on the buyer.
 */
import { metered, noteUsageUser } from "@/lib/billing/usage-context";
import { verifyCronAuth } from "@/lib/cron-auth";
import { claimBuild, runClaimedBuild } from "@/lib/funnel-v3/build-runner";
import type { AudienceBuildRow } from "@/lib/funnel-v3/builds";
import { keepAlive } from "@/lib/server/keep-alive";
import { createServiceClient } from "@/lib/supabase/service";

export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function handlePost(request: Request): Promise<Response> {
  const denied = verifyCronAuth(request);
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as { buildId?: unknown } | null;
  const buildId = typeof body?.buildId === "string" && UUID.test(body.buildId) ? body.buildId : null;
  if (!buildId) return Response.json({ error: "bad_build_id" }, { status: 400 });

  const db = createServiceClient();
  let row: AudienceBuildRow | null;
  try {
    row = await claimBuild(db, buildId);
  } catch (e) {
    console.error("[builds/run] claim failed", e);
    return Response.json({ error: "claim_failed" }, { status: 500 });
  }
  if (!row) return Response.json({ claimed: false }, { status: 409 });

  noteUsageUser(row.user_id, "calibrate");
  keepAlive(runClaimedBuild(db, row).catch((e) => console.error("[builds/run] run failed", buildId, e)));
  return Response.json({ claimed: true, buildId }, { status: 202 });
}

export const POST = metered(handlePost);
