"use client";

import { useSyncExternalStore } from "react";

import { firstPick } from "../price-words";

/*
 * The plan picked on the offer card (offer-card.tsx) lives in one place: `data-plan` on the price section. The server
 * renders the first pick there; the card's rows read it and write it, and a write tells every reader to read again.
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
