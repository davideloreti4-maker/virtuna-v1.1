import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { MockTag, OUT, PlatformMark } from "./proof-parts";
import { RESULTS, type ResultEntry } from "./proof-data";
import { shown } from "./proof-gate";
import { ResultsDots } from "./results-dots";
import x from "./sections.module.css";
import { StripClips } from "./strip-clips";
import { WORDS } from "./words";

/**
 * One of the pair (VolumeReel's "Viral post | VolumeReel" pair, owner 2026-12-08): a tall 9:16 card, which video it is
 * in a chip at the top ("Posted on a guess", "Tested first"), the post's own picture (real) or a drawn stand-in (no
 * picture: a play mark and two caption bars), its clip over the picture where it has one, and at its foot its views,
 * large. A mock's picture and clip are a drawn loop (scripts/landing-mock-result-loops.mjs; owner 2026-12-08: "add mock
 * videos", faceless): soft light, no face, no footage, no real post. The tested one has the brighter edge and the full
 * tone.
 */
function Pane({ e, which }: { e: ResultEntry; which: "guessed" | "tested" }) {
  const w = WORDS.results;
  const v = e[which];
  const label = which === "tested" ? w.tested : w.guessed;
  const name = w.video(e.handle, label, v.views);
  return (
    <figure className={x.pane} data-which={which}>
      {v.poster ? (
        // eslint-disable-next-line @next/next/no-img-element -- the creator's own post, shown as it is
        <img className={x.paneShot} src={v.poster} alt={name} loading="lazy" decoding="async" fetchPriority="low" />
      ) : (
        <span className={x.paneArt} role="img" aria-label={name}>
          <i className={x.panePlay} />
          <i className={x.paneBar} />
          <i className={x.paneBar} />
        </span>
      )}
      {/* its clip over the picture: fetched once the page has loaded, playing muted while on screen (strip-clips.tsx) */}
      {v.video && <video className={x.paneClip} data-src={v.video} muted playsInline loop preload="none" aria-hidden="true" />}
      <figcaption className={x.paneT}>{label}</figcaption>
      <p className={x.paneN}>
        <b>{v.views}</b> <span>{w.views}</span>
      </p>
    </figure>
  );
}

/** One creator: the pair, the guessed video then the tested one, then who they are, in one line. */
function Card({ e, i, n }: { e: ResultEntry; i: number; n: number }) {
  const w = WORDS.results;
  return (
    <li className={x.rc} data-mock={e.mock ? "" : undefined} aria-label={w.card(i + 1, n)} data-result="">
      <div className={x.pair}>
        <Pane e={e} which="guessed" />
        <Pane e={e} which="tested" />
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
 * Results (owner 2026-12-08, after VolumeReel's "These reactions already went viral."): "Same creator. Only one was
 * tested first.", centred, then per creator two of their videos side by side as two tall cards: the one posted on a
 * guess (a few hundred views) and the one tested first (millions). On a phone the creators sit in a row you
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
          {w.title} <span className={styles.dim}>{w.titleEnd}</span>
        </h2>
        <ol className={x.row} aria-label={w.cards} data-results="">
          {list.map((e, i) => (
            <Card key={e.handle} e={e} i={i} n={list.length} />
          ))}
        </ol>
        {list.length > 1 && <ResultsDots n={list.length} />}
      </div>
      <StripClips root="[data-results]" />
    </section>
  );
}
