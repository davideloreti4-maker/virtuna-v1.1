import { afterEach, describe, expect, it, vi } from "vitest";
import { appUrl, mailLayout } from "../layout";

afterEach(() => vi.unstubAllEnvs());

describe("mailLayout", () => {
  const m = { preheader: "P", title: "Your <audience>", lines: ["Line & one"], button: { label: "Go", href: "https://attilalabs.com/start?step=locked&x=1" }, footer: { unsubscribeHref: "https://u" } };
  it("escapes text and keeps the link", () => {
    const { html } = mailLayout(m);
    expect(html).toContain("Your &lt;audience&gt;");
    expect(html).toContain("Line &amp; one");
    expect(html).toContain('href="https://attilalabs.com/start?step=locked&amp;x=1"');
    expect(html).toContain('href="https://u"');
  });
  it("a text version with the link and the unsubscribe", () => {
    const { text } = mailLayout(m);
    expect(text).toContain("Your <audience>");
    expect(text).toContain("Go: https://attilalabs.com/start?step=locked&x=1");
    expect(text).toContain("Unsubscribe: https://u");
  });
  it("the postal address when set", () => {
    vi.stubEnv("MAIL_POSTAL_ADDRESS", "Attila Labs, 1 Main St, City");
    expect(mailLayout(m).text).toContain("Attila Labs, 1 Main St, City");
  });
  it("no postal address and no unsubscribe: neither line", () => {
    vi.stubEnv("MAIL_POSTAL_ADDRESS", "");
    const { html, text } = mailLayout({ ...m, footer: { unsubscribeHref: null } });
    expect(text.trimEnd().endsWith("Go: https://attilalabs.com/start?step=locked&x=1")).toBe(true);
    expect(html).not.toContain("Unsubscribe");
  });
});

describe("appUrl", () => {
  it("joins the app's origin and the path, a trailing slash or none", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com/");
    expect(appUrl("/start")).toBe("https://attilalabs.com/start");
  });
  it("never localhost when unset: a mail is read outside any request", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect(appUrl("/start")).toBe("https://attilalabs.com/start");
  });
});
