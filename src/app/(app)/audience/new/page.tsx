/**
 * /audience/new — the three-door create flow (P4).
 * Connect account / From a handle / From a description. Renders inside
 * (app)/layout.tsx → AppShell on the plain matte surface (the radial top-glow
 * was retired: discrete tone-zones, not diffuse light).
 */

import { headers } from "next/headers";

import { AudienceCreate, type CreateDoor } from "@/components/audience/audience-create";
import { NewAudienceNext } from "@/components/audience-next/new-audience-next";
import { FunnelFlow } from "@/components/funnel-next/funnel-flow";
import { FunnelRestore } from "@/components/funnel-next/funnel-restore";
import { PageShell, SurfaceHeader } from "@/components/surfaces/surface-header";
import { resolveUserAudience } from "@/lib/audience/resolve-user-audience";
import { ownAudiences } from "@/lib/audience-next/audience-model";
import { defaultOwnPlatform, doorOf } from "@/lib/audience-next/build-request";
import { listConnectedAccounts } from "@/lib/connected-accounts/connected-accounts-repo";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import type { VideoPlatform } from "@/lib/platform/video-link";
import { createClient } from "@/lib/supabase/server";
import { clientIpOf } from "@/lib/funnel-next/client-ip";
import { FactsUnavailableError, loadServerFacts } from "@/lib/funnel-next/facts";
import { isFunnelOn } from "@/lib/funnel-next/server-switch";
import { PLAN_MOVE_READY } from "@/lib/funnel-next/restore";

export const metadata = {
  title: "New audience | Attila",
};

const DOOR_VALUES: readonly CreateDoor[] = ["connect", "handle", "describe"];

export default async function NewAudiencePage({
  searchParams,
}: {
  // Next 16 — searchParams is a Promise.
  searchParams: Promise<{
    door?: string;
    // Legacy deep-link params, still honored: ?source=account&handle=… (connect flow)
    // lands on the connect door prefilled; ?mode=general (the Build description path)
    // lands on the describe door — that is what the link always meant.
    source?: string;
    handle?: string;
    mode?: string;
    // The funnel's first visit (plan 01-start-and-profile): the screen starts the build /start held.
    guide?: string;
    // The handle-first funnel's build page (`?funnel=1`, or Whop's `?funnel=paid` return before an audience exists);
    // `?funnel=restore`: "Already paid? Sign in", signed in, moves the paid anonymous plan here (while PLAN_MOVE_READY).
    funnel?: string;
  }>;
}) {
  const sp = await searchParams;
  // The handle-first funnel's build page (spec 2026-12-07, §1 screens 1–4): the building view, blurred, under the
  // cards. New look only, with ?funnel, the funnel on for this browser and a session (the landing's field made it).
  // Otherwise, and when the facts cannot be read (never the error boundary over it), the page is exactly as before.
  if (NEW_LOOK_ENABLED && sp.funnel !== undefined && (await isFunnelOn())) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    // Signed in to an account (the route refuses an anonymous session), the plan moves; no funnel facts are read.
    if (user && !user.is_anonymous && sp.funnel === "restore" && PLAN_MOVE_READY) return <FunnelRestore />;
    const facts = user
      ? await loadServerFacts(supabase, user, clientIpOf(await headers())).catch((e: unknown) => {
          if (!(e instanceof FactsUnavailableError)) throw e;
          console.error("[funnel] facts unavailable; /audience/new renders without the cards", e.failed);
          return null;
        })
      : null;
    if (facts) return <FunnelFlow facts={facts} place={{ kind: "build" }} />;
  }
  // The new look's page: the old addresses keep choosing a row, and may bring the handle. A name repeated in
  // the address comes as an array whatever the type says: no handle then.
  if (NEW_LOOK_ENABLED) {
    const [inUse, initialPlatform] = await Promise.all([audienceInUse(), ownPlatform()]);
    return (
      <NewAudienceNext
        initialDoor={doorOf(sp)}
        prefill={typeof sp.handle === "string" ? sp.handle : ""}
        inUse={inUse}
        initialPlatform={initialPlatform}
        guided={sp.guide === "1"}
      />
    );
  }

  const initialDoor: CreateDoor | undefined = DOOR_VALUES.includes(sp.door as CreateDoor)
    ? (sp.door as CreateDoor)
    : sp.source === "account"
      ? "connect"
      : sp.mode === "general"
        ? "describe"
        : undefined;

  return (
    <div className="relative min-h-full text-foreground">
      {/* The shared 880px column, so this page's header lands on the same left edge
          as /audience and /settings. The form keeps its narrow measure by capping
          ITSELF (max-w-2xl below) instead of shrinking the shell — shrinking the
          shell is what used to push this title 298px right of /settings'. */}
      <PageShell>
        <div className="rv-in max-w-2xl space-y-6">
          <SurfaceHeader title="New audience" />
          <AudienceCreate initialDoor={initialDoor} prefillHandle={sp.handle} />
        </div>
      </PageShell>
    </div>
  );
}

/**
 * The new look's page: whether the creator already has an audience of their own in use. Then a read with too
 * little to read offers only another try: general viewers is not what they use. Signed out, or a read that
 * fails: no.
 */
async function audienceInUse(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return false;
    return ownAudiences([await resolveUserAudience(supabase, user.id)]).length > 0;
  } catch {
    return false;
  }
}

/**
 * The new look's page: where your own account's choice starts — the platform of your connected account (the
 * primary first), else TikTok (spec 2026-12-07 §2-A). Signed out, or a read that fails: TikTok.
 */
async function ownPlatform(): Promise<VideoPlatform> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return "tiktok";
    return defaultOwnPlatform(await listConnectedAccounts(supabase, user.id));
  } catch {
    return "tiktok";
  }
}
