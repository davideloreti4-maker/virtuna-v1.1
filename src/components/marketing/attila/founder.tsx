import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { Face, MockTag } from "./proof-parts";
import { FOUNDER, type FounderEntry } from "./proof-data";
import { shown } from "./proof-gate";
import x from "./sections.module.css";
import { StripClips } from "./strip-clips";
import { WORDS } from "./words";

/**
 * The founder (owner 2026-12-08: the section stays): "I tested it on my own accounts first.", a face and a name, two
 * lines in their own words, three figures from their own accounts, then three of their posts, each its cover and its
 * clip over it (played on screen once the page has loaded: strip-clips.tsx). Only an entry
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
        {/* their posts, back (owner 2026-12-08: "bring back the post grid on founder"): three covers, each with its views */}
        <ul className={x.fposts}>
          {e.posts.map((post, i) => (
            <li key={`${post.handle}-${i}`}>
              {post.img && (
                // eslint-disable-next-line @next/next/no-img-element -- the founder's own post's cover; lazy
                <img src={post.img} alt="" loading="lazy" decoding="async" fetchPriority="low" />
              )}
              {post.video && <video data-src={post.video} muted playsInline loop preload="none" aria-hidden="true" />}
              <span>
                <b>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
                  </svg>
                  {post.views}
                </b>{" "}
                <small>{post.handle}</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <StripClips root="#founder" />
    </section>
  );
}
