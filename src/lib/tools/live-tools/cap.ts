// src/lib/tools/live-tools/cap.ts
/**
 * The platform-wide daily cap on the chat's live tools (spec §5): 20 a UTC day, claimed atomically in Postgres
 * (claim_chat_live_call). FAILS CLOSED: an error, a missing function or no answer is "paused", because the free
 * Apify plan must not be drained by a counter that stopped counting.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";

export const LIVE_CALLS_PER_DAY = 20;
export type CapClaim = "ok" | "paused";
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;

// claim_chat_live_call is not in the generated database types: called through the untyped client, as meter.ts does.
const serviceRpc: Rpc = async (fn, args) => await (createServiceClient() as unknown as SupabaseClient).rpc(fn, args);

export async function claimLiveCall(deps: { rpc?: Rpc } = {}): Promise<CapClaim> {
  try {
    const rpc: Rpc = deps.rpc ?? serviceRpc;
    const { data, error } = await rpc("claim_chat_live_call", { p_cap: LIVE_CALLS_PER_DAY });
    if (error) {
      console.warn(`[live-tools] cap claim failed, pausing: ${(error as { message?: string }).message ?? String(error)}`);
      return "paused";
    }
    return data === true ? "ok" : "paused";
  } catch (err) {
    console.warn(`[live-tools] cap claim threw, pausing: ${err instanceof Error ? err.message : String(err)}`);
    return "paused";
  }
}
