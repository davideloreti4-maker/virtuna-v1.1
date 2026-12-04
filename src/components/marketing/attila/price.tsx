import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import p from "./price.module.css";
import { priceWords } from "./price-words";
import { StartLink } from "./start-link";
import { WORDS } from "./words";

/** The six line icons of "Everything in Attila", in the order of WORDS.offer.items (prototype s5.html #price). */
const ICONS: readonly ReactNode[] = [
  <>
    <circle cx="9" cy="8.5" r="3" />
    <path d="M3.5 19.5c.7-3.3 2.9-5 5.5-5s4.8 1.7 5.5 5" />
    <circle cx="16.8" cy="9.6" r="2.3" />
    <path d="M15.6 14.3c2.4.1 4.2 1.7 4.9 4.4" />
  </>,
  <>
    <path d="M3 5.5h4.5c1.6 0 2 7.2 4.2 8.2 1.8.8 6 .9 9.3.9" />
    <path d="M3 19.5h18" />
    <path d="M7.6 9.6v6.3" strokeDasharray="1.4 2.2" />
  </>,
  <>
    <path d="M3 17l5.5-5.5 4 4L20.5 7.5" />
    <path d="M14.5 7.5h6v6" />
  </>,
  <>
    <path d="M4.5 9h12.5l-3-3" />
    <path d="M19.5 15H7l3 3" />
  </>,
  <>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="3.6" />
    <circle cx="12" cy="12" r=".9" fill="currentColor" />
  </>,
  <>
    <path d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7.5L7 20v-3.5H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z" />
    <path d="M8 10.5h8M8 13.5h5" />
  </>,
];

/**
 * The offer: the trial card, the shared list, what hiring the same costs, and the reminder once it is real.
 * Interim (landing refine, Task 4): the card shows the trial and its terms only; Task 5 replaces it with the plan cards
 * from `priceWords().plans`.
 */
export function Price() {
  const w = priceWords();
  const { offer } = WORDS;
  return (
    <section id="price" className={styles.sec} aria-labelledby="attila-price">
      <h2 id="attila-price" className={cn(styles.h2, p.title)}>
        {w.offerTitle}
      </h2>

      <div className={cn(p.cards, p.one)}>
        <article className={cn(p.card, p.monthly)} data-price-card="">
          <span className={p.tab}>{offer.startHere}</span>
          <p className={p.price}>
            <b>{w.trialPrice}</b>
          </p>
          <p className={p.then}>{w.trialLine}</p>
          <StartLink variant="cream" className={p.btn} />
        </article>
      </div>
      <p className={p.free}>{w.underCards}</p>

      <div className={p.ev}>
        <h3>{offer.everything}</h3>
        <ul>
          {offer.items.map((it, i) => (
            <li key={it.title}>
              <svg
                className={p.evI}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {ICONS[i]}
              </svg>
              <b>{it.title}</b>
              <span>{it.line}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className={p.pay}>
        <h3 id="attila-cost">{offer.costTitle}</h3>
        <div className={p.payT} role="table" aria-labelledby="attila-cost">
          {offer.cost.map((c) => (
            <div key={c.what} role="row">
              <span role="cell">{c.what}</span>
              <b role="cell">{c.price}</b>
            </div>
          ))}
          <div role="row" className={p.us}>
            <span role="cell">{offer.costLastName}</span>
            <b role="cell">{w.costLast}</b>
          </div>
        </div>
      </div>

      {w.reminder && (
        <p className={p.reminder}>
          <b>{w.reminder.title}</b> {w.reminder.line}
        </p>
      )}
    </section>
  );
}
