"use client";

import { useEffect, useRef } from "react";

import { CHIPS, Field, Part, Said, SaidVideo, Tail, VideoCard } from "../platform/panels/chat";
import { ASK, P1, P2 } from "../platform/panels/strategist-words";

/** The longest the story waits for the thread's pictures before it starts anyway (a request that never ends). */
const READY_CAP_MS = 4000;

/**
 * The thread of the hero's phone window, screen 2 (story.tsx): her video's tile, the video card, her question, the
 * answer, the field: the tour's own parts (platform/panels/chat.tsx), so they stay the app's. Drawn in the browser
 * only, once the window is a screen away (story-player.tsx), never by the server: nobody sees this screen before
 * 3.5 s into the story, and as server markup it cost the first paint ~40 ms on a slow phone (9 kB, sent twice: in the
 * HTML and in the page's data).
 *
 * `onReady` tells the player the thread is in the page and its two pictures are too, so the engine can start. The
 * pictures are fetched at once and first (`eager`: loading eager, fetchpriority high): this screen stands off to the
 * side until it slides in, where a lazy picture would wait, and at Low priority the 12 kB poster's first byte came only
 * when the clip's 599 kB had finished (measured on attilalabs.com over HTTP/2, 2026-12-08), past READY_CAP_MS on a slow
 * line, so the screen slid in on an empty tile. The window holds its first screen (the server's, whole) until they are
 * decoded, a broken one goes on at once, and after READY_CAP_MS it starts anyway.
 */
export default function StoryChat({ onReady }: { onReady?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let done = false;
    const ready = () => {
      if (done) return;
      done = true;
      onReady?.();
    };
    const cap = setTimeout(ready, READY_CAP_MS);
    const pics = [...(ref.current?.querySelectorAll("img") ?? [])];
    void Promise.all(pics.map((img) => img.decode().catch(() => {}))).then(ready);
    return () => {
      done = true;
      clearTimeout(cap);
    };
  }, [onReady]);
  return (
    <div className="ax-thread" ref={ref}>
      <div className="ax-view">
        <div className="ax-col">
          <SaidVideo eager />
          <div className="ax-turn">
            <VideoCard id="attila-story-line" eager />
          </div>
          <Part k="ask">
            <Said edit>{ASK}</Said>
          </Part>
          <Part k="answer">
            <div className="ax-turn">
              <div className="ax-txt">
                <p data-story-p1="">{P1}</p>
                <p data-story-p2="">{P2}</p>
              </div>
              <Tail chips={CHIPS.chat} copy retry last />
            </div>
          </Part>
        </div>
      </div>
      <Field />
    </div>
  );
}
