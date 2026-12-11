/**
 * claim-once.ts — the first run asks Supabase, once, to set the lead's email on the anonymous user (spec part 2,
 * "Confirming the email", 1: `sendClaimCode` → `updateUser({ email })`, the user id stays; Supabase mails its "Change
 * email address" template, the code and the /auth/confirm button). Kept per user in this browser: `sent` (the
 * account card then opens at its code step) or `taken` (the address already has an account: the sheet offers the
 * plan move). A send that did not go is tried again next time.
 */
import { sendClaimCode } from "@/lib/funnel-next/claim-code";
import { markCodeSent } from "@/lib/funnel-next/claim-sent";
import { browserStorage } from "@/lib/onboarding/browser-storage";

export type ClaimState = "sent" | "taken";

const KEY = "attila.firstRun.claim";

export function claimStateOf(userId: string, store: Storage | null = browserStorage("local")): ClaimState | null {
  try {
    const raw = JSON.parse(store?.getItem(KEY) ?? "null") as { userId?: unknown; state?: unknown } | null;
    return raw && raw.userId === userId && (raw.state === "sent" || raw.state === "taken") ? raw.state : null;
  } catch {
    return null;
  }
}

export async function sendCodeOnce(userId: string, email: string, store: Storage | null = browserStorage("local")): Promise<ClaimState | null> {
  const kept = claimStateOf(userId, store);
  if (kept) return kept;
  const r = await sendClaimCode(email);
  const state: ClaimState | null = r.ok ? "sent" : r.taken ? "taken" : null;
  if (state) store?.setItem(KEY, JSON.stringify({ userId, state }));
  if (r.ok) markCodeSent(userId, email);
  else if (!state) console.warn("[funnel-v3] the confirm code did not go", r.error);
  return state;
}
