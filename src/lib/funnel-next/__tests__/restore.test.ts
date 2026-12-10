import { describe, expect, it, vi } from "vitest";
import { PLAN_MOVE_READY, restorePlan } from "../restore";

/** POST /api/funnel/restore (final at e9d281b08), read through `restorePlan`; `fetch` is the faked edge. */
const answers = (...bodies: [number, unknown][]) => {
  const fetcher = vi.fn(async () => {
    const [status, body] = bodies.length > 1 ? bodies.shift()! : bodies[0]!;
    return new Response(JSON.stringify(body), { status });
  });
  return fetcher as unknown as typeof fetch & { mock: { calls: unknown[] } };
};
const quick = { tries: 3, gapMs: 0 };

describe("restorePlan", () => {
  it("moved, or the account already has a plan", async () => {
    expect(await restorePlan(answers([200, { outcome: "moved" }]), quick)).toBe("moved");
    expect(await restorePlan(answers([200, { outcome: "target-has-plan" }]), quick)).toBe("target-has-plan");
  });
  it("'none' is asked again while the grant may still be landing, then answered", async () => {
    const f = answers([200, { outcome: "none" }], [200, { outcome: "none" }], [200, { outcome: "moved" }]);
    expect(await restorePlan(f, quick)).toBe("moved");
    const never = answers([200, { outcome: "none" }]);
    expect(await restorePlan(never, quick)).toBe("none");
    expect(never.mock.calls).toHaveLength(3);
  });
  it("a password session is refused: the card asks for an email code (owner ruling 2026-12-07)", async () => {
    expect(await restorePlan(answers([403, { error: "verify_email" }]), quick)).toBe("verify-email");
  });
  it("anything else is an error, never a silent 'none'", async () => {
    expect(await restorePlan(answers([500, { error: "x" }]), quick)).toBe("error");
    expect(await restorePlan(answers([200, { outcome: "surprise" }]), quick)).toBe("error");
    expect(await restorePlan((async () => { throw new TypeError("network"); }) as unknown as typeof fetch, quick)).toBe("error");
  });
  it("v2's switch stays off: only funnel v3's webhook writes the buyer email (v3's confirm sheet moves through the card's own planMove)", () => {
    expect(PLAN_MOVE_READY).toBe(false);
  });
});

describe("restorePlan's request", () => {
  it("one JSON POST (the route's CSRF guard refuses anything else), asked once unless told to retry", async () => {
    const f = answers([200, { outcome: "none" }]);
    expect(await restorePlan(f)).toBe("none");
    expect(f.mock.calls).toEqual([["/api/funnel/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }]]);
  });
  it("a 403 that is not the route's own (the CSRF guard's cross-origin refusal) is an error", async () => {
    expect(await restorePlan(answers([403, { error: "Cross-origin request denied" }]), quick)).toBe("error");
  });
  it("a 401 (signed out, or an anonymous session) is an error, not 'none'", async () => {
    expect(await restorePlan(answers([401, { error: "Unauthorized" }]), quick)).toBe("error");
  });
});
