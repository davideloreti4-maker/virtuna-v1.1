import { NextResponse } from "next/server";

import { verifyCronAuth } from "@/lib/cron-auth";
import { FUNNEL_CRON_JOBS } from "@/lib/funnel-v3/cron-jobs";
import { createServiceClient } from "@/lib/supabase/service";

export const maxDuration = 60;

/** Every 15 minutes (vercel.json): each funnel job in order, each in its own try, so one failure never stops the rest. */
export async function GET(request: Request) {
  const denied = verifyCronAuth(request);
  if (denied) return denied;
  const db = createServiceClient();
  const now = new Date();
  const ran: Record<string, number | "failed"> = {};
  for (const job of FUNNEL_CRON_JOBS) {
    try {
      ran[job.name] = await job.run(db, now);
    } catch (e) {
      console.error(`[cron/funnel-mail] ${job.name} failed`, e);
      ran[job.name] = "failed";
    }
  }
  return NextResponse.json({ ran });
}
