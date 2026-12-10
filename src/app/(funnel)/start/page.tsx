import { redirect } from "next/navigation";

import { FunnelV3 } from "@/components/funnel-v3/funnel-v3";
import { StartFlow } from "@/components/start/start-flow";
import { payingRow } from "@/lib/billing/free-build";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { isFunnelOn, isFunnelV3On } from "@/lib/funnel-next/server-switch";
import { stampOnboardingOnce } from "@/lib/onboarding/onboarding-stamp";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Get started | Attila",
};

/**
 * /start — the funnel's questions and the account (spec 2026-11-26 §3.2, screens 2–5), new look only.
 *
 * Its own route group, `(funnel)`: no app shell and no sign-in gate (the `(app)` layout has both); the
 * middleware makes it public under the flag. Flag off: exactly as before, a redirect to /home (the middleware
 * keeps the path behind sign-in then). Signed in with onboarding done: the app. Signed in without it: the
 * questions, and the account step saves instead of asking for an email. An anonymous session counts as signed
 * out: its code sign-in opens a real account.
 *
 * Under FUNNEL_V3 (spec 2026-12-10, part 1) /start is the v3 flow instead: goal, account, locked, the checkout. A
 * session that pays goes to the app, an anonymous one too: Back from Home after paying would otherwise reopen the
 * checkout and sell a second plan. A paying member without the onboarding stamp is stamped first (the middleware sends
 * a signed-in user without it from /home back here: a loop); anonymous sessions are exempt from that gate. Everyone
 * else gets the flow (`member`: a signed-in account without a plan, which buys on its own account). Nothing is created
 * here for a visitor: the anonymous session starts on the goal tap.
 */
export default async function StartPage() {
  if (!NEW_LOOK_ENABLED) redirect("/home");
  if (await isFunnelV3On()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const member = Boolean(user && !user.is_anonymous);
    if (user) {
      const { data: sub } = await supabase.from("user_subscriptions").select("*").eq("user_id", user.id).maybeSingle();
      if (payingRow(sub as Record<string, unknown> | null, new Date())) {
        if (member) await stampOnboardingOnce(supabase, user.id, "[start] v3:");
        redirect("/home");
      }
    }
    return <FunnelV3 member={member} />;
  }
  // The handle-first funnel starts on the landing's field (spec 2026-12-07, §2): /start is retired while it is on.
  if (await isFunnelOn()) redirect("/");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const signedIn = user && !user.is_anonymous ? user : null;

  if (signedIn) {
    const { data: profile } = await supabase
      .from("creator_profiles")
      .select("onboarding_completed_at")
      .eq("user_id", signedIn.id)
      .maybeSingle();
    if (profile?.onboarding_completed_at) redirect("/home");
  }

  return <StartFlow account={signedIn ? { email: signedIn.email ?? null } : null} />;
}
