/**
 * Whop's off-site return (spec part 1, step 5; part 2, "Before the plan lands"): it appends `status` and `payment` to
 * FUNNEL_V3_RETURN_PATH (`/home?funnel=paid`). A failed or canceled bank step goes back to the locked screen, which
 * reads `payment=failed` and says "The payment didn't go through. Nothing was charged."
 */
const one = (v: string | string[] | undefined): string | null => (typeof v === "string" ? v : null);

export function paidReturnRedirect(params: Record<string, string | string[] | undefined>): string | null {
  if (one(params.funnel) !== "paid") return null;
  const status = one(params.status);
  return status === "failed" || status === "canceled" ? "/start?step=locked&payment=failed" : null;
}

/**
 * The same, from the address a request asks for (the proxy's): only for `/home`. The proxy answers it with a real 307
 * before Home's page runs. Home's own `redirect()` streams (its route has a loading boundary), so the browser moved to
 * /start client-side, and /start's first render read the old address: no "payment didn't go through".
 */
export function paidReturnRedirectFor(url: { pathname: string; searchParams: URLSearchParams }): string | null {
  if (url.pathname !== "/home") return null;
  const params: Record<string, string | string[]> = {};
  for (const key of new Set(url.searchParams.keys())) {
    const all = url.searchParams.getAll(key);
    params[key] = all.length === 1 ? all[0]! : all;
  }
  return paidReturnRedirect(params);
}
