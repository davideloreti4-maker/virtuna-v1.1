// src/lib/tools/live-tools/read-creator.ts
/**
 * read_creator (spec 2026-12-10-router-askback-tools §5). A stub until Task 10 builds it: the plumbing (the cap, the usage
 * tag, the loop's binding and servicing) is tested against it, and a claimed call says plainly that nothing ran. `check`
 * refuses a call with no handle before a cap slot is spent (Task 10 adds the handle rule and the cached TikTok refusal).
 */
import type { LiveToolContext, LiveToolResult } from "@/lib/tools/live-tools";

export function check(args: Record<string, unknown>, _ctx: LiveToolContext): LiveToolResult | null {
  const handle = typeof args.handle === "string" ? args.handle.trim().replace(/^@+/, "").trim() : "";
  return handle ? null : { ok: false, error: "read_creator needs the account's handle in `handle`" };
}

export async function run(_args: Record<string, unknown>, _ctx: LiveToolContext): Promise<LiveToolResult> {
  return { ok: false, error: "not built yet" };
}
