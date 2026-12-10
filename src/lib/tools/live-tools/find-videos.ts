// src/lib/tools/live-tools/find-videos.ts
/**
 * find_videos (spec 2026-12-10-router-askback-tools §5). A stub until Task 10 builds it: the plumbing (the cap, the usage
 * tag, the loop's binding and servicing) is tested against it, and a claimed call says plainly that nothing ran. `check`
 * refuses a call with no subject before a cap slot is spent (Task 10 adds the length rule).
 */
import type { LiveToolContext, LiveToolResult } from "@/lib/tools/live-tools";

export function check(args: Record<string, unknown>, _ctx: LiveToolContext): LiveToolResult | null {
  return typeof args.query === "string" && args.query.trim() ? null : { ok: false, error: "find_videos needs a short subject in `query`" };
}

export async function run(_args: Record<string, unknown>, _ctx: LiveToolContext): Promise<LiveToolResult> {
  return { ok: false, error: "not built yet" };
}
