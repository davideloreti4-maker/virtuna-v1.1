import "server-only";
import { cookies } from "next/headers";
import { FUNNEL_COOKIE, funnelModeOf, funnelOnFor } from "./switch";

export async function isFunnelOn(): Promise<boolean> {
  const store = await cookies();
  return funnelOnFor(funnelModeOf(process.env.FUNNEL_V2), store.get(FUNNEL_COOKIE)?.value);
}
