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
 * A profile screenshot: the creator's own (real), or a plain stand-in drawn from the counts (a mock): a face, the
 * follower count, a few empty tiles. No platform's look is copied.
 */
function Shot({ e, when }: { e: ResultEntry; when: "before" | "after" }) {
  const w = WORDS.results;
  const date = when === "before" ? e.beforeDate : e.afterDate;
  const name = w.shot(e.handle, when === "before" ? w.before : w.after, date);
  if (e.shots) {
    // eslint-disable-next-line @next/next/no-img-element -- the creator's own screenshot, shown as it is
    return <img className={x.shot} src={e.shots[when]} alt={name} loading="lazy" decoding="async" fetchPriority="low" />;
  }
  const followers = e.profile?.[when][1] ?? "";
  return (
    <span className={cn(x.shot, x.shotArt)} role="img" aria-label={name}>
      <Face initials={initialsOf(e.name)} size={26} />
      <b className={x.shotN}>{followers}</b>
      <span className={x.shotGrid} aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <i key={k} />
        ))}
      </span>
    </span>
  );
}

/** One creator, before and after: who, the change in one big figure, their two screenshots, two more figures, the link. */
function Card({ e, i, n }: { e: ResultEntry; i: number; n: number }) {
  const w = WORDS.results;
  return (
    <li className={x.rc} data-mock={e.mock ? "" : undefined} aria-label={w.card(i + 1, n)} data-result="">
      <div className={x.who}>
        <Face src={e.face} initials={initialsOf(e.name)} size={40} />
        <span>
          <b>{e.name}</b> <span>{e.handle}</span>
        </span>
        {e.mock && <MockTag />}
        <PlatformMark name={e.platform} className={x.pm} />
      </div>
      <p className={x.measure}>{e.measure}</p>
      <p className={x.big}>
        <span>{e.before}</span>{" "}
        <svg viewBox="0 0 16 16" role="img" aria-label="to">
          <path d="M3 8h9.5M8.5 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>{" "}
        <b>{e.after}</b>
      </p>
      <div className={x.shots}>
        <figure>
          <figcaption>{`${w.before} · ${e.beforeDate}`}</figcaption>
          <Shot e={e} when="before" />
        </figure>
        <figure>
          <figcaption className={x.on}>{`${w.after} · ${e.afterDate}`}</figcaption>
          <Shot e={e} when="after" />
        </figure>
      </div>
      <ul className={x.stats}>
        {e.stats.slice(0, 2).map((s) => (
          <li key={s.label}>
            <b>{s.figure}</b> <span>{s.label}</span>
          </li>
        ))}
      </ul>
      <a className={x.see} href={e.url} target="_blank" rel="noopener noreferrer nofollow">
        {w.see}
        {OUT}
      </a>
    </li>
  );
}

/**
 * Results: one card per creator, the same account before and after. On a phone they sit in a row you swipe (owner
 * 2026-12-08: swipe only, nothing moves by itself), the next card peeking, dots under them saying where you are; from
 * 1024 px they stand side by side. Only entries a visitor may see (proof-gate.ts): with none, the section is not drawn.
 * `entries` and `allowMock` are for tests.
 */
export function Results({ entries = RESULTS, allowMock }: { entries?: readonly ResultEntry[]; allowMock?: boolean } = {}) {
  const list = shown(entries, allowMock);
  if (list.length === 0) return null;
  const w = WORDS.results;
  return (
    <section id="results" className={cn(x.psec, styles.ink)} data-ink="" aria-labelledby="attila-results">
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
        <p className={x.note}>{w.note}</p>
      </div>
    </section>
  );
}
