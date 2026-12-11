import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { appUrl } from "./layout";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Signed with CRON_SECRET (server-only, already set in production): no new secret to set up. */
function sign(userId: string, secret: string): string {
  return createHmac("sha256", secret).update(`unsubscribe:${userId}`).digest("base64url");
}

/** `<userId>.<hmac>`: the link in a mail names whose mail stops, and only we can make one. */
export function unsubscribeToken(userId: string): string {
  return `${userId}.${sign(userId, process.env.CRON_SECRET ?? "")}`;
}

/** The user a token was made for, or null (forged, altered, malformed, or no secret to check it with). */
export function userIdOfUnsubscribeToken(token: string): string | null {
  const secret = process.env.CRON_SECRET;
  const [userId, mac, extra] = token.split(".");
  if (!secret || !userId || !mac || extra !== undefined || !UUID.test(userId)) return null;
  const want = Buffer.from(sign(userId, secret));
  const got = Buffer.from(mac);
  return want.length === got.length && timingSafeEqual(want, got) ? userId : null;
}

export function unsubscribeHref(userId: string): string {
  return appUrl(`/api/email/unsubscribe?t=${encodeURIComponent(unsubscribeToken(userId))}`);
}
