"use client";

import { useRef, useSyncExternalStore, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import p from "../price.module.css";
import { firstPick } from "../price-words";
import { WORDS } from "../words";

/** Arrow keys along the choices: right and down go on, left and up go back (the radio group pattern), wrapping. */
const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/*
 * The pick lives in one place: `data-plan` on the price section. The server renders the first pick there, the cards'
 * and the compare table's CSS key on it, and every switcher reads it from there and writes it there. A write tells the
 * other switchers to read again, so the cards' switcher and the table's can never disagree.
 */
const readers = new Set<() => void>();
const section = () => document.getElementById("price");

function subscribe(read: () => void) {
  readers.add(read);
  return () => readers.delete(read);
}

export function setPick(id: string): void {
  const s = section();
  if (!s || s.dataset.plan === id) return;
  s.dataset.plan = id;
  for (const read of readers) read();
}

/** The plan picked on the page, live, and the way to pick another (the offer card's rows and the table's switcher
    share it). Before hydration and on the server: the first pick, as the server rendered it. */
export function usePlanPick(ids: readonly string[]): string {
  const first = firstPick(ids);
  return useSyncExternalStore(subscribe, () => section()?.dataset.plan ?? first, () => first);
}

/**
 * A phone's plan switcher (prototype d10/bottom `.sw` above the cards, `.ct-sw` above the compare table; page.js
 * `pickPlan`): one choice per card in the cards' order (Creator, Pro, Studio; four with the year), Pro picked first.
 * The choices share the width equally and each is a 44 px target. Below 1024 px the cards (price.module.css) and the
 * compare table show the picked plan alone, each keyed on the card's id (`[data-plan="studio"]` among them); from
 * 1024 px everything shows and the switchers hide. `label` names the group for screen readers (the cards' one by
 * default); `className` sizes it where it stands.
 */
export function PlanPick({
  ids,
  names,
  label = WORDS.offer.plans.pick,
  className,
}: {
  ids: readonly string[];
  names: readonly string[];
  label?: string;
  className?: string;
}) {
  const first = firstPick(ids);
  // the server's markup and hydration use the server's first pick, the same one it rendered on the section
  const picked = useSyncExternalStore(subscribe, () => section()?.dataset.plan ?? first, () => first);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const pick = (i: number, focus: boolean) => {
    setPick(ids[i]!);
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
    <div className={cn(p.pick, className)} role="radiogroup" aria-label={label}>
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
