import type { WhopStatus } from "./step";

/** Teaser-first's return. Its last user (the checkout route) moves to `funnelReturnPath` in Task 14. */
export const FUNNEL_RETURN_PATH = "/feed?funnel=paid";

/** Where the landing's field opens the app: the build page, under the cards. */
export const FUNNEL_ENTRY = "/audience/new?funnel=1";

/** Where Whop sends the funnel's buyer back: the audience the build made, or the build page (pay-first). The
 *  checkout route passes only an id it read from the caller's own row (Task 14). */
export function funnelReturnPath(audienceId: string | null): string {
  return audienceId ? `/audience/${encodeURIComponent(audienceId)}?funnel=paid` : "/audience/new?funnel=paid";
}

const STATUSES: readonly WhopStatus[] = ["succeeded", "failed", "canceled"];
const NO_RETURN = { status: null, paymentId: null } as const;

/** Whop appends `payment` and `status` to the return address; read only on the funnel's own (`funnel=paid`). */
export function whopReturnOf(params: URLSearchParams): { status: WhopStatus | null; paymentId: string | null } {
  if (params.get("funnel") !== "paid") return NO_RETURN;
  const status = params.get("status");
  if (!STATUSES.includes(status as WhopStatus)) return NO_RETURN;
  return { status: status as WhopStatus, paymentId: params.get("payment") };
}

/** The address with Whop's marks gone, so a reload does not read the return twice. */
export function addressWithoutReturn(url: URL): string {
  const kept = [...new URLSearchParams(url.search)].filter(([k]) => k !== "payment" && k !== "status" && k !== "funnel");
  return `${url.pathname}?${new URLSearchParams([["funnel", "1"], ...kept]).toString()}${url.hash}`;
}
