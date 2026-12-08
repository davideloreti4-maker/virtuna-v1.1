import { cn } from "@/lib/utils";

import { Face, MockTag } from "./proof-parts";
import { RATING, type RatingEntry } from "./proof-data";
import { shown } from "./proof-gate";
import x from "./sections.module.css";
import { WORDS } from "./words";

/**
 * OFF THE PAGE for now (owner 2026-12-08: "remove the review pill for now"); it returns under the hero's button, in
 * hero.tsx, once RATING in proof-data.ts holds a real rating with its source.
 *
 * The first proof a visitor sees, right under the hero's $1 button, in the first phone screen (owner 2026-12-08: "place
 * some proof further up"). Sandcastles' pill (a few faces, then the trust line) in VolumeReel's place (beside the main
 * button): the creators' faces, five stars, the score, how many reviews and where they are read (a link to them once
 * real). Only an entry a visitor may see (proof-gate.ts): with none, nothing is drawn.
 */
export function Trust({ entries = RATING, allowMock, className }: { entries?: readonly RatingEntry[]; allowMock?: boolean; className?: string }) {
  const e = shown(entries, allowMock)[0];
  if (!e) return null;
  const w = WORDS.trust;
  const line = w.line(e.score, e.count, e.source);
  const body = (
    <>
      <span className={x.faces} aria-hidden="true">
        {e.faces.slice(0, 3).map((f) => (
          <Face key={f.initials} src={f.src} initials={f.initials} size={24} />
        ))}
      </span>
      <svg className={x.stars} viewBox="0 0 84 16" role="img" aria-label={w.stars}>
        {[0, 1, 2, 3, 4].map((k) => (
          <path key={k} transform={`translate(${k * 17} 0)`} d="M8 1.2l2.1 4.3 4.7.7-3.4 3.3.8 4.7L8 12l-4.2 2.2.8-4.7L1.2 6.2l4.7-.7z" />
        ))}
      </svg>
      <span>{line}</span>
      {e.mock && <MockTag />}
    </>
  );
  return (
    <p className={cn(x.trust, className)} data-trust="" data-mock={e.mock ? "" : undefined}>
      {e.url ? (
        <a href={e.url} target="_blank" rel="noopener noreferrer nofollow">
          {body}
        </a>
      ) : (
        <span>{body}</span>
      )}
    </p>
  );
}
