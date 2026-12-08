import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { Face, initialsOf, MockTag, OUT, PlatformMark } from "./proof-parts";
import { RESULTS, type ResultEntry } from "./proof-data";
import { shown } from "./proof-gate";
import { ResultsDots } from "./results-dots";
import x from "./sections.module.css";
import { WORDS } from "./words";

/** The days the title can say for every card: the one number when they all share it; otherwise none. */
export function titleDays(list: readonly ResultEntry[]): number | null {
  const days = new Set(list.map((e) => e.days));
  return days.size === 1 ? [...days][0]! : null;
}

/**
 * One side of the pair (VolumeReel's "Viral post | VolumeReel" pair, owner 2026-12-08): a tall card, its moment in a
 * chip at the top ("Before · Sep 2"), the creator's own screenshot (real) or a plain stand-in drawn from the counts (a
 * mock: a face, the handle, a few empty tiles; no platform's look is copied), and at its foot the figure that changed,
 * large, with what it measures. The After card has the brighter edge.
 */
function Pane({ e, when }: { e: ResultEntry; when: "before" | "after" }) {
  const w = WORDS.results;
  const after = when === "after";
  const date = after ? e.afterDate : e.beforeDate;
  const label = after ? w.after : w.before;
  return (
    <figure className={x.pane} data-when={when}>
      {e.shots ? (
        // eslint-disable-next-line @next/next/no-img-element -- the creator's own screenshot, shown as it is
        <img className={x.paneShot} src={e.shots[when]} alt={w.shot(e.handle, label, date)} loading="lazy" decoding="async" fetchPriority="low" />
      ) : (
        <span className={x.paneArt} role="img" aria-label={w.shot(e.handle, label, date)}>
          <Face initials={initialsOf(e.name)} size={40} />
          <small>{e.handle}</small>
          <span className={x.paneGrid} aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((k) => (
              <i key={k} />
            ))}
          </span>
        </span>
      )}
      <figcaption className={x.paneT}>{`${label} · ${date}`}</figcaption>
      <p className={x.paneN}>
        <b>{after ? e.after : e.before}</b> <span>{e.measure}</span>
      </p>
    </figure>
  );
}

/** One creator: the pair, before and after, then who they are, in one line. */
function Card({ e, i, n }: { e: ResultEntry; i: number; n: number }) {
  const w = WORDS.results;
  return (
    <li className={x.rc} data-mock={e.mock ? "" : undefined} aria-label={w.card(i + 1, n)} data-result="">
      <div className={x.pair}>
        <Pane e={e} when="before" />
        <Pane e={e} when="after" />
      </div>
      <div className={x.rwho}>
        <PlatformMark name={e.platform} className={x.pm} />
        {/* the name alone: the @ is on both cards above */}
        <b>{e.name}</b>
        {e.mock && <MockTag />}
        {/* a mock has no account to open (its url is "#"): no dead link on an example (clean-UX pass 2026-12-08) */}
        {!e.mock && (
          <a className={x.see} href={e.url} target="_blank" rel="noopener noreferrer nofollow">
            {w.see}
            {OUT}
          </a>
        )}
      </div>
    </li>
  );
}

/**
 * Results (owner 2026-12-08, after VolumeReel's "These reactions already went viral."): the headline centred, then per
 * creator the same account side by side, before and after, as two tall cards. On a phone the creators sit in a row you
 * swipe (swipe only, nothing moves by itself), the next peeking, dots under them saying where you are; from 1024 px
 * they stand side by side. Only entries a visitor may see (proof-gate.ts): with none, the section is not drawn.
 * `entries` and `allowMock` are for tests.
 */
export function Results({ entries = RESULTS, allowMock }: { entries?: readonly ResultEntry[]; allowMock?: boolean } = {}) {
  const list = shown(entries, allowMock);
  if (list.length === 0) return null;
  const w = WORDS.results;
  return (
    <section id="results" className={cn(x.psec, x.rsec, styles.ink)} data-ink="" aria-labelledby="attila-results">
      <div className={x.pIn}>
        <h2 id="attila-results" className={styles.h2}>
          {w.title} <span className={styles.dim}>{w.titleEnd(titleDays(list))}</span>
        </h2>
        <ol className={x.row} aria-label={w.cards} data-results="">
          {list.map((e, i) => (
            <Card key={e.handle} e={e} i={i} n={list.length} />
          ))}
        </ol>
        {list.length > 1 && <ResultsDots n={list.length} />}
      </div>
    </section>
  );
}
