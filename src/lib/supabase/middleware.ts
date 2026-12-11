import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import {
  REFERRAL_COOKIE_NAME,
  REFERRAL_COOKIE_MAX_AGE,
} from "@/lib/referral/constants";
import { REFERRAL_AT_COOKIE_NAME } from "@/lib/referral/cookies";

/**
 * Protected route prefixes — any path starting with these requires auth.
 * Covers all (app) route group pages.
 */
const PROTECTED_PREFIXES = [
  "/home",           // D-23 — default authed landing (defense-in-depth on top of the (app) layout getUser gate)
  "/analyze",        // D-25 — /dashboard sunset
  "/settings",
  "/welcome",
  "/referrals",
  "/competitors",
  // The rest of the (app) group. Its layout getUser gate already refuses these; listing
  // them HERE is what preserves the deep link (?next=) through the login bounce — the
  // layout redirect can't carry it.
  "/audience",
  "/threads",
  "/saved",
  "/library",
  "/feed",
  // /start: the funnel's questions (plan 01-start-and-profile) are public under the new look; with the flag
  // off the route only redirects to /home and stays behind sign-in, as before.
  ...(NEW_LOOK_ENABLED ? [] : ["/start"]),
  "/analytics",
  "/calendar",
  "/discover",
  "/grow",
  "/reset-password", // recovery session required; page redirects to /login itself if absent
  // Profile (plan 2026-11-24-you; /you is its old address and redirects there), Earn (plan 2026-11-24-earn)
  // and the editor (plan 2026-11-24-editor-screens-a) exist under the new look only; with the flag off the
  // list is as before.
  ...(NEW_LOOK_ENABLED ? ["/profile", "/you", "/earn", "/edit"] : []),
];

/**
 * Auth pages an authenticated user must NOT see. Signed-in visitors to these
 * are bounced to the default authed landing (/home, D-23). These are public for
 * unauthenticated visitors, so they are NOT in PROTECTED_PREFIXES — but they must
 * bypass the public-path fast-return below so the authed-redirect check can run.
 */
const AUTH_PAGES = ["/login", "/signup"];

/**
 * Where a signed-in account without onboarding is sent: under the new look the funnel's questions (/start,
 * which also saves the profile), else /welcome as before.
 */
const ONBOARDING_HREF = NEW_LOOK_ENABLED ? "/start" : "/welcome";

/**
 * Public paths that skip auth checks entirely.
 * Includes marketing pages, auth flow, API routes, and static assets.
 */
const PUBLIC_PATHS = [
  "/",
  "/coming-soon",
  "/login",
  "/signup",
  "/auth/callback",
  "/auth/confirm",
];

function isPublicPath(pathname: string): boolean {
  // Exact match for public paths
  if (PUBLIC_PATHS.includes(pathname)) return true;
  // API routes are always public (auth handled per-route)
  if (pathname.startsWith("/api/")) return true;
  return false;
}

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix + "/")
  );
}

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // D-25 — /dashboard is sunset. Redirect to the new authed landing /home (D-23).
  // Must run BEFORE Supabase client creation so the redirect fires regardless of auth state.
  // Subpaths drop (no /dashboard/* surfaces survive; Workspace milestone hasn't shipped).
  // Use same-origin clone to prevent open redirect (V5 input validation — RESEARCH §Security).
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/home";
    return NextResponse.redirect(url, 308); // Permanent redirect — /dashboard is sunset
  }

  // Auth pages (/login, /signup) are public for signed-OUT users, but a signed-IN
  // user must be bounced to /home (D-23). They therefore must NOT take the public
  // fast-return — they need getUser() to decide. Every other public path stays fast.
  const isAuthPage = AUTH_PAGES.includes(pathname);

  // Skip Supabase entirely for paths that need no auth logic.
  if (isPublicPath(pathname) && !isAuthPage && !request.nextUrl.searchParams.has("ref")) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  // Extract referral code early (cookie is set AFTER getUser to survive Supabase setAll re-creation)
  const referralCode = request.nextUrl.searchParams.get("ref");

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Set referral cookie AFTER getUser() — Supabase's setAll may have re-created
  // supabaseResponse via NextResponse.next(), so we set on the final response object.
  // "First click wins": only set if user doesn't already have a referral cookie.
  if (referralCode && !request.cookies.get(REFERRAL_COOKIE_NAME)) {
    supabaseResponse.cookies.set({
      name: REFERRAL_COOKIE_NAME,
      value: referralCode,
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "lax", // CRITICAL: NOT "strict" — must survive OAuth redirect
      maxAge: REFERRAL_COOKIE_MAX_AGE,
    });
    // Earn (ruling 30): when this link was first opened, with the same options. Set only here, together
    // with the code, so it is never overwritten while the code's cookie exists. The checkout attributes a
    // sale only to an account created after this moment (src/lib/earn/referrer-of.ts).
    supabaseResponse.cookies.set({
      name: REFERRAL_AT_COOKIE_NAME,
      value: new Date().toISOString(),
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "lax",
      maxAge: REFERRAL_COOKIE_MAX_AGE,
    });
  }

  // Redirect authenticated users away from auth pages to the default landing /home (D-23).
  // Runs BEFORE the public-path skip so it is reachable for /login & /signup (which are
  // public for signed-out users). same-origin new URL(path, request.url) — no open redirect (V5).
  if (user && isAuthPage) {
    return NextResponse.redirect(new URL("/home", request.url));
  }

  // Under the new look /start replaces /welcome (funnel spec §3.2): every visit goes there, its query kept.
  // The login and signup actions and the auth callback still send new accounts to /welcome; this is what
  // brings them to the questions. /start sends an onboarded account on to the app itself.
  if (NEW_LOOK_ENABLED && pathname === "/welcome") {
    const url = request.nextUrl.clone();
    url.pathname = "/start";
    return NextResponse.redirect(url);
  }

  // Skip auth checks for public paths (incl. an unauthenticated visitor to an auth page).
  if (isPublicPath(pathname)) {
    return supabaseResponse;
  }

  // Redirect unauthenticated users from protected routes to /login with deep link
  if (!user && isProtectedPath(pathname)) {
    const loginUrl = new URL("/login", request.url);
    // Preserve the deep link so user returns after auth
    const returnTo = request.nextUrl.pathname + request.nextUrl.search;
    loginUrl.searchParams.set("next", returnTo);
    return NextResponse.redirect(loginUrl);
  }

  // Redirect authenticated users without onboarding to /welcome.
  //
  // ANONYMOUS visitors are exempt (the /go funnel — ONBOARDING-FUNNEL-DESIGN.md §0b). They are
  // signed in silently from the hero and handed the real /home shell, so for them the first run
  // IS the onboarding; bouncing them into the /welcome form is precisely the step this funnel
  // exists to delete. It is also unescapable rather than merely wrong: no `creator_profiles` row
  // is ever written for an anonymous user, so without this exemption every demo visitor would
  // land on /welcome, complete nothing that satisfies the gate, and loop.
  //
  // ⚠️ Not caught by the funnel spike, which measured API routes (all 200 with an anon session)
  // and never navigated a PAGE through middleware.
  if (user && !user.is_anonymous && pathname !== "/welcome" && isProtectedPath(pathname)) {
    const { data: profile, error: profileError } = await supabase
      .from("creator_profiles")
      .select("onboarding_completed_at")
      .eq("user_id", user.id)
      .maybeSingle();

    // Fail open on DB error — don't lock users out of the app during outages
    if (profileError) {
      return supabaseResponse;
    }

    if (!profile || !profile.onboarding_completed_at) {
      return NextResponse.redirect(new URL(ONBOARDING_HREF, request.url));
    }
  }

  return supabaseResponse;
}
