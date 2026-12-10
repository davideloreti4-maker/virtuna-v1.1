import { FUNNEL_WORDS } from "./words";

/**
 * Moving a paid anonymous plan to the account whose email paid (spec §3, "Email already has an account" and
 * "the paid anonymous session is lost"), through POST /api/funnel/restore (final at e9d281b08): 403 `verify_email`
 * unless the session's `amr` holds `otp` / `magiclink`, or `oauth` with a Google identity holding the account's email.
 *
 * Funnel v2's switch for the move (its card 7, through funnel-flow.tsx, and `/audience/new?funnel=restore`): off. The
 * move finds the plan by `user_subscriptions.whop_email`, which only funnel v3's webhook writes (`onTrialStarted`,
 * 2026-12-10); for a v2 buyer it finds nothing, and signing them into their existing account would leave the paid
 * anonymous session behind with no plan moved. Funnel v3's confirm sheet turns the move on for its own card
 * (`AccountCard`'s `planMove`).
 */
export const PLAN_MOVE_READY = false;

/** "Already paid? Sign in": the app's own sign-in, back to the restore page (`/audience/new?funnel=restore`). */
export const RESTORE_SIGN_IN = `/login?next=${encodeURIComponent("/audience/new?funnel=restore")}`;

export type RestoreOutcome = "moved" | "none" | "target-has-plan" | "verify-email" | "error";

/** What the card says for each outcome but a move: never a silent "none". */
export const RESTORE_SAID: Record<Exclude<RestoreOutcome, "moved">, string> = {
  none: FUNNEL_WORDS.account.restoreNone,
  "target-has-plan": FUNNEL_WORDS.account.targetHasPlan,
  "verify-email": FUNNEL_WORDS.account.verifyEmail,
  error: FUNNEL_WORDS.account.failed,
};

/** Paid in this browser a moment ago: the grant may still be on its way, so "none" is asked again ~30 s. */
export const RESTORE_RETRY = { tries: 10, gapMs: 3_000 } as const;
const ONCE = { tries: 1, gapMs: 0 } as const;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function restorePlan(fetcher: typeof fetch = fetch, retry: { tries: number; gapMs: number } = ONCE): Promise<RestoreOutcome> {
  for (let attempt = 0; attempt < retry.tries; attempt++) {
    const res = await fetcher("/api/funnel/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    if (!res) return "error";
    if (res.status === 403) {
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      return body?.error === "verify_email" ? "verify-email" : "error";
    }
    if (!res.ok) return "error";
    const { outcome } = (await res.json().catch(() => ({}))) as { outcome?: unknown };
    if (outcome === "moved" || outcome === "target-has-plan") return outcome;
    if (outcome !== "none") return "error";
    if (attempt < retry.tries - 1) await sleep(retry.gapMs);
  }
  return "none";
}
