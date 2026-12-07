import type { ReactNode } from "react";

/**
 * /dev/* — developer-only tooling: the galleries (/dev/cards for the old look, /dev/gallery for the new) and
 * each screen's states. Signed-in only, through the (app) layout.
 *
 * OPEN in production since 2026-12-07 (owner: "no users are in prod"), so /dev/gallery can be looked at on
 * attilalabs.com; its frames and "Open alone" links open the other /dev pages, so the whole tree is open, not
 * the gallery alone. From P3 (ambient-room-v2) until then, this layout 404'd the tree in real production,
 * because auth is not dev-only: any signed-in user could open it. Before real users, close it again with
 * `if (process.env.VERCEL_ENV === "production") notFound();` here (and flip its test in routing-cut.test.ts).
 */
export default function DevLayout({ children }: { children: ReactNode }) {
  return children;
}
