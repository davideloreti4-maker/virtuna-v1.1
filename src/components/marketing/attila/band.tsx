import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { WORDS } from "./words";

/**
 * The ink band under the hero's window: the example's label, nothing else. Its two cards (everyone else against
 * Attila) retold the hero's story and the logo wall went with them (owner page sketch round 2, 2026-12-08); the $1
 * button under the phone window went too (owner 2026-12-08: one button in the hero, room around it).
 */
export function Band() {
  return (
    <section id="why" className={cn(styles.band, styles.ink)} data-ink="" aria-label={WORDS.hero.example}>
      <div className={styles.bandIn}>
        <p className={styles.note}>{WORDS.hero.example}</p>
      </div>
    </section>
  );
}
