import { afterEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
// Vitest 4 constructs a `new`-called mock with its implementation: a `function`, not an arrow (arrows are no constructors).
vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(function () {
    return { emails: { send } };
  }),
}));

import { __resetMailClient, sendMail } from "../send";

const MAIL = { to: "a@b.co", subject: "S", html: "<p>h</p>", text: "h", tag: "abandoned" as const };

afterEach(() => {
  vi.unstubAllEnvs();
  __resetMailClient();
  send.mockReset();
});

describe("sendMail", () => {
  it("without RESEND_API_KEY sends nothing and says so", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await sendMail(MAIL)).toEqual({ sent: false, reason: "no_key" });
    expect(send).not.toHaveBeenCalled();
  });
  it("sends from Attila with the tag, the idempotency key and the unsubscribe headers", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    send.mockResolvedValue({ data: { id: "em_1" }, error: null });
    const r = await sendMail({ ...MAIL, key: "abandoned/u1", unsubscribeHref: "https://attilalabs.com/api/email/unsubscribe?t=x" });
    expect(r).toEqual({ sent: true, id: "em_1" });
    expect(send).toHaveBeenCalledWith(
      {
        from: "Attila <hello@attilalabs.com>",
        to: ["a@b.co"],
        subject: "S",
        html: "<p>h</p>",
        text: "h",
        tags: [{ name: "kind", value: "abandoned" }],
        headers: { "List-Unsubscribe": "<https://attilalabs.com/api/email/unsubscribe?t=x>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      },
      { idempotencyKey: "abandoned/u1" },
    );
  });
  it("an API error or a throw is a failed send, never a throw", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockResolvedValueOnce({ data: null, error: { message: "bad" } });
    expect(await sendMail(MAIL)).toEqual({ sent: false, reason: "error" });
    send.mockRejectedValueOnce(new Error("net"));
    expect(await sendMail(MAIL)).toEqual({ sent: false, reason: "error" });
  });
  it("never logs a full address, not even one the provider quotes back", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const to = "ada.lovelace@example.com";
    vi.stubEnv("RESEND_API_KEY", "");
    await sendMail({ ...MAIL, to });
    __resetMailClient();
    vi.stubEnv("RESEND_API_KEY", "re_test");
    send.mockResolvedValueOnce({ data: null, error: { message: `Invalid \`to\` field: ${to}` } });
    await sendMail({ ...MAIL, to });
    send.mockRejectedValueOnce(new Error(`refused <${to}>`));
    await sendMail({ ...MAIL, to });
    const logged = [...warn.mock.calls, ...error.mock.calls].flat().map(String).join("\n");
    expect(logged).toContain("a…@example.com");
    expect(logged).not.toContain(to);
    expect(logged).not.toContain("lovelace");
  });
});
