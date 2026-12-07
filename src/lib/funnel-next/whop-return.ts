import type { WhopStatus } from "./step";

/** Where Whop sends the funnel's buyer back (the checkout configuration's redirect_url and the element's
 *  returnUrl). Whop appends `payment` and `status`. */
export const FUNNEL_RETURN_PATH = "/feed?funnel=paid";

const STATUSES: readonly WhopStatus[] = ["succeeded", "failed", "canceled"];

export function whopReturnOf(params: URLSearchParams): { status: WhopStatus | null; paymentId: string | null } {
  const status = params.get("status");
  if (!STATUSES.includes(status as WhopStatus)) return { status: null, paymentId: null };
  return { status: status as WhopStatus, paymentId: params.get("payment") };
}

/** The address with Whop's marks gone, so a reload does not read the return twice. */
export function addressWithoutReturn(url: URL): string {
  const kept = [...new URLSearchParams(url.search)].filter(([k]) => k !== "payment" && k !== "status" && k !== "funnel");
  return `${url.pathname}?${new URLSearchParams([["funnel", "1"], ...kept]).toString()}`;
}
