"use client";

import { useEffect, useRef, useState } from "react";

import { PICKED, REST, StepTitle } from "@/components/start/start-parts";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import { cn } from "@/lib/utils";

const W = V3_WORDS.goal;
/** The pick shows, then the flow moves on (prototype: 360 ms). */
export const GOAL_ADVANCE_MS = 360;

type Goal = "grow" | "sell";

/** What do you want from your next post? Two cards; a tap picks and, after the pick shows, moves on. */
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
      <fieldset className="mt-6">
        <legend className="sr-only">{W.title}</legend>
        <div className="flex flex-col gap-2.5">
          {(["grow", "sell"] as const).map((g) => (
            <label
              key={g}
              className={cn(
                "flex min-h-[76px] cursor-pointer items-center gap-3.5 rounded-3xl bg-surface px-[18px] py-3",
                "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[color:var(--focus-ring)]",
                picked === g ? PICKED : REST,
              )}
            >
              <input
                type="radio"
                name="v3-goal"
                value={g}
                checked={picked === g}
                onChange={() => pick(g)}
                className="sr-only"
                aria-label={`${W[g].title}. ${W[g].line}`}
              />
              <span className="flex flex-col">
                <span
                  className={cn(
                    "text-title text-foreground",
                    picked === g ? "font-[640]" : "font-[560]",
                  )}
                >
                  {W[g].title}
                </span>
                <span className="text-ui text-foreground-secondary">
                  {W[g].line}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
