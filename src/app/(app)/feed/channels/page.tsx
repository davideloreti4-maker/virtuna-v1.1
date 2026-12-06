import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { createClient } from "@/lib/supabase/server";
import { ChannelsClient } from "./channels-client";

export const metadata: Metadata = {
  title: "Channels | Attila",
  description: "Watch TikTok creators to build your persistent Videos feed.",
};

/**
 * Server component for /feed/channels (Discover Feed Phase 1.2).
 *
 * Auth-gated (defense-in-depth alongside the (app) layout guard, mirrors /discover).
 * The tabbed add panel + watchlist are owned by the client component; the scrape/track
 * writes happen in POST /api/channels/ingest + /api/tracked-accounts.
 */
export default async function ChannelsPage() {
  // Under the new look the creators followed are Discover's Watchlist chip; old links land there.
  if (NEW_LOOK_ENABLED) redirect("/feed?tab=watchlist");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  return <ChannelsClient />;
}
