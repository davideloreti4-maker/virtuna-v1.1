import { notFound, redirect } from "next/navigation";

import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

/**
 * /you — kept so old links and bookmarks still resolve (as /saved → /library and /discover → /feed).
 * The page is Profile now, at /profile (owner 2026-12-05). With the flag off it never existed, and still
 * does not.
 */
export default function YouRedirect() {
  if (!NEW_LOOK_ENABLED) notFound();
  redirect("/profile");
}
