/** @vitest-environment happy-dom */
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const seen: { elements?: Record<string, unknown>; checkout?: Record<string, unknown>; element?: Record<string, unknown> } = {};
vi.mock("@whop/elements", () => ({ loadWhop: vi.fn(() => ({})) }));
vi.mock("@whop/elements-react", () => ({
  WhopElements: (p: Record<string, unknown> & { children: React.ReactNode }) => ((seen.elements = p), <>{p.children}</>),
  Checkout: (p: Record<string, unknown> & { children: React.ReactNode }) => ((seen.checkout = p), <>{p.children}</>),
  CheckoutElement: (p: Record<string, unknown>) => ((seen.element = p), null),
}));

import { WHITE_SHEET, WhopCheckout } from "../whop-checkout";

describe("WhopCheckout", () => {
  it("passes the prepared session, the return and the locked email", () => {
    render(<WhopCheckout sessionId="ch_1" returnUrl="https://a/home?funnel=paid" buyerEmail="a@b.co" lockBuyerEmail onPaid={() => {}} onFail={() => {}} />);
    expect(seen.checkout).toMatchObject({ checkoutConfiguration: "ch_1", returnUrl: "https://a/home?funnel=paid" });
    expect(seen.element).toMatchObject({ buyerEmail: "a@b.co", lockBuyerEmail: true });
  });
  it("no email: no buyerEmail keys at all (Whop spreads every prop)", () => {
    render(<WhopCheckout sessionId="ch_2" onPaid={() => {}} onFail={() => {}} />);
    expect(seen.element).not.toHaveProperty("buyerEmail");
    expect(seen.checkout).not.toHaveProperty("returnUrl");
  });
  it("Whop's script failing to load and the element's error both reach onFail", () => {
    const onFail = vi.fn();
    render(<WhopCheckout sessionId="ch_4" onPaid={() => {}} onFail={onFail} />);
    (seen.elements!.onLoadError as (e: Error) => void)(new Error("script blocked"));
    (seen.element!.onError as (e: Error) => void)(new Error("session expired"));
    expect(onFail.mock.calls).toEqual([["script blocked"], ["session expired"]]);
  });
  it("WHITE_SHEET is the modal's: exactly its light text, surface and border tokens, nothing a caller added", () => {
    // A token added here reaches every dialog that uses it (the modal's focus ring went ink once). A caller that needs
    // more spreads its own style over it (funnel v3's sheet: SHEET_STYLE).
    expect(WHITE_SHEET).toEqual({
      "--color-float": "#ffffff",
      "--color-surface": "#ffffff",
      "--color-foreground": "#191918",
      "--color-foreground-secondary": "rgba(25, 25, 24, 0.64)",
      "--color-foreground-muted": "rgba(25, 25, 24, 0.48)",
      "--color-border": "rgba(25, 25, 24, 0.1)",
      colorScheme: "light",
    });
  });
  it("only a payment counts as paid", () => {
    const onPaid = vi.fn();
    render(<WhopCheckout sessionId="ch_3" onPaid={onPaid} onFail={() => {}} />);
    (seen.checkout!.onComplete as (c: { result: string }) => void)({ result: "waitlist_entry" });
    (seen.checkout!.onComplete as (c: { result: string }) => void)({ result: "payment" });
    expect(onPaid).toHaveBeenCalledTimes(1);
  });
});
