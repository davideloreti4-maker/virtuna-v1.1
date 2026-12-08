import { MockTag } from "./proof-parts";
import { REMIXERS, type RemixerEntry } from "./proof-data";
import { shown } from "./proof-gate";
import x from "./sections.module.css";
import { WORDS } from "./words";

/** The eye before a count of views (the app's views glyph, drawn small). */
const EYE = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" strokeWidth="2" />
    <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
);

/**
 * Under the hero's button (owner 2026-12-08, VolumeReel's strip of viral posts, kept as quiet as Sandcastles' hero):
 * "Creators using the remix method", then a row of their viral videos you swipe, each with its views and its creator's
 * @. In the first phone screen, so its covers are lazy and low priority and never the largest paint (they are 104 px
 * wide; the headline stays the LCP). Only entries a visitor may see (proof-gate.ts): with none, nothing is drawn.
 * The covers do not link out. `entries` and `allowMock` are for tests.
 */
export function Remixers({ entries = REMIXERS, allowMock }: { entries?: readonly RemixerEntry[]; allowMock?: boolean } = {}) {
  const list = shown(entries, allowMock);
  if (list.length === 0) return null;
  const w = WORDS.remixers;
  const mock = list.some((e) => e.mock);
  return (
    <div className={x.rmx} data-remixers="" data-mock={mock ? "" : undefined}>
      <p className={x.rmxT} id="attila-remixers">
        {w.title}
        {mock && <MockTag />}
      </p>
      <ul className={x.rmxRow} aria-labelledby="attila-remixers">
        {list.map((e) => (
          <li key={e.handle} aria-label={`${e.handle}, ${w.views(e.views)}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a 104 px cover in the first screen: lazy, low priority */}
            <img src={e.poster} alt="" width={104} height={185} loading="lazy" decoding="async" fetchPriority="low" />
            <span className={x.rmxW} aria-hidden="true">
              <b>
                {EYE}
                {e.views}
              </b>
              <small>{e.handle}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
