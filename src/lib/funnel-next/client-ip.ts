/**
 * The visitor's public IP as Vercel gives it (vercel.com/docs/headers/request-headers).
 *
 * `x-forwarded-for` is read first: Vercel documents that it OVERWRITES that header and does not forward external
 * IPs (its spoofing guard), so a client cannot set it. Vercel does not document stripping a client-sent
 * `x-vercel-forwarded-for`, so that one (the same value on Vercel, kept for a proxy in front) only comes second,
 * then `x-real-ip`. The first header present decides.
 *
 * Null without the headers, and for a loopback address: `next dev` sets `x-forwarded-for` to the socket address when
 * it is absent (`::1`, `127.0.0.1`, `::ffff:127.0.0.1`), which is no visitor's IP. The bucket then fails open.
 */
const HEADERS = ["x-forwarded-for", "x-vercel-forwarded-for", "x-real-ip"] as const;

/** `::1`, `127.0.0.0/8`, and `127.0.0.0/8` mapped into IPv6 (`::ffff:127.x.x.x`). */
const LOOPBACK = /^(?:::1|(?:::ffff:)?127\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i;

export function clientIpOf(headers: Pick<Headers, "get">): string | null {
  for (const name of HEADERS) {
    const first = headers.get(name)?.split(",")[0]?.trim();
    if (first) return LOOPBACK.test(first) ? null : first;
  }
  return null;
}
