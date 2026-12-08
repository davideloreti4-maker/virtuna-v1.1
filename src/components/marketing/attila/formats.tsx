import { COVERS, COVERS_COUNTED } from "./cover-row-data";
import { handleOf } from "./ledger-data";
import { short } from "./scale";
import x from "./sections.module.css";
import { WORDS } from "./words";

/** The eye before a count of views. */
const EYE = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" strokeWidth="2" />
    <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
);

/**
 * Under the hero's button (owner 2026-12-08: a carousel of viral videos "with @ and views"; VolumeReel's strip of
 * viral posts, kept as quiet as Sandcastles' hero): "Formats that blew up", then a row you swipe of real posts from the
 * library (cover-row-data.ts), each with its views as counted and its creator's @ read from its link, and the line
 * that says where they come from and that their creators have nothing to do with Attila. Each cover opens its post.
 *
 * In the first phone screen, so its covers are lazy and low priority and never the largest paint (104 px wide; the
 * headline stays the LCP). Real data, not proof: it is drawn everywhere, production included.
 */
export function Formats() {
  const w = WORDS.formats;
  return (
    <div className={x.fmt} data-formats="">
      <p className={x.fmtT} id="attila-formats">
        {w.title}
      </p>
      <ul className={x.fmtRow} aria-labelledby="attila-formats">
        {COVERS.map((c) => {
          const handle = handleOf(c);
          const views = short(c.views);
          return (
            <li key={c.url}>
              <a href={c.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={w.see(handle, views)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a 104 px cover in the first screen: lazy, low priority */}
                <img src={c.img} alt="" width={104} height={185} loading="lazy" decoding="async" fetchPriority="low" />
                <span className={x.fmtW} aria-hidden="true">
                  <b>
                    {EYE}
                    {views}
                  </b>
                  <small>{handle}</small>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      <p className={x.fmtN}>{w.note(COVERS_COUNTED)}</p>
    </div>
  );
}
