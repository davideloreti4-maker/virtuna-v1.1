import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { safeNext } from "@/lib/auth/safe-next";

/**
 * GET /auth/confirm — a mail's link signs the browser in (spec 2026-12-10 part 2, "Confirming the email").
 *
 * Supabase's mails carry `{{ .TokenHash }}`; this route verifies it on the server (`verifyOtp({ type, token_hash })`),
 * sets the session cookies on the redirect and goes to `next`. No PKCE verifier is involved, so it works in any
 * browser: the "Confirm your email" mail opened in Safari, the ready mail's sign-in link on a laptop, as the same user
 * (the 12-07 spec ruled links out because the PKCE callback, /auth/callback, loses the session outside the browser
 * that asked). `next` passes `safeNext` (CR-01). Types: `email_change` (the confirm mail), `magiclink` (the ready
 * mail's link), `email` and `signup` (Supabase's newer names for the same).
 */
const TYPES: ReadonlySet<string> = new Set(["email_change", "magiclink", "email", "signup"]);

export const CONFIRM_FAILED = "That link has expired or was already used. Sign in with your email.";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = request.nextUrl.origin;
  const next = safeNext(searchParams.get("next"), origin);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const failed = () => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(CONFIRM_FAILED)}`, origin));
  if (!tokenHash || !type || !TYPES.has(type)) return failed();

  // The session cookies verifyOtp writes go on the redirect itself (as /auth/callback does).
  const pending: { name: string; value: string; options: Record<string, unknown> }[] = [];
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => pending.push({ name, value, options }));
      },
    },
  });

  const { error } = await supabase.auth.verifyOtp({ type: type as EmailOtpType, token_hash: tokenHash });
  if (error) return failed();

  const res = NextResponse.redirect(new URL(next, origin));
  for (const { name, value, options } of pending) res.cookies.set(name, value, options);
  return res;
}

/** A mail scanner's HEAD (link previews, safe-link checks) must not spend the one-time token: without its own HEAD,
 *  Next answers a HEAD with GET, which verifies it. Nothing is verified here. */
export function HEAD() {
  return new Response(null, { status: 200 });
}
