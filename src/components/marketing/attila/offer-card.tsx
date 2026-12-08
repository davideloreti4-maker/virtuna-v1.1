"use client";

import { useRef, useSyncExternalStore, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import { setPick, usePlanPick } from "./price/plan-pick";
import type { LandingPlanId, OfferCardWords } from "./price-words";
import { count, datasetAt, SCALE } from "./scale";
import x from "./sections.module.css";
import { StartLink } from "./start-link";
import { WORDS } from "./words";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/* the dataset now (scale.ts datasetAt), the same live figure as the hero's counter: the counted figure on the server
   and through hydration, then the figure now, checked once a second */
const tick = (cb: () => void) => {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
};
function useDatasetNow(): string {
  return useSyncExternalStore(tick, () => count(datasetAt(Date.now())), () => count(SCALE.dataset));
}

const CHECK = (
  <svg className={x.check} viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3.5 8.4 6.6 11.4 12.6 4.8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * The offer card (offer.tsx): the dollar and its days first, what follows in one sentence (it names the plan picked
 * below), what the dollar gets, then the monthly plans as rows (Pro picked first, "Best value"), one $1 button for the
 * picked plan. The rows are a radio group (arrow keys move the pick); the pick is the page's one (price/plan-pick.tsx),
 * so the compare table under the card shows the same plan. Every price is pricing's (price-words.ts `card`).
 */
export function OfferCard({ card, action }: { card: OfferCardWords; action: string }) {
  const ids = card.rows.map((r) => r.id);
  const picked = (usePlanPick(ids) as LandingPlanId) ?? card.first;
  const row = card.rows.find((r) => r.id === picked) ?? card.rows[0]!;
  const dataset = useDatasetNow();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const w = WORDS.offer.card;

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
      <p className={x.then} data-offer-then="">
        {row.then}
      </p>
      <ul className={x.gets}>
        {card.gets.map((g) => (
          <li key={g}>
            {CHECK}
            {g}
          </li>
        ))}
        <li>
          {CHECK}
          <span>
            <span className={x.num}>{dataset}</span> {w.library}
          </span>
        </li>
        <li>
          {CHECK}
          {w.make}
        </li>
      </ul>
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
    </div>
  );
}
