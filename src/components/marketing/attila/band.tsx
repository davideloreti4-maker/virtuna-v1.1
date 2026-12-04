import { Fragment } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { MARKS } from "./trust-marks";
import { WORDS } from "./words";

/** "a, b and c" */
function list(names: readonly string[]) {
  return names.map((n, i) => (
    <Fragment key={n}>
      {i === 0 ? " " : i === names.length - 1 ? " and " : ", "}
      <Mark name={n} />
    </Fragment>
  ));
}

function Mark({ name }: { name: string }) {
  const m = MARKS[name];
  return (
    <span>
      {m && (
        <svg className={styles.tm} viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" fillRule={m.evenOdd ? "evenodd" : undefined} d={m.d} />
        </svg>
      )}
      {name}
    </span>
  );
}

/** The ink band under the hero's window: the example's label, the trust line, and why now. */
export function Band() {
  const { why, trust } = WORDS;
  return (
    <section id="why" className={cn(styles.band, styles.ink)} data-ink="" aria-labelledby="attila-why">
      <div className={styles.bandIn}>
        <p className={styles.note}>{WORDS.hero.example}</p>
        <div className={styles.trust}>
          <p>
            {trust.reads}
            {list(trust.platforms)}
          </p>
          <p>
            {trust.builtOn}
            {list(trust.models)}
          </p>
        </div>
        <div className={styles.wn}>
          <h2 id="attila-why">{why.title}</h2>
          <p className={styles.wnLine}>{why.body}</p>
          <div className={styles.wt}>
            {why.rows.map((row, i) => (
              <div key={row.label} className={i === 0 ? styles.wtOld : styles.wtNew}>
                <p className={styles.wtH}>{row.label}</p>
                <ol>
                  {row.steps.map((s) => (
                    <li key={s}>
                      <b>{s}</b>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
