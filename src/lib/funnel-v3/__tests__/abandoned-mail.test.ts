import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const sendMail = vi.fn();
vi.mock("@/lib/email/send", () => ({ sendMail: (m: unknown) => sendMail(m), mailConfigured: () => process.env.RESEND_API_KEY === "re_test" }));

import { abandonedMailJob } from "../abandoned-mail";

const NOW = new Date("2026-12-10T12:00:00Z");
function db(rows: Array<Record<string, unknown>>) {
  const rpc = vi.fn(async () => ({ data: rows, error: null }));
  const unstamps: unknown[] = [];
  const client = {
    rpc,
    from: () => {
      const q = { update: (v: unknown) => (unstamps.push(v), q), eq: () => q, then: (ok: (v: { error: null }) => unknown) => ok({ error: null }) };
      return q;
    },
  } as unknown as SupabaseClient;
  return { client, rpc, unstamps };
}

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("MAIL_POSTAL_ADDRESS", "Attila Labs, 1 Main St");
  vi.stubEnv("CRON_SECRET", "s");
  sendMail.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("abandonedMailJob", () => {
  it("claims leads older than an hour and sends one mail each", async () => {
    const { client, rpc } = db([{ user_id: "00000000-0000-4000-8000-000000000001", email: "a@b.co", no_account: false }]);
    sendMail.mockResolvedValue({ sent: true, id: "1" });
    expect(await abandonedMailJob.run(client, NOW)).toBe(1);
    expect(rpc).toHaveBeenCalledWith("claim_abandoned_mails", { p_before: "2026-12-10T11:00:00.000Z", p_limit: 50 });
    expect(sendMail.mock.calls[0]![0]).toMatchObject({ to: "a@b.co", tag: "abandoned", subject: "Your audience is still ready to build", key: "abandoned/00000000-0000-4000-8000-000000000001" });
    expect(sendMail.mock.calls[0]![0].html).toContain("/start?step=locked");
  });
  it("a failed send un-stamps the row for the next run", async () => {
    const { client, unstamps } = db([{ user_id: "00000000-0000-4000-8000-000000000001", email: "a@b.co", no_account: false }]);
    sendMail.mockResolvedValue({ sent: false, reason: "error" });
    expect(await abandonedMailJob.run(client, NOW)).toBe(0);
    expect(unstamps).toEqual([{ abandoned_mail_at: null }]);
  });
  it("claims nothing without the mail key or the postal address (D2)", async () => {
    vi.stubEnv("MAIL_POSTAL_ADDRESS", "");
    const { client, rpc } = db([]);
    expect(await abandonedMailJob.run(client, NOW)).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });
});
