import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FunnelView } from "@/components/analytics/funnel-view";
import { HomePageLayout } from "@/components/app/home/home-page-layout";
import { paidReturnRedirect } from "@/lib/funnel-v3/paid-return";

export const metadata: Metadata = {
  title: "Home | Attila",
  description: "Paste a video link or upload a video to see how your audience reacts.",
};

/**
 * /home — the clean authed landing (SHELL-01, D-18/D-23).
 *
 * A server page inside the (app) group, so it inherits that layout's server
 * getUser() auth gate (redirect /login if unauthenticated) and the AppShell
 * sidebar. Delegates all layout logic to HomePageLayout (client component) so
 * it can react to thread-presence state:
 *
 *   Empty home: greeting at fixed hero anchor + composer below.
 *   Thread active: same greeting anchor — skill content scrolls underneath,
 *   composer pinned at bottom.
 *
 * P7 unlock (UX-05 / D-04): the previously-LOCKED-empty region now seeds the 3
 * starter chips + the show-once first-run demo — rendered by the composer in its
 * no-conversation region (HomeStarter), so the chip handlers reach the real
 * composer-internal flows directly. The earlier P5 lock (chips + demo deferred to
 * Phase 5 under D-18/D-25) is now retired. Still no Simulation
 * list under the composer (the sidebar owns history). The composer is
 * centered here (no route id); on the /analyze/[id] permalink the same composer
 * drops bottom-pinned (its own data-layout signal).
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Funnel v3: Whop's failed or canceled off-site return never shows Home (spec part 2, "Before the plan lands").
  const back = paidReturnRedirect(await searchParams);
  if (back) redirect(back);
  return (
    <>
      {/* Both funnels converge here — §8's `start_landed`. Funnel A arrives from
          /welcome with a calibrated audience; funnel B arrives from /go with none. */}
      <FunnelView event="start_landed" />
      <HomePageLayout />
    </>
  );
}
