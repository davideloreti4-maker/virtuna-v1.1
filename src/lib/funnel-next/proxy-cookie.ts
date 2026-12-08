import type { NextRequest, NextResponse } from "next/server";
import { FUNNEL_COOKIE, FUNNEL_COOKIE_MAX_AGE, cookieAction, funnelModeOf } from "./switch";

/** Sets or clears `funnel_v2` on whatever response the proxy built (a pass-through or a redirect). */
export function applyFunnelCookie(request: NextRequest, response: NextResponse): NextResponse {
  const action = cookieAction(
    funnelModeOf(process.env.FUNNEL_V2),
    request.nextUrl.searchParams.get("funnel"),
    request.cookies.get(FUNNEL_COOKIE)?.value,
  );
  if (action === "set") {
    response.cookies.set({
      name: FUNNEL_COOKIE,
      value: "1",
      path: "/",
      sameSite: "lax",
      secure: true,
      httpOnly: false,
      maxAge: FUNNEL_COOKIE_MAX_AGE,
    });
  } else if (action === "clear") {
    response.cookies.set({ name: FUNNEL_COOKIE, value: "", path: "/", maxAge: 0 });
  }
  return response;
}
