"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { clipWindows, stillAt, windowAfter, windowAt, type ClipWindow } from "@/lib/remix/clip-windows";
import type { RemixPageBeat, RemixPageMedia } from "@/lib/remix/page-model";

/**
 * The remix page's one clock (task 6 addendum §1; the clock of `remix-source-viewer.tsx`, commit d5ebcd787, "one
 * video, clock leads, stills never leave"). The app never holds the original's whole file, only its beat clips
 * (silent, ≤ 4 s from each original beat's start) and 30 scrub stills, so nothing here follows a video's time: a
 * clock does, looping over the original's length, and everything follows it: the lit beat, the tile's picture, the
 * pinned player and the rows' "current" mark.
 *
 * - The time lives in a small store, not in React state: the parts that draw the time itself (the pinned player's
 *   progress) read it every frame; the rest re-render only when what they show changes (the beat, the clip, the
 *   still).
 * - Muted, from 0:00, on its own, unless the system asks for reduced motion; `startAt` (the dev page's `?t=`) stands
 *   it there, paused.
 * - The tile's one `<video>` holds the clip whose window covers the time (or, in a gap, the next one, loading behind
 *   the still). It follows the clock: seeked into place, re-seeked only past a quarter second of drift, played and
 *   paused with it. A muted inline video the phone paused off screen is asked to play again when a window is
 *   entered; the clock never waits for it.
 * - A clip the browser refuses to play (`play()` rejected) or pauses on its own while the clock plays (iOS off screen,
 *   Low Power Mode) is "refused": its window shows the still flipbook, and the element is left alone, until it plays
 *   again (asked on the next window entry, a tap on play, or a tap on a row or its still inside the window: a tap is
 *   a user gesture, the moment iOS allows it, so that one is asked inside the tap). A clip that plays to its natural
 *   end pauses with `ended` set: that is not a refusal, its last frame stays.
 */

interface Clock {
  get(): number;
  set(t: number): void;
  subscribe(fn: () => void): () => void;
}

function createClock(start: number): Clock {
  let t = start;
  const subs = new Set<() => void>();
  return {
    get: () => t,
    set(next) {
      if (next === t) return;
      t = next;
      subs.forEach((fn) => fn());
    },
    subscribe(fn) {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
  };
}

/** Past this much drift between the clock and the playing clip, the clip is seeked back into step. */
const DRIFT_S = 0.25;
/** The most one frame moves the clock: a tab that slept does not jump the original ahead on waking. */
const MAX_STEP_S = 0.5;

/** The beat under a time: the last one that has started (the first before any); -1 with no beats. */
export function beatIndexAt(beats: readonly RemixPageBeat[], t: number): number {
  for (let i = beats.length - 1; i >= 0; i--) if (t >= beats[i]!.start) return i;
  return beats.length > 0 ? 0 : -1;
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface RemixPlayhead {
  clock: Clock;
  beats: readonly RemixPageBeat[];
  scrub: RemixPageMedia["scrub"];
  /** The clips' windows on the clock: a clip that failed has none, a measured length replaces the prediction. */
  windows: readonly ClipWindow[];
  playing: boolean;
  /** To `t`, playing from there (a row plays from its beat); inside a tap, a clip held paused there is asked to play. */
  seek(t: number): void;
  toggle(): void;
  /** The tile's clip element, to be read (the pinned player copies its picture), never moved. */
  video: HTMLVideoElement | null;
  attachVideo(el: HTMLVideoElement | null): void;
  /** The clip whose first picture has loaded in the element (its src); the still shows until then. */
  readySrc: string | null;
  /** The clip the browser refused or paused while the clock played; its window shows stills until it plays again. */
  refused: string | null;
  clipLoaded(url: string | null): void;
  /**
   * The element paused: refused, unless the page paused it (the clock stopped, or the time left the clip) or the clip
   * played to its end (`ended`).
   */
  clipPaused(url: string | null, ended?: boolean): void;
  /** The element plays: whatever was refused about this clip is over. */
  clipPlaying(url: string | null): void;
  clipMeasured(url: string | null, duration: number): void;
  clipFailed(url: string | null): void;
}

const Context = createContext<RemixPlayhead | null>(null);

export function useRemixPlayhead(): RemixPlayhead {
  const value = useContext(Context);
  if (!value) throw new Error("useRemixPlayhead outside RemixPlayheadProvider");
  return value;
}

/** A value read off the clock; re-renders only when it changes (a primitive, compared with Object.is). */
function useClockValue<T extends string | number | null>(read: (t: number) => T): T {
  const { clock } = useRemixPlayhead();
  const get = () => read(clock.get());
  return useSyncExternalStore(clock.subscribe, get, get);
}

/** The clock's time, every frame. Only for parts that draw the time itself. */
export function usePlayheadTime(): number {
  return useClockValue((t) => t);
}

/** The beat under the clock (-1 with no beats); re-renders only when it changes. */
export function useLitBeat(): number {
  const { beats } = useRemixPlayhead();
  return useClockValue((t) => beatIndexAt(beats, t));
}

/**
 * What the tile shows at the clock's time: `load`, the clip the element holds (the window covering the time, else
 * the next one ahead, else, at the loop's end, the first); `showing`, whether that clip is the picture now (its window
 * covers the time, it has a picture and the browser has not refused it); `still`, the scrub still at the time, under it.
 */
export function useTilePicture(): { load: string | null; showing: boolean; still: string | null } {
  const { windows, scrub, readySrc, refused } = useRemixPlayhead();
  const active = useClockValue((t) => windowAt(windows, t)?.url ?? null);
  const load = useClockValue((t) => (windowAt(windows, t) ?? windowAfter(windows, t) ?? windows[0] ?? null)?.url ?? null);
  const still = useClockValue((t) => stillAt(scrub, t));
  return { load, showing: active !== null && readySrc === active && refused !== active, still };
}

export function RemixPlayheadProvider({
  beats,
  media,
  startAt,
  children,
}: {
  beats: readonly RemixPageBeat[];
  media: RemixPageMedia;
  /** Stand paused at this time (the dev page's `?t=`); null: play from 0:00 on its own. */
  startAt: number | null;
  children: React.ReactNode;
}) {
  const durationS = media.durationS;
  const [clock] = useState(() => createClock(startAt ?? 0));
  // Mounted on the client only (the page draws it once the window is measured), so the setting can be read here.
  const [playing, setPlaying] = useState(() => startAt === null && !prefersReducedMotion());

  // The clock: performance.now() deltas while playing, looping at the original's length.
  useEffect(() => {
    if (!playing || !(durationS > 0)) return;
    let frame = 0;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const step = Math.min(MAX_STEP_S, Math.max(0, (now - last) / 1000));
      last = now;
      clock.set((clock.get() + step) % durationS);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, clock, durationS]);

  const toggle = useCallback(() => setPlaying((p) => !p), []);

  // The clips: the element, what has loaded, measured and failed. The element in state re-runs the effects that drive
  // it; the ref is what they move (as the result's playhead keeps it).
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const attachVideo = useCallback((el: HTMLVideoElement | null) => {
    if (el) {
      // React does not reflect `muted` as an attribute; an inline autoplay needs it set before play().
      el.muted = true;
      el.defaultMuted = true;
    }
    videoRef.current = el;
    setVideo(el);
  }, []);
  const [readySrc, setReadySrc] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const clipLoaded = useCallback((url: string | null) => setReadySrc(url), []);
  const clipMeasured = useCallback((url: string | null, duration: number) => {
    if (!url || !Number.isFinite(duration) || duration <= 0) return;
    setMeasured((m) => (m[url] === duration ? m : { ...m, [url]: duration }));
  }, []);
  const clipFailed = useCallback((url: string | null) => {
    if (!url) return;
    setFailed((prev) => (prev.has(url) ? prev : new Set(prev).add(url)));
  }, []);
  const windows = useMemo(() => clipWindows(media.clips, measured, failed), [media.clips, measured, failed]);

  const getActive = () => windowAt(windows, clock.get())?.url ?? null;
  const active = useSyncExternalStore(clock.subscribe, getActive, getActive);

  // Read when the element's own `pause` event arrives, after the render that follows the page's own reasons to pause.
  // A clip that reached its own end pauses too (with `ended` set): not a refusal.
  const clipPaused = useCallback(
    (url: string | null, ended = false) => {
      if (url && !ended && playing && windowAt(windows, clock.get())?.url === url) setRefused(url);
    },
    [playing, windows, clock],
  );

  // A row or its still was tapped. The clock goes there and plays. When the element already holds the clip of that
  // window and it is held paused (refused, or played to its end), it is asked to play here, inside the tap: the user
  // gesture iOS waits for. Nothing the effects below watch may change (same clip, already playing), so they would not
  // ask, and an effect runs after the tap.
  const seek = useCallback(
    (t: number) => {
      const time = Math.min(Math.max(0, t), Math.max(0, durationS));
      clock.set(time);
      setPlaying(true);
      const el = videoRef.current;
      const w = windowAt(windows, time);
      if (!el || !w || el.getAttribute("src") !== w.url || !(el.paused || refused === w.url)) return;
      el.currentTime = Math.max(0, time - w.start);
      Promise.resolve(el.play()).catch((err: unknown) => {
        if ((err as { name?: string } | null)?.name === "AbortError") return;
        if (el.getAttribute("src") === w.url) setRefused(w.url);
      });
    },
    [clock, durationS, windows, refused],
  );
  const clipPlaying = useCallback((url: string | null) => setRefused((r) => (r !== null && r === url ? null : r)), []);

  // The clip follows the clock: into place when it has loaded, back into step past the drift while it plays, to the
  // exact time while paused (a paused frame at the time beats the nearest still).
  useEffect(() => {
    const el = videoRef.current;
    if (!video || !el) return;
    const follow = () => {
      const t = clock.get();
      const w = windowAt(windows, t);
      // Not a refused clip: re-seeking an element the browser holds paused only makes a slideshow of it.
      if (!w || readySrc !== w.url || refused === w.url || el.getAttribute("src") !== w.url) return;
      const target = Math.max(0, t - w.start);
      if (Math.abs(el.currentTime - target) > (playing ? DRIFT_S : 0.04)) el.currentTime = target;
    };
    follow();
    return clock.subscribe(follow);
  }, [video, windows, clock, readySrc, refused, playing]);

  // Played and paused with the clock. Asked to play on entering every window, loaded or not: a phone may hold a
  // muted video back until it is asked, and may have paused it off screen.
  useEffect(() => {
    const el = videoRef.current;
    if (!video || !el) return;
    if (active === null || !playing || el.getAttribute("src") !== active) {
      el.pause();
      return;
    }
    const url = active;
    Promise.resolve(el.play()).catch((err: unknown) => {
      // AbortError: the page itself interrupted it (a pause, another clip); anything else is the browser saying no.
      if ((err as { name?: string } | null)?.name === "AbortError") return;
      if (el.getAttribute("src") === url) setRefused(url);
    });
  }, [video, active, playing]);

  const value = useMemo(
    () => ({
      clock,
      beats,
      scrub: media.scrub,
      windows,
      playing,
      seek,
      toggle,
      video,
      attachVideo,
      readySrc,
      refused,
      clipLoaded,
      clipPaused,
      clipPlaying,
      clipMeasured,
      clipFailed,
    }),
    [clock, beats, media.scrub, windows, playing, seek, toggle, video, attachVideo, readySrc, refused, clipLoaded, clipPaused, clipPlaying, clipMeasured, clipFailed],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
