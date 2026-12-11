import { browserStorage } from "@/lib/onboarding/browser-storage";

/**
 * The code on its way, kept for this tab with the user it was sent for (card 7, and the first run's confirm sheet):
 * the account card mounts again while the buyer saves (the pay-first build lands and the page moves to the audience;
 * a reload, a return from the mail app), and the code already sent is still the one to type. Another user's entry (or
 * one naming none) is not theirs: a new visitor never opens at the code with someone else's address. Gone once saved,
 * or on "Use a different email".
 *
 * `code`: Supabase sent the email-change code (the user id stays). `taken-code`: the address has an account and a
 * sign-in code went there (the plan move).
 */
export type ClaimSent = { userId: string; email: string; phase: "code" | "taken-code" };

const SENT_KEY = "attila.funnel.claim";

export function readSent(userId: string): ClaimSent | null {
  try {
    const raw = JSON.parse(browserStorage("session")?.getItem(SENT_KEY) ?? "null") as Partial<ClaimSent> | null;
    if (
      raw &&
      raw.userId === userId &&
      typeof raw.email === "string" &&
      raw.email.includes("@") &&
      (raw.phase === "code" || raw.phase === "taken-code")
    ) {
      return { userId, email: raw.email, phase: raw.phase };
    }
  } catch {
    // An unreadable value is no code on its way.
  }
  return null;
}

export function keepSent(sent: ClaimSent | null): void {
  try {
    const store = browserStorage("session");
    if (sent) store?.setItem(SENT_KEY, JSON.stringify(sent));
    else store?.removeItem(SENT_KEY);
  } catch (e) {
    console.warn("[funnel] the code on its way not kept", e);
  }
}

/** The first run sent the email-change code: the account card opens at its code step. */
export function markCodeSent(userId: string, email: string): void {
  keepSent({ userId, email: email.trim().toLowerCase(), phase: "code" });
}
