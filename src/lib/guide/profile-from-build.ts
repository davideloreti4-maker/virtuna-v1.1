/**
 * After a successful build of the creator's OWN account (funnel spec 3.2): the niche, when they chose
 * "Let Attila work it out" (`niche_source = 'account'`) and it is still empty, from the audience's interest
 * tags; the display name, when empty, from the TikTok profile. Never overwrites what is there. Best-effort:
 * the caller catches.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { wordsFromTags } from "./guide-read";

export async function fillProfileFromBuild(
  supabase: SupabaseClient,
  userId: string,
  input: { type: "personal" | "target"; interestTags: readonly string[]; displayName: string | null },
): Promise<void> {
  if (input.type !== "personal") return;
  const { data, error } = await supabase
    .from("creator_profiles")
    .select("niche, niche_source, display_name")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return;
  const row = data as { niche?: string | null; niche_source?: string | null; display_name?: string | null };
  const patch: Record<string, string> = {};
  const niche = wordsFromTags(input.interestTags);
  if (row.niche_source === "account" && !row.niche?.trim() && niche) patch.niche = niche;
  const name = input.displayName?.trim();
  if (!row.display_name?.trim() && name) patch.display_name = name.slice(0, 100);
  if (Object.keys(patch).length === 0) return;
  const { error: updateError } = await supabase.from("creator_profiles").update(patch).eq("user_id", userId);
  if (updateError) throw updateError;
}
