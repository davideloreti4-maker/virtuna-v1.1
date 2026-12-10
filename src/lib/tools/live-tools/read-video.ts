// src/lib/tools/live-tools/read-video.ts
/**
 * read_video (spec 2026-12-10-router-askback-tools §5). A stub until Task 9 builds it: the plumbing (the cap, the usage
 * tag, the loop's binding and servicing) is tested against it, and a claimed call says plainly that nothing ran. `check`
 * refuses a call with no link before a cap slot is spent (Task 9 adds the link check and the library hit).
 */
import type { LiveToolContext, LiveToolResult } from "@/lib/tools/live-tools";

export function check(args: Record<string, unknown>, _ctx: LiveToolContext): LiveToolResult | null {
  return typeof args.url === "string" && args.url.trim() ? null : { ok: false, error: "read_video needs the video's link in `url`" };
}

export async function run(_args: Record<string, unknown>, _ctx: LiveToolContext): Promise<LiveToolResult> {
  return { ok: false, error: "not built yet" };
}
