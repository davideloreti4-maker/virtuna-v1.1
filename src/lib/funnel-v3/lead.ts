import type { SupabaseClient } from "@supabase/supabase-js";

/** A `public.funnel_leads` row (migration 20261210150000). Part 2's columns are the last six. */
export interface FunnelLeadRow {
  user_id: string;
  goal: "grow" | "sell" | null;
  platform: "tiktok" | "instagram" | null;
  handle: string | null;
  no_account: boolean;
  email: string | null;
  email_at: string | null;
  funnel_session_id: string | null;
  paid_at: string | null;
  abandoned_mail_at: string | null;
  unsubscribed_at: string | null;
  created_at: string;
  updated_at: string;
  /** Part 2 (migration 20261210160000): the build, the first Test, the ready mail, the last Home read. */
  build_id: string | null;
  first_test_started_at: string | null;
  first_result_id: string | null;
  first_result_seen_at: string | null;
  ready_mail_at: string | null;
  last_seen_at: string | null;
}

/** The user's lead, or null. A read error throws: a caller must never act on a "none" it did not read. */
export async function readLead(db: SupabaseClient, userId: string): Promise<FunnelLeadRow | null> {
  const { data, error } = await db.from("funnel_leads").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`funnel_leads read failed: ${error.message}`);
  return (data as FunnelLeadRow | null) ?? null;
}
