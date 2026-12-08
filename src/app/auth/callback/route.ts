import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  REFERRAL_COOKIE_NAME,
  REFERRAL_COOKIE_MAX_AGE,
} from "@/lib/referral/constants";
import { recordSignInReferral } from "@/lib/earn/referral-row";
import { safeNext } from "@/lib/auth/safe-next";
import { funnelLinkFailedPath } from "@/lib/funnel-next/link-return";

/**
 * OAuth PKCE code exchange handler.
 *
 * Supabase redirects here after OAuth (Google) sign-in.
 * Exchanges the authorization code for a session, processes
 * referral cookies, and redirects to the intended destination.
 * `next` passes `safeNext` (CR-01, `@/lib/auth/safe-next`).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const origin = request.nextUrl.origin;
  // D-23 — default authed landing is /home (was /dashboard, which 308-redirects anyway).
  // `next` is user-supplied, so it MUST pass safeNext() (CR-01): only a
  // same-origin root-relative path survives; protocol-relative/absolute/
  // backslash values fall back to /home. Do NOT trust `new URL(next, origin)`
  // alone — it does not enforce same-origin.
  const next = safeNext(searchParams.get("next"), origin);

  // Create Supabase client with cookie handling for Route Handler
  // We collect cookies to set on the final response (created after profile check)
  const pendingCookies: { name: string; value: string; options: Record<string, unknown> }[] = [];

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            pendingCookies.push({ name, value, options });
          });
        },
      },
    }
  );

  /**
   * A sign-in or link that failed or was cancelled. Card 7's Google link (the funnel's anonymous buyer linking Google)
   * goes back to the funnel's own page, never /login, which sends a signed-in visitor on to /home, unsaved: only for a
   * signed-in ANONYMOUS session and a funnel page as `next`. A signed-out visitor signing in on /login with a funnel
   * page as `next` (the middleware's deep link), a signed-in account and a session read that fails keep /login's
   * sentence. The session read may refresh the session: its cookies go with the redirect, wherever it goes.
   */
  const failed = async (sentence: string): Promise<NextResponse> => {
    const toLogin = new URL(`/login?error=${encodeURIComponent(sentence)}`, origin);
    const funnelPage = funnelLinkFailedPath(next, origin);
    if (!funnelPage) return NextResponse.redirect(toLogin);
    const { data: session, error: sessionError } = await supabase.auth.getUser();
    const buyer = !sessionError && session.user?.is_anonymous === true;
    const res = NextResponse.redirect(buyer ? new URL(funnelPage, origin) : toLogin);
    for (const { name, value, options } of pendingCookies) res.cookies.set(name, value, options);
    return res;
  };

  if (!code) return failed("Sign-in was cancelled or failed. Please try again.");

  const { error, data } = await supabase.auth.exchangeCodeForSession(code);

  if (error) return failed("Unable to complete sign-in. Please try again.");

  // Detect first-time users and redirect to onboarding.
  // `next` is already safeNext()-validated (same-origin path); `/welcome` is a
  // server-controlled literal — so `new URL(redirectTo, origin)` below is safe.
  let redirectTo = next;
  if (data.user) {
    const { data: profile } = await supabase
      .from("creator_profiles")
      .select("onboarding_completed_at")
      .eq("user_id", data.user.id)
      .maybeSingle();

    if (!profile || !profile.onboarding_completed_at) {
      redirectTo = "/welcome";
    }
  }

  // Create response with determined redirect destination
  const response = NextResponse.redirect(new URL(redirectTo, origin));

  // Apply pending auth cookies to the response
  for (const { name, value, options } of pendingCookies) {
    response.cookies.set(name, value, options);
  }

  // Process referral cookie if present
  if (data.user) {
    const cookieHeader = request.headers.get("cookie");
    const referralCode = cookieHeader
      ?.split(";")
      .find((c) => c.trim().startsWith(`${REFERRAL_COOKIE_NAME}=`))
      ?.split("=")[1]
      ?.trim();

    if (referralCode) {
      // Earn (rulings 20a and 31): the SERVER looks the code's owner up and writes the referral row,
      // through the service client. The new account's own session cannot read another person's code,
      // which is why this row was never written while the session did it. Only for an account created
      // within the last 24 hours, never for the code's owner, once (UNIQUE constraint; a second one is
      // quiet). It never throws and gives up after two seconds: the sign-in goes on whatever happens.
      await recordSignInReferral(referralCode, data.user);

      // Re-set referral cookie after OAuth (ensures persistence)
      response.cookies.set({
        name: REFERRAL_COOKIE_NAME,
        value: referralCode,
        path: "/",
        secure: true,
        httpOnly: true,
        sameSite: "lax",
        maxAge: REFERRAL_COOKIE_MAX_AGE,
      });
    }
  }

  return response;
}
