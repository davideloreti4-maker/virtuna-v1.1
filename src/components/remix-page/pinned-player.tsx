"use client";

import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { PHONE_TOP_PX } from "@/components/result/first-block";
import { PlayMark, RADIUS, SHADOW, TILE, TILE_CROP } from "@/components/result/player";
import { PHONE_BAND } from "@/components/shell/band";
import type { RemixPageModel } from "@/lib/remix/page-model";
import { cn } from "@/lib/utils";
import { useLitBeat, usePlayheadTime, useRemixPlayhead, useTilePicture } from "./playhead";

/** The line the video card has scrolled past when it is gone under the header (the result's). */
const PIN_LINE_PX = PHONE_BAND + PHONE_TOP_PX;

/** True once the element has scrolled up under the header (the result's `useScrolledPast`; <main> scrolls). */
export function useScrolledPast(ref: React.RefObject<HTMLElement | null>): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setPast(!entry.isIntersecting && entry.boundingClientRect.top < PIN_LINE_PX);
      },
      { rootMargin: `-${PIN_LINE_PX}px 0px 0px 0px` },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return past;
}

/** The original as its beats, one track each (as long as the beat), filled in ink up to the clock. */
function BeatProgress({ beats }: { beats: RemixPageModel["beats"] }) {
  const t = usePlayheadTime();
  return (
    <div aria-hidden="true" className="flex gap-[3px]">
      {beats.map((beat, k) => {
        const span = Math.max(0.001, beat.end - beat.start);
        const share = Math.min(1, Math.max(0, (t - beat.start) / span));
        return (
          <span key={k} className="h-1 overflow-hidden rounded-full bg-track" style={{ flex: span }}>
            <span className="block h-full rounded-full bg-foreground" style={{ width: `${(share * 100).toFixed(1)}%` }} />
          </span>
        );
      })}
    </div>
  );
}

/** The frame's size in CSS px: the result's compact tile, 62 wide at 9:16. */
const FRAME = { w: 62, h: 110 } as const;

/**
 * The tile's picture, small: while a clip shows, the tile's one video copied to a canvas every frame (cropped to
 * cover), so no second element has to keep in step; else the still at the time. The still stays under the canvas,
 * so the frame is never empty while the canvas has nothing yet.
 */
function MirrorFrame({ fallback }: { fallback: string | null }) {
  const { video } = useRemixPlayhead();
  const { showing, still } = useTilePicture();
  const picture = still ?? fallback;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !video || !showing) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(FRAME.w * dpr);
    canvas.height = Math.round(FRAME.h * dpr);
    let frame = 0;
    const draw = () => {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (video.readyState >= 2 && vw > 0 && vh > 0) {
        // Cover, held at the top as the tile's stills are (TILE_CROP: 50% 10%).
        const scale = Math.max(canvas.width / vw, canvas.height / vh);
        const sw = canvas.width / scale;
        const sh = canvas.height / scale;
        ctx.drawImage(video, (vw - sw) / 2, (vh - sh) * 0.1, sw, sh, 0, 0, canvas.width, canvas.height);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [video, showing]);
  return (
    <>
      {picture && (
        // eslint-disable-next-line @next/next/no-img-element -- a signed still that expires; nothing to optimise
        <img
          key={picture}
          src={picture}
          alt=""
          draggable={false}
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
          className={cn("absolute inset-0 block h-full w-full", TILE_CROP)}
        />
      )}
      {showing && <canvas ref={canvasRef} aria-hidden className="absolute inset-0 block h-full w-full" />}
    </>
  );
}

/**
 * Phone, once the video card has scrolled away (the result's `CompactPlayer`, pinned the same way): the picture
 * small (62 wide, the compact tile; it plays and pauses the page's clock), the beat under the clock and the
 * original's progress through the beats. Nothing the rows below already say, and no numbers.
 */
export function PinnedPlayer({ model }: { model: RemixPageModel }) {
  const lit = useLitBeat();
  const { playing, toggle } = useRemixPlayhead();
  const beat = model.beats[lit];
  if (!beat) return null;
  return (
    <div
      className="fixed inset-x-0 z-[var(--z-sticky)] bg-background px-5"
      style={{ top: `calc(env(safe-area-inset-top) + ${PHONE_BAND}px)`, paddingTop: PHONE_TOP_PX }}
    >
      <Card data-remix="pinned" className="flex items-center gap-3.5 rounded-3xl py-2 pl-2 pr-4">
        <button
          type="button"
          aria-label={playing ? "Pause" : "Play"}
          onClick={toggle}
          className={cn(TILE, "w-[62px] cursor-pointer", RADIUS.compact)}
        >
          <span className={cn("absolute inset-0 overflow-hidden bg-surface-sunken", RADIUS.compact, SHADOW.compact)}>
            <MirrorFrame fallback={beat.still ?? model.source.cover} />
          </span>
          {!playing && (
            <span className="absolute inset-0 flex items-center justify-center">
              <PlayMark size="compact" />
            </span>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-ui font-semibold text-foreground">{beat.name}</p>
          <div className="mt-3">
            <BeatProgress beats={model.beats} />
          </div>
        </div>
      </Card>
    </div>
  );
}
