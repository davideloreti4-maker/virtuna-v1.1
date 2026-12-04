/**
 * The landing at / with the visitor's query kept: the old cold-traffic doors (/go, /trial) lead here under the new
 * look, and a link that carried `?ref=` or `?src=` must still carry it on the landing.
 */
export function homeWithQuery(searchParams: Record<string, string | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams)) {
    if (Array.isArray(v)) v.forEach((x) => q.append(k, x));
    else if (v !== undefined) q.append(k, v);
  }
  const s = q.toString();
  return s ? `/?${s}` : "/";
}
