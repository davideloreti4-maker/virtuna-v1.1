/** @vitest-environment happy-dom */
/**
 * The landing's two starts hold the funnel's handle field (owner 2026-12-08: "you do 1"; spec 2026-12-07 handle-first
 * §1 screen 1). With the funnel off or not previewed, each is today's button, unchanged; previewed, the field takes the
 * button's place whole. (This file used to pin the landing's terms line; landing v3 removed that line, owner 2026-12-08.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, within } from "@testing-library/react";

vi.mock("@/lib/auth/anonymous", () => ({ ensureAnonymousSession: vi.fn() }));
vi.mock("@/lib/funnel-next/navigate", () => ({ goTo: vi.fn(), reload: vi.fn() }));
vi.mock("@/lib/analytics/funnel-events", () => ({ track: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signOut: vi.fn() } }) }));

import { Close } from "@/components/marketing/attila/close";
import { __resetHandleField } from "@/components/marketing/attila/handle-field";
import { Hero } from "@/components/marketing/attila/hero";
import styles from "@/components/marketing/attila/landing.module.css";
import { TRIAL } from "@/lib/pricing";

const START = `Try Attila for ${TRIAL.price}`;
// happy-dom keeps a cookie set with `max-age=0`: expire it instead.
const EXPIRED = "expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";

beforeEach(() => {
  localStorage.clear();
  // A signed-out visitor: the state route answers 401 (the network is the faked edge).
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }));
});
afterEach(() => {
  cleanup();
  __resetHandleField();
  vi.restoreAllMocks();
  document.cookie = `funnel_v2=; ${EXPIRED}`;
});

describe("the landing's two starts hold the funnel's field", () => {
  it("funnel off: the hero and the close are today's button, and no field", () => {
    for (const Part of [Hero, Close]) {
      const { container } = render(<Part />);
      expect(container.querySelector("form[data-handle-field]")).toBeNull();
      expect(within(container).getByRole("link", { name: START })).toHaveAttribute("href", "/start");
      cleanup();
    }
  });

  it("funnel previewed: the field takes the button's place in the hero and in the close; the close keeps its box", () => {
    document.cookie = "funnel_v2=1; path=/";
    const hero = render(<Hero />).container;
    expect(hero.querySelector('form[data-handle-field="hero"]')).not.toBeNull();
    expect(within(hero).queryByRole("link", { name: START })).toBeNull();
    cleanup();
    const close = render(<Close />).container;
    const form = close.querySelector('form[data-handle-field="close"]');
    expect(form).not.toBeNull();
    expect(form!.className).toContain(styles.closeGo);
    expect(within(close).queryByRole("link", { name: START })).toBeNull();
  });
});
