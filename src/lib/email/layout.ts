const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function mailPostalAddress(): string | null {
  return process.env.MAIL_POSTAL_ADDRESS?.trim() || null;
}

/** An absolute link into the app for a mail (never localhost: a mail is read outside any request). */
export function appUrl(path: string): string {
  return `${(process.env.NEXT_PUBLIC_APP_URL || "https://attilalabs.com").replace(/\/+$/, "")}${path}`;
}

/** Dark ink on white, one button, the app's words. Plain HTML tables (mail clients), and a text version. */
export function mailLayout(m: {
  preheader: string;
  title: string;
  lines: string[];
  button: { label: string; href: string };
  footer: { unsubscribeHref: string | null };
}): { html: string; text: string } {
  const address = mailPostalAddress();
  const p = (s: string) => `<p style="margin:0 0 14px;font:16px/24px -apple-system,Segoe UI,Inter,Arial,sans-serif;color:#191918">${esc(s)}</p>`;
  const small = (s: string) => `<p style="margin:0 0 6px;font:12px/18px -apple-system,Segoe UI,Inter,Arial,sans-serif;color:rgba(25,25,24,.64)">${s}</p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#ffffff">
<span style="display:none;max-height:0;overflow:hidden">${esc(m.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 20px">
<table role="presentation" width="100%" style="max-width:480px" cellpadding="0" cellspacing="0"><tr><td>
<p style="margin:0 0 24px;font:600 15px/20px -apple-system,Segoe UI,Inter,Arial,sans-serif;color:#191918">Attila</p>
<h1 style="margin:0 0 16px;font:700 24px/30px -apple-system,Segoe UI,Inter,Arial,sans-serif;color:#191918">${esc(m.title)}</h1>
${m.lines.map(p).join("\n")}
<p style="margin:24px 0 32px"><a href="${esc(m.button.href)}" style="display:inline-block;background:#191918;color:#ffffff;text-decoration:none;font:600 16px/20px -apple-system,Segoe UI,Inter,Arial,sans-serif;padding:16px 24px;border-radius:14px">${esc(m.button.label)}</a></p>
${address ? small(esc(address)) : ""}
${m.footer.unsubscribeHref ? small(`<a href="${esc(m.footer.unsubscribeHref)}" style="color:rgba(25,25,24,.64)">Unsubscribe</a>`) : ""}
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    m.title,
    "",
    ...m.lines,
    "",
    `${m.button.label}: ${m.button.href}`,
    "",
    ...(address ? [address] : []),
    ...(m.footer.unsubscribeHref ? [`Unsubscribe: ${m.footer.unsubscribeHref}`] : []),
  ].join("\n");
  return { html, text };
}
