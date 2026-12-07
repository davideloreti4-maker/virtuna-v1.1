import { describe, expect, it } from "vitest";

import * as pricing from "@/lib/pricing";

import { clearPickedPlan, isPickedPlanId, PICKED_PLAN_KEY, pickedPlanOf, readPickedPlan, writePickedPlan } from "../picked-plan";

/** A Storage with only what the module uses. */
function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

/** What pricing sells today: its `OFFERED_PLANS` once billing (#589) exports it, every plan until then. */
const offered = ((pricing as Record<string, unknown>).OFFERED_PLANS as readonly { id: string }[] | undefined) ?? pricing.PLANS;

describe("pickedPlanOf", () => {
  it("reads the landing's plan and its yearly cycle from the address", () => {
    expect(pickedPlanOf(new URLSearchParams("plan=pro"))).toEqual({ plan: "pro", annual: false });
    expect(pickedPlanOf(new URLSearchParams("plan=starter&cycle=annual"))).toEqual({ plan: "starter", annual: true });
  });

  it("reads a Studio pick while pricing offers Studio: the landing's third card links /start?plan=studio", () => {
    const studio = offered.some((p) => p.id === "studio");
    expect(pickedPlanOf(new URLSearchParams("plan=studio"))).toEqual(studio ? { plan: "studio", annual: false } : null);
    // today pricing offers all three, so this is a real Studio pick and not the null branch
    if (!("OFFERED_PLANS" in pricing)) expect(studio).toBe(true);
  });

  it("reads every plan pricing offers", () => {
    expect(offered.length).toBeGreaterThanOrEqual(2);
    for (const { id } of offered) expect(pickedPlanOf(new URLSearchParams(`plan=${id}`)), id).toEqual({ plan: id, annual: false });
  });

  it("is null for no plan, and for a plan that cannot be bought", () => {
    expect(pickedPlanOf(new URLSearchParams(""))).toBeNull();
    expect(pickedPlanOf(new URLSearchParams("plan=free&cycle=annual"))).toBeNull();
    expect(pickedPlanOf(new URLSearchParams("plan=Studio"))).toBeNull(); // the id, never the name
    expect(pickedPlanOf(new URLSearchParams("plan=enterprise"))).toBeNull();
  });
});

describe("isPickedPlanId", () => {
  it("takes every paid plan while pricing lists none as not offered", () => {
    for (const id of ["starter", "pro", "studio"]) expect(isPickedPlanId(id, undefined), id).toBe(true);
    for (const v of ["free", "Studio", "", null, undefined, 3]) expect(isPickedPlanId(v, undefined), String(v)).toBe(false);
  });

  it("refuses a plan pricing no longer offers (billing #589 stops offering Studio)", () => {
    const offered = [{ id: "starter" }, { id: "pro" }];
    expect(isPickedPlanId("pro", offered)).toBe(true);
    expect(isPickedPlanId("studio", offered)).toBe(false);
    // and never a plan that is offered but not a paid plan
    expect(isPickedPlanId("free", [{ id: "free" }])).toBe(false);
  });
});

describe("the stored pick", () => {
  it("comes back as it was written, and is gone once cleared", () => {
    const store = memory();
    writePickedPlan(store, { plan: "pro", annual: false });
    expect(readPickedPlan(store)).toEqual({ plan: "pro", annual: false });
    clearPickedPlan(store);
    expect(readPickedPlan(store)).toBeNull();
    expect(store.data.has(PICKED_PLAN_KEY)).toBe(false);
  });

  it("keeps a Studio pick through the store while pricing offers Studio, so the paywall can start its trial", () => {
    const store = memory();
    writePickedPlan(store, { plan: "studio", annual: false });
    expect(readPickedPlan(store)).toEqual(offered.some((p) => p.id === "studio") ? { plan: "studio", annual: false } : null);
  });

  it("reads null from an empty, broken or foreign value instead of throwing", () => {
    expect(readPickedPlan(memory())).toBeNull();
    expect(readPickedPlan(memory({ [PICKED_PLAN_KEY]: "{not json" }))).toBeNull();
    expect(readPickedPlan(memory({ [PICKED_PLAN_KEY]: JSON.stringify({ plan: "free" }) }))).toBeNull();
    expect(readPickedPlan(memory({ [PICKED_PLAN_KEY]: JSON.stringify({ annual: true }) }))).toBeNull();
    expect(readPickedPlan(null)).toBeNull();
  });

  it("survives a store that refuses writes", () => {
    const refusing = { getItem: () => null, setItem: () => { throw new Error("quota"); }, removeItem: () => { throw new Error("blocked"); } };
    expect(() => writePickedPlan(refusing, { plan: "starter", annual: false })).not.toThrow();
    expect(() => clearPickedPlan(refusing)).not.toThrow();
  });
});
