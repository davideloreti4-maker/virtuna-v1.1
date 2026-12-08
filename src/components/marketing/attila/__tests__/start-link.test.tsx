/** @vitest-environment happy-dom */
import { createBrowserClient } from "@supabase/ssr";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FunnelCheckout } from "@/components/funnel-next/funnel-checkout";
import { setFunnelSink } from "@/lib/analytics/funnel-events";
import { PICKED_PLAN_KEY, readPickedPlan } from "@/lib/paywall/picked-plan";
import { TRIAL } from "@/lib/pricing";
import { HandleField } from "../handle-field";
import { AttilaLanding } from "../landing";
import { StartLink } from "../start-link";
import { WORDS } from "../words";

/* Whop's SDK, at its module boundary (a frame on whop.com this test cannot run), as checkout-modal.test.tsx fakes it;
   the funnel's checkout and its call to /api/whop/checkout are real. */
vi.mock("@whop/elements", () => ({ loadWhop: () => Promise.resolve({}) }));
vi.mock("@whop/elements-react", () => ({
  WhopElements: ({ children }: { children: ReactNode }) => <>{children}</>,
  Checkout: () => null,
  CheckoutElement: () => null,
}));

/** The page's one action says the price, on every button. */
const START = `Try Attila for ${TRIAL.price}`;

const EXPIRED = "expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";

/** What the funnel's sink received since the last test. */
const seen: { event: string; payload: Record<string, unknown> }[] = [];
setFunnelSink(({ event, payload }) => seen.push({ event, payload: Object.fromEntries(Object.entries(payload).filter(([k]) => k !== "sinceViewMs")) }));

/** The Supabase project a real session is kept for in these tests: its cookie is `sb-abcd-auth-token` (or its chunks). */
const PROJECT = "https://abcd.supabase.co";
const SESSION_COOKIES = ["sb-abcd-auth-token", "sb-abcd-auth-token.0", "sb-abcd-auth-token.1", "sb-abcd-auth-token.2"];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  seen.length = 0;
  for (const name of ["sb-x-auth-token", "sb-x-auth-token.0", "sb-x-auth-token-code-verifier", "funnel_v2", ...SESSION_COOKIES]) {
    document.cookie = `${name}=; ${EXPIRED}`;
  }
  localStorage.removeItem(PICKED_PLAN_KEY);
});

/** The plan pick the funnel's checkout reads (lib/paywall/picked-plan.ts, the store /start writes). */
const pick = () => readPickedPlan(localStorage);

const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

/**
 * Signs this browser in through Supabase's own browser client, which writes the session cookie exactly as it does on
 * the site (`base64-…`, split in chunks when long); only its one network call (`/auth/v1/user`) is answered here.
 * `pad` lengthens the user's metadata so the cookie is kept in chunks.
 */
async function signedInAs({ anonymous, pad = 0 }: { anonymous: boolean; pad?: number }) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = [b64url({ alg: "HS256", typ: "JWT" }), b64url({ sub: "u-1", exp, role: "authenticated", is_anonymous: anonymous }), "sig"].join(".");
  const user = {
    id: "u-1", aud: "authenticated", role: "authenticated", is_anonymous: anonymous, app_metadata: {},
    user_metadata: pad ? { pad: "x".repeat(pad) } : {}, created_at: "2026-12-08T00:00:00Z",
  };
  const net = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => new Response(JSON.stringify(user), { headers: { "content-type": "application/json" } }));
  // one client for the file, as the site has one (a second warns)
  const supabase = createBrowserClient(PROJECT, "anon-key");
  const { error } = await supabase.auth.setSession({ access_token: token, refresh_token: "refresh" });
  await supabase.auth.stopAutoRefresh();
  net.mockRestore();
  if (error) throw error;
  expect(document.cookie).toMatch(/sb-abcd-auth-token(\.0)?=base64-/);
}

/** The `landing_start` counts the sink received. */
const starts = () => seen.filter((e) => e.event === "landing_start").map((e) => e.payload);

describe("StartLink", () => {
  it("opens the funnel at /start for a visitor", () => {
    render(<StartLink variant="ink" />);
    expect(screen.getByRole("link", { name: START })).toHaveAttribute("href", "/start");
  });

  it("says the same words in the header", () => {
    render(<StartLink variant="header" />);
    expect(screen.getByRole("link", { name: START })).toHaveAttribute("href", "/start");
  });

  it("opens the app for a signed-in visitor", () => {
    document.cookie = "sb-x-auth-token=1; path=/";
    render(<StartLink variant="cream" />);
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
    expect(screen.getByRole("link", { name: WORDS.action.open }).querySelector("b")).toBeNull();
    expect(screen.queryByRole("link", { name: START })).toBeNull();
  });

  it("knows a session kept in chunks (the auth cookie split as .0, .1)", () => {
    document.cookie = "sb-x-auth-token.0=1; path=/";
    render(<StartLink variant="header" />);
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
  });

  it("starts a plan card's plan, in the card's words", () => {
    render(<StartLink variant="cream" plan="pro" label="Try Attila for $1" />);
    expect(screen.getByRole("link", { name: "Try Attila for $1" })).toHaveAttribute("href", "/start?plan=pro");
  });

  it("asks for the year when the card is the annual one", () => {
    render(<StartLink variant="line" plan="starter" annual label="Get the year" />);
    expect(screen.getByRole("link", { name: "Get the year" })).toHaveAttribute("href", "/start?plan=starter&cycle=annual");
  });

  it("opens the app on a plan card too, for a signed-in visitor", () => {
    document.cookie = "sb-x-auth-token=1; path=/";
    render(<StartLink variant="cream" plan="pro" label="Try Attila for $1" />);
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
    expect(screen.queryByRole("link", { name: "Try Attila for $1" })).toBeNull();
  });

  it("counts a visitor's click as landing_start, saying which button and the plan a card names", () => {
    render(<StartLink variant="header" />);
    render(<StartLink variant="float" />);
    render(<StartLink variant="cream" plan="pro" label="Pro" />);
    render(<StartLink variant="line" plan="starter" annual label="Year" />);
    for (const a of screen.getAllByRole("link")) {
      a.addEventListener("click", (e) => e.preventDefault()); // the test does not leave the page
      fireEvent.click(a);
    }
    expect(seen).toEqual([
      { event: "landing_start", payload: { where: "header" } },
      { event: "landing_start", payload: { where: "float" } },
      { event: "landing_start", payload: { where: "plan", plan: "pro" } },
      { event: "landing_start", payload: { where: "plan", plan: "starter", cycle: "annual" } },
    ]);
  });

  it("does not count a signed-in visitor opening the app", () => {
    document.cookie = "sb-x-auth-token=1; path=/";
    render(<StartLink variant="header" />);
    const a = screen.getByRole("link", { name: WORDS.action.open });
    a.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(a);
    expect(seen).toEqual([]);
  });

  it("sets the price apart in its words and ends on an arrow; the header's has no arrow", () => {
    render(<StartLink variant="ink" />);
    const main = screen.getByRole("link", { name: START });
    expect(main.querySelector("b")).toHaveTextContent(TRIAL.price);
    expect(main.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    cleanup();
    render(<StartLink variant="header" />);
    const head = screen.getByRole("link", { name: START });
    expect(head.querySelector("b")).toHaveTextContent(TRIAL.price);
    expect(head.querySelector("svg")).toBeNull();
  });

  it("says a label without the price as it is", () => {
    render(<StartLink variant="line" plan="starter" annual label="Get the year" />);
    expect(screen.getByRole("link", { name: "Get the year" }).querySelector("b")).toBeNull();
  });

  it("is not fooled by the sign-in helper cookie, which exists before anyone is signed in", () => {
    document.cookie = "sb-x-auth-token-code-verifier=1; path=/";
    render(<StartLink variant="ink" />);
    expect(screen.getByRole("link", { name: START })).toHaveAttribute("href", "/start");
  });
});

describe("StartLink and a session Supabase keeps in its cookie", () => {
  it("an anonymous session is not a signed-in visitor: the price, to /start (funnel off)", async () => {
    await signedInAs({ anonymous: true });
    render(<StartLink variant="ink" />);
    expect(screen.getByRole("link", { name: START })).toHaveAttribute("href", "/start");
    expect(screen.queryByRole("link", { name: WORDS.action.open })).toBeNull();
  });

  it("knows an anonymous session kept in chunks", async () => {
    await signedInAs({ anonymous: true, pad: 4000 });
    expect(document.cookie).toContain("sb-abcd-auth-token.1=");
    render(<StartLink variant="header" />);
    expect(screen.getByRole("link", { name: START })).toHaveAttribute("href", "/start");
  });

  it("a real user's session opens the app, as before", async () => {
    await signedInAs({ anonymous: false, pad: 4000 });
    render(<StartLink variant="cream" plan="pro" label="Try Attila for $1" />);
    expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");
  });
});

describe("StartLink with the funnel on: the start is the hero's @ field", () => {
  /** The page's four start buttons outside the @ fields (the header, the floating bar, the offer card, section 1). */
  function buttons(container: HTMLElement) {
    return {
      header: within(container.querySelector("header")!).getByRole("link", { name: START }),
      float: container.querySelector<HTMLAnchorElement>("a[data-float-start]")!,
      offer: within(container.querySelector<HTMLElement>("[data-offer-card]")!).getByRole("link"),
      steal: container.querySelector<HTMLAnchorElement>("#steal a[data-start-main]")!,
    };
  }

  it("every start button leads to the hero's field, in the same words and look, counted as before; nothing leaves the page", () => {
    // the same buttons with the funnel off: their words and their look
    const before = Object.fromEntries(
      Object.entries(buttons(render(<AttilaLanding />).container)).map(([k, a]) => [k, { text: a.textContent, className: a.className }]),
    );
    cleanup();
    document.cookie = "funnel_v2=1; path=/";
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    const { container } = render(<AttilaLanding />);
    expect(container.querySelectorAll("#start")).toHaveLength(1);
    const field = container.querySelector<HTMLFormElement>("form#start")!;
    expect(field).toHaveAttribute("data-handle-field", "hero");
    const input = field.querySelector("input")!;
    for (const [where, a] of Object.entries(buttons(container))) {
      expect(a, where).toHaveAttribute("href", "#start");
      expect({ text: a.textContent, className: a.className }, where).toEqual(before[where]);
      input.blur();
      scroll.mockClear();
      // `false`: the click was the page's (preventDefault), so the browser goes nowhere
      expect(fireEvent.click(a), where).toBe(false);
      expect(scroll, where).toHaveBeenCalledTimes(1);
      // the hero's field (happy-dom hands a form's methods a proxy of it, so it is known by its marks, not by identity)
      expect(scroll.mock.contexts[0], where).toHaveAttribute("id", "start");
      expect(scroll.mock.contexts[0], where).toHaveAttribute("data-handle-field", "hero");
      expect(scroll.mock.calls[0]![0], where).toEqual({ behavior: "smooth", block: "center" });
      expect(document.activeElement, where).toBe(input);
    }
    expect(starts()).toEqual([{ where: "header" }, { where: "float" }, { where: "plan", plan: "pro" }, { where: "main" }]);
  });

  it("with reduced motion the field comes into view without the scroll's motion", () => {
    document.cookie = "funnel_v2=1; path=/";
    vi.spyOn(window, "matchMedia").mockImplementation(
      (q: string) => ({ matches: q.includes("prefers-reduced-motion: reduce"), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
    );
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    const { container } = render(<AttilaLanding />);
    fireEvent.click(buttons(container).header);
    expect(scroll).toHaveBeenCalledWith({ behavior: "auto", block: "center" });
    expect(document.activeElement).toBe(container.querySelector("form#start input"));
  });

  it("an anonymous session (a funnel visitor back on the page) is still a visitor: the price, the field", async () => {
    await signedInAs({ anonymous: true });
    document.cookie = "funnel_v2=1; path=/";
    render(<StartLink variant="header" />);
    expect(screen.getByRole("link", { name: START })).toHaveAttribute("href", "#start");
    expect(screen.queryByRole("link", { name: WORDS.action.open })).toBeNull();
  });

  it("a real user's session opens the app, as before, uncounted", async () => {
    await signedInAs({ anonymous: false });
    document.cookie = "funnel_v2=1; path=/";
    render(<StartLink variant="header" />);
    const open = screen.getByRole("link", { name: WORDS.action.open });
    expect(open).toHaveAttribute("href", "/home");
    open.addEventListener("click", (e) => e.preventDefault()); // the test does not leave the page
    fireEvent.click(open);
    expect(starts()).toEqual([]);
  });
});

describe("StartLink with the funnel on: a plan card's pick goes to the funnel's checkout", () => {
  it("the Pro card's button keeps Pro, as /start would, before it brings the field into view; the checkout then charges Pro", async () => {
    document.cookie = "funnel_v2=1; path=/";
    let atScroll: ReturnType<typeof pick> | undefined;
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {
      atScroll = pick();
    });
    const { container } = render(<AttilaLanding />);
    const card = container.querySelector<HTMLElement>("[data-offer-card]")!;
    expect(within(card).getByRole("radio", { checked: true })).toHaveAttribute("data-row-plan", "pro");
    expect(fireEvent.click(within(card).getByRole("link"))).toBe(false);
    expect(atScroll).toEqual({ plan: "pro", annual: false });
    expect(pick()).toEqual({ plan: "pro", annual: false });
    expect(document.activeElement).toBe(container.querySelector("form#start input"));
    cleanup();

    // the funnel's checkout, opened later on its card: it asks Whop's route for the plan picked (the network answered here)
    const asked: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url) === "/api/whop/checkout") asked.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ checkoutConfigId: "ch_test", trialApplied: true }), { headers: { "content-type": "application/json" } });
    });
    render(<FunnelCheckout audienceId={null} onClose={() => {}} onPaid={() => {}} />);
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]).toMatchObject({ planId: "pro", trial: true, funnel: "v2" });
  });

  it("a yearly card's button keeps the year too", () => {
    document.cookie = "funnel_v2=1; path=/";
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    render(
      <>
        <HandleField variant="ink" where="hero" />
        <StartLink variant="line" plan="starter" annual label="Get the year" />
      </>,
    );
    expect(fireEvent.click(screen.getByRole("link", { name: "Get the year" }))).toBe(false);
    expect(pick()).toEqual({ plan: "starter", annual: true });
    expect(document.activeElement).toBe(screen.getByLabelText(/handle/i));
  });

  it("the header's, the floating and section 1's buttons keep nothing, so they never overwrite a card's pick", () => {
    document.cookie = "funnel_v2=1; path=/";
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    const { container } = render(<AttilaLanding />);
    const header = within(container.querySelector("header")!).getByRole("link", { name: START });
    const others = [header, container.querySelector<HTMLAnchorElement>("a[data-float-start]")!, container.querySelector<HTMLAnchorElement>("#steal a[data-start-main]")!];
    for (const a of others) fireEvent.click(a);
    expect(pick()).toBeNull();
    fireEvent.click(within(container.querySelector<HTMLElement>("[data-offer-card]")!).getByRole("link"));
    for (const a of others) fireEvent.click(a);
    expect(pick()).toEqual({ plan: "pro", annual: false });
  });

  it("with the funnel off the card's button keeps nothing itself: it goes to /start, which keeps the pick", () => {
    const { container } = render(<AttilaLanding />);
    const go = within(container.querySelector<HTMLElement>("[data-offer-card]")!).getByRole("link");
    expect(go).toHaveAttribute("href", "/start?plan=pro");
    go.addEventListener("click", (e) => e.preventDefault()); // the test does not leave the page
    fireEvent.click(go);
    expect(pick()).toBeNull();
  });
});
