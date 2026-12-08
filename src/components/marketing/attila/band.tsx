import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { StartLink } from "./start-link";
import { WORDS } from "./words";

/**
 * The ink band under the hero's window: the example's label and the $1 button under the phone window. Its two cards
 * (everyone else against Attila) retold the hero's story, and the logo wall went with them (owner page sketch round 2,
 * 2026-12-08: the creators' results right under it are the trust now).
 */
export function Band() {
  return (
    <section id="why" className={cn(styles.band, styles.ink)} data-ink="" aria-label={WORDS.hero.example}>
      <div className={styles.bandIn}>
        <p className={styles.note}>{WORDS.hero.example}</p>
        {/* phones: the action right under the window's fix (the floating bar hides while the window is on screen) */}
        <StartLink variant="ink" className={styles.noteGo} />
      </div>
    </section>
  );
}
