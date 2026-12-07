/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";

/**
 * `/audience/[id]` inside the funnel, as the server draws it and as the browser takes it over (spec 2026-12-07
 * handle-first §1 screen 5; controller ruling: the reveal is locked from the first frame for a funnel visitor). The
 * real audience page (`AudienceNext` and its screen, the dev preview's made-up audience) and the real flow; faked at
 * the edges only: Next's router, the build-time look flag, Whop's checkout and the network.
 */
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => `/audience/x` }));
vi.mock("@/components/app/checkout-modal", () => ({ CheckoutModal: () => null }));

import { DEV_PAGES } from "@/app/(app)/dev/audience/fixtures";
import { AudienceNext, type AudienceNextRead } from "@/components/audience-next/audience-next";
import { ToastProvider } from "@/components/ui/toast";
import { lockedAction } from "@/lib/funnel-next/actions";
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { useShellStore } from "@/stores/shell-store";

import { FunnelAudience } from "../funnel-audience";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const PAGE = DEV_PAGES.own.page;
const READ: AudienceNextRead = { kind: "audience", pushed: true, page: PAGE };
/** A funnel visitor: anonymous (only the funnel makes anonymous sessions), no plan. */
const VISITOR: ServerFacts = { userId: USER, anonymous: true, hasPlan: false, audience: { id: PAGE.id, createdAt: Date.now() }, latestResult: null, freeBuild: "free" };
const BLURRED = ["figures", "groups", "texts", "videos"];

/** The app's providers around a page (the layout gives them). */
function app(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}

/** The server's HTML in a document, to read or to hydrate. */
function served(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.appendChild(host);
  return host;
}
const block = (host: ParentNode, name: string) => host.querySelector<HTMLElement>(`[data-block="${name}"]`);

let root: Root | null = null;
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", `/audience/${PAGE.id}?funnel=1`);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(VISITOR)));
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  cleanup();
  vi.restoreAllMocks();
  useShellStore.setState({ pushedTitle: "" });
});

describe("the server's render", () => {
  it("a funnel visitor: the figures, groups, texts and videos blurred and inert from the first byte; the ring sharp; no card yet", () => {
    const host = served(renderToString(app(<FunnelAudience facts={VISITOR} read={READ} />)));
    for (const name of BLURRED) {
      const el = block(host, name)!;
      expect(el.getAttribute("style")).toBe("filter:blur(8px)");
      expect(el.hasAttribute("inert")).toBe(true);
      expect(el.getAttribute("aria-hidden")).toBe("true");
    }
    expect(block(host, "ring")!.hasAttribute("style")).toBe(false);
    expect(host.querySelector("[data-locked-card]")).toBeNull();
    expect(block(host, "actions")).toBeNull();
  });

  it.each([
    ["a signed-in visitor without a plan", { ...VISITOR, anonymous: false }],
    ["an anonymous buyer with the plan", { ...VISITOR, hasPlan: true }],
  ])("%s: the page's own markup, byte for byte, in the flow's layout-neutral wrapper", (_case, facts) => {
    const own = renderToString(app(<AudienceNext read={READ} />));
    const host = served(renderToString(app(<FunnelAudience facts={facts} read={READ} />)));
    const wrapper = host.firstElementChild!;
    expect(wrapper.outerHTML.startsWith('<div class="contents">')).toBe(true);
    expect(wrapper.innerHTML).toBe(served(own).innerHTML);
  });
});

describe("the browser takes the server's page over", () => {
  it("the kept answers are read: the card joins the same page (nothing drawn twice, no mismatch)", async () => {
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow", audienceId: PAGE.id }));
    const host = served(renderToString(app(<FunnelAudience facts={VISITOR} read={READ} />)));
    const ring = block(host, "ring")!;
    const groups = block(host, "groups")!;
    const errors = vi.spyOn(console, "error");
    const recoverable = vi.fn();
    await act(async () => {
      root = hydrateRoot(host, app(<FunnelAudience facts={VISITOR} read={READ} />), { onRecoverableError: recoverable });
    });
    const card = ring.querySelector("[data-locked-card]")!;
    expect(card.querySelector("button")!.textContent).toBe(lockedAction(true));
    expect(document.activeElement).toBe(card.querySelector("button"));
    // The same nodes: the page was taken over, not drawn again.
    expect(block(host, "ring")).toBe(ring);
    expect(block(host, "groups")).toBe(groups);
    expect(groups.style.filter).toBe("blur(8px)");
    expect(groups.hasAttribute("inert")).toBe(true);
    expect(recoverable).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
  });

  it.each([
    ["their own audience (a personal read)", READ, true],
    ["a creator's audience (a target read)", { ...READ, page: DEV_PAGES.other.page } as AudienceNextRead, false],
  ])("no kept answers, %s: the card still joins, in the words of the read's path", async (_case, read, own) => {
    expect(read.kind === "audience" && read.page.kind).toBe(own ? "own" : "other");
    const facts = { ...VISITOR, audience: read.kind === "audience" ? { id: read.page.id, createdAt: Date.now() } : null };
    const host = served(renderToString(app(<FunnelAudience facts={facts} read={read} />)));
    await act(async () => {
      root = hydrateRoot(host, app(<FunnelAudience facts={facts} read={read} />));
    });
    expect(block(host, "ring")!.querySelector("[data-locked-card] button")!.textContent).toBe(lockedAction(own));
  });
});
