import { MavenMark } from "@/components/brand/maven-logo";
import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { priceWords } from "./price-words";
import { HandleStart } from "./handle-start";
import { WORDS } from "./words";

/** The close: one ink band, the coral mark, the headline, the line, the handle field with the action, the terms under it. */
export function Close() {
  return (
    <section className={cn(styles.close, styles.ink)} data-ink="" aria-labelledby="attila-close">
      <div className={styles.closeIn}>
        <span className={styles.closeMark}>
          <MavenMark size={44} />
        </span>
        <h2 id="attila-close">{WORDS.close.title}</h2>
        <p className={styles.closeLine}>{WORDS.close.line(priceWords().trialPrice)}</p>
        <div className={styles.closeGo}>
          <HandleStart variant="cream" where="close" />
        </div>
        <p className={styles.micro}>{priceWords().underClose}</p>
      </div>
    </section>
  );
}
