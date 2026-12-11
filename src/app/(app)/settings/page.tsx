import { Metadata } from "next";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SettingsPage } from "@/components/app/settings";
import { ConfirmEmailSettings } from "@/components/home-next/first-run/confirm-email";
import { SettingsNext } from "@/components/settings-next/settings-next";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { confirmPendingFor } from "@/lib/funnel-v3/confirm-pending";
import { createLogger } from "@/lib/logger";
import { isSealedVisitor } from "@/lib/onboarding/verdict-seal";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { ensureReferralCode, referralLink } from "@/lib/referral/ensure-code";
import { getUserTier } from "@/lib/whop/subscription";
import { hasAccessToTier } from "@/lib/whop/config";
import {
  listConnectedAccounts,
  type ConnectedAccount,
} from "@/lib/connected-accounts/connected-accounts-repo";

const log = createLogger({ module: "settings.page" });

export const metadata: Metadata = {
  title: "Settings | Attila",
  description: "Manage your account settings and preferences",
};

interface PageProps {
  searchParams: Promise<{ tab?: string }>;
}

const VALID_TABS = [
  "profile",
  "account",
  "connected",
  "notifications",
  "billing",
  "team",
  "creator-profile",
  "referrals",
] as const;
type ValidTab = (typeof VALID_TABS)[number];

export default async function Settings({ searchParams }: PageProps) {
  const params = await searchParams;
  // New look (spec 2026-11-26-settings, section 4): one page for every tab's address. The referral
  // link lives on /earn (Earn, ruling 3), so that tab's address leads there before anything is read.
  // Signed out or a /go visitor: nothing (as /you; the layout and the middleware send them on).
  if (NEW_LOOK_ENABLED) {
    if (params.tab === "referrals") redirect("/earn");
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    if (isSealedVisitor(user)) {
      // Funnel v3 (spec part 2, "The same line sits in Settings"): an anonymous buyer sees the confirm line and the
      // trial's cancel, nothing else (plan, spec deviation 4). A read that fails: nothing, as before, and said.
      const pending = await confirmPendingFor(createServiceClient() as unknown as SupabaseClient, user, new Date()).catch((e: unknown) => {
        log.error("confirm line read failed", { error: e instanceof Error ? e.message : String(e) });
        return null;
      });
      return pending ? <ConfirmEmailSettings email={pending.email} userId={user.id} /> : null;
    }
    return <SettingsNext />;
  }

  const tabParam = params.tab || "";
  // New look (Earn, ruling 3): the referral link lives on /earn, for every account; Settings has no
  // Referrals tab there, so its address leads to Earn. Flag off: as before.
  if (NEW_LOOK_ENABLED && tabParam === "referrals") redirect("/earn");
  const defaultTab: ValidTab = VALID_TABS.includes(tabParam as ValidTab)
    ? (tabParam as ValidTab)
    : "profile";

  // Referrals tab — Pro-gated; only fetch the code + stats when the user is eligible.
  // (Demoted here from the retired /grow hub — it's Attila's growth mechanic, not creator
  // content value, so it lives with account/billing.)
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const tier = await getUserTier();
  const eligible = hasAccessToTier(tier, "pro");

  // Connected accounts — the "Connected accounts" tab lists them with connect / make-primary /
  // disconnect. Read server-side (RLS-scoped); empty on error → the section shows its empty state.
  let connectedAccounts: ConnectedAccount[] = [];
  if (user) {
    try {
      connectedAccounts = await listConnectedAccounts(supabase, user.id);
    } catch {
      connectedAccounts = [];
    }
  }

  const referral = {
    eligible,
    referralLink: "",
    clicks: 0,
    conversions: 0,
    earningsCents: 0,
  };

  // Under the new look the tab is not listed (ruling 3), so nothing of it is read or made here.
  if (user && eligible && !NEW_LOOK_ENABLED) {
    // Made on first view; retried only when the code was taken (src/lib/referral/ensure-code.ts).
    const referralCode = (await ensureReferralCode(supabase, user.id)) ?? "";

    const { count: clicksCount } = await supabase
      .from("referral_clicks")
      .select("id", { count: "exact", head: true })
      .eq("referrer_user_id", user.id);

    const { data: conversions } = await supabase
      .from("referral_conversions")
      .select("bonus_cents")
      .eq("referrer_user_id", user.id);

    referral.referralLink = referralLink(referralCode);
    referral.clicks = clicksCount ?? 0;
    referral.conversions = conversions?.length ?? 0;
    referral.earningsCents = conversions?.reduce((sum, c) => sum + c.bonus_cents, 0) ?? 0;
  }

  return (
    <SettingsPage
      defaultTab={defaultTab}
      referral={referral}
      connectedAccounts={connectedAccounts}
    />
  );
}
