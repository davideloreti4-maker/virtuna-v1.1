/**
 * The plan a visitor picked on the landing (a plan card's button), kept until the paywall asks for it.
 *
 * The landing sends it in the address (`/start?plan=pro`, `…&cycle=annual`); /start writes it here on arrival, before
 * it rewrites the address to its step; the paywall reads it when it opens checkout, so a Pro click starts a Pro trial.
 * No pick, or a pick that cannot be read, is null: the paywall then offers its default plan.
 *
 * Every paid plan pricing offers can be picked: the landing shows Creator, Pro and Studio, and the checkout has a
 * trial for each (`lib/whop/config.ts`). The ids are pricing's (`isPaidPlanId`). Once pricing lists what it sells
 * (`OFFERED_PLANS`, billing #589, which stops offering Studio), a plan it does not offer cannot be picked, as the
 * landing shows no card for it (`price-words.ts` reads the same list).
 *
 * Local storage, so it survives the email code and the audience build. The storage is passed in (`browserStorage`),
 * null where it cannot be reached.
 */
import * as pricing from "@/lib/pricing";
import { isPaidPlanId, type PaidPlanId } from "@/lib/pricing";

export type PickedPlanId = PaidPlanId;
export type PickedPlan = { plan: PickedPlanId; annual: boolean };

export const PICKED_PLAN_KEY = "attila.plan.v1";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;

type Offered = readonly { id: string }[] | undefined;
/** What pricing sells, read off the module at run time: main does not export the list yet (undefined: every plan). */
const OFFERED = (pricing as Record<string, unknown>).OFFERED_PLANS as Offered;

/** A plan that can be picked: a paid plan, and one of `offered` once pricing has that list. */
export function isPickedPlanId(v: unknown, offered: Offered = OFFERED): v is PickedPlanId {
  return isPaidPlanId(v) && (!offered || offered.some((p) => p.id === v));
}

/** The pick an address carries (`?plan=starter|pro|studio`, with `&cycle=annual` for the year), or null. */
export function pickedPlanOf(query: URLSearchParams): PickedPlan | null {
  const plan = query.get("plan");
  return isPickedPlanId(plan) ? { plan, annual: query.get("cycle") === "annual" } : null;
}

export function writePickedPlan(storage: Store, pick: PickedPlan): void {
  try {
    storage?.setItem(PICKED_PLAN_KEY, JSON.stringify(pick));
  } catch {
    // a full or blocked store: the paywall falls back to its default plan
  }
}

export function readPickedPlan(storage: Store): PickedPlan | null {
  try {
    const raw = storage?.getItem(PICKED_PLAN_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { plan?: unknown; annual?: unknown };
    return isPickedPlanId(v.plan) ? { plan: v.plan, annual: v.annual === true } : null;
  } catch {
    return null;
  }
}

export function clearPickedPlan(storage: Store): void {
  try {
    storage?.removeItem(PICKED_PLAN_KEY);
  } catch {
    // nothing to clear
  }
}
