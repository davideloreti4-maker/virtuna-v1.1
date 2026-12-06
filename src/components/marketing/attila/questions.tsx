import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { priceWords } from "./price-words";
import { WORDS } from "./words";

/**
 * Questions: native <details> (no script), the first one open at rest. Each row ends in a round toggle: a plus that
 * turns to a cross on an ink disc when open. The answer opens in 0.42 s and fades in where the browser can animate it
 * (landing.module.css); elsewhere, and under reduced motion, it just opens. The last question is about the price.
 */
export function Questions() {
  const p = priceWords();
  const items = [...WORDS.questions.items, { q: p.afterTrialQuestion, a: p.afterTrialAnswer }];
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
