"use client";

import * as React from "react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { GUIDE_WORDS, stepLabel } from "@/lib/guide/guide-words";

/**
 * The guide's one coach card (funnel spec 3.3; the sketch's screens 6–9): "Getting started · n of 4",
 * one sentence, at most two buttons, and a way to close it. New look: the surface, the float shadow,
 * ink buttons, no accent. Placed by `GuideLayer` (bottom on a phone, bottom-right on a desk).
 */
export interface CoachAction {
  label: string;
  onClick(): void;
  variant?: "primary" | "secondary";
}

export interface CoachCardProps {
  step: number;
  total: number;
  title: string;
  body: string;
  actions: readonly CoachAction[];
  onDismiss?(): void;
}

export function CoachCard({ step, total, title, body, actions, onDismiss }: CoachCardProps): React.JSX.Element {
  const id = useId();
  return (
    <section
      role="region"
      aria-labelledby={`${id}-label`}
      data-coach-step={step}
      className="pointer-events-auto rounded-[22px] bg-surface p-4 shadow-[var(--shadow-float)]"
    >
      <div className="flex items-start justify-between gap-3">
        <p id={`${id}-label`} className="text-meta font-[620] text-foreground-secondary">
          {stepLabel(title, step, total)}
        </p>
        {onDismiss && (
          <button
            type="button"
            aria-label={GUIDE_WORDS.close}
            onClick={onDismiss}
            className="tap-44 -mr-1 -mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-foreground-secondary hover:text-foreground"
          >
            <svg aria-hidden width={14} height={14} viewBox="0 0 14 14">
              <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      {/* Polite: the layer keeps this card and changes its sentence as the creator moves between screens. */}
      <p aria-live="polite" className="mt-1.5 text-ui leading-[1.45] text-foreground">
        {body}
      </p>
      {actions.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          {actions.map((a, i) => (
            <Button
              key={a.label}
              type="button"
              variant={a.variant ?? (i === 0 ? "primary" : "secondary")}
              size="lg"
              className="w-full next:rounded-full"
              onClick={a.onClick}
            >
              {a.label}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}
