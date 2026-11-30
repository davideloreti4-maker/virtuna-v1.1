/** @vitest-environment happy-dom */
/**
 * CalibrationFlow and the free audience build (funnel spec 3.3), and an expired session.
 *
 * The calibrate route answers a creator with no trial or plan who already owns an audience with the credit
 * wall's 402. That is not a failed read of the account: the wall is raised and the flow goes back to its
 * form, with no "Calibration failed" text. Any other refused answer still fails as before. The one stand-in
 * is `fetch`, the I/O boundary; the wall is observed as the app hears it, the window event.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

import { SESSION_EXPIRED_EVENT } from "@/lib/auth/session-expired";
import { CREDIT_WALL_EVENT } from "@/lib/billing/credit-wall";
import type { Audience } from "@/lib/audience/audience-types";

import { CalibrationFlow } from "../calibration-flow";

const DRAFT = {
  id: "aud-1",
  name: "@zachking",
  type: "personal",
  platform: "tiktok",
  goal_intent: "grow",
} as unknown as Audience;

const WALL_BODY = {
  error: "credit_quota_exceeded",
  message: "$1 unlocks the whole platform",
  tier: "free",
  used: 0,
  limit: 0,
  inTrial: false,
  reason: "trial_required",
  cost: 0,
};

let walls: unknown[];
let sessions: number;
const hear = (e: Event) => walls.push((e as CustomEvent).detail);
const hearSession = () => {
  sessions += 1;
};

beforeEach(() => {
  walls = [];
  sessions = 0;
  window.addEventListener(CREDIT_WALL_EVENT, hear);
  window.addEventListener(SESSION_EXPIRED_EVENT, hearSession);
});

afterEach(() => {
  window.removeEventListener(CREDIT_WALL_EVENT, hear);
  window.removeEventListener(SESSION_EXPIRED_EVENT, hearSession);
  cleanup();
  vi.unstubAllGlobals();
});

function renderFlow() {
  return render(<CalibrationFlow audience={DRAFT} autoStart prefillHandle="zachking" onDone={() => {}} onSkip={() => {}} />);
}

describe("CalibrationFlow — the free build is spent (402)", () => {
  it("raises the credit wall and goes back to the form: no 'Calibration failed'", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(WALL_BODY), { status: 402 })));
    renderFlow();
    await waitFor(() => expect(walls).toHaveLength(1));
    expect(walls[0]).toMatchObject({ reason: "trial_required" });
    await waitFor(() => expect(screen.getByLabelText("Your @handle")).toHaveValue("zachking"));
    expect(screen.queryByText(/Calibration failed/)).toBeNull();
  });

  it("a 401: the session dialog is raised and the flow goes back to the form: no 'Calibration failed'", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 })));
    renderFlow();
    await waitFor(() => expect(sessions).toBe(1));
    await waitFor(() => expect(screen.getByLabelText("Your @handle")).toHaveValue("zachking"));
    expect(screen.queryByText(/Calibration failed/)).toBeNull();
    expect(walls).toHaveLength(0);
  });

  it("any other refused answer still fails as before, with no wall", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "boom" }), { status: 500 })));
    renderFlow();
    await waitFor(() => expect(screen.getByText("Calibration failed")).toBeTruthy());
    expect(screen.getByText("Calibration failed. Check the handle and try again.")).toBeTruthy();
    expect(walls).toHaveLength(0);
    expect(sessions).toBe(0);
  });
});
