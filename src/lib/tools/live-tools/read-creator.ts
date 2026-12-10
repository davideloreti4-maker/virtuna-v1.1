// src/lib/tools/live-tools/read-creator.ts
/**
 * read_creator (spec 2026-12-10-router-askback-tools §5). A stub until Task 10 builds it: the plumbing (the cap, the usage tag,
 * the loop's binding and servicing) is tested against it, and a claimed call says plainly that nothing ran.
 */
import type { LiveToolContext, LiveToolResult } from "@/lib/tools/live-tools";

export async function run(_args: Record<string, unknown>, _ctx: LiveToolContext): Promise<LiveToolResult> {
  return { ok: false, error: "not built yet" };
}
