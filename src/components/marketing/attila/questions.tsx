import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { SMALLEST } from "./ledger-data";
import { priceWords } from "./price-words";
import { count, spoken } from "./scale";
import { WORDS } from "./words";

/**
 * Questions: native <details> (no script), closed at rest; each row ends in a round toggle, a plus that turns to a cross
 * on an ink disc when open. Five, in the order a visitor asks: what happens after the trial (pricing's), whether it can
 * really tell, "stealing", a small account (its numbers are the ledger's smallest account, ledger-data.ts), Instagram.
 */
export function Questions() {
  const p = priceWords();
  const { canItTell, stealing, small, instagram } = WORDS.questions;
  const items = [
    { q: p.afterTrialQuestion, a: p.afterTrialAnswer },
    canItTell,
    stealing,
    { q: small.q, a: small.a(count(SMALLEST.followers), spoken(SMALLEST.views)) },
    instagram,
  ];
  return (
    <section id="questions" className={cn(styles.sec, styles.qa)} aria-labelledby="attila-questions">
      <h2 id="attila-questions" className={styles.h2}>
        {WORDS.questions.title}
      </h2>
      <div className={styles.qaList}>
        {items.map((it) => (
          <details key={it.q}>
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
