import { stampOnboardingComplete } from "@/lib/onboarding/claim-account";
import { createClient } from "@/lib/supabase/client";

/**
 * Card 7 (spec §3): the anonymous buyer keeps their user id and gains an email, with a 6-digit code typed into
 * the card. A confirmation LINK would open Safari, a different cookie jar from TikTok's in-app browser, and lose
 * the paid anonymous session. Needs the Supabase "Change email address" template to carry {{ .Token }}.
 */
export type ClaimStep = { ok: true } | { ok: false; taken: boolean; unavailable?: true; error: string };

const TAKEN = /already (been )?registered|already exists/i;

export async function sendClaimCode(rawEmail: string): Promise<ClaimStep> {
  const email = rawEmail.trim().toLowerCase();
  const supabase = createClient();
  await stampOnboardingComplete(supabase);
  const { data, error } = await supabase.auth.updateUser({ email });
  if (!error) {
    // "Confirm email" ON: the address waits as `new_email` and the code went out (`email_change_sent_at`). OFF:
    // Supabase applied it at once and sent nothing (supabase/auth user.go UserUpdate, Mailer.Autoconfirm), so the
    // address is unproven: never say it is saved.
    const user = data?.user ?? null;
    if (user?.new_email?.toLowerCase() === email || Boolean(user?.email_change_sent_at)) return { ok: true };
    console.error("[funnel] confirm_email_off", { userId: user?.id ?? null });
    return { ok: false, taken: false, unavailable: true, error: "confirm_email_off" };
  }
  const taken = (error as { code?: string }).code === "email_exists" || TAKEN.test(error.message);
  return { ok: false, taken, error: error.message };
}

export async function verifyClaimCode(rawEmail: string, token: string): Promise<ClaimStep> {
  const email = rawEmail.trim().toLowerCase();
  const { error } = await createClient().auth.verifyOtp({ email, token: token.trim(), type: "email_change" });
  return error ? { ok: false, taken: false, error: error.message } : { ok: true };
}
