import { type NextRequest } from "next/server";
import { applyFunnelCookie } from "@/lib/funnel-next/proxy-cookie";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return applyFunnelCookie(request, await updateSession(request));
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|js|css|woff2?|ttf|eot|map|txt|xml)$).*)",
  ],
};
