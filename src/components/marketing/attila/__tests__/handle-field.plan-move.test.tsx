/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

/**
 * The plan move on (`PLAN_MOVE_READY`, false until the buyer email lands; Task 16): the field still draws no sign-in of
 * its own (owner 2026-12-08: no "Sign in" under the hero's button). The restore page's way in is the funnel's own
 * ("Already paid? Sign in", funnel-restore.tsx). Only the release switch is turned on here; the faked edges are the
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
  it("draws no sign-in under the field, the plan move on or not", () => {
    document.cookie = "funnel_v2=1; path=/";
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.getByRole("textbox", { name: FUNNEL_WORDS.field.label })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
