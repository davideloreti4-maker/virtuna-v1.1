import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { WORDS } from "./words";

/**
 * How it works, said plainly: what the 1,000 viewers are built from, what a count on screen is, how the video is
 * watched, and what the simulation does not promise. Four short statements on hairlines, no picture: the panels above
 * already show it; this is the part a sceptical visitor reads.
 */
export function Method() {
  const { title, titleEnd, items } = WORDS.method;
  return (
    <section id="method" className={cn(styles.sec, styles.method)} aria-labelledby="attila-method">
      <p className={styles.label}>{WORDS.labels.method}</p>
      <h2 id="attila-method" className={styles.h2}>
        {title} <span className={styles.dim}>{titleEnd}</span>
      </h2>
      <ol className={styles.methodList}>
        {items.map((it) => (
          <li key={it.title}>
            <h3>{it.title}</h3>
            <p>{it.line}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
