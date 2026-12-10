import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveWhopPlanId, WHOP_TRIAL_PLAN_IDS } from "@/lib/whop/config";
import { isPaidPlanId } from "@/lib/pricing";
import { hasUsedTrial } from "@/lib/billing/trial-eligibility";
import { payingRow } from "@/lib/billing/free-build";
import { checkoutReferrer, recordAttributed, type SubscriptionRead } from "@/lib/earn/referrer-of";
import { whopBaseUrl, whopSettings } from "@/lib/earn/whop-affiliates";
import { funnelReturnPath } from "@/lib/funnel-next/whop-return";
import { FUNNEL_V3_RETURN_PATH } from "@/lib/funnel-v3/return";

/** Whop's current checkout-session endpoint. Exported so the test can pin it. */
export const WHOP_CHECKOUT_ENDPOINT =
  "https://api.whop.com/api/v1/checkout_configurations";

/**
 * Where the checkout is created. One address for Whop (Earn, ruling 25): with `WHOP_API_BASE_URL` set (the
 * sandbox) the checkout follows it, as the affiliate calls do, so a sandbox test runs the whole path there.
 * Absent or blank, it is `WHOP_CHECKOUT_ENDPOINT`, exactly as before; an address that is not https is not
 * used either (the key would travel in the clear).
 */
function checkoutEndpoint(): string {
  return process.env.WHOP_API_BASE_URL?.trim() ? `${whopBaseUrl()}/checkout_configurations` : WHOP_CHECKOUT_ENDPOINT;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The funnel buyer's audience id, read back from their own row; null for anything else. The return address
 *  carries only this id, never a value from the request. */
async function ownAudienceId(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, raw: unknown): Promise<string | null> {
  if (typeof raw !== "string" || !UUID.test(raw)) return null;
  const { data, error } = await supabase.from("audiences").select("id").eq("id", raw).eq("user_id", userId).maybeSingle();
  if (error) {
    console.error("[checkout] funnel audience read failed; returning to the build page", error);
    return null;
  }
  return (data as { id: string } | null)?.id ?? null;
}

export async function POST(request: Request) {
  try {
    // 1. Authenticate user
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // 2. Parse and validate request body
    const body = await request.json();
    const { planId, trial, funnel, funnelAudienceId } = body;

    if (!isPaidPlanId(planId)) {
      return NextResponse.json(
        { error: "Invalid planId. Must be 'starter', 'pro' or 'studio'" },
        { status: 400 }
      );
    }

    // 3. ONE TRIAL PER ACCOUNT. `trial_used_at` is write-once history (stamped by the
    //    webhook the first time a trial window opens, never cleared) — an account that has
    //    already spent its $1 trial gets the FULL-PRICE SKU, quietly. The Whop embed shows
    //    the real price before any charge, and the response says which price was resolved
    //    (`trialApplied`) so the modal's copy can tell the truth too.
    //    The predicate lives in `lib/billing/trial-eligibility` because `/api/subscription`
    //    has to answer the SAME question for the UI — a CTA that promises a price this route
    //    then refuses is the chargeback shape we are avoiding.
    //    Fail-open on a read error: never block a purchase to protect a $1 guard.
    //    The row is read at most ONCE per request: Earn's attribution (step 5) asks for the same
    //    read instead of making a second one.
    let subscriptionRead: Promise<SubscriptionRead> | undefined;
    const readSubscription = () =>
      (subscriptionRead ??= (async () => {
        // `*` not a column list — `trial_used_at` may predate its migration on some
        // environment, and naming a missing column rejects the whole SELECT.
        const { data, error } = await supabase
          .from("user_subscriptions")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle();
        return { data: data as Record<string, unknown> | null, error };
      })());
    // Funnel v3: a caller who already pays is never sold a second plan (Back from Home after paying reloads the locked
    // screen, which prepares a checkout). The flow takes the 409 to Home. Fail-open on a read error, as below.
    if (funnel === "v3") {
      try {
        const { data, error } = await readSubscription();
        if (!error && payingRow(data, new Date())) {
          return NextResponse.json({ error: "already_paying" }, { status: 409 });
        }
      } catch (err) {
        console.error("[checkout] paying read failed — allowing the checkout", err);
      }
    }

    let effectiveTrial = trial === true;
    let trialDenied = false;
    if (effectiveTrial) {
      try {
        const { data } = await readSubscription();
        if (hasUsedTrial(data)) {
          effectiveTrial = false;
          trialDenied = true;
        }
      } catch (err) {
        console.error("[checkout] trial-history read failed — allowing the trial", err);
      }
    }

    // 4. Resolve the Whop plan. A trial buys the $1 / 3-day SKU, which renews into the
    //    plan at its monthly price. An unconfigured plan is a 503, NOT a silent grant:
    //    better to tell the buyer checkout is down than to let them through unbilled.
    const whopProductId = resolveWhopPlanId(planId, { trial: effectiveTrial });

    if (!whopProductId) {
      console.error(
        `Whop plan id missing for "${planId}"${trial === true ? " (trial)" : ""} — set the env var.`
      );
      return NextResponse.json(
        { error: "Checkout is unavailable for this plan" },
        { status: 503 }
      );
    }

    // The handle-first funnel's return: its audience's page, or the build page (read before the checkout is made).
    const funnelReturn = funnel === "v2" ? funnelReturnPath(await ownAudienceId(supabase, user.id, funnelAudienceId)) : null;
    // Funnel v3 (spec 2026-12-10 part 1): Home's first run. A server literal; nothing from the request.
    const v3Return = funnel === "v3" ? FUNNEL_V3_RETURN_PATH : null;
    // The anonymous buyer has no email. The checkout is prepared on the locked screen, before the checkout's step 1
    // asks for one, so this read normally finds none and the metadata goes without; it finds the step-1 email when the
    // checkout is prepared again later (a reload on the card step, or a renewal after Whop refused a session). Whop
    // charges the address locked in its form, which is that same one. A read failure never blocks a purchase. No email
    // at all stays `undefined`, so JSON.stringify leaves the key out: the wire format Whop has always received (never
    // `null`).
    let buyerEmail: string | undefined = user.email;
    if (!buyerEmail && funnel === "v3") {
      const { data: lead, error: leadError } = await supabase.from("funnel_leads").select("email").eq("user_id", user.id).maybeSingle();
      if (leadError) console.error("[checkout] funnel lead read failed; no email in metadata", leadError.message);
      buyerEmail = (lead as { email: string | null } | null)?.email || undefined;
    }

    // 5. Create the Whop checkout session.
    //    ⚠️ ENDPOINT: `/api/v1/checkout_configurations`. This used to POST
    //    `/api/v5/checkout_sessions`, which Whop has REMOVED — it answers 404, so every
    //    checkout would have 500'd on the first real customer. It was never caught because
    //    the route's test stubs `fetch` wholesale and asserted only the request body, never
    //    the URL (the test below now pins the URL too). The v1 endpoint takes the same
    //    fields and returns `id` as a `ch_…` checkout-session id, which is exactly what
    //    `<WhopCheckoutEmbed sessionId>` consumes.
    //    Earn (rulings 29 to 32 and 35, any look): the first purchase of a buyer who opened an
    //    enrolled creator's link names that creator's Whop username as `affiliate_code`, so Whop
    //    tracks the sale and pays them. Who that is comes from the request's own referral cookies
    //    and the server's reads (src/lib/earn/referrer-of.ts), never from the body. The lookup never
    //    throws and gives up after a second; without a referrer the request is exactly what it was
    //    before, and nothing is looked up when there is no cookie or Whop is not configured.
    const referrer = await checkoutReferrer({
      configured: whopSettings() !== null,
      buyer: user,
      cookies: request.headers.get("cookie"),
      subscription: readSubscription,
    });
    const createCheckout = (affiliateCode: string | null) =>
      fetch(
        checkoutEndpoint(),
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.WHOP_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            plan_id: whopProductId,
            metadata: {
              supabase_user_id: user.id,
              supabase_email: buyerEmail,
            },
            // The funnel's buyer is an anonymous visitor: any full-page redirect out of the embed must land them back
            // in the app, not on /settings. Every path is a server-side literal; the handle-first funnel's ("v2",
            // spec 2026-12-07) carries only an audience id read back from the caller's own row (`ownAudienceId`),
            // never a value from the request, so no open-redirect surface is added. It lands on that audience's
            // page (the locked reveal), or the build page before an audience exists (pay-first).
            // Keep it (restored 2026-12-07, revert of #662). Without a redirect_url a buyer whose email is new to
            // Whop is sent to whop.com/checkout/return, then to Whop's own hub, and never comes back here.
            redirect_url: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}${
              funnelReturn ?? v3Return ?? (funnel === true ? "/home?checkout=success" : "/settings?tab=billing&checkout=success")
            }`,
            ...(affiliateCode ? { affiliate_code: affiliateCode } : {}),
          }),
        }
      );
    let whopResponse = await createCheckout(referrer?.affiliateCode ?? null);
    const attributed = referrer !== null && whopResponse.ok;
    if (referrer && !whopResponse.ok) {
      // A referral never costs a sale (ruling 32): whatever Whop refused, the same checkout is
      // sent once more without the code, and from here the route answers as it always has. Only
      // the status is logged: the refusal's body may name the referrer.
      console.error(
        `[checkout] whop refused a checkout with an affiliate code (${whopResponse.status}); sent again without it`
      );
      // The refused answer is never read: its body is let go, so its connection is not held. Not
      // waited for, and it cannot throw into the checkout.
      void whopResponse.body?.cancel().catch(() => {});
      whopResponse = await createCheckout(null);
    }

    // 6. Handle Whop API errors
    if (!whopResponse.ok) {
      const errorData = await whopResponse.json().catch(() => ({}));
      console.error("Whop API error:", errorData);
      return NextResponse.json(
        { error: "Failed to create checkout session" },
        { status: 500 }
      );
    }

    // 7. Return checkout configuration. `trialApplied` is what was actually RESOLVED —
    //    false when the trial was denied (already used) or its SKU isn't configured —
    //    so the modal's heading can match the price the embed will show.
    const trialApplied = effectiveTrial && whopProductId === WHOP_TRIAL_PLAN_IDS[planId];
    const whopData = await whopResponse.json();
    // Earn (ruling 31): the attributed buyer's referral row, written by the server once the
    // checkout exists. It never throws and gives up after a second: the answer below is the same
    // whether or not the row was written.
    if (referrer && attributed) await recordAttributed(referrer, user.id);
    return NextResponse.json(
      {
        checkoutConfigId: whopData.id,
        planId,
        trialApplied,
        trialDenied,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Checkout API error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
