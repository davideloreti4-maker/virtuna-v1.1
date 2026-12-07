/**
 * The visitor's public IP as Vercel gives it. Vercel overwrites `x-forwarded-for` and does not forward external
 * IPs (its spoofing guard); `x-vercel-forwarded-for` is the same value and survives a proxy in front
 * (vercel.com/docs/headers/request-headers). Null off Vercel without the headers: the bucket then fails open.
 */
const HEADERS = ["x-vercel-forwarded-for", "x-forwarded-for", "x-real-ip"] as const;

export function clientIpOf(headers: Pick<Headers, "get">): string | null {
  for (const name of HEADERS) {
    const first = headers.get(name)?.split(",")[0]?.trim();
    if (first) return first;
  }
  return null;
}
