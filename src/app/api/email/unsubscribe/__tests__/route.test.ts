/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updates: Array<{ values: unknown; user: unknown }> = [];
let writeError: { message: string } | null = null;
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: () => ({
      update: (values: unknown) => ({ eq: (_c: string, user: unknown) => ({ is: async () => (updates.push({ values, user }), { error: writeError }) }) }),
    }),
  }),
}));

import { unsubscribeToken } from "@/lib/email/unsubscribe";
import { GET, POST } from "../route";

const U = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  updates.length = 0;
  writeError = null;
});
afterEach(() => vi.unstubAllEnvs());

const at = (t: string) => `https://x/api/email/unsubscribe?t=${encodeURIComponent(t)}`;
/** A browser's form post (the confirm page's button): it asks for a page back. */
const formPost = (url: string) =>
  new Request(url, { method: "POST", headers: { accept: "text/html,application/xhtml+xml,*/*;q=0.8", "content-type": "application/x-www-form-urlencoded" }, body: "" });
/** RFC 8058 one-click: a mail client's post, no page wanted. */
const oneClick = (url: string) =>
  new Request(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });

describe("unsubscribe route", () => {
  // Final review (Task 9 note): mail link scanners open every link in a mail, so GET must not write. It shows a page
  // whose one button posts the same token to the same address; the POST writes.
  it("GET with a valid token writes nothing: a page whose Unsubscribe button posts the same link", async () => {
    const t = unsubscribeToken(U);
    const res = await GET(new Request(at(t)));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    const html = await res.text();
    expect(html).not.toContain("You're unsubscribed");
    const form = /<form method="post" action="([^"]+)">[\s\S]*<button type="submit"[^>]*>Unsubscribe<\/button>[\s\S]*<\/form>/.exec(html);
    expect(form).not.toBeNull();
    expect(new URL(form![1]!.replaceAll("&amp;", "&"), "https://x").searchParams.get("t")).toBe(t);
    expect(new URL(form![1]!, "https://x").pathname).toBe("/api/email/unsubscribe");
    expect(updates).toEqual([]);
  });
  it("the page's button (a browser's form post) unsubscribes and says so", async () => {
    const res = await POST(formPost(at(unsubscribeToken(U))));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(await res.text()).toContain("You're unsubscribed.");
    expect(updates).toEqual([{ values: { unsubscribed_at: expect.any(String) }, user: U }]);
  });
  it("one-click POST (RFC 8058): unsubscribes, 200 with no body", async () => {
    const res = await POST(oneClick(at(unsubscribeToken(U))));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
    expect(updates).toEqual([{ values: { unsubscribed_at: expect.any(String) }, user: U }]);
  });
  it("a bad token: 400 every way, nothing written, no button", async () => {
    const get = await GET(new Request("https://x/api/email/unsubscribe?t=junk"));
    expect(get.status).toBe(400);
    const page = await get.text();
    expect(page).toContain("This link doesn't work.");
    expect(page).not.toContain("<form");
    expect((await GET(new Request("https://x/api/email/unsubscribe"))).status).toBe(400);
    const browser = await POST(formPost("https://x/api/email/unsubscribe?t=junk"));
    expect(browser.status).toBe(400);
    expect(await browser.text()).toContain("This link doesn't work.");
    const click = await POST(oneClick("https://x/api/email/unsubscribe?t=junk"));
    expect(click.status).toBe(400);
    expect(await click.text()).toBe("");
    expect(updates).toEqual([]);
  });
  it("a failed write is never reported as done", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    writeError = { message: "db down" };
    const url = at(unsubscribeToken(U));
    const browser = await POST(formPost(url));
    expect(browser.status).toBe(500);
    const page = await browser.text();
    expect(page).toContain("That didn't go through.");
    expect(page).not.toContain("You're unsubscribed");
    expect((await POST(oneClick(url))).status).toBe(500);
  });
});
