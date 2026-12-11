"use client";

import { useRef, useState, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { handleOf } from "./ledger-data";
import { REMIXERS, type RemixClip } from "./remixers-data";
import { short } from "./scale";
import x from "./sections.module.css";
import { StripClips } from "./strip-clips";
import { WORDS } from "./words";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** The eye before a count of plays. */
const EYE = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" strokeWidth="2" />
    <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
);

/**
 * One side of the pair: the post's clip over its still, and on it, strongly, which side it is and its plays in a chip
 * at the top (VolumeReel's "Viral post · 861K views"): the viral post's chip dark, the remix's in the page's cream.
 * Its @ at the foot. The side opens its post.
 */
function Side({ clip, label, which }: { clip: RemixClip; label: string; which: "original" | "remix" }) {
  const handle = handleOf(clip);
  const plays = short(clip.plays);
  return (
    <a className={x.rmSide} data-which={which} href={clip.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={WORDS.remixers.see(handle, label, plays)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the clip's first frame, lazy, far below the first screen */}
      <img src={clip.img} alt="" width={160} height={267} loading="lazy" decoding="async" fetchPriority="low" />
      <video data-src={clip.video} muted playsInline loop preload="none" aria-hidden="true" />
      <span className={x.rmChip} aria-hidden="true">
        <b>{label}</b>
        <span>
          {EYE}
          {plays}
        </span>
      </span>
      <span className={x.rmAt} aria-hidden="true">
        {handle}
      </span>
    </a>
  );
}

/**
 * Creators printing views by remixing (owner 2026-12-08: "remixing viral videos is working for all kind of creators";
 * VolumeReel's "Viral post | remake" pair, with the videos playing, and its switcher). The headline, then the creator
 * picked (their name, their followers) and the viral post they remade beside their remake, both playing muted while on
 * screen (strip-clips.tsx), each its side and plays in a strong chip and its @, opening the post; under them the
 * switcher, a small frame of each creator's remix with its plays. Real public posts (remixers-data.ts), drawn
 * everywhere; nobody here is shown as a user of Attila. The tabs are a tab list (arrow keys); the server draws every
 * pair, the others hidden, and a hidden pair fetches nothing.
 */
export function Remixers() {
  const w = WORDS.remixers;
  const [on, setOn] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const d = STEP[e.key];
    if (!d) return;
    e.preventDefault();
    const next = (i + d + REMIXERS.length) % REMIXERS.length;
    setOn(next);
    tabs.current[next]?.focus();
  };

  return (
    <section id="remixers" className={cn(x.psec, x.prsec)} aria-labelledby="attila-remixers" data-remixers="">
      <div className={x.pIn}>
        <h2 id="attila-remixers" className={styles.h2}>
          {w.title} <span className={styles.dim}>{w.titleEnd}</span>
        </h2>
        <p className={cn(styles.lede, x.rmLede)}>{w.lede}</p>
        {REMIXERS.map((r, i) => (
          <div
            key={r.id}
            id={`attila-rm-${r.id}-pair`}
            role="tabpanel"
            aria-labelledby={`attila-rm-${r.id}`}
            hidden={i !== on}
            className={x.rmPanel}
            data-remixer={r.id}
          >
            <p className={x.rmWho}>
              <b>{r.name}</b> {w.followers(short(r.followers))}
            </p>
            <div className={x.rmPair}>
              <Side clip={r.original} label={w.original} which="original" />
              <Side clip={r.remix} label={w.remix} which="remix" />
            </div>
          </div>
        ))}
        {/* the switcher under the pair (VolumeReel's): a creator's remix, small, its plays under it; the picked one ringed */}
        <div className={x.rmTabs} role="tablist" aria-label={w.tabs}>
          {REMIXERS.map((r, i) => (
            <button
              key={r.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`attila-rm-${r.id}`}
              aria-selected={i === on}
              aria-controls={`attila-rm-${r.id}-pair`}
              aria-label={w.tab(r.name, short(r.followers))}
              tabIndex={i === on ? 0 : -1}
              className={x.rmTab}
              onClick={() => setOn(i)}
              onKeyDown={onKey(i)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- the creator's remix, its first frame, 56 px wide */}
              <img src={r.remix.img} alt="" width={56} height={76} loading="lazy" decoding="async" fetchPriority="low" />
              <span aria-hidden="true">{short(r.remix.plays)}</span>
            </button>
          ))}
        </div>
      </div>
      <StripClips root="[data-remixers]" />
    </section>
  );
}
