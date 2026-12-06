/**
 * outbound-url.ts — an address from a stored block that a link may point at. The addresses in a
 * block's proof and in an account read's videos come from scrapes and stored snapshots: only a plain
 * web address (http or https) or a path on this site is made a link, anything else (empty, "javascript:", a bare word) is
 * not, and the row stays a row. The returned string is the trimmed address as stored.
 *
 * Pure: no React.
 */
export function outboundUrl(value: string | null | undefined): string | null {
  const url = value?.trim();
  if (!url) return null;
  // A path on this site ("/clips/a") is as safe as a web address; "//host" is another site's, so it must be absolute.
  if (url.startsWith("/")) return url.startsWith("//") ? null : url;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}
