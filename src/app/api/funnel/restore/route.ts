import { NextResponse } from "next/server";
import type { JwtPayload, SupabaseClient, User } from "@supabase/supabase-js";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * The session's sign-in methods, from the VERIFIED access token's `amr` claim (`auth.getClaims()` checks the
 * signature, or asks the Auth server). Supabase issues `{ method, timestamp }` entries; a custom access token hook
 * may issue RFC 8176 strings instead, so both are read.
 */
function signInMethodsOf(claims: JwtPayload): string[] {
  if (!Array.isArray(claims.amr)) return [];
  return claims.amr.flatMap((entry: unknown) => {
    if (typeof entry === "string") return [entry];
    const method = (entry as { method?: unknown } | null)?.method;
    return typeof method === "string" ? [method] : [];
  });
}

/**
 * Did this session's sign-in prove that its holder reads the account's inbox? (Owner ruling 2026-12-07: email
 * confirmation is off and password signup is live, so the email on a password session proves nothing.)
 *   - `otp`: a code from the email (`verifyOtp` posts to /verify, which issues every session as `otp`);
 *   - `magiclink`: a magic link opened through the PKCE flow;
 *   - `oauth`: only with a Google identity holding the account's email. Google proves the inbox of the Google
 *     identity's email, which need not be the account's (a password account opened on someone's email, then the
 *     opener's own Google identity linked to it).
 * Anything else, `password` above all, does not.
 */
function signInProvesInbox(methods: string[], user: User, email: string): boolean {
  if (methods.includes("otp") || methods.includes("magiclink")) return true;
  if (!methods.includes("oauth")) return false;
  return (user.identities ?? []).some((identity) => {
    const identityEmail = identity.identity_data?.email;
    return (
      identity.provider === "google" &&
      typeof identityEmail === "string" &&
      identityEmail.trim().toLowerCase() === email.trim().toLowerCase()
    );
  });
}

/**
 * Moves a paid anonymous plan to the signed-in account whose verified email paid for it (spec §3: "email
 * already registered" and "lost the in-app session"). The email is the session's, never the request's, and only a
 * session signed in by an email code, a magic link or Google moves anything (`signInProvesInbox`).
 *   200 { outcome: "moved" | "none" | "target-has-plan" } · 401 · 403 { error: "verify_email" } · 4xx via
 *   csrfGuard · 500
 */
export async function POST(request: Request): Promise<Response> {
  const guard = csrfGuard(request);
  if (guard) return guard;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous || !user.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: verified, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError) {
    console.error("[funnel/restore] session claims could not be verified", claimsError);
    return NextResponse.json({ error: "Could not read the session." }, { status: 500 });
  }
  if (!verified || verified.claims.sub !== user.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!signInProvesInbox(signInMethodsOf(verified.claims), user, user.email)) {
    return NextResponse.json({ error: "verify_email" }, { status: 403 });
  }

  // Untyped: move_paid_anonymous_plan (migration 20261208090000) is not in the generated database types yet.
  const service: SupabaseClient = createServiceClient();
  const { data, error } = await service.rpc("move_paid_anonymous_plan", {
    p_to: user.id,
    p_email: user.email,
  });
  if (error) {
    console.error("[funnel/restore] move failed", error);
    return NextResponse.json({ error: "Could not move the plan." }, { status: 500 });
  }
  if (!isOutcome(data)) {
    console.error("[funnel/restore] unexpected outcome", data);
    return NextResponse.json({ error: "Could not move the plan." }, { status: 500 });
  }
  return NextResponse.json({ outcome: data });
}

/** What move_paid_anonymous_plan returns (migration 20261208090000); the untyped RPC is checked, not trusted. */
const OUTCOMES = ["moved", "none", "target-has-plan"] as const;
type Outcome = (typeof OUTCOMES)[number];

function isOutcome(value: unknown): value is Outcome {
  return OUTCOMES.includes(value as Outcome);
}
