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
