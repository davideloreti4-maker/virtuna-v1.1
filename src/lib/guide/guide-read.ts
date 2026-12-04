/**
 * guide-read.ts — the guide's row on `creator_profiles` (part 1's columns), read and written with the
 * caller's RLS client (the table's policies let a user read and update their own row).
 *
 * The read also says whether the creator has an audience of their own (a calibrated row: not General,
 * not a preset, with a signature) and the words Discover's first search uses: their niche, or, when they
 * let Attila work it out and the build has not filled it yet, the audience's interest tags.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { isGuideStep, type GuideStep } from "./guide-steps";

export interface GuideRead {
  step: GuideStep;
  dismissed: boolean;
  niche: string | null;
  nicheSource: "typed" | "account" | null;
  /** Without "@", lower case. */
  tiktokHandle: string | null;
  platforms: string[];
  goal: string | null;
  displayName: string | null;
  hasAudience: boolean;
  searchWords: string | null;
}

/** `primary_goal` and `target_platforms` are the profile's existing goal and platforms (part 1 reuses them). */
const PROFILE_COLUMNS = "guide_step, guide_dismissed_at, niche, niche_source, target_platforms, primary_goal, display_name, tiktok_handle";

const textOf = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

/** Up to three interest tags as words ("meal_prep" → "meal prep"), at most 60 characters; null when none. */
export function wordsFromTags(tags: readonly string[]): string | null {
  const words = tags
    .slice(0, 3)
    .map((t) => t.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(", ");
  return words.length >= 2 ? words.slice(0, 60).trim() : null;
}

function tagsOf(signature: unknown): string[] {
  const tags = (signature as { audience?: { interest_tags?: unknown } } | null)?.audience?.interest_tags;
  return Array.isArray(tags) ? tags.filter((t): t is string => typeof t === "string" && t.trim() !== "") : [];
}

export async function readGuide(supabase: SupabaseClient, userId: string): Promise<GuideRead> {
  const [profileRes, audienceRes] = await Promise.all([
    supabase.from("creator_profiles").select(PROFILE_COLUMNS).eq("user_id", userId).maybeSingle(),
    supabase
      .from("audiences")
      .select("signature")
      .eq("user_id", userId)
      .eq("is_general", false)
      .eq("is_preset", false)
      .not("signature", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (profileRes.error) throw profileRes.error;
  const p = (profileRes.data ?? {}) as Record<string, unknown>;
  const audience = audienceRes.error ? null : (audienceRes.data as { signature?: unknown } | null);
  const niche = textOf(p.niche);
  const source = p.niche_source === "typed" || p.niche_source === "account" ? p.niche_source : null;
  return {
    step: isGuideStep(p.guide_step) ? p.guide_step : 0,
    dismissed: p.guide_dismissed_at != null,
    niche,
    nicheSource: source,
    tiktokHandle: textOf(p.tiktok_handle)?.replace(/^@/, "").toLowerCase() ?? null,
    platforms: Array.isArray(p.target_platforms) ? p.target_platforms.filter((x): x is string => typeof x === "string") : [],
    goal: textOf(p.primary_goal),
    displayName: textOf(p.display_name),
    hasAudience: audience != null,
    searchWords: niche ?? wordsFromTags(tagsOf(audience?.signature)),
  };
}

/** Raises `guide_step` to `step` when it is below it; one statement, so two tabs cannot lower it. */
export async function reachStep(supabase: SupabaseClient, userId: string, step: 1 | 2 | 3 | 4 | 5): Promise<void> {
  const { error } = await supabase.from("creator_profiles").update({ guide_step: step }).eq("user_id", userId).lt("guide_step", step);
  if (error) throw error;
}

export async function setGuideDismissed(supabase: SupabaseClient, userId: string, dismissed: boolean, now: Date = new Date()): Promise<void> {
  const { error } = await supabase
    .from("creator_profiles")
    .update({ guide_dismissed_at: dismissed ? now.toISOString() : null })
    .eq("user_id", userId);
  if (error) throw error;
}
