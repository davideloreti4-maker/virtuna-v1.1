/** @vitest-environment happy-dom */
/**
 * StartFlow (plan 01-start-and-profile, Task 8): screens 2–4 and the step machine, rendered for real with the
 * real local storage, address (happy-dom's history) and events. Stand-ins only at the edges: the router (Back
 * to the landing page) and the code calls to Supabase, which the account step imports.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/auth/otp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/otp")>()),
  sendOtp: vi.fn(async () => ({ ok: true })),
  verifyOtp: vi.fn(async () => ({ ok: true })),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { __funnelBuffer, __resetFunnel } from "@/lib/analytics/funnel-events";
import { START_STORAGE_KEY } from "@/lib/onboarding/answers";
import { PICKED_PLAN_KEY } from "@/lib/paywall/picked-plan";

import { StartFlow } from "../start-flow";
import { START_WORDS as W } from "../start-words";

const TIKTOK = { platforms: ["tiktok"], tiktokHandle: "niacooks", nicheSource: "typed" };
const ALL = { ...TIKTOK, niche: "budget meals for students", goal: "growth" };

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/start");
  __resetFunnel();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function open(path = "/start", stored?: unknown) {
  if (stored) window.localStorage.setItem(START_STORAGE_KEY, JSON.stringify(stored));
  window.history.replaceState(null, "", path);
  render(<StartFlow account={null} />);
  return screen.findByRole("heading", { level: 1 });
}
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const kept = () => JSON.parse(window.localStorage.getItem(START_STORAGE_KEY) ?? "null");
const shown = () => __funnelBuffer().filter((e) => e.event === "start_step").map((e) => e.payload.step);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const bar = () => screen.queryByRole("progressbar");
const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");
const tiktokField = () => screen.getByLabelText(/Your TikTok handle/);
const handleIn = (typed: string) => `handle=${encodeURIComponent(typed)}`;
const plan = () => JSON.parse(window.localStorage.getItem(PICKED_PLAN_KEY) ?? "null");
const keepPlan = (pick: unknown) => window.localStorage.setItem(PICKED_PLAN_KEY, JSON.stringify(pick));

describe("Where do you post?", () => {
  it("a fresh visit starts here, step 1 of 3, Continue off until a platform is picked", async () => {
    await open();
    expect(title()).toBe(W.platformTitle);
    expect(window.location.search).toBe("?step=platform");
    expect(bar()).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByText(W.stepOf(1))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: W.continue })).toBeDisabled();
    expect(shown()).toEqual(["platform"]);
  });

  it("Skip the handle keeps its place before a platform is picked, out of reach until then", async () => {
    await open();
    expect(screen.queryByRole("button", { name: W.skipHandle })).toBeNull();
    const skip = screen.getByText(W.skipHandle).closest("button")!;
    expect(skip).toBeDisabled();
    expect(skip).toHaveAttribute("aria-hidden", "true");
    expect(skip).toHaveAttribute("tabindex", "-1");
    expect(skip.className).toContain("invisible");
    press("TikTok");
    const shownSkip = screen.getByRole("button", { name: W.skipHandle });
    expect(shownSkip).toBe(skip);
    expect(shownSkip).toBeEnabled();
    expect(shownSkip.className).not.toContain("invisible");
  });

  it("the 1,000 viewers are first named as what they are: simulated, built from the creator's videos", async () => {
    await open();
    expect(screen.queryByText(/1,000/)).toBeNull();
    press("TikTok");
    expect(screen.getByText(/1,000/)).toHaveTextContent("Attila builds your own 1,000 simulated viewers from your videos");
    for (const said of Object.values(W)) if (typeof said === "string") expect(said).not.toContain("\u2014");
  });

  it("TikTok with a handle: on to the niche, the answers kept, the step in the address", async () => {
    await open();
    press("TikTok");
    expect(screen.getByRole("button", { name: "TikTok" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByLabelText(/Your TikTok handle/), { target: { value: "@NiaCooks" } });
    press(W.continue);
    expect(title()).toBe(W.nicheTitle);
    expect(window.location.search).toBe("?step=niche");
    expect(kept()).toEqual({ ...TIKTOK, step: "niche" });
    expect(shown()).toEqual(["platform", "niche"]);
  });

  it("a handle that cannot be one: said under the field, still here", async () => {
    await open();
    press("TikTok");
    fireEvent.change(screen.getByLabelText(/Your TikTok handle/), { target: { value: "nia cooks" } });
    press(W.continue);
    expect(screen.getByRole("alert")).toHaveTextContent(W.handleBad("tiktok"));
    expect(title()).toBe(W.platformTitle);
  });

  it("both platforms, Skip the handle: no handle kept, and no 'work it out'", async () => {
    await open();
    press("TikTok");
    press("Instagram");
    expect(screen.getByLabelText(/Your Instagram handle/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Your TikTok handle/), { target: { value: "niacooks" } });
    press(W.skipHandle);
    expect(kept()).toEqual({ platforms: ["tiktok", "instagram"], nicheSource: "typed", step: "niche" });
    expect(screen.queryByRole("button", { name: /Let Attila work it out/ })).toBeNull();
  });

  it("Back on the first step goes to the landing page", async () => {
    await open();
    press(W.back);
    expect(router.push).toHaveBeenCalledWith("/");
  });
});

describe("What are your videos about?", () => {
  it("too short is said; their words go on to the goal", async () => {
    await open("/start", { ...TIKTOK, step: "niche" });
    const field = screen.getByLabelText(W.nicheLabel);
    expect(field).toHaveAttribute("placeholder", W.nichePlaceholder);
    expect(field).toHaveAttribute("maxLength", "60");
    fireEvent.change(field, { target: { value: "a" } });
    press(W.continue);
    expect(screen.getByRole("alert")).toHaveTextContent(W.nicheShort);
    fireEvent.change(field, { target: { value: "  budget meals  for students " } });
    press(W.continue);
    expect(title()).toBe(W.goalTitle);
    expect(kept()).toMatchObject({ niche: "budget meals for students", nicheSource: "typed", step: "goal" });
  });

  it("with a TikTok handle, Attila may work it out from the account", async () => {
    await open("/start", { ...TIKTOK, step: "niche" });
    expect(screen.getByText(W.workItOutLine("niacooks"))).toBeInTheDocument();
    press(/Let Attila work it out/);
    expect(title()).toBe(W.goalTitle);
    expect(kept()).toEqual({ ...TIKTOK, nicheSource: "account", step: "goal" });
  });

  it("Enter while an input method is composing does not go on", async () => {
    await open("/start", { ...TIKTOK, step: "niche" });
    const field = screen.getByLabelText(W.nicheLabel);
    fireEvent.change(field, { target: { value: "budget meals" } });
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(title()).toBe(W.nicheTitle);
    fireEvent.keyDown(field, { key: "Enter" });
    expect(title()).toBe(W.goalTitle);
  });

  it("Back returns to the platform, with what was picked", async () => {
    await open("/start", { ...TIKTOK, step: "niche" });
    press(W.back);
    expect(title()).toBe(W.platformTitle);
    expect(window.location.search).toBe("?step=platform");
    expect(screen.getByRole("button", { name: "TikTok" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText(/Your TikTok handle/)).toHaveValue("niacooks");
  });
});

describe("Your 90-day goal", () => {
  it("Continue off until a goal is picked; then the account step, which has no bar", async () => {
    await open("/start", { ...TIKTOK, niche: "budget meals for students", step: "goal" });
    expect(bar()).toHaveAttribute("aria-valuenow", "3");
    expect(screen.getByRole("button", { name: W.continue })).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: W.goal.engagement }));
    press(W.continue);
    expect(title()).toBe(W.accountTitle);
    expect(bar()).toBeNull();
    expect(kept()).toMatchObject({ goal: "engagement", step: "account" });
  });
});

describe("focus and scroll on a step change", () => {
  it("the first render leaves focus alone", async () => {
    await open();
    expect(document.activeElement).toBe(document.body);
  });

  it("going on puts focus on the new step's title and the page at the top", async () => {
    await open();
    press("TikTok");
    window.scrollTo(0, 400);
    press(W.continue);
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: W.nicheTitle }));
    expect(window.scrollY).toBe(0);
  });

  it("the screen's Back does the same", async () => {
    await open("/start", { ...TIKTOK, step: "niche" });
    press(W.back);
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: W.platformTitle }));
  });
});

describe("resume and the address", () => {
  it("a refresh resumes at the stored step", async () => {
    expect(await open("/start", { ...TIKTOK, step: "niche" })).toHaveTextContent(W.nicheTitle);
  });

  it("an address past the first open question shows that question, and says so in the address", async () => {
    expect(await open("/start?step=goal")).toHaveTextContent(W.platformTitle);
    expect(window.location.search).toBe("?step=platform");
  });

  it("an address may go back to an answered step", async () => {
    expect(await open("/start?step=platform", { ...ALL, step: "account" })).toHaveTextContent(W.platformTitle);
  });

  it("everything answered: the account step", async () => {
    expect(await open("/start?step=account", { ...ALL, step: "goal" })).toHaveTextContent(W.accountTitle);
  });

  it("the browser's Back walks the steps", async () => {
    await open("/start", { ...TIKTOK, step: "niche" });
    act(() => {
      window.history.replaceState(null, "", "/start?step=platform");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(title()).toBe(W.platformTitle);
  });
});

describe("from the landing: a TikTok handle in the address", () => {
  it("a handle with @: TikTok picked with it, straight to the niche, and the address says the step alone", async () => {
    await open(`/start?${handleIn("@NiaCooks")}`);
    expect(title()).toBe(W.nicheTitle);
    expect(window.location.search).toBe("?step=niche");
    expect(bar()).toHaveAttribute("aria-valuenow", "2");
    expect(kept()).toEqual({ ...TIKTOK, step: "niche" });
    expect(screen.getByText(W.workItOutLine("niacooks"))).toBeInTheDocument();
    expect(shown()).toEqual(["niche"]);
  });

  it("Back from the niche shows the platform step with TikTok picked and the handle filled", async () => {
    await open(`/start?${handleIn("@NiaCooks")}`);
    press(W.back);
    expect(title()).toBe(W.platformTitle);
    expect(window.location.search).toBe("?step=platform");
    expect(pressed("TikTok")).toBe("true");
    expect(pressed("Instagram")).toBe("false");
    expect(tiktokField()).toHaveValue("niacooks");
    expect(screen.queryByRole("alert")).toBeNull();
    press(W.continue);
    expect(title()).toBe(W.nicheTitle);
    expect(kept()).toEqual({ ...TIKTOK, step: "niche" });
  });

  it.each([
    ["a profile link", "https://www.tiktok.com/@Nia.Cooks?lang=en", "nia.cooks"],
    ["a link without its scheme", "tiktok.com/@niacooks", "niacooks"],
    ["spaces around it", "  @niacooks ", "niacooks"],
  ])("%s: the handle taken out of it", async (_, typed, handle) => {
    await open(`/start?${handleIn(typed)}`);
    expect(title()).toBe(W.nicheTitle);
    expect(kept()).toEqual({ platforms: ["tiktok"], tiktokHandle: handle, nicheSource: "typed", step: "niche" });
    press(W.back);
    expect(pressed("TikTok")).toBe("true");
    expect(tiktokField()).toHaveValue(handle);
  });

  it("wins over a stored handle; the other stored answers stay, and the niche is asked again with their words", async () => {
    await open(`/start?${handleIn("@other")}`, { ...ALL, platforms: ["tiktok", "instagram"], instagramHandle: "nia.ig", step: "account" });
    expect(title()).toBe(W.nicheTitle);
    expect(screen.getByLabelText(W.nicheLabel)).toHaveValue("budget meals for students");
    expect(screen.getByText(W.workItOutLine("other"))).toBeInTheDocument();
    expect(kept()).toEqual({ ...ALL, platforms: ["tiktok", "instagram"], tiktokHandle: "other", instagramHandle: "nia.ig", step: "niche" });
  });

  it("a handle that cannot be one: the platform step, TikTok picked, their text in the field; Continue says so", async () => {
    await open(`/start?${handleIn("nia cooks")}`);
    expect(title()).toBe(W.platformTitle);
    expect(window.location.search).toBe("?step=platform");
    expect(pressed("TikTok")).toBe("true");
    expect(pressed("Instagram")).toBe("false");
    expect(tiktokField()).toHaveValue("nia cooks");
    expect(screen.queryByRole("alert")).toBeNull();
    // Nothing is answered for them: the niche stays out of reach until they go on themselves.
    expect(kept()).toEqual({ platforms: [], nicheSource: "typed", step: "platform" });
    expect(shown()).toEqual(["platform"]);

    press(W.continue);
    expect(screen.getByRole("alert")).toHaveTextContent(W.handleBad("tiktok"));
    expect(title()).toBe(W.platformTitle);

    fireEvent.change(tiktokField(), { target: { value: "niacooks" } });
    press(W.continue);
    expect(title()).toBe(W.nicheTitle);
    expect(kept()).toEqual({ ...TIKTOK, step: "niche" });
    // Back shows what they went on with, not the landing's text again.
    press(W.back);
    expect(tiktokField()).toHaveValue("niacooks");
  });

  it("a handle that cannot be one never overwrites a stored one, and Skip the handle still goes on", async () => {
    await open(`/start?${handleIn("nia cooks")}`, { ...TIKTOK, step: "niche" });
    expect(title()).toBe(W.platformTitle);
    expect(tiktokField()).toHaveValue("nia cooks");
    expect(kept()).toEqual({ ...TIKTOK, step: "platform" });
    press(W.skipHandle);
    expect(title()).toBe(W.nicheTitle);
    expect(kept()).toEqual({ platforms: ["tiktok"], nicheSource: "typed", step: "niche" });
  });

  it("their text comes without the spaces around it and the \"@\" the field already shows", async () => {
    await open(`/start?${handleIn("  @nia cooks ")}`);
    expect(tiktokField()).toHaveValue("nia cooks");
  });

  it.each(["!!!", "nia@example.com", "https://example.com/nia", "x".repeat(300)])("%j: the platform step, never a throw", async (typed) => {
    await open(`/start?${handleIn(typed)}`);
    expect(title()).toBe(W.platformTitle);
    expect(pressed("TikTok")).toBe("true");
    expect(tiktokField()).toHaveValue(typed);
  });

  it("a broken escape in the address: the platform step, never a throw", async () => {
    await open("/start?handle=%E0%A4%A");
    expect(title()).toBe(W.platformTitle);
    expect(pressed("TikTok")).toBe("true");
  });

  // The landing's field is a plain form: left untouched (or with scripts off) it still sends `handle=`.
  it.each([
    ["empty", "handle="],
    ["spaces, as a form sends them", "handle=+++"],
    ["spaces, escaped", "handle=%20%20"],
    ["only the \"@\" the field shows", "handle=%40"],
    ["\"@\" and spaces", "handle=+%40+"],
  ])("a handle that is %s is a visit like any other: nothing picked, nothing filled, nothing said", async (_, query) => {
    await open(`/start?${query}`);
    expect(title()).toBe(W.platformTitle);
    expect(window.location.search).toBe("?step=platform");
    expect(pressed("TikTok")).toBe("false");
    expect(pressed("Instagram")).toBe("false");
    expect(screen.queryByLabelText(/Your TikTok handle/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: W.continue })).toBeDisabled();
    expect(kept()).toEqual({ platforms: [], nicheSource: "typed", step: "platform" });
    expect(shown()).toEqual(["platform"]);
  });

  it("an empty handle leaves a stored visit where it was", async () => {
    await open("/start?handle=", { ...TIKTOK, step: "niche" });
    expect(title()).toBe(W.nicheTitle);
    expect(kept()).toEqual({ ...TIKTOK, step: "niche" });
    press(W.back);
    expect(tiktokField()).toHaveValue("niacooks");
  });

  it("an empty handle with a plan: the plan is still kept", async () => {
    await open("/start?handle=&plan=pro&cycle=annual");
    expect(title()).toBe(W.platformTitle);
    expect(pressed("TikTok")).toBe("false");
    expect(plan()).toEqual({ plan: "pro", annual: true });
  });
});

describe("from the landing: a plan card's pick in the address", () => {
  it("is kept for the paywall, though the address is rewritten to the step", async () => {
    await open("/start?plan=pro");
    expect(title()).toBe(W.platformTitle);
    expect(window.location.search).toBe("?step=platform");
    expect(plan()).toEqual({ plan: "pro", annual: false });
  });

  it("with the yearly cycle", async () => {
    await open("/start?plan=starter&cycle=annual");
    expect(plan()).toEqual({ plan: "starter", annual: true });
  });

  it("a handle and a plan together: both taken", async () => {
    await open(`/start?${handleIn("@NiaCooks")}&plan=pro&cycle=annual`);
    expect(title()).toBe(W.nicheTitle);
    expect(window.location.search).toBe("?step=niche");
    expect(kept()).toEqual({ ...TIKTOK, step: "niche" });
    expect(plan()).toEqual({ plan: "pro", annual: true });
    press(W.back);
    expect(tiktokField()).toHaveValue("niacooks");
  });

  it("a handle that cannot be one, and a plan: the pick is still kept", async () => {
    await open(`/start?plan=starter&${handleIn("nia cooks")}`);
    expect(title()).toBe(W.platformTitle);
    expect(tiktokField()).toHaveValue("nia cooks");
    expect(plan()).toEqual({ plan: "starter", annual: false });
  });

  it("no pick in the address keeps an earlier one, all the way to the account step", async () => {
    keepPlan({ plan: "pro", annual: true });
    await open("/start");
    expect(plan()).toEqual({ plan: "pro", annual: true });
    press("TikTok");
    press(W.continue);
    fireEvent.change(screen.getByLabelText(W.nicheLabel), { target: { value: "budget meals" } });
    press(W.continue);
    fireEvent.click(screen.getByRole("radio", { name: W.goal.growth }));
    press(W.continue);
    expect(title()).toBe(W.accountTitle);
    expect(plan()).toEqual({ plan: "pro", annual: true });
  });

  // Which plans can be picked is picked-plan.ts's to say (and its tests'); here, only that no pick writes nothing.
  it.each(["free", "enterprise", ""])("a plan that cannot be picked (%j) keeps an earlier pick too", async (id) => {
    keepPlan({ plan: "starter", annual: false });
    await open(`/start?plan=${id}&cycle=annual`);
    expect(window.location.search).toBe("?step=platform");
    expect(plan()).toEqual({ plan: "starter", annual: false });
  });

  it("a new pick replaces an earlier one", async () => {
    keepPlan({ plan: "starter", annual: true });
    await open("/start?plan=pro");
    expect(plan()).toEqual({ plan: "pro", annual: false });
  });

  it("nothing picked, nothing kept", async () => {
    await open(`/start?${handleIn("@NiaCooks")}`);
    expect(window.localStorage.getItem(PICKED_PLAN_KEY)).toBeNull();
  });
});
