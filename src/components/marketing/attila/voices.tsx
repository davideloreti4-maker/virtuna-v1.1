import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { MockTag, OUT, PlatformMark } from "./proof-parts";
import { VOICES, type VoiceEntry } from "./proof-data";
import { shown } from "./proof-gate";
import x from "./sections.module.css";
import { VoicePlayer } from "./voice-card";
import { WORDS } from "./words";

/** One creator's own video, 9:16: the poster until a tap (voice-card.tsx), the result, their line, who, the post (a real one only). */
function Card({ e }: { e: VoiceEntry }) {
  const w = WORDS.voices;
  return (
    <li className={x.vc} data-mock={e.mock ? "" : undefined} data-voice="">
      {/* eslint-disable-next-line @next/next/no-img-element -- the video's first frame, under the player; lazy */}
      <img className={x.poster} src={e.poster} alt="" loading="lazy" decoding="async" fetchPriority="low" />
      <i className={x.vshade} aria-hidden="true" />
      <VoicePlayer e={{ video: e.video, captions: e.captions, handle: e.handle }} />
      <span className={x.vtop}>
        {/* the platform's mark alone, its name for readers (clean-UX pass 2026-12-08: the word went) */}
        <span className={x.vplat}>
          <PlatformMark name={e.platform} />
        </span>
        {e.mock && <MockTag />}
      </span>
      <div className={x.vwords}>
        <span className={x.vres}>{e.result}</span>{" "}
        <blockquote>{`“${e.quote}”`}</blockquote>{" "}
        <span className={x.vwho}>{e.handle}</span>
        {/* a mock has no post to open (its url is "#"): no dead link on an example */}
        {!e.mock && (
          <>
            {" "}
            <a className={x.see} href={e.url} target="_blank" rel="noopener noreferrer nofollow">
              {w.see}
              {OUT}
            </a>
          </>
        )}
      </div>
    </li>
  );
}

/**
 * Their own videos: creators who tested first, each in their own 9:16 video, played right here on a tap (muted with
 * captions; a second tap for sound). Swiped on a phone, side by side from 1024 px. Only entries a visitor may see
 * (proof-gate.ts): with none, the section is not drawn. `entries` and `allowMock` are for tests.
 */
export function Voices({ entries = VOICES, allowMock }: { entries?: readonly VoiceEntry[]; allowMock?: boolean } = {}) {
  const list = shown(entries, allowMock);
  if (list.length === 0) return null;
  const w = WORDS.voices;
  return (
    <section id="voices" className={x.psec} aria-labelledby="attila-voices">
      <div className={x.pIn}>
        <h2 id="attila-voices" className={styles.h2}>
          {w.title} <span className={styles.dim}>{w.titleEnd}</span>
        </h2>
        <ul className={cn(x.row, x.vrow)} data-voices="">
          {list.map((e) => (
            <Card key={e.handle} e={e} />
          ))}
        </ul>
      </div>
    </section>
  );
}
