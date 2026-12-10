/**
 * The ready mail (spec part 2, "The ready mail"): its two link kinds, its words, and the 2-minute rule as the SQL
 * function is asked. Real: the content, the link choice, the sender loop, part 1's layout. Stood in for: Resend
 * (`sendMail`), the database and Supabase's auth admin (fakeDb).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

const mail = vi.hoisted(() => ({ configured: true, sent: [] as Array<Record<string, unknown>>, result: { sent: true, id: "m1" } as Record<string, unknown> }));
vi.mock("@/lib/email/send", () => ({
  mailConfigured: () => mail.configured,
  sendMail: async (m: Record<string, unknown>) => {
    mail.sent.push(m);
    return mail.result;
  },
}));

import { FIRST_RUN_WORDS as W } from "../first-run-words";
import { READY_MAIL_BATCH, readyLinkOf, readyMailContent, readyMailJob, sendReadyMails } from "../ready-mail";

const NOW = new Date("2026-12-10T12:00:00Z");
const U = "00000000-0000-4000-8000-0000000000b1";
const LEAD: Row = { user_id: U, email: "buyer@example.com", handle: "sierra", no_account: false, funnel_session_id: "11111111-1111-4111-8111-111111111111", build_id: "b1" };

function admin(user: Record<string, unknown> | null, hashed: string | null = "HASH123") {
  const generateLink = vi.fn(async () => (hashed ? { data: { properties: { hashed_token: hashed } }, error: null } : { data: null, error: { message: "nope" } }));
  return { generateLink, auth: { admin: { getUserById: async () => ({ data: { user }, error: user ? null : { message: "not found" } }), generateLink } } };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
  vi.stubEnv("CRON_SECRET", "s3cret");
  mail.configured = true;
  mail.sent = [];
  mail.result = { sent: true, id: "m1" };
});
afterEach(() => vi.unstubAllEnvs());

describe("readyMailContent", () => {
  it("own account, signed-in link: the handle's line, the latest-post line, the button; no other-device line", () => {
    const m = readyMailContent({ handle: "sierra", no_account: false }, { href: "https://attilalabs.com/auth/confirm?x", signsIn: true }, "https://u");
    expect(m.subject).toBe("Your audience is ready");
    expect(m.text).toContain(W.mail.built("sierra"));
    expect(m.text).toContain(W.mail.latest);
    expect(m.text).toContain("https://attilalabs.com/auth/confirm?x");
    expect(m.text).not.toContain(W.mail.otherDevice);
  });

  it("not confirmed: /home and the line pointing to the confirm mail", () => {
    const m = readyMailContent({ handle: "sierra", no_account: false }, { href: "https://attilalabs.com/home", signsIn: false }, null);
    expect(m.text).toContain(W.mail.otherDevice);
    expect(m.text).toContain("https://attilalabs.com/home");
  });

  it("from a niche: the niche line, no latest-post line", () => {
    const m = readyMailContent({ handle: null, no_account: true }, { href: "https://attilalabs.com/home", signsIn: false }, null);
    expect(m.text).toContain("1,000 simulated viewers, built from your niche.");
    expect(m.text).not.toContain(W.mail.latest);
  });
});

describe("readyLinkOf", () => {
  const LEAD_EMAIL = "buyer@example.com";
  const confirmed = (email: string) => ({ id: U, is_anonymous: false, email, email_confirmed_at: "2026-12-10T11:00:00Z" });

  it("a confirmed email that is the lead's: a magic link through /auth/confirm, signed in anywhere", async () => {
    const a = admin(confirmed("buyer@example.com"));
    const db = fakeDb({}, { auth: a.auth });
    expect(await readyLinkOf(db.client, U, LEAD_EMAIL)).toEqual({
      href: "https://attilalabs.com/auth/confirm?token_hash=HASH123&type=magiclink&next=%2Fhome",
      signsIn: true,
    });
    expect(a.generateLink).toHaveBeenCalledWith({ type: "magiclink", email: "buyer@example.com" });
  });

  it("the same address in another case or with spaces is the lead's: the link is minted", async () => {
    const a = admin(confirmed("Buyer@Example.COM"));
    expect((await readyLinkOf(fakeDb({}, { auth: a.auth }).client, U, "  buyer@example.com ")).signsIn).toBe(true);
    expect(a.generateLink).toHaveBeenCalledTimes(1);
  });

  it("a confirmed email that is NOT the lead's (the mail goes to the lead's): /home, no link minted", async () => {
    const a = admin(confirmed("someone.else@example.com"));
    expect(await readyLinkOf(fakeDb({}, { auth: a.auth }).client, U, LEAD_EMAIL)).toEqual({ href: "https://attilalabs.com/home", signsIn: false });
    expect(a.generateLink).not.toHaveBeenCalled();
  });

  it("an anonymous or unconfirmed user: /home, and no link is generated (a magic link would make a NEW user)", async () => {
    for (const user of [{ id: U, is_anonymous: true, email: null }, { id: U, is_anonymous: false, email: "buyer@example.com", email_confirmed_at: null }]) {
      const a = admin(user);
      expect(await readyLinkOf(fakeDb({}, { auth: a.auth }).client, U, LEAD_EMAIL)).toEqual({ href: "https://attilalabs.com/home", signsIn: false });
      expect(a.generateLink).not.toHaveBeenCalled();
    }
  });

  it("a link Supabase refuses: /home, and the refusal is logged without a token", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const a = admin(confirmed("buyer@example.com"), null);
      expect(await readyLinkOf(fakeDb({}, { auth: a.auth }).client, U, LEAD_EMAIL)).toEqual({ href: "https://attilalabs.com/home", signsIn: false });
      expect(warn).toHaveBeenCalledTimes(1);
      const line = String(warn.mock.calls[0]![0]);
      expect(line).toContain(U);
      expect(line).toContain("nope");
      expect(line).not.toMatch(/token_hash|HASH/);
    } finally {
      warn.mockRestore();
    }
  });

  it("an account read that fails: /home, logged", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const a = admin(null);
      expect(await readyLinkOf(fakeDb({}, { auth: a.auth }).client, U, LEAD_EMAIL)).toEqual({ href: "https://attilalabs.com/home", signsIn: false });
      expect(a.generateLink).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toContain("not found");
    } finally {
      warn.mockRestore();
    }
  });
});

describe("sendReadyMails", () => {
  it("asks for leads not seen for 2 minutes, sends one mail each, records ready_mail_sent", async () => {
    const asked: Row[] = [];
    const a = admin({ id: U, is_anonymous: true, email: null });
    const db = fakeDb({ funnel_leads: [{ ...LEAD, ready_mail_at: NOW.toISOString() }] }, { auth: a.auth, rpc: { pick_ready_mails: (args) => (asked.push(args), [LEAD]) } });
    expect(await sendReadyMails(db.client, NOW, U)).toBe(1);
    expect(asked).toEqual([{ p_seen_before: "2026-12-10T11:58:00.000Z", p_user: U, p_limit: 10 }]);
    // Resend's idempotency key: one ready mail per build, whatever the retries.
    expect(mail.sent[0]).toMatchObject({ to: "buyer@example.com", tag: "ready", key: `ready/${U}/b1`, subject: "Your audience is ready" });
    expect(db.rows("funnel_events")[0]).toMatchObject({ event: "funnel_step", payload: { step: "ready_mail_sent", flow: "v3", signsIn: false } });
  });

  it("an account confirmed on another address than the lead's: the mail to the lead's has /home and the other-device line", async () => {
    const a = admin({ id: U, is_anonymous: false, email: "someone.else@example.com", email_confirmed_at: "2026-12-10T11:00:00Z" });
    const db = fakeDb({ funnel_leads: [{ ...LEAD, ready_mail_at: NOW.toISOString() }] }, { auth: a.auth, rpc: { pick_ready_mails: () => [LEAD] } });
    expect(await sendReadyMails(db.client, NOW, U)).toBe(1);
    expect(a.generateLink).not.toHaveBeenCalled();
    expect(mail.sent[0]).toMatchObject({ to: "buyer@example.com" });
    expect(String(mail.sent[0]!.text)).toContain("https://attilalabs.com/home");
    expect(String(mail.sent[0]!.text)).toContain(W.mail.otherDevice);
  });

  it("a failed send un-stamps the lead for the cron's next run", async () => {
    mail.result = { sent: false, reason: "error" };
    const db = fakeDb({ funnel_leads: [{ ...LEAD, ready_mail_at: NOW.toISOString() }] }, { auth: admin(null).auth, rpc: { pick_ready_mails: () => [LEAD] } });
    expect(await sendReadyMails(db.client, NOW)).toBe(0);
    expect(db.rows("funnel_leads")[0]!.ready_mail_at).toBeNull();
  });

  it("the cron's job asks for every user's due leads, one bounded batch (a run cut off strands no more)", async () => {
    const asked: Row[] = [];
    const db = fakeDb({}, { rpc: { pick_ready_mails: (args) => (asked.push(args), []) } });
    expect(READY_MAIL_BATCH).toBe(10);
    expect(await readyMailJob.run(db.client, NOW)).toBe(0);
    expect(asked).toEqual([{ p_seen_before: "2026-12-10T11:58:00.000Z", p_user: null, p_limit: 10 }]);
  });

  it("without the mail key nothing is picked (so nothing is stamped)", async () => {
    mail.configured = false;
    const pick = vi.fn(() => [LEAD]);
    const db = fakeDb({}, { rpc: { pick_ready_mails: pick } });
    expect(await sendReadyMails(db.client, NOW)).toBe(0);
    expect(pick).not.toHaveBeenCalled();
  });
});
