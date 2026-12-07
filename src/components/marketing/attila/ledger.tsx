import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { LEDGER, LEDGER_COUNTED, timesOf, type LedgerRow } from "./ledger-data";

/** How many posts the page shows: the top of the ledger, enough to check, short enough for a phone. */
export const LEDGER_SHOWN = 3;
import { count, SCALE, short, spoken } from "./scale";
import { WORDS } from "./words";

/** One post: how it opens, then its three numbers (each with its name under it) and the way to the post itself. */
function Row({ row }: { row: LedgerRow }) {
  const { cols, times, see, seeLabel } = WORDS.ledger;
  return (
    <li>
      <q>{row.hook}</q>
      <dl>
        <div>
          <dt>{cols.followers}</dt>
          <dd>{count(row.followers)}</dd>
        </div>
        <div>
          <dt>{cols.views}</dt>
          <dd>{short(row.views)}</dd>
        </div>
        <div data-times="">
          <dt>{cols.times}</dt>
          <dd>{times(count(timesOf(row)))}</dd>
        </div>
      </dl>
      <a href={row.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={seeLabel(row.hook)}>
        {see}
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M5 11 11 5M6 5h5v5" />
        </svg>
      </a>
    </li>
  );
}

/**
 * The ledger: real posts from the library, as proof it holds what the page says. The headline is the first row's own
 * numbers; every row links to the public post, so a visitor can check it. No creator is named in the page's words
 * and none is shown as a user: the note under the list says so. `rows` is for a test; the page passes nothing.
 */
export function Ledger({ rows = LEDGER.slice(0, LEDGER_SHOWN) }: { rows?: readonly LedgerRow[] }) {
  const first = rows[0];
  if (!first) return null;
  const w = WORDS.ledger;
  return (
    <section id="library" className={cn(styles.sec, styles.ledger)} aria-labelledby="attila-library">
      <div className={styles.ledgerHead}>
        <h2 id="attila-library" className={styles.h2}>
          {w.title(count(first.followers), spoken(first.views))}
        </h2>
        <p className={styles.ledgerLib}>{w.library(count(SCALE.videos), short(SCALE.views))}</p>
      </div>
      <ul className={styles.ledgerList}>
        {rows.map((row) => (
          <Row key={row.url} row={row} />
        ))}
      </ul>
      <p className={styles.ledgerNote}>{w.note(LEDGER_COUNTED)}</p>
    </section>
  );
}
