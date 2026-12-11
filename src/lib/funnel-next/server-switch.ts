import "server-only";
import { cookies } from "next/headers";
import { FUNNEL_COOKIE, FUNNEL_V3_COOKIE, funnelModeOf, funnelOnFor } from "./switch";

export async function isFunnelV3On(): Promise<boolean> {
  const store = await cookies();
  return funnelOnFor(funnelModeOf(process.env.FUNNEL_V3), store.get(FUNNEL_V3_COOKIE)?.value);
}

/** The handle-first funnel (v2); off whenever v3 is on. */
export async function isFunnelOn(): Promise<boolean> {
  if (await isFunnelV3On()) return false;
  const store = await cookies();
  return funnelOnFor(funnelModeOf(process.env.FUNNEL_V2), store.get(FUNNEL_COOKIE)?.value);
}
