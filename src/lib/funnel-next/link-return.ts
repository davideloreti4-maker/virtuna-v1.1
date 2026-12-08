/**
 * Card 7's Google link, failed or cancelled at Google: the OAuth callback sends the visitor back to the funnel's own
 * page with `link=failed`, never to `/login` (the middleware sends any signed-in visitor there, the paid anonymous
 * buyer included, on to `/home`, unsaved and with no word). The save card reads the mark once and says so.
 */
export const LINK_MARK = "link";
export const LINK_FAILED = "failed";

/** An audience page's id or `new` (the build page): one path segment, nothing that could leave the folder. */
const FUNNEL_PAGE = /^\/audience\/([A-Za-z0-9-]+)$/;

/**
 * Where a failed link from the funnel goes: `next` (already `safeNext`'d) when it is one of the funnel's own pages,
 * a same-origin `/audience/<id>` carrying `funnel`, rebuilt from the page alone (none of the request's other query
 * passes through: a `funnel=paid&status=…` would read as Whop's return). Null for anything else, which keeps the
 * callback's `/login?error=`.
 */
export function funnelLinkFailedPath(next: string, origin: string): string | null {
  let url: URL;
  try {
    url = new URL(next, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin || !FUNNEL_PAGE.test(url.pathname) || !url.searchParams.has("funnel")) return null;
  return `${url.pathname}?${new URLSearchParams([["funnel", "1"], [LINK_MARK, LINK_FAILED]]).toString()}`;
}

/** Whether this page's address carries the mark (a read only: StrictMode may call it twice). */
export function linkFailedHere(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get(LINK_MARK) === LINK_FAILED;
}

/** The mark leaves the address once read, so a reload does not say it again. */
export function clearLinkMark(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(LINK_MARK)) return;
  url.searchParams.delete(LINK_MARK);
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
}
