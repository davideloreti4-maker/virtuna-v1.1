import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { Face, MockTag } from "./proof-parts";
import { FOUNDER, type FounderEntry } from "./proof-data";
import { shown } from "./proof-gate";
import x from "./sections.module.css";
import { WORDS } from "./words";

/**
 * The founder (owner 2026-12-08: the section stays): "I tested it on my own accounts first.", a face and a name, two
 * lines in their own words, three figures from their own accounts (their posts went in the clean-UX pass, 2026-12-08). Only an entry
 * a visitor may see (proof-gate.ts): with none, the section is not drawn. `entries` and `allowMock` are for tests.
 */
export function Founder({ entries = FOUNDER, allowMock }: { entries?: readonly FounderEntry[]; allowMock?: boolean } = {}) {
  const e = shown(entries, allowMock)[0];
  if (!e) return null;
  const w = WORDS.founder;
  return (
    <section id="founder" className={x.psec} aria-labelledby="attila-founder" data-mock={e.mock ? "" : undefined}>
      <div className={cn(x.pIn, x.fIn)}>
        <h2 id="attila-founder" className={styles.h2}>
          {w.title}
        </h2>
        <figure className={x.fCard} data-founder="">
          <figcaption className={x.who}>
            <Face src={e.photo} initials={e.initials} size={44} />
            <span>
              <b>{e.name}</b> <span>{e.role}</span>
            </span>
            {e.mock && <MockTag />}
          </figcaption>
          <blockquote className={x.fq}>{`“${e.quote}”`}</blockquote>
          <ul className={x.fstats}>
            {e.stats.map((s) => (
              <li key={s.label}>
                <b>{s.figure}</b> <span>{s.label}</span>
              </li>
            ))}
          </ul>
        </figure>
      </div>
    </section>
  );
}
