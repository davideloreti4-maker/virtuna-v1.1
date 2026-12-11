/** @vitest-environment happy-dom */
/**
 * AudienceManager — the old /audience list: Set default writes the creator's last-used audience,
 * which also moves their current account (an account's audience makes that account current), so
 * once the write settles the app's faces (the profile entry) and the You page are read again.
 *
 * Real: the list, its index, the profile and You hooks and a QueryClient. Stood in for: `fetch` and
 * the router.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import type { Audience } from "@/lib/audience/audience-types";
import { useProfile } from "@/hooks/queries/use-profile";
import { useYou } from "@/hooks/queries/use-you";
import { AudienceManager } from "../audience-manager";

vi.mock("next/navigation", () => ({
  usePathname: () => "/audience",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

const AUDIENCE: Audience = {
  id: "aud-1",
  user_id: "user-1",
  name: "Cooks",
  type: "personal",
  mode: "socials",
  platform: "tiktok",
  goal_label: null,
  goal_intent: null,
  is_general: false,
  is_preset: false,
  persona_weights: { fyp: 0.65, niche: 0.2, loyalist: 0.1, cross_niche: 0.05 },
  personas: [
    { archetype: "tough_crowd", repaint: "Scrolls past anything slow.", temperature: "cold", disposition: "skeptic", share: 0.4 },
    { archetype: "lurker", repaint: "Watches, never comments.", temperature: "warm", disposition: "lurker", share: 0.6 },
  ],
  profile: null,
  calibration: { source: "scrape", handle: "nia.cooks" },
  created_at: "2026-07-01T00:00:00.000Z",
  updated_at: "2026-07-01T00:00:00.000Z",
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The app's profile entry and You page on screen beside the list (their real hooks). */
function Faces() {
  useProfile();
  useYou();
  return null;
}

describe("AudienceManager — Set default", () => {
  it("once the PUT settles (not before), the profile and the You page are read again", async () => {
    let settle!: () => void;
    const put = new Promise<void>((resolve) => (settle = resolve));
    const calls: Array<{ method: string; url: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? "GET";
        const url = String(input);
        calls.push({ method, url, body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
        if (method === "PUT" && url === "/api/settings/last-audience") {
          await put;
          return new Response(JSON.stringify({ success: true }), { status: 200 });
        }
        if (url === "/api/audiences") return new Response(JSON.stringify({ audiences: [AUDIENCE], lastAudienceId: null }), { status: 200 });
        if (url === "/api/profile" || url === "/api/you") return new Response("{}", { status: 200 });
        return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
      }),
    );
    const reads = (url: string) => calls.filter((c) => c.method === "GET" && c.url === url).length;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <Faces />
        <AudienceManager />
      </QueryClientProvider>,
    );
    const setDefault = await screen.findByRole("button", { name: "Set default" });
    await waitFor(() => expect([reads("/api/profile"), reads("/api/you")]).toEqual([1, 1]));

    fireEvent.click(setDefault);
    await waitFor(() => expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PUT")!.body).toEqual({ audienceId: "aud-1" });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect([reads("/api/profile"), reads("/api/you")]).toEqual([1, 1]);

    await act(async () => settle());

    await waitFor(() => expect([reads("/api/profile"), reads("/api/you")]).toEqual([2, 2]));
  });
});
