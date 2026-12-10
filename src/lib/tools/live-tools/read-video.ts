// src/lib/tools/live-tools/read-video.ts
/**
 * read_video (spec 2026-12-10-router-askback-tools §5). A stub until Task 9 builds it: the plumbing (the cap, the usage tag,
 * the loop's binding and servicing) is tested against it, and a claimed call says plainly that nothing ran.
 */
import type { LiveToolContext, LiveToolResult } from "@/lib/tools/live-tools";

export async function run(_args: Record<string, unknown>, _ctx: LiveToolContext): Promise<LiveToolResult> {
  return { ok: false, error: "not built yet" };
}
