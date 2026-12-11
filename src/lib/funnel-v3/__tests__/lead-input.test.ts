import { describe, expect, it } from "vitest";
import { parseLeadPatch } from "../lead-input";

const SESSION = "5e551011-0000-4000-8000-000000000001";

describe("parseLeadPatch", () => {
  it("reads the answers", () => {
    expect(parseLeadPatch({ goal: "grow", platform: "tiktok", handle: "@Sierra" })).toEqual({ ok: true, patch: { goal: "grow", platform: "tiktok", handle: "sierra", no_account: false } });
  });
  it("a pasted profile link names its platform", () => {
    expect(parseLeadPatch({ handle: "https://www.instagram.com/bo.cooks/" })).toEqual({ ok: true, patch: { platform: "instagram", handle: "bo.cooks", no_account: false } });
  });
  it("a bare handle with no platform keeps none", () => {
    expect(parseLeadPatch({ handle: "bo" })).toEqual({ ok: true, patch: { handle: "bo", no_account: false } });
  });
  it("no account clears the handle", () => {
    expect(parseLeadPatch({ noAccount: true })).toEqual({ ok: true, patch: { no_account: true, handle: null } });
  });
  it("no account wins over a handle in the same body", () => {
    expect(parseLeadPatch({ noAccount: true, handle: "bo" })).toEqual({ ok: true, patch: { no_account: true, handle: null } });
  });
  it("the email, trimmed and lower-cased", () => {
    expect(parseLeadPatch({ email: " A@B.co " })).toEqual({ ok: true, patch: { email: "a@b.co" } });
  });
  it("the browser's funnel session id", () => {
    expect(parseLeadPatch({ funnelSessionId: SESSION })).toEqual({ ok: true, patch: { funnel_session_id: SESSION } });
  });
  it("refuses what is not an answer", () => {
    expect(parseLeadPatch({ goal: "followers" }).ok).toBe(false);
    expect(parseLeadPatch({ handle: "not a handle!" }).ok).toBe(false);
    expect(parseLeadPatch({ email: "nope" }).ok).toBe(false);
    expect(parseLeadPatch({ funnelSessionId: "x" }).ok).toBe(false);
    expect(parseLeadPatch(null).ok).toBe(false);
    expect(parseLeadPatch({}).ok).toBe(false);
  });
  it("one bad key refuses the whole body", () => {
    expect(parseLeadPatch({ goal: "grow", platform: "youtube" })).toEqual({ ok: false, error: "platform" });
    expect(parseLeadPatch({ goal: "grow", handle: null })).toEqual({ ok: false, error: "handle" });
    expect(parseLeadPatch({ goal: "grow", email: " " })).toEqual({ ok: false, error: "email" });
  });
});
