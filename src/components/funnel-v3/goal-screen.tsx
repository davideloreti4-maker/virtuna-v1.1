"use client";

import { Handbag, TrendUp } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";

import { PICKED, REST, StepTitle } from "@/components/start/start-parts";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import { cn } from "@/lib/utils";

const W = V3_WORDS.goal;
/** The pick shows, then the flow moves on (prototype: 360 ms). */
export const GOAL_ADVANCE_MS = 360;

type Goal = "grow" | "sell";

/**
 * What do you want from your next post? Two cards; a tap picks and, after the pick shows, moves on, the card already
 * picked too (a visitor back from the account screen taps it to go on). The cards are buttons in a radio group, not
 * native radios: a native radio fires no change on the checked one, and its arrow keys pick (and here would move on),
 * WCAG 3.2.2. Arrow keys do nothing here; Tab reaches both cards. Each card leads with its goal's mark in the sunken
 * tile the locked screen's "Set up for you" rows use, so the goal looks the same on both screens.
 */
export function GoalScreen({
  value,
  onPick,
  onDone,
}: {
  value: Goal | undefined;
  onPick(goal: Goal): void;
  onDone(goal: Goal): void;
}) {
  const [picked, setPicked] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const pick = (goal: Goal) => {
    setPicked(goal);
    onPick(goal);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onDone(goal), GOAL_ADVANCE_MS);
  };
  return (
    <div className="flex flex-1 flex-col">
      <StepTitle title={W.title} line={W.line} />
      <div role="radiogroup" aria-label={W.title} className="mt-6 flex flex-col gap-2.5">
        {(["grow", "sell"] as const).map((g) => (
          <button
            key={g}
            type="button"
            role="radio"
            aria-checked={picked === g}
            onClick={() => pick(g)}
            className={cn(
              "flex min-h-[76px] w-full cursor-pointer items-center gap-3.5 rounded-3xl bg-surface px-[18px] py-3 text-left",
              "outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)]",
              picked === g ? PICKED : REST,
            )}
          >
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-surface-sunken text-foreground-secondary">
              {g === "sell" ? <Handbag size={19} /> : <TrendUp size={19} />}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className={cn("text-title text-foreground", picked === g ? "font-[640]" : "font-[560]")}>{W[g].title}</span>
              <span className="text-ui text-foreground-secondary">{W[g].line}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
