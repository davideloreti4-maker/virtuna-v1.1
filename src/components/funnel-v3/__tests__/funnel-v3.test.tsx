/** @vitest-environment happy-dom */
/**
 * FunnelV3 (plan funnel v3 part 1, Task 12): goal → account → locked, rendered for real with the real local storage,
 * address (happy-dom's history) and events (`__funnelBuffer`). Stand-ins only at the edges: the router (Back to the
 * landing) and `usePrepared` (Task 13: the anonymous session and the lead writes, both network).
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

const prepared = vi.hoisted(() => ({
  ensureSession: vi.fn(),
  writeLead: vi.fn(),
  // The checkout behind the sheet (Task 15): never prepared here, so the sheet's card step says it did not open.
  prepareCheckout: vi.fn(async () => null),
  renewCheckout: vi.fn(async () => null),
  session: "idle",
  checkout: null as { id: string; trialApplied: boolean; planId: "starter" } | null,
  retry: vi.fn(),
  /** What the flow hands the hook for the answers kept when the session resolves (Task 13). */
  onAnswers: undefined as ((answers: FunnelV3Answers) => void) | undefined,
  /** The answers the flow hands the hook on its last render (the tag's base when the store cannot give them back). */
  answers: {} as FunnelV3Answers,
}));
vi.mock("../use-prepared", () => ({
  usePrepared: (answers: FunnelV3Answers, onAnswers?: (answers: FunnelV3Answers) => void) => {
    prepared.onAnswers = onAnswers;
    prepared.answers = answers;
    return prepared;
  },
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
// Whop's form (third party): its props are recorded, so a test can say it paid.
const whop = vi.hoisted(() => [] as Array<Record<string, unknown>>);
vi.mock("@/components/checkout/whop-checkout", async (o) => ({
  ...(await o<object>()),
  WhopCheckout: (p: Record<string, unknown>) => (whop.push(p), <div data-testid="whop" />),
}));

import { CSS } from "@/app/__tests__/next-look-css";
import { __funnelBuffer, __resetFunnel } from "@/lib/analytics/funnel-events";
import { FUNNEL_V3_ANSWERS_KEY, writeV3Answers, type FunnelV3Answers } from "@/lib/funnel-v3/answers";
import { browserStorage } from "@/lib/onboarding/browser-storage";

import { FunnelV3 } from "../funnel-v3";

/** A storage whose every read and write throws (a blocked one, as some in-app browsers have). */
const throwingStorage = () => {
  const deny = () => {
    throw new Error("SecurityError");
  };
  return { getItem: deny, setItem: deny, removeItem: deny, clear: deny, key: deny, length: 0 } as unknown as Storage;
};
const steps = () => __funnelBuffer().filter((e) => e.event === "funnel_step").map((e) => e.payload.step);
const kept = () => JSON.parse(localStorage.getItem(FUNNEL_V3_ANSWERS_KEY) ?? "null");
const bar = () => screen.getByRole("progressbar");
const segments = () => [...document.querySelectorAll("[data-segment]")].map((e) => e.getAttribute("data-segment"));
/** A paste of `text` into `field`, as a browser sends it (the clipboard's text on the event). */
const paste = (field: HTMLElement, text: string) => fireEvent.paste(field, { clipboardData: { getData: () => text } });

beforeEach(() => {
  prepared.session = "idle";
  prepared.checkout = null;
  whop.length = 0;
  localStorage.clear();
  window.history.replaceState(null, "", "/start");
  __resetFunnel();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("FunnelV3", () => {
  it("goal → account → locked, one funnel_step per screen, the address follows", async () => {
    render(<FunnelV3 member={false} />);
    expect(screen.getByRole("heading", { name: "What do you want from your next post?" })).toBeTruthy();
    // Two questions, two segments.
    expect(screen.getByText("2 quick questions")).toBeTruthy();
    expect(bar().getAttribute("aria-valuenow")).toBe("1");
    expect(bar().getAttribute("aria-valuemax")).toBe("2");
    expect(segments()).toEqual(["on", "off"]);
    fireEvent.click(screen.getByRole("radio", { name: /More views/ }));
    expect(prepared.ensureSession).toHaveBeenCalled();
    await act(async () => void vi.advanceTimersByTime(400));
    expect(window.location.search).toBe("?step=account");
    expect(bar().getAttribute("aria-valuenow")).toBe("2");
    expect(segments()).toEqual(["on", "on"]);
    fireEvent.change(screen.getByLabelText("Your @"), { target: { value: "@sierra" } });
    expect((screen.getByLabelText("Your @") as HTMLInputElement).value).toBe("sierra");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(window.location.search).toBe("?step=locked");
    // Past the questions: Back alone, no label, no bar.
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText("2 quick questions")).toBeNull();
    expect(segments()).toEqual([]);
    expect(steps()).toEqual(["goal", "account", "locked"]);
    expect(prepared.writeLead).toHaveBeenCalledWith(expect.objectContaining({ goal: "grow" }));
    expect(prepared.writeLead).toHaveBeenCalledWith(expect.objectContaining({ handle: "sierra", platform: "tiktok" }));
    expect(kept()).toEqual({ goal: "grow", handle: "sierra", platform: "tiktok" });
  });

  it("tapping the goal already picked moves on too", async () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow" }));
    window.history.replaceState(null, "", "/start?step=goal");
    render(<FunnelV3 member={false} />);
    const views = screen.getByRole("radio", { name: /More views/ });
    expect(views.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(views);
    expect(prepared.ensureSession).toHaveBeenCalled();
    expect(prepared.writeLead).toHaveBeenCalledWith(expect.objectContaining({ goal: "grow" }));
    await act(async () => void vi.advanceTimersByTime(400));
    expect(window.location.search).toBe("?step=account");
  });

  it("arrow keys on a goal card neither pick nor move on", async () => {
    render(<FunnelV3 member={false} />);
    expect(screen.getByRole("radiogroup", { name: "What do you want from your next post?" })).toBeTruthy();
    const views = screen.getByRole("radio", { name: /More views/ });
    views.focus();
    fireEvent.keyDown(views, { key: "ArrowDown", code: "ArrowDown" });
    fireEvent.keyDown(views, { key: "ArrowRight", code: "ArrowRight" });
    await act(async () => void vi.advanceTimersByTime(400));
    expect(window.location.search).toBe("?step=goal");
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "false"]);
    expect(prepared.ensureSession).not.toHaveBeenCalled();
    expect(prepared.writeLead).not.toHaveBeenCalled();
  });

  it("I don't have an account yet goes on without a handle", async () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "sell" }));
    window.history.replaceState(null, "", "/start?step=account");
    render(<FunnelV3 member={false} />);
    fireEvent.click(screen.getByRole("button", { name: "I don't have an account yet" }));
    expect(window.location.search).toBe("?step=locked");
    expect(prepared.writeLead).toHaveBeenCalledWith(expect.objectContaining({ noAccount: true }));
    expect(kept()).toEqual({ goal: "sell", noAccount: true });
    expect(__funnelBuffer().at(-1)?.payload).toMatchObject({ step: "locked", goal: "sell", noAccount: true });
  });

  it("an address past the first unanswered question is corrected", () => {
    window.history.replaceState(null, "", "/start?step=locked");
    render(<FunnelV3 member={false} />);
    expect(window.location.search).toBe("?step=goal");
  });

  it("Continue stays disabled until the handle reads", () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow" }));
    window.history.replaceState(null, "", "/start?step=account");
    render(<FunnelV3 member={false} />);
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a pasted link that is not a profile says so under the field; Continue stays off", () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow" }));
    window.history.replaceState(null, "", "/start?step=account");
    render(<FunnelV3 member={false} />);
    const field = screen.getByLabelText("Your @");
    fireEvent.change(field, { target: { value: "tiktok.com/" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.paste(field);
    fireEvent.change(field, { target: { value: "https://www.instagram.com/p/C1abc/" } });
    expect(screen.getByRole("alert").textContent).toBe("That doesn't look like a handle. Type it as it shows on your profile.");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(field, { target: { value: "sierra" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a profile link sets the platform; Back walks to the goal, and from the goal to the landing", () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow" }));
    window.history.replaceState(null, "", "/start?step=account");
    render(<FunnelV3 member={false} />);
    fireEvent.change(screen.getByLabelText("Your @"), { target: { value: "instagram.com/sierra.eats" } });
    expect(screen.getByRole("radio", { name: "Instagram" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(window.location.search).toBe("?step=goal");
    expect(screen.getByRole("radio", { name: /More views/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(router.push).toHaveBeenCalledWith("/");
  });

  it("a pasted profile link becomes its handle in the field and sets the switch; no card repeats it", () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow" }));
    window.history.replaceState(null, "", "/start?step=account");
    render(<FunnelV3 member={false} />);
    const field = screen.getByLabelText("Your @") as HTMLInputElement;
    expect(screen.getByRole("radio", { name: "TikTok" }).getAttribute("aria-checked")).toBe("true");
    paste(field, " https://www.instagram.com/sierra.eats/?hl=en \n");
    expect(field.value).toBe("sierra.eats");
    expect(screen.getByRole("radio", { name: "Instagram" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("alert")).toBeNull();
    // The field and the switch say it: no echo card, no read-only line.
    expect(screen.queryByText(/Attila reads your latest videos|Read only/)).toBeNull();
    paste(field, "https://www.tiktok.com/@sierra/video/7707372427768040717");
    expect(field.value).toBe("sierra");
    expect(screen.getByRole("radio", { name: "TikTok" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(kept()).toEqual({ goal: "grow", handle: "sierra", platform: "tiktok" });
  });

  it("a pasted handle, or a link that is not a profile, pastes as it is (the browser's own paste)", () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow" }));
    window.history.replaceState(null, "", "/start?step=account");
    render(<FunnelV3 member={false} />);
    const field = screen.getByLabelText("Your @") as HTMLInputElement;
    expect(paste(field, "@sierra")).toBe(true);
    // Not a profile: the paste is left to the browser, and the field says so once the text is in.
    expect(paste(field, "https://www.instagram.com/p/C1abc/")).toBe(true);
    fireEvent.change(field, { target: { value: "https://www.instagram.com/p/C1abc/" } });
    expect(screen.getByRole("alert").textContent).toBe("That doesn't look like a handle. Type it as it shows on your profile.");
    // A profile link's paste is taken over (not the browser's).
    expect(paste(field, "tiktok.com/@sierra")).toBe(false);
  });

  it("each screen fades in (motion-safe), keyed by the step; the header stays", async () => {
    render(<FunnelV3 member={false} />);
    const screenOf = () => screen.getByRole("heading", { level: 1 }).closest("[class*='motion-safe:animate-in']")!;
    const header = document.querySelector("header");
    const goal = screenOf();
    expect(goal.className).toContain("motion-safe:fade-in-0");
    expect(goal.className).toContain("motion-safe:duration-200");
    expect(goal.className).not.toMatch(/(^|\s)animate-in/);
    fireEvent.click(screen.getByRole("radio", { name: /More views/ }));
    await act(async () => void vi.advanceTimersByTime(400));
    expect(screenOf()).not.toBe(goal);
    expect(document.querySelector("header")).toBe(header);
  });

  it("another user's kept answers, dropped when the session resolves: the flow forgets them and goes back to the goal", () => {
    const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ userId: B, goal: "grow", handle: "bea", platform: "instagram" }));
    render(<FunnelV3 member={false} />);
    expect(window.location.search).toBe("?step=locked");
    // What usePrepared does when user A's session resolves (its own test covers the tagging).
    act(() => prepared.onAnswers!(writeV3Answers(localStorage, { userId: A })));
    expect(window.location.search).toBe("?step=goal");
    expect(screen.getByRole("heading", { name: "What do you want from your next post?" })).toBeTruthy();
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "false"]);
    expect(steps()).toEqual(["locked", "goal"]);
    expect(kept()).toEqual({ userId: A });
  });

  it("this visitor's answers, tagged when the session resolves: the screen stays, the answers carry on", () => {
    const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow" }));
    window.history.replaceState(null, "", "/start?step=account");
    render(<FunnelV3 member={false} />);
    act(() => prepared.onAnswers!(writeV3Answers(localStorage, { userId: A })));
    expect(window.location.search).toBe("?step=account");
    expect(steps()).toEqual(["account"]);
    fireEvent.click(screen.getByRole("button", { name: "I don't have an account yet" }));
    expect(kept()).toEqual({ userId: A, goal: "grow", noAccount: true });
    expect(prepared.writeLead).toHaveBeenCalledWith(expect.objectContaining({ noAccount: true, goal: "grow" }));
  });

  // Final review: with no local storage (blocked, a private window) or one that throws, each answer kept only its own
  // patch: the goal was gone by the account step's lead write, and the session's tag sent the flow back to the goal.
  for (const [name, block] of [
    [
      "no local storage",
      () => [
        vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
          throw new Error("SecurityError");
        }),
      ],
    ],
    ["a local storage that throws", () => [vi.spyOn(window, "localStorage", "get").mockReturnValue(throwingStorage())]],
  ] as const) {
    it(`${name}: the answers carry across the screens and the session's tag`, async () => {
      const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
      const spies = [vi.spyOn(console, "warn").mockImplementation(() => {}), ...block()];
      onTestFinished(() => {
        for (const spy of spies) spy.mockRestore();
      });
      render(<FunnelV3 member={false} />);
      fireEvent.click(screen.getByRole("radio", { name: /More views/ }));
      await act(async () => void vi.advanceTimersByTime(400));
      fireEvent.change(screen.getByLabelText("Your @"), { target: { value: "@sierra" } });
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(window.location.search).toBe("?step=locked");
      expect(prepared.writeLead).toHaveBeenLastCalledWith(expect.objectContaining({ handle: "sierra", platform: "tiktok", goal: "grow" }));
      expect(prepared.answers).toEqual({ goal: "grow", handle: "sierra", platform: "tiktok" });
      // What usePrepared does when the session resolves (its own test covers it): the flow's answers are the base.
      act(() => prepared.onAnswers!(writeV3Answers(browserStorage("local"), { userId: A }, prepared.answers)));
      expect(window.location.search).toBe("?step=locked");
      expect(screen.getByRole("heading", { name: "Your audience is ready to build" })).toBeTruthy();
      expect(screen.getByText("@sierra")).toBeTruthy();
      expect(prepared.answers).toEqual({ goal: "grow", handle: "sierra", platform: "tiktok", userId: A });
    });
  }

  it("a kept visit opens at its first open screen", () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow", handle: "sierra", platform: "tiktok" }));
    render(<FunnelV3 member={false} />);
    expect(window.location.search).toBe("?step=locked");
    expect(steps()).toEqual(["locked"]);
  });

  it("the locked screen (Task 14): back from a failed payment it says so; its button opens the email step", () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow", handle: "sierra", platform: "tiktok" }));
    window.history.replaceState(null, "", "/start?step=locked&payment=failed");
    render(<FunnelV3 member={false} />);
    expect(screen.getByRole("heading", { name: "Your audience is ready to build" })).toBeTruthy();
    expect(screen.getByText("@sierra")).toBeTruthy();
    expect(screen.getAllByText("The payment didn't go through. Nothing was charged.").length).toBeGreaterThan(0);
    expect(prepared.prepareCheckout).toHaveBeenCalled();
    prepared.session = "ready";
    fireEvent.click(screen.getAllByRole("button", { name: "Build my audience" })[0]!);
    expect(window.location.search).toBe("?step=locked&pay=email");
  });

  it("the sheet (Task 15): Continue keeps the email, writes the lead, opens the card step; Change email; Esc closes", async () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow", handle: "sierra", platform: "tiktok" }));
    window.history.replaceState(null, "", "/start?step=locked");
    prepared.session = "ready";
    render(<FunnelV3 member={false} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Build my audience" })[0]!);
    expect(window.location.search).toBe("?step=locked&pay=email");
    expect(screen.getByRole("dialog", { name: "How your trial works" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " Ana@Example.com " } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(window.location.search).toBe("?step=locked&pay=card");
    expect(kept()).toMatchObject({ email: "ana@example.com" });
    expect(prepared.writeLead).toHaveBeenCalledWith({ email: "ana@example.com" });
    expect(screen.getByRole("heading", { name: "Start your trial" })).toBeTruthy();
    await act(async () => {});
    expect(screen.getByText("Checkout didn't open. Try again in a minute.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change email" }));
    expect(window.location.search).toBe("?step=locked&pay=email");
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("ana@example.com");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(window.location.search).toBe("?step=locked");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "Your audience is ready to build" })).toBeTruthy();
    expect(steps()).toEqual(["locked", "checkout_email", "checkout_card", "checkout_email"]);
  });

  it("a reload on the card step reopens it with the kept email; without one, the email step", () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow", noAccount: true, email: "ana@example.com" }));
    window.history.replaceState(null, "", "/start?step=locked&pay=card");
    const { unmount } = render(<FunnelV3 member={false} />);
    expect(screen.getByRole("heading", { name: "Start your trial" })).toBeTruthy();
    unmount();
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow", noAccount: true }));
    render(<FunnelV3 member={false} />);
    expect(screen.getByRole("dialog", { name: "How your trial works" })).toBeTruthy();
    expect(window.location.search).toBe("?step=locked&pay=email");
  });

  // Final review: with `location.assign`, Back from Home reloaded /start?step=locked&pay=card and a second checkout was
  // prepared. Home replaces /start in the history instead.
  it("paid: Home's first run replaces /start in the history; the email leaves this browser", () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow", noAccount: true, email: "ana@example.com" }));
    window.history.replaceState(null, "", "/start?step=locked&pay=card");
    prepared.checkout = { id: "ch_1", trialApplied: true, planId: "starter" };
    render(<FunnelV3 member={false} />);
    expect(whop.at(-1)).toMatchObject({ sessionId: "ch_1", buyerEmail: "ana@example.com" });
    const replace = vi.fn();
    const assign = vi.fn();
    const location = vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, replace, assign } as Location);
    act(() => (whop.at(-1)!.onPaid as () => void)());
    location.mockRestore();
    expect(replace).toHaveBeenCalledWith("/home?funnel=paid");
    expect(assign).not.toHaveBeenCalled();
    expect(kept()).toEqual({ goal: "grow", noAccount: true });
  });

  it("the locked screen with no failed payment says nothing over its button", () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "sell", noAccount: true }));
    window.history.replaceState(null, "", "/start?step=locked");
    render(<FunnelV3 member={false} />);
    expect(screen.getByText("Your niche")).toBeTruthy();
    expect(screen.queryByText("The payment didn't go through. Nothing was charged.")).toBeNull();
  });

  // Task 17, on a production build: body's `overflow-x: hidden` made it a scroll container, so the phone's pinned bar
  // never stuck (the button sat after the proof). The page marks its <main>; globals.css clips body there instead.
  // happy-dom does not lay out, so this holds the two halves together; e2e/funnel-v3.spec.ts measures the bar.
  it("marks its <main> for the rule that lets the locked screen's bar stick", () => {
    const { container } = render(<FunnelV3 member={false} />);
    expect(container.querySelector("main")?.hasAttribute("data-funnel-v3")).toBe(true);
    const rule = /body:has\(main\[data-funnel-v3\]\)\s*\{([^}]*)\}/.exec(CSS)?.[1] ?? "";
    expect(rule).toMatch(/overflow-x:\s*clip;/);
  });
});
