import { MavenMark } from "@/components/brand/maven-logo";
import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { priceWords } from "./price-words";
import { StartLink } from "./start-link";
import { WORDS } from "./words";

/** The close: one ink band, the coral mark, the headline, the line, the cream action and the line under it. */
export function Close() {
  return (
    <section className={cn(styles.close, styles.ink)} data-ink="" aria-labelledby="attila-close">
      <div className={styles.closeIn}>
        <span className={styles.closeMark}>
          <MavenMark size={44} />
        </span>
        <h2 id="attila-close">{WORDS.close.title}</h2>
        <p className={styles.closeLine}>{WORDS.close.line}</p>
        <div className={styles.closeGo}>
          <StartLink variant="cream" />
        </div>
        <p className={styles.micro}>{priceWords().underClose}</p>
      </div>
    </section>
  );
}
