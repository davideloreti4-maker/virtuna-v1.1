/**
 * web-sources.ts — the links a web answer came from (spec 2026-12-07-chat-step-progress §4.4): how two
 * addresses are compared, the site name a link shows, and one list from several lookups.
 *
 * Pure: loaded by the server (web-tool.ts, blocks.ts) and the client (answer-parts.ts, chat-steps.ts).
 *
 * Owner ruling 2026-12-07: an address keeps its query when compared, so `watch?v=AAA` and `watch?v=BBB` are two
 * pages; only a cited link with no query may fall back to its site and path (`webPathKey`).
 */

/** At most this many links in a row: more stops being a citation. */
export const MAX_WEB_SOURCES = 5;

/**
 * The longest address a source may have, in characters: the `web-sources` block refuses a longer one, and a
 * block the registry refuses fails the turn's save. `sourcesOf` never keeps a longer one.
 */
export const MAX_WEB_SOURCE_URL = 2048;

export interface WebSource {
  url: string;
  /** The words the answer put before the link on its Sources line, when there were any. */
  title?: string;
}

/** An http(s) address's site: its host, lowercase, without "www."; null for anything else. */
export function hostOf(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

/**
 * Two addresses name the same page when their site (`hostOf`), path (no trailing slash) and query match. The
 * fragment is ignored. The query is kept: on many sites it names the page (`watch?v=AAA` vs `watch?v=BBB`).
 */
export function webSourceKey(url: string): string | null {
  const path = webPathKey(url);
  return path === null ? null : `${path}${new URL(url.trim()).search}`;
}

/**
 * An address's site and path (no trailing slash), without its query or fragment: the fallback match for a cited
 * link with no query, since search results carry tracking parameters the answer's citation drops.
 */
export function webPathKey(url: string): string | null {
  const host = hostOf(url);
  if (!host) return null;
  return `${host}${new URL(url.trim()).pathname.replace(/\/+$/, "")}`;
}

/** Several lookups' sources as one list: in order, each page once, at most MAX_WEB_SOURCES. */
export function mergeWebSources(lists: readonly (readonly WebSource[])[]): WebSource[] {
  const seen = new Set<string>();
  const out: WebSource[] = [];
  for (const list of lists) {
    for (const source of list) {
      const key = webSourceKey(source.url);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(source);
      if (out.length === MAX_WEB_SOURCES) return out;
    }
  }
  return out;
}
