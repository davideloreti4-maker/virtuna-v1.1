"use client";

import { useId, useRef, useState } from "react";

import { AccountScreen } from "@/components/funnel-v3/account-screen";
import { cardOf, uploadRowOf } from "@/lib/funnel-v3/first-run-state";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import { cn } from "@/lib/utils";

import { FIRST_RUN_CARD, FIRST_RUN_CARD_TITLE, FirstTestCard, NicheCard, ProblemCard } from "./first-test-card";
import { useFirstRun } from "./first-run-provider";

/**
 * The first Test card (spec part 2, "Home after paying" 3), or in its place the niche card (no account), the problem
 * card (thin / failed), or part 1's account step inline ("Add your account instead", "Use a different @").
 */
export function FirstRunCard() {
  const f = useFirstRun();
  const [mode, setMode] = useState<"card" | "niche" | "account">("card");
  const picker = useRef<HTMLInputElement>(null);
  const accountTitle = useId();
  // Home never renders on the server (the shell's auth guard): the clock is safe at first render.
  const [now] = useState(() => new Date());
  if (!f.read) return null;
  const fr = f.read;

  if (mode === "account") {
    // Part 1's step, compact: the card's label names it (as the niche card's does), no second h1 on Home.
    return (
      // A task: on a phone too short for it and the skills card whole, Home leaves the skills card out (home-screen.tsx).
      <section data-first-run-account="" data-first-run-task="account" aria-labelledby={accountTitle} className={cn(FIRST_RUN_CARD, "flex flex-col gap-3 p-4")}>
        <p id={accountTitle} className={FIRST_RUN_CARD_TITLE}>
          {V3_WORDS.account.title}
        </p>
        <AccountScreen
          compact
          platform={fr.platform ?? undefined}
          onDone={(a) => {
            void f.addAccount(a).then(() => setMode("card"));
          }}
          onNoAccount={() => setMode("niche")}
        />
      </section>
    );
  }
  const card = cardOf(fr, f.local, now);
  if (mode === "niche" || card.kind === "niche") {
    return (
      <NicheCard
        ready={fr.plan}
        onGive={async (d) => {
          const ok = await f.giveNiche(d);
          if (ok) setMode("card");
          return ok;
        }}
        onAccount={() => setMode("account")}
      />
    );
  }
  if (card.kind === "problem") {
    return (
      <ProblemCard
        problem={card.problem}
        described={card.described}
        onOtherHandle={() => setMode("account")}
        onDescribe={() => setMode("niche")}
        onRetry={() => void f.retryBuild()}
      />
    );
  }
  return (
    <>
      <input
        ref={picker}
        type="file"
        accept="video/*"
        hidden
        data-first-run-picker=""
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void f.pickVideo(file);
        }}
      />
      <FirstTestCard card={card} upload={uploadRowOf(fr, f.local)} onOpen={f.openResult} onRetry={f.retryTest} onPick={() => picker.current?.click()} />
    </>
  );
}
