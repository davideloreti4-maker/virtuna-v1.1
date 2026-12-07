/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

/**
 * "Already paid? Sign in" once the plan move is on (`PLAN_MOVE_READY`, false until the buyer email lands; Task 16):
 * the sign-in comes back to the restore page. Only the release switch is turned on here; the faked edges are the
 * handle-field suite's own (the anonymous sign-in, the browser's navigation, analytics, Supabase's client).
 */
vi.mock("@/lib/funnel-next/restore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/funnel-next/restore")>()),
  PLAN_MOVE_READY: true,
}));
vi.mock("@/lib/auth/anonymous", () => ({ ensureAnonymousSession: vi.fn() }));
vi.mock("@/lib/funnel-next/navigate", () => ({ goTo: vi.fn() }));
vi.mock("@/lib/analytics/funnel-events", () => ({ track: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signOut: vi.fn() } }) }));

import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { __resetHandleField, HandleField } from "../handle-field";

afterEach(() => {
  cleanup();
  __resetHandleField();
});

describe("HandleField with the plan move on", () => {
  it("'Already paid? Sign in' signs in back to the restore page", () => {
    document.cookie = "funnel_v2=1; path=/";
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.getByRole("link", { name: FUNNEL_WORDS.field.alreadyPaid }).getAttribute("href")).toBe(
      `/login?next=${encodeURIComponent("/audience/new?funnel=restore")}`,
    );
  });
});
