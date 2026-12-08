"use client";

import { useRef, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import { setPick, usePlanPick } from "./price/plan-pick";
import type { LandingPlanId, OfferCardWords } from "./price-words";
import x from "./sections.module.css";
import { StartLink } from "./start-link";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * The offer card (offer.tsx), cut to what a visitor picks on (clean-UX pass, owner 2026-12-08): the dollar and what it
 * holds, the monthly plans as rows (Pro picked first, "Best value"), one $1 button for the picked plan, and under it the
 * terms in one line (what follows for the plan picked, and "Cancel anytime"). The rows are a radio group (arrow keys move the pick); the pick is the page's one (price/plan-pick.tsx),
 * so the compare table under the card shows the same plan. Every price is pricing's (price-words.ts `card`).
 */
export function OfferCard({ card, action }: { card: OfferCardWords; action: string }) {
  const ids = card.rows.map((r) => r.id);
  const picked = (usePlanPick(ids) as LandingPlanId) ?? card.first;
  const row = card.rows.find((r) => r.id === picked) ?? card.rows[0]!;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const d = STEP[e.key];
    if (!d) return;
    e.preventDefault();
    const next = (i + d + ids.length) % ids.length;
    setPick(ids[next]!);
    buttons.current[next]?.focus();
  };

  return (
    <div className={x.offer} data-price-card="" data-offer-card="">
      <p className={x.dollar}>
        <b>{card.price}</b>{" "}
        <span>
          <b>{card.forDays}</b> <span>{card.inside}</span>
        </span>
      </p>
      <p className={x.pickT} id="attila-offer-pick">
        {card.pick}
      </p>
      <div className={x.rows} role="radiogroup" aria-labelledby="attila-offer-pick">
        {card.rows.map((r, i) => (
          <button
            key={r.id}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={r.id === picked}
            tabIndex={r.id === picked ? 0 : -1}
            className={cn(x.rowP, r.id === picked && x.picked)}
            data-row-plan={r.id}
            onClick={() => setPick(r.id)}
            onKeyDown={onKey(i)}
          >
            <i className={x.radio} aria-hidden="true" />
            <span className={x.rowName}>
              <b>
                {r.name}
                {r.badge && (
                  <>
                    {" "}
                    <em>{r.badge}</em>
                  </>
                )}
              </b>{" "}
              <span>{r.allowance}</span>
            </span>{" "}
            <span className={x.rowPrice}>
              <b>{r.price}</b>
              {r.per}
            </span>
          </button>
        ))}
      </div>
      <StartLink variant="ink" plan={picked} label={action} className={x.offerGo} />
      <p className={x.then} data-offer-then="">
        {row.then}
      </p>
    </div>
  );
}
