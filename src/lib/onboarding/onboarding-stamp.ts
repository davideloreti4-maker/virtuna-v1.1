import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The onboarding stamp: the one write that tells the auth callback and the middleware's gate (supabase/middleware.ts)
 * that a user has onboarded, so neither sends them back to onboarding. Upsert, not update: no trigger mints
 * `creator_profiles` rows, and `user_id` is UNIQUE. The browser's claim (claim-account.ts) writes it with the session
 * client (RLS admits `user_id = auth.uid()`); funnel v3 writes it on the server for a buyer (`stampOnboardingOnce`).
 */
export async function writeOnboardingStamp(supabase: SupabaseClient, userId: string): Promise<{ error: unknown }> {
  const { error } = await supabase.from("creator_profiles").upsert(
    {
      user_id: userId,
      onboarding_step: "completed",
      onboarding_completed_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  return { error };
}

const messageOf = (e: unknown) => (e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e));

/**
 * Funnel v3: stamps a buyer the gate would send to onboarding. A stamp already there keeps its first time. Never throws:
 * a failed read or write is logged under `tag`, and the gate treats the user as before.
 */
export async function stampOnboardingOnce(supabase: SupabaseClient, userId: string, tag: string): Promise<void> {
  try {
    const { data, error } = await supabase
      .from("creator_profiles")
      .select("onboarding_completed_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error(`${tag} onboarding read failed; not stamped`, messageOf(error));
      return;
    }
    if ((data as { onboarding_completed_at?: unknown } | null)?.onboarding_completed_at) return;
    const { error: writeError } = await writeOnboardingStamp(supabase, userId);
    if (writeError) console.error(`${tag} onboarding stamp failed`, messageOf(writeError));
  } catch (e) {
    console.error(`${tag} onboarding stamp failed`, messageOf(e));
  }
}
