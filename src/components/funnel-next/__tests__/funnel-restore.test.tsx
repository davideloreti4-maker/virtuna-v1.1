/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";

/**
 * "Already paid? Sign in" (spec §3), the restore page `/audience/new?funnel=restore`: reached only while
 * `PLAN_MOVE_READY`, built and tested while it ships off. Faked at the edges: `fetch` (POST /api/funnel/restore), the
 * browser's navigation (`goTo`, the test DOM cannot navigate) and Supabase's browser client. `restorePlan` runs.
 */
vi.mock("@/lib/funnel-next/navigate", () => ({ goTo: vi.fn() }));
const signOut = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signOut } }) }));

import { goTo } from "@/lib/funnel-next/navigate";
import { RESTORE_SIGN_IN } from "@/lib/funnel-next/restore";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { FunnelRestore } from "../funnel-restore";

const w = FUNNEL_WORDS.account;
let answer: [number, unknown];
let asked: number;

beforeEach(() => {
  asked = 0;
  answer = [200, { outcome: "moved" }];
  signOut.mockResolvedValue({ error: null });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) !== "/api/funnel/restore" || init?.method !== "POST") return new Response("{}", { status: 404 });
    asked += 1;
    return new Response(JSON.stringify(answer[1]), { status: answer[0] });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.mocked(goTo).mockReset();
  signOut.mockReset();
});

describe("FunnelRestore", () => {
  it("the plan moved: the app opens; the move is asked once, StrictMode or not", async () => {
    render(
      <StrictMode>
        <FunnelRestore />
      </StrictMode>,
    );
    expect(screen.getByText(w.restoreLead)).toBeTruthy();
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/home"));
    expect(asked).toBe(1);
  });
  it("the title takes the focus as the card mounts", () => {
    render(<FunnelRestore />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: w.restoreTitle }));
  });
  it.each([
    ["nothing paid with this account's email", [200, { outcome: "none" }], w.restoreNone],
    ["the account already has a plan", [200, { outcome: "target-has-plan" }], w.targetHasPlan],
    ["the move failed", [500, { error: "Could not move the plan." }], w.failed],
  ] as const)("%s: one sentence in the card's live region, and the app's door", async (_case, said, sentence) => {
    answer = said as [number, unknown];
    render(<FunnelRestore />);
    // The same live region says the lead, then what the move found (a change it speaks).
    const region = document.querySelector("[data-funnel-restore]")!;
    expect(region.getAttribute("role")).toBe("status");
    expect(region.textContent).toBe(w.restoreLead);
    await waitFor(() => expect(region.textContent).toBe(sentence));
    expect(screen.getByRole("link", { name: w.open }).getAttribute("href")).toBe("/home");
    expect(goTo).not.toHaveBeenCalled();
  });
  it("a session the route refuses (a password): sign in again with an email code; this session goes first (the sign-in page sends a signed-in visitor to /home)", async () => {
    answer = [403, { error: "verify_email" }];
    render(<FunnelRestore />);
    expect(await screen.findByText(w.verifyEmail)).toBeTruthy();
    expect(screen.queryByRole("link", { name: w.open })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: w.restoreTitle }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(RESTORE_SIGN_IN));
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(RESTORE_SIGN_IN).toBe(`/login?next=${encodeURIComponent("/audience/new?funnel=restore")}`);
  });
});
