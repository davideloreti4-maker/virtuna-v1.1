import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { SMALLEST } from "./ledger-data";
import { priceWords } from "./price-words";
import { count, spoken } from "./scale";
import { WORDS } from "./words";

/**
 * Questions: native <details> (no script), the first one open at rest. Each row ends in a round toggle: a plus that
 * turns to a cross on an ink disc when open. The answer opens in 0.42 s and fades in where the browser can animate it
 * (landing.module.css); elsewhere, and under reduced motion, it just opens. The small-account answer quotes the
 * ledger's smallest account (ledger-data.ts); the third question is the price's.
 */
export function Questions() {
  const p = priceWords();
  const { first, items: rest, small } = WORDS.questions;
  /* in the order a visitor asks: what happens, can it be right, what it costs after, "my account is small", the rest */
  const items = [
    ...first,
    { q: p.afterTrialQuestion, a: p.afterTrialAnswer },
    { q: small.q, a: small.a(count(SMALLEST.followers), spoken(SMALLEST.views)) },
    ...rest,
  ];
  return (
    <section id="questions" className={cn(styles.sec, styles.qa)} aria-labelledby="attila-questions">
      <h2 id="attila-questions" className={styles.h2}>
        {WORDS.questions.title}
      </h2>
      <div className={styles.qaList}>
        {items.map((it, i) => (
          <details key={it.q} open={i === 0}>
            <summary>
              {it.q}
              <i className={styles.toggle} aria-hidden="true" />
            </summary>
            <p>{it.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
