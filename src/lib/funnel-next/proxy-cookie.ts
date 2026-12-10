import type { NextRequest, NextResponse } from "next/server";
import {
  FUNNEL_COOKIE,
  FUNNEL_COOKIE_MAX_AGE,
  FUNNEL_PREVIEW_PARAM,
  FUNNEL_V3_COOKIE,
  FUNNEL_V3_PREVIEW_PARAM,
  cookieAction,
  funnelModeOf,
} from "./switch";

const FLAGS = [
  { env: "FUNNEL_V2", cookie: FUNNEL_COOKIE, param: FUNNEL_PREVIEW_PARAM },
  { env: "FUNNEL_V3", cookie: FUNNEL_V3_COOKIE, param: FUNNEL_V3_PREVIEW_PARAM },
] as const;

/** Sets or clears `funnel_v2` and `funnel_v3` on whatever response the proxy built (a pass-through or a redirect). */
export function applyFunnelCookie(request: NextRequest, response: NextResponse): NextResponse {
  for (const flag of FLAGS) {
    const action = cookieAction(
      funnelModeOf(process.env[flag.env]),
      request.nextUrl.searchParams.get("funnel"),
      request.cookies.get(flag.cookie)?.value,
      flag.param,
    );
    if (action === "set") {
      response.cookies.set({
        name: flag.cookie,
        value: "1",
        path: "/",
        sameSite: "lax",
        secure: true,
        httpOnly: false,
        maxAge: FUNNEL_COOKIE_MAX_AGE,
      });
    } else if (action === "clear") {
      response.cookies.set({ name: flag.cookie, value: "", path: "/", maxAge: 0 });
    }
  }
  return response;
}
