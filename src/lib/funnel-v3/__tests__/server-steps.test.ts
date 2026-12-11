import { describe, expect, it } from "vitest";

import { fakeDb } from "@/test/fake-db";

import { recordStep } from "../server-steps";

describe("recordStep", () => {
  it("records funnel_step from the server with the lead's session id and the step", async () => {
    const db = fakeDb();
    await recordStep(db.client, "u1", "11111111-1111-4111-8111-111111111111", "build_ready", { kind: "account", seconds: 140 });
    expect(db.rows("funnel_events")).toEqual([
      expect.objectContaining({
        event: "funnel_step",
        session_id: "11111111-1111-4111-8111-111111111111",
        user_id: "u1",
        origin: "server",
        payload: { kind: "account", seconds: 140, step: "build_ready", flow: "v3" },
      }),
    ]);
  });

  it("a payload cannot overwrite the step or the flow", async () => {
    const db = fakeDb();
    await recordStep(db.client, "u1", null, "build_failed", { step: "x", flow: "y", reason: "thin" });
    expect(db.rows("funnel_events")[0]!.payload).toEqual({ step: "build_failed", flow: "v3", reason: "thin" });
  });
});
