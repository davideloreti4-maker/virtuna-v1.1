import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { priceWords } from "./price-words";
import { WORDS } from "./words";

/** Questions: native <details> (no script), the plus turns to a cross when one is open. The last one is about the price. */
export function Questions() {
  const p = priceWords();
  const items = [...WORDS.questions.items, { q: p.afterTrialQuestion, a: p.afterTrialAnswer }];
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
              <i className={styles.plus} aria-hidden="true" />
            </summary>
            <p>{it.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
