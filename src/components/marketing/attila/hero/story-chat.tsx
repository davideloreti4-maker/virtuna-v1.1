"use client";

import { useEffect } from "react";

import { CHIPS, Field, Part, Said, SaidVideo, Tail, VideoCard } from "../platform/panels/chat";
import { ASK, P1, P2 } from "../platform/panels/strategist-words";

/**
 * The thread of the hero's phone window, screen 2 (story.tsx): her video's tile, the video card, her question, the
 * answer, the field: the tour's own parts (platform/panels/chat.tsx), so they stay the app's. Drawn in the browser
 * only, once the window is a screen away (story-player.tsx), never by the server: nobody sees this screen before
 * 3.5 s into the story, and as server markup it cost the first paint ~40 ms on a slow phone (9 kB, sent twice: in the
 * HTML and in the page's data). `onReady` tells the player it is in the page, so the engine can find its parts.
 */
export default function StoryChat({ onReady }: { onReady?: () => void }) {
  useEffect(() => {
    onReady?.();
  }, [onReady]);
  return (
    <div className="ax-thread">
      <div className="ax-view">
        <div className="ax-col">
          <SaidVideo />
          <div className="ax-turn">
            <VideoCard id="attila-story-line" />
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
