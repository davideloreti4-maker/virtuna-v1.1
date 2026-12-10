import type { SupabaseClient } from "@supabase/supabase-js";

/** A `public.funnel_leads` row (migration 20261210150000). Part 2 adds its build and mail columns. */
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
}

/** The user's lead, or null. A read error throws: a caller must never act on a "none" it did not read. */
export async function readLead(db: SupabaseClient, userId: string): Promise<FunnelLeadRow | null> {
  const { data, error } = await db.from("funnel_leads").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`funnel_leads read failed: ${error.message}`);
  return (data as FunnelLeadRow | null) ?? null;
}
