/** @vitest-environment happy-dom */
/**
 * LockedScreen (plan funnel v3 part 1, Task 14): rendered for real, the app's pale ring and the Example's ring
 * included, with the real local storage (the plan picked on the landing). `usePrepared`'s result is handed in as a
 * plain object: the session and the checkout behind it are network (its own test covers them).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { equalRing } from "@/components/result/running-ring";
import { AUDIENCE_RING } from "@/lib/audience-next/audience-model";
import { writePickedPlan } from "@/lib/paywall/picked-plan";

import { LockedScreen } from "../locked-screen";

const prepared = (over: Record<string, unknown> = {}) => ({
  session: "ready",
  checkout: { id: "ch", trialApplied: true, planId: "starter" },
  checkoutState: "ready",
  prepareCheckout: vi.fn(async () => null),
  retry: vi.fn(),
  ...over,
});

const PAYMENT_FAILED = "The payment didn't go through. Nothing was charged.";
const SESSION_FAILED = "Something went wrong on our side. Try again.";
const PREPARING = "Getting your trial ready";
const BUILD = "Build my audience";
const buttons = () => screen.getAllByRole("button", { name: BUILD }) as HTMLButtonElement[];

/** Each sentence sits over a button (the action's own), with only the other sentences between them. */
const overAButton = (text: string) =>
  screen.getAllByText(text).every((el) => {
    let next = el.nextElementSibling;
    while (next?.getAttribute("role") === "alert") next = next.nextElementSibling;
    return next?.tagName === "BUTTON";
  });

beforeEach(() => localStorage.clear());

describe("LockedScreen", () => {
  it("named: the account, the goal, the first Test, the price, the proof", () => {
    render(<LockedScreen answers={{ goal: "grow", handle: "sierra", platform: "tiktok" }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    expect(screen.getByRole("heading", { name: "Your audience is ready to build" })).toBeTruthy();
    expect(screen.getByText("1,000 simulated viewers, built from your videos.")).toBeTruthy();
    expect(screen.getByText("@sierra")).toBeTruthy();
    expect(screen.getByText("Your account · TikTok")).toBeTruthy();
    expect(screen.getByText("More views")).toBeTruthy();
    expect(screen.getByText("Your latest post")).toBeTruthy();
    expect(screen.getByText("First Test: see your result")).toBeTruthy();
    expect(screen.getByText("Built on 10,283,914 analyzed videos")).toBeTruthy();
    // The price once, in the line under the button, $1 first; none in the button.
    expect(buttons().length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /\$/ })).toBeNull();
    expect(screen.getAllByText("$1 for 3 days, then $49/mo. Cancel anytime.").length).toBeGreaterThan(0);
    expect(screen.getByText("Example")).toBeTruthy();
    expect(screen.getByText("2M views")).toBeTruthy();
    expect(screen.getByText("Posted first")).toBeTruthy();
    expect(screen.queryByText(/MOCK/)).toBeNull();
    expect(screen.queryByText(PAYMENT_FAILED)).toBeNull();
    expect(screen.queryByText(SESSION_FAILED)).toBeNull();
  });

  it("no account: the niche and the first video", () => {
    render(<LockedScreen answers={{ goal: "sell", noAccount: true }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    expect(screen.getByText("1,000 simulated viewers, built from your niche.")).toBeTruthy();
    expect(screen.getByText("Your niche")).toBeTruthy();
    expect(screen.getByText("Add it after you unlock")).toBeTruthy();
    expect(screen.getByText("More sales")).toBeTruthy();
    expect(screen.getByText("Your first video")).toBeTruthy();
    expect(screen.getByText("First Test: add one after you unlock")).toBeTruthy();
  });

  it("no account keys on noAccount: a platform kept from earlier names no account", () => {
    render(<LockedScreen answers={{ goal: "grow", platform: "instagram", noAccount: true }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    expect(screen.getByText("Your niche")).toBeTruthy();
    expect(screen.queryByText(/Your account ·/)).toBeNull();
  });

  it("an Instagram account says Instagram", () => {
    render(<LockedScreen answers={{ goal: "grow", handle: "sierra.eats", platform: "instagram" }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    expect(screen.getByText("@sierra.eats")).toBeTruthy();
    expect(screen.getByText("Your account · Instagram")).toBeTruthy();
  });

  it("prepares the checkout on mount; a refused trial shows the plan's price", () => {
    const p = prepared({ checkout: { id: "ch", trialApplied: false, planId: "starter" } });
    render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={p as never} notice={null} onBuild={() => {}} />);
    expect(p.prepareCheckout).toHaveBeenCalled();
    expect(screen.getAllByRole("button", { name: "Get Creator for $49/mo" }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Your account has already used its $1 trial. Creator is $49/mo.").length).toBeGreaterThan(0);
  });

  it("before the checkout is prepared, the price is the plan picked on the landing's", () => {
    writePickedPlan(localStorage, { plan: "pro", annual: false });
    render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={prepared({ checkout: null, checkoutState: "pending" }) as never} notice={null} onBuild={() => {}} />);
    expect(buttons().length).toBeGreaterThan(0);
    expect(screen.getAllByText("$1 for 3 days, then $99/mo. Cancel anytime.").length).toBeGreaterThan(0);
  });

  it("a plan picked in the sheet shows while its checkout is being prepared, over the pick read when the screen showed", () => {
    writePickedPlan(localStorage, { plan: "starter", annual: false });
    const ui = (over: Record<string, unknown>) => <LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={prepared(over) as never} notice={null} onBuild={() => {}} />;
    const { rerender } = render(ui({}));
    expect(screen.getAllByText("$1 for 3 days, then $49/mo. Cancel anytime.").length).toBeGreaterThan(0);
    rerender(ui({ checkout: null, checkoutState: "pending", plan: "studio" }));
    expect(screen.getAllByText("$1 for 3 days, then $499/mo. Cancel anytime.").length).toBeGreaterThan(0);
    expect(screen.queryByText("$1 for 3 days, then $49/mo. Cancel anytime.")).toBeNull();
  });

  it("a failed payment's sentence; a failed session's sentence and retry", () => {
    const p = prepared({ session: "failed" });
    const onBuild = vi.fn();
    render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={p as never} notice="payment-failed" onBuild={onBuild} />);
    expect(screen.getAllByText(PAYMENT_FAILED).length).toBeGreaterThan(0);
    expect(overAButton(PAYMENT_FAILED)).toBe(true);
    expect(screen.getAllByText(SESSION_FAILED).length).toBeGreaterThan(0);
    expect(overAButton(SESSION_FAILED)).toBe(true);
    p.prepareCheckout.mockClear();
    fireEvent.click(buttons()[0]!);
    expect(p.retry).toHaveBeenCalled();
    // The checkout that could not be prepared without a session is prepared again with it.
    expect(p.prepareCheckout).toHaveBeenCalled();
    expect(onBuild).not.toHaveBeenCalled();
  });

  it("the button opens the sheet", () => {
    const onBuild = vi.fn();
    const p = prepared();
    render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={p as never} notice={null} onBuild={onBuild} />);
    fireEvent.click(buttons()[0]!);
    expect(onBuild).toHaveBeenCalledTimes(1);
    expect(p.retry).not.toHaveBeenCalled();
    expect(screen.queryByText(PREPARING)).toBeNull();
  });

  it("an untouched button is never marked busy, even while the session is being made", () => {
    render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={prepared({ session: "pending" }) as never} notice={null} onBuild={() => {}} />);
    for (const b of buttons()) {
      expect(b.getAttribute("aria-busy")).toBeNull();
      expect(b.disabled).toBe(false);
    }
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("a press while the session is still being made waits (spinner, 'Getting your trial ready'), then opens the sheet once", () => {
    const onBuild = vi.fn();
    const p = prepared({ session: "pending" });
    // A new callback on every render, as the flow passes it.
    const ui = (session: string) => <LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={{ ...p, session } as never} notice={null} onBuild={() => onBuild()} />;
    const { rerender } = render(ui("pending"));
    fireEvent.click(buttons()[0]!);
    expect(onBuild).not.toHaveBeenCalled();
    for (const b of buttons()) {
      expect(b.getAttribute("aria-busy")).toBe("true");
      expect(b.disabled).toBe(true);
    }
    expect(screen.getByRole("status").textContent).toBe(PREPARING);
    rerender(ui("ready"));
    expect(onBuild).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("");
    for (const b of buttons()) expect(b.disabled).toBe(false);
    rerender(ui("ready"));
    expect(onBuild).toHaveBeenCalledTimes(1);
    // Once the session is there, a press opens the sheet at once.
    fireEvent.click(buttons()[0]!);
    expect(onBuild).toHaveBeenCalledTimes(2);
  });

  it("a waiting press whose session fails: the sentence and no sheet; pressed again, it asks again and opens once the session is made", () => {
    const onBuild = vi.fn();
    const p = prepared({ session: "pending" });
    // A new callback on every render, as the flow passes it.
    const ui = (session: string) => <LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={{ ...p, session } as never} notice={null} onBuild={() => onBuild()} />;
    const { rerender } = render(ui("pending"));
    fireEvent.click(buttons()[0]!);
    rerender(ui("failed"));
    expect(onBuild).not.toHaveBeenCalled();
    expect(screen.getAllByText(SESSION_FAILED).length).toBeGreaterThan(0);
    expect(screen.getByRole("status").textContent).toBe("");
    for (const b of buttons()) expect(b.disabled).toBe(false);
    fireEvent.click(buttons()[0]!);
    expect(p.retry).toHaveBeenCalledTimes(1);
    rerender(ui("pending"));
    expect(screen.getByRole("status").textContent).toBe(PREPARING);
    rerender(ui("ready"));
    expect(onBuild).toHaveBeenCalledTimes(1);
  });

  it("the account tile's letter is not read out; no account shows no letter", () => {
    const { unmount } = render(<LockedScreen answers={{ goal: "grow", handle: "sierra", platform: "tiktok" }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    expect(screen.getByText("S").closest("[aria-hidden]")).toBeTruthy();
    unmount();
    render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    expect(screen.queryByText("Y")).toBeNull();
    expect(screen.queryByText("S")).toBeNull();
  });

  it("the Sierra pair: the 2M post first, the 604 one again, the @ read from the link, captions under the stills", () => {
    render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    const pair = screen.getByRole("heading", { name: "Same hook. Posted twice." }).closest("section")!;
    expect(within(pair).getByText("@meals.with.sierra on TikTok")).toBeTruthy();
    const figures = pair.querySelectorAll("figure");
    expect(figures).toHaveLength(2);
    expect([...figures].map((f) => f.querySelector("figcaption")!.textContent)).toEqual(["2M viewsPosted first", "604 viewsPosted again"]);
    expect([...figures].map((f) => f.querySelector("img")!.getAttribute("src"))).toEqual(["/landing/vs/hit.webp", "/landing/vs/flop.webp"]);
    for (const f of figures) {
      // The still, then its caption: never a caption laid over the picture.
      expect(f.firstElementChild!.tagName).toBe("IMG");
      expect(f.lastElementChild!.tagName).toBe("FIGCAPTION");
    }
  });

  it("the Example: a third of the ring has left, in the app's coral; nothing else is coloured", () => {
    const { container } = render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    const example = screen.getByRole("heading", { name: "What a Test shows you" }).closest("section")!;
    expect(within(example).getByText("Example")).toBeTruthy();
    expect(within(example).getByText("A third have left by 0:03")).toBeTruthy();
    expect(within(example).getByText("Fix: open on the finished meal.")).toBeTruthy();
    expect(example.querySelectorAll('[data-wedge][data-look="full"]')).toHaveLength(7);
    const left = example.querySelectorAll('[data-wedge][data-look="named"]');
    expect(left).toHaveLength(3);
    for (const w of left) expect(w.querySelector("path")!.getAttribute("fill")).toBe("var(--color-below)");
    // The coral is the Example's three wedges' alone.
    expect(container.innerHTML.split("var(--color-below)").length - 1).toBe(3);
  });

  it("the ring's scale is written for the pale ring's 286 px layout", () => {
    expect(equalRing(10, AUDIENCE_RING.r1, AUDIENCE_RING.R, 1000).layout.size).toBe(286);
    const { container } = render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    expect(container.querySelector("[data-locked-ring] [data-ring]")).toBeTruthy();
  });
});
