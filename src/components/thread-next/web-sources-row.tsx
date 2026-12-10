"use client";

import { outboundUrl } from "@/lib/thread-next/outbound-url";
import { hostOf, type WebSource } from "@/lib/tools/web-sources";

/**
 * The Sources row (spec 2026-12-07-chat-step-progress §4.4, owner 2026-12-07: only web sources stay once the
 * answer lands). Under a web answer's words, above its chips: "Sources" in the muted ink, then each source's
 * site as a link to its page (new tab), 12 apart, wrapping. No " · " between them (design pass 2026-12-10): on a
 * phone the dot wrapped to the start of the second line, and a site name is already its own word. Monochrome: no
 * accent. A source whose address is not a plain web address is not drawn; a row with none is not drawn.
 */
export function WebSourcesRow({ sources }: { sources: readonly WebSource[] }) {
  const links = sources.flatMap((s) => {
    const href = outboundUrl(s.url);
    const host = href ? hostOf(href) : null;
    return href && host ? [{ href, host, title: s.title }] : [];
  });
  if (links.length === 0) return null;
  return (
    <div data-part="web-sources" className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-meta leading-[18px]">
      <span className="text-foreground-muted">Sources</span>
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${link.title ? `${link.title}, ` : ""}${link.host}. Opens in a new tab`}
          className="text-foreground-secondary underline-offset-2 transition-colors duration-150 hover:text-foreground hover:underline"
        >
          {link.host}
        </a>
      ))}
    </div>
  );
}
