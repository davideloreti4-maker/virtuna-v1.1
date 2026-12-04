"use client";

import { useRef, useState, type KeyboardEvent } from "react";

import p from "../price.module.css";
import { firstPick } from "../price-words";
import { WORDS } from "../words";

/** Arrow keys along the choices: right and down go on, left and up go back (the radio group pattern), wrapping. */
const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * The phone's plan switcher (prototype d10/bottom `.sw`, page.js `pickPlan`): one choice per plan card, Pro first. It
 * puts the pick on the price section (`#price[data-plan]`), where the cards (price.module.css) and the compare table
 * show that plan alone below 1024 px. The section carries the same first pick from the server, so the page shows Pro
 * before this runs. Hidden from 1024 px, where every card shows.
 */
export function PlanPick({ ids, names }: { ids: readonly string[]; names: readonly string[] }) {
  const [picked, setPicked] = useState(() => firstPick(ids));
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const pick = (i: number, focus: boolean) => {
    const id = ids[i]!;
    setPicked(id);
    const section = buttons.current[i]?.closest<HTMLElement>("#price");
    if (section) section.dataset.plan = id;
    if (focus) buttons.current[i]?.focus();
  };
  const onKey = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const d = STEP[e.key];
    if (!d) return;
    e.preventDefault();
    pick((i + d + ids.length) % ids.length, true);
  };

  if (ids.length < 2) return null;
  return (
    <div className={p.pick} role="radiogroup" aria-label={WORDS.offer.plans.pick}>
      {ids.map((id, i) => (
        <button
          key={id}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={id === picked}
          tabIndex={id === picked ? 0 : -1}
          onClick={() => pick(i, false)}
          onKeyDown={onKey(i)}
        >
          {names[i]}
        </button>
      ))}
    </div>
  );
}
