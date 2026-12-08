"use client";

import { useEffect, useRef, useState } from "react";

import type { VoiceEntry } from "./proof-data";
import x from "./sections.module.css";
import { WORDS } from "./words";

/** Only one video plays at a time: a card that starts tells the others. */
const ONE = "attila-voice-play";

type Mode = "idle" | "muted" | "sound" | "paused";

/**
 * The tap on a creator's video (voices.tsx): the first plays it right here, muted, with its own captions; the second
 * turns the sound on; after that a tap pauses and plays. The file is fetched only on the first tap (no `src` before
 * it, no preload). It pauses when it leaves the screen or another card starts. It never opens TikTok or Instagram: in
 * their in-app browsers that would take the visitor away. The poster, the words and "See the post" are the server's
 * (voices.tsx); this is the video, the captions and the button over them.
 */
export function VoicePlayer({ e }: { e: Pick<VoiceEntry, "video" | "captions" | "handle"> }) {
  const video = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<Mode>("idle");
  const [cue, setCue] = useState("");
  const w = WORDS.voices;

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const others = (ev: Event) => {
      if ((ev as CustomEvent).detail !== v) v.pause();
    };
    const time = () => {
      const t = v.currentTime;
      setCue(e.captions.find((c) => t >= c.at && t < c.end)?.text ?? "");
    };
    const io = new IntersectionObserver(([en]) => {
      if (en && !en.isIntersecting) v.pause();
    });
    io.observe(v);
    window.addEventListener(ONE, others);
    v.addEventListener("timeupdate", time);
    const paused = () => setMode((m) => (m === "idle" ? m : "paused"));
    v.addEventListener("pause", paused);
    return () => {
      io.disconnect();
      window.removeEventListener(ONE, others);
      v.removeEventListener("timeupdate", time);
      v.removeEventListener("pause", paused);
    };
  }, [e.captions]);

  const tap = () => {
    const v = video.current;
    if (!v) return;
    window.dispatchEvent(new CustomEvent(ONE, { detail: v }));
    if (mode === "idle") {
      v.src = e.video;
      v.muted = true;
      void v.play().catch(() => {});
      setMode("muted");
    } else if (mode === "muted") {
      v.muted = false;
      if (v.paused) void v.play().catch(() => {});
      setMode("sound");
    } else if (mode === "sound") {
      v.pause();
    } else {
      void v.play().catch(() => {});
      setMode(v.muted ? "muted" : "sound");
    }
  };

  const label = mode === "idle" ? w.play(e.handle) : mode === "muted" ? w.sound : mode === "sound" ? w.soundOn : w.play(e.handle);
  return (
    <>
      <video ref={video} className={x.vid} playsInline loop preload="none" data-on={mode === "idle" ? undefined : ""} aria-hidden="true" />
      {cue && mode !== "idle" && <span className={x.cue}>{cue}</span>}
      <button type="button" className={x.tap} onClick={tap} aria-label={label} aria-pressed={mode === "sound" ? true : undefined} data-mode={mode}>
        <span className={x.play} aria-hidden="true" data-show={mode === "idle" || mode === "paused" ? "" : undefined}>
          <svg viewBox="0 0 24 24">
            <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
          </svg>
        </span>
        {mode === "muted" && (
          <span className={x.sound} aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
              <path d="m16 9.5 5 5m0-5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            {w.sound}
          </span>
        )}
      </button>
    </>
  );
}
