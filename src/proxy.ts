import { NextResponse, type NextRequest } from "next/server";
import { applyFunnelCookie } from "@/lib/funnel-next/proxy-cookie";
import { paidReturnRedirectFor } from "@/lib/funnel-v3/paid-return";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  // Funnel v3: Whop's failed or canceled return to /home goes back to the locked screen as a real redirect, before
  // Home's page streams (see `paidReturnRedirectFor`).
  const back = paidReturnRedirectFor(request.nextUrl);
  if (back) return applyFunnelCookie(request, NextResponse.redirect(new URL(back, request.url), 307));
  return applyFunnelCookie(request, await updateSession(request));
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|js|css|woff2?|ttf|eot|map|txt|xml)$).*)",
  ],
};
