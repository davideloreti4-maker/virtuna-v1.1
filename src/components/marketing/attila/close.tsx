import { MavenMark } from "@/components/brand/maven-logo";
import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { priceWords } from "./price-words";
import { StartLink } from "./start-link";
import { WORDS } from "./words";

/**
 * The close: one ink band, the coral mark, three short lines, and the button alone (owner 2026-12-08: no handle field,
 * no "then from $49 a month" line, no "built free before you pay" line). The button is ONE element, `closeGo`, so the
 * funnel's handle field (feat/funnel-v2) can take its place whole.
 */
export function Close() {
  const [l2, l3] = WORDS.close.titleEnd(priceWords().trialPrice);
  return (
    <section className={cn(styles.close, styles.ink)} data-ink="" aria-labelledby="attila-close">
      <div className={styles.closeIn}>
        <span className={styles.closeMark}>
          <MavenMark size={44} />
        </span>
        <h2 id="attila-close">
          {WORDS.close.title}{" "}
          <span className={styles.dim}>
            {l2} {l3}
          </span>
        </h2>
        <StartLink variant="cream" className={styles.closeGo} />
      </div>
    </section>
  );
}
