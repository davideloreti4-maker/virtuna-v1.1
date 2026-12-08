"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { goTo } from "@/lib/funnel-next/navigate";
import { RESTORE_SAID, RESTORE_SIGN_IN, restorePlan, type RestoreOutcome } from "@/lib/funnel-next/restore";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { createClient } from "@/lib/supabase/client";

import { CardTitle } from "./cards/card-title";
import { FunnelOverlay } from "./funnel-overlay";

const w = FUNNEL_WORDS.account;

/**
 * "Already paid? Sign in" (spec §3), reached only while `PLAN_MOVE_READY`: signed in on the app's own sign-in page,
 * the paid anonymous plan moves to this account, and the app opens. Anything else is said in one sentence, with the
 * app's door. A session the route refuses (403 `verify_email`: a password) signs in again with an email code: the
 * sign-in page sends a signed-in visitor on to /home (middleware.ts), so this session goes first.
 */
export function FunnelRestore() {
  const [outcome, setOutcome] = useState<Exclude<RestoreOutcome, "moved"> | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    // From a timer, not the effect's body: StrictMode's second mount cancels the first, so the move is asked once.
    const t = setTimeout(() => {
      void restorePlan().then((o) => {
        if (o === "moved") goTo("/home");
        else setOutcome(o);
      });
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const signInAgain = async () => {
    setLeaving(true);
    const { error } = await createClient().auth.signOut({ scope: "local" });
    if (error) console.warn("[funnel] session not dropped before signing in again", error);
    goTo(RESTORE_SIGN_IN);
  };

  return (
    <FunnelOverlay card="restore">
      <div className="flex flex-col gap-4">
        <CardTitle>{w.restoreTitle}</CardTitle>
        {/* One live region: the lead while the move is asked, then what it found. */}
        <p role="status" data-funnel-restore="" className="text-ui text-foreground-secondary">
          {outcome === null ? w.restoreLead : RESTORE_SAID[outcome]}
        </p>
        {outcome === "verify-email" ? (
          <Button variant="primary" size="lg" disabled={leaving} onClick={() => void signInAgain()}>
            {w.restoreTitle}
          </Button>
        ) : outcome !== null ? (
          <Button asChild variant="primary" size="lg">
            <Link href="/home">{w.open}</Link>
          </Button>
        ) : null}
      </div>
    </FunnelOverlay>
  );
}
