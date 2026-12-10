/**
 * CR-01 — Open-redirect guard for the client-supplied `next` param (the OAuth callback, and sign in's
 * password action and emailed code).
 *
 * `new URL(next, origin)` does NOT pin the host: a protocol-relative
 * (`//evil.com`), backslash (`/\evil.com`), or absolute (`https://evil.com`)
 * value overrides the origin entirely, so the post-login redirect would
 * escape to an arbitrary host. We only accept a root-relative same-origin
 * path: exactly one leading `/`, no `//`, no backslashes, and (defense in
 * depth) a resolved URL whose origin still matches. Anything else falls
 * back to /home.
 *
 * Only the path is returned, so a caller without the request's origin (a server action, the browser)
 * may leave `origin` out: any fixed origin makes the same-origin check work the same way.
 */
export function safeNext(raw: string | null | undefined, origin = "https://same-site.invalid"): string {
  if (!raw) return "/home";
  // Must be root-relative: single leading slash, no protocol-relative "//",
  // no backslash (browsers treat "\" as "/" in URLs, so "/\evil.com" escapes).
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/home";
  }
  // Defense-in-depth: confirm the resolved URL stays on origin.
  try {
    const resolved = new URL(raw, origin);
    if (resolved.origin !== origin) return "/home";
    // The checks above ran on the raw string; dot segments ("/./", "/%2e%2e/") can resolve to a pathname that
    // itself starts with "//", which the caller's `new URL(path, origin)` reads as another host. Check the output too.
    const path = resolved.pathname + resolved.search + resolved.hash;
    if (path.startsWith("//") || path.startsWith("/\\")) return "/home";
    return path;
  } catch {
    return "/home";
  }
}
