/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

import { CheckoutModal } from "@/components/app/checkout-modal";
import { __funnelBuffer, __resetFunnel } from "@/lib/analytics/funnel-events";

/**
 * The checkout modal on Whop Elements (2026-12-07).
 *
 * Whop retired the iframe `@whop/checkout` mounted: every session it was handed, and a bare plan too, showed
 * "This checkout is no longer available" on attilalabs.com, while Whop Elements mounted the same server-made
 * `ch_` session as a working checkout. Only Whop's SDK is faked here, at its module boundary (it is a frame on
 * whop.com this test cannot run); the modal, its call to `/api/whop/checkout` and the funnel record are real.
 */
const whop = vi.hoisted(() => ({ loads: 0, mounted: [] as Array<Record<string, unknown>> }));

vi.mock("@whop/elements", () => ({
  loadWhop: () => {
    whop.loads += 1;
    return Promise.resolve({});
  },
}));

type Completion = { result: string; sessionId: string; paymentId?: string; setupIntentId?: string };

vi.mock("@whop/elements-react", () => ({
  WhopElements: ({ children }: { children: ReactNode }) => <>{children}</>,
  Checkout: ({
    children,
    onComplete,
    ...options
  }: {
    children?: ReactNode;
    onComplete?: (c: Completion) => void;
    [key: string]: unknown;
  }) => {
    whop.mounted.push(options);
    return (
      <div>
        <button type="button" onClick={() => onComplete?.({ result: "payment", sessionId: "chs_1", paymentId: "pay_1" })}>
          whop-pay
        </button>
        <button type="button" onClick={() => onComplete?.({ result: "setup", sessionId: "chs_1", setupIntentId: "sint_1" })}>
          whop-save-method
        </button>
        {children}
      </div>
    );
  },
  CheckoutElement: ({ onError }: { onError?: (e: { message: string }) => void }) => (
    <button type="button" onClick={() => onError?.({ message: "Whop could not load" })}>
      whop-fail
    </button>
  ),
}));

let checkoutAnswer: Response;

beforeEach(() => {
  whop.loads = 0;
  whop.mounted = [];
  __resetFunnel();
  checkoutAnswer = new Response(JSON.stringify({ checkoutConfigId: "ch_test", planId: "starter", trialApplied: true }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      String(input) === "/api/whop/checkout" ? checkoutAnswer : new Response("{}", { status: 404 }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CheckoutModal on Whop Elements", () => {
  it("mounts Whop's checkout with the session the server made", async () => {
    render(<CheckoutModal open onClose={vi.fn()} planId="starter" trial />);

    await screen.findByRole("button", { name: "whop-pay" });
    expect(whop.loads).toBe(1);
    expect(whop.mounted.at(-1)).toMatchObject({ checkoutConfiguration: "ch_test" });
    // No returnUrl: a finished payment must not navigate away, or the action the wall keeps is lost.
    expect(whop.mounted.at(-1)).not.toHaveProperty("returnUrl");
  });

  it("forwards a caller's returnUrl to Whop's checkout, and sends none when it is unset", async () => {
    const { unmount } = render(
      <CheckoutModal open onClose={vi.fn()} planId="starter" trial funnel="v2" returnUrl="https://attilalabs.com/feed?funnel=paid" />,
    );
    await screen.findByRole("button", { name: "whop-pay" });
    expect(whop.mounted.at(-1)).toMatchObject({
      checkoutConfiguration: "ch_test",
      returnUrl: "https://attilalabs.com/feed?funnel=paid",
    });
    unmount();

    whop.mounted = [];
    // A fresh answer: a Response body is read once.
    checkoutAnswer = new Response(JSON.stringify({ checkoutConfigId: "ch_test", planId: "starter", trialApplied: true }));
    render(<CheckoutModal open onClose={vi.fn()} planId="starter" trial />);
    await screen.findByRole("button", { name: "whop-pay" });
    expect(whop.mounted.length).toBeGreaterThan(0);
    expect(whop.mounted.every((options) => !("returnUrl" in options))).toBe(true);
  });

  it("sends the funnel's audience to the route only when given; every other caller's body is as before", async () => {
    const bodies = () =>
      vi.mocked(fetch).mock.calls.filter(([input]) => String(input) === "/api/whop/checkout").map(([, init]) => JSON.parse(String(init?.body)));
    const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
    const { unmount } = render(<CheckoutModal open onClose={vi.fn()} planId="starter" trial funnel="v2" funnelAudienceId={AUD} />);
    await screen.findByRole("button", { name: "whop-pay" });
    expect(bodies()).toEqual([{ planId: "starter", trial: true, funnel: "v2", funnelAudienceId: AUD }]);
    unmount();

    checkoutAnswer = new Response(JSON.stringify({ checkoutConfigId: "ch_test", planId: "starter", trialApplied: true }));
    render(<CheckoutModal open onClose={vi.fn()} planId="starter" trial funnel />);
    await screen.findByRole("button", { name: "whop-pay" });
    expect(bodies()[1]).toEqual({ planId: "starter", trial: true, funnel: true });
  });

  it("the $1 trial: the title names the plan and no line repeats the price under it", async () => {
    render(<CheckoutModal open onClose={vi.fn()} planId="starter" trial />);

    const dialog = await screen.findByRole("dialog", { name: "Start Creator for $1" });
    await screen.findByRole("button", { name: "whop-pay" });
    expect(dialog.textContent).not.toMatch(/days, then|Cancel anytime/);
    expect(dialog.getAttribute("aria-describedby")).toBeNull();
  });

  it("a refused trial still says why the price is the plan's", async () => {
    checkoutAnswer = new Response(JSON.stringify({ checkoutConfigId: "ch_test", planId: "starter", trialApplied: false }));
    render(<CheckoutModal open onClose={vi.fn()} planId="starter" trial />);

    expect(await screen.findByText("Your account has already used its $1 trial — Creator is $49/mo.")).toBeTruthy();
  });

  it("a payment: records checkout_paid, hands the payment on and closes", async () => {
    const onComplete = vi.fn();
    const onClose = vi.fn();
    render(<CheckoutModal open onClose={onClose} planId="starter" trial onComplete={onComplete} />);

    fireEvent.click(await screen.findByRole("button", { name: "whop-pay" }));

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(__funnelBuffer().map((r) => r.event)).toContain("checkout_paid");
  });

  it("a completion that is not a payment is not a sale", async () => {
    const onComplete = vi.fn();
    render(<CheckoutModal open onClose={vi.fn()} planId="starter" trial onComplete={onComplete} />);

    fireEvent.click(await screen.findByRole("button", { name: "whop-save-method" }));

    expect(onComplete).not.toHaveBeenCalled();
    expect(__funnelBuffer().map((r) => r.event)).not.toContain("checkout_paid");
  });

  it("a checkout the server cannot make says so in a sentence, with no dangling colon", async () => {
    checkoutAnswer = new Response(JSON.stringify({ error: "Checkout is unavailable for this plan" }), { status: 503 });
    render(<CheckoutModal open onClose={vi.fn()} planId="starter" trial />);

    const line = await screen.findByText(/Checkout didn.t open/);
    expect(line.textContent).not.toMatch(/:\s*$/);
    expect(screen.queryByRole("button", { name: "whop-pay" })).toBeNull();
  });

  it("Whop failing to load its checkout shows the same sentence", async () => {
    render(<CheckoutModal open onClose={vi.fn()} planId="starter" trial />);

    fireEvent.click(await screen.findByRole("button", { name: "whop-fail" }));

    await waitFor(() => expect(screen.getByText(/Checkout didn.t open/)).toBeTruthy());
  });
});
