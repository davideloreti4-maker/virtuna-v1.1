"use client";

import * as React from "react";
import { useRef, useState } from "react";

import { SheetShell } from "@/components/discover-next/sheet-shell";
import { CheckIcon } from "@/components/thread-next/answer-icons";
import { Button } from "@/components/ui/button";
import { PLANS, type PaidPlanId } from "@/lib/pricing";
import { cn } from "@/lib/utils";

import { arrowTarget } from "./radio-keys";
import { PLANS_TITLE, planUsage, startPlanLabel, startPlanLine } from "./settings-words";

/**
 * See plans (spec 2026-11-26-settings-design 5; drawing frame 7): "Choose a plan", the three plans as
 * one radio group (name, credits, price, from `PLANS`), Creator chosen first, and the ink button that
 * starts the chosen one: for $1 while the trial is unused, else at the plan's price. Presentational:
 * the button hands the plan's id and the trial on (the container opens Whop's checkout) and the sheet
 * closes. Offered only with no plan; a running plan is changed on Whop.
 *
 * - Each opening starts on Creator (the choice mounts with the open sheet).
 * - The arrows move the choice, as a radio group's do; the chosen radio is the one Tab stop.
 * - The chosen plan is marked by a heavier outline, and by `aria-checked`.
 * - A phone draws the plans as the Claude app's model picker (owner 2026-12-10, its sheet measured): one card
 *   of two-line rows (the name 17, its usage under it in 13, the price at the right in the light grey), the
 *   chosen one checked. `max-md:` only: a desk keeps its outlined choices.
 */
export interface PlansSheetProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The $1 trial has not been used: the button starts it. */
  trialAvailable: boolean;
  onStartPlan(planId: PaidPlanId, trial: boolean): void;
  /** Where the focus goes on close when what opened the sheet has left the page. */
  returnFocus?: () => HTMLElement | null;
}

function PlanChoice({ trialAvailable, onStart }: { trialAvailable: boolean; onStart(planId: PaidPlanId): void }) {
  const [at, setAt] = useState(0);
  const radios = useRef<(HTMLButtonElement | null)[]>([]);
  // A closing sheet stays pressable through its exit: a second press there starts nothing more.
  const started = useRef(false);
  const plan = PLANS[at];
  if (!plan) return null;

  return (
    <>
      <div
        role="radiogroup"
        aria-label={PLANS_TITLE}
        className="mt-4 flex flex-col gap-2 max-md:gap-0 max-md:overflow-hidden max-md:rounded-3xl max-md:bg-surface"
      >
        {PLANS.map((each, index) => {
          const on = index === at;
          return (
            <button
              key={each.id}
              ref={(el) => {
                radios.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => setAt(index)}
              onKeyDown={(e) => {
                const next = arrowTarget(e.key, index, PLANS.length);
                if (next === null) return;
                e.preventDefault();
                setAt(next);
                radios.current[next]?.focus();
              }}
              className={cn(
                "relative flex min-h-16 w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left",
                on ? "shadow-[inset_0_0_0_2px_var(--color-foreground)]" : "shadow-[inset_0_0_0_1px_var(--color-border-hover)]",
                "max-md:min-h-[72px] max-md:rounded-none max-md:px-5 max-md:pb-[14px] max-md:pt-[15px] max-md:shadow-none max-md:transition-colors max-md:focus-visible:-outline-offset-2! max-md:active:bg-hover",
              )}
            >
              {index > 0 && <span aria-hidden data-part="row-hairline" className="absolute inset-x-5 top-0 h-px bg-border md:hidden" />}
              {/* The spaces keep the radio's name "Pro 5× more usage than Creator $99", not run together. */}
              <span className="min-w-0 flex-1">
                <span className="block text-title font-[640] text-foreground max-md:text-lead max-md:font-normal! max-md:leading-[22px]">{each.name}</span>{" "}
                <span className="block text-meta text-foreground-secondary max-md:mt-[3px] max-md:leading-[18px] max-md:text-foreground/80">{planUsage(each)}</span>
              </span>{" "}
              <span className="shrink-0 text-ui font-bold text-foreground max-md:text-lead max-md:font-normal max-md:leading-[22px] max-md:text-foreground/80">{each.price}</span>
              {/* The phone's check, its place kept on every row so the prices stand in one column. */}
              <span aria-hidden className="-mr-0.5 flex size-[18px] shrink-0 md:hidden">
                {on && <CheckIcon size={18} className="text-foreground" />}
              </span>
            </button>
          );
        })}
      </div>
      <Button
        type="button"
        variant="primary"
        size="lg"
        onClick={() => {
          if (started.current) return;
          started.current = true;
          onStart(plan.id);
        }}
        className="mt-3 w-full"
      >
        {startPlanLabel(plan, trialAvailable)}
      </Button>
      <p className="mt-2.5 text-center text-meta text-foreground-secondary">{startPlanLine(plan, trialAvailable)}</p>
    </>
  );
}

export function PlansSheet({ open, onOpenChange, trialAvailable, onStartPlan, returnFocus }: PlansSheetProps): React.JSX.Element {
  return (
    <SheetShell open={open} onOpenChange={onOpenChange} title={PLANS_TITLE} returnFocus={returnFocus} desk="panel">
      <PlanChoice
        trialAvailable={trialAvailable}
        onStart={(planId) => {
          onStartPlan(planId, trialAvailable);
          onOpenChange(false);
        }}
      />
    </SheetShell>
  );
}
