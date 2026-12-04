import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { PROOF, type ProofEntry } from "./proof-data";
import { WORDS } from "./words";

/**
 * Proof: real creators only. While proof-data.ts is empty the section is not on the page at all (spec §3, row 6).
 * `entries` is for rendering it before the data exists (tests, a preview); the page passes nothing.
 */
export function Proof({ entries = PROOF }: { entries?: readonly ProofEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <section id="proof" className={cn(styles.proof, styles.ink)} data-ink="" aria-labelledby="attila-proof">
      <div className={styles.proofIn}>
        <h2 id="attila-proof" className={styles.h2}>
          {WORDS.proof.title}
        </h2>
        <div className={styles.proofQ}>
          {entries.map((e) => (
            <figure key={e.handle}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a 64 px face; Task 8 decides the image pipeline */}
              <img src={e.photo} alt="" width={80} height={80} loading="lazy" />
              <blockquote>{e.quote}</blockquote>
              <p className={styles.proofR}>
                <b>
                  {e.before} → {e.after}
                </b>
                {e.measure}
              </p>
              <figcaption>
                <b>{e.name}</b>
                <span>{e.handle}</span>
                <span>{e.platform}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
