"use client";

import { useState } from "react";
import { UNDER_FIRST_LINE, UNDER_LINE } from "@/components/result/first-block";
import { PlayMark, RADIUS, SHADOW, TILE, TILE_CROP } from "@/components/result/player";
import { viewsLabel } from "@/lib/multiple-words";
import type { RemixPageModel } from "@/lib/remix/page-model";
import { cn } from "@/lib/utils";
import { originalOf } from "./parts";
import { useLitBeat, useRemixPlayhead, useTilePicture } from "./playhead";

const srcOf = (event: React.SyntheticEvent<HTMLVideoElement>) => event.currentTarget.getAttribute("src");

/**
 * The original, 9:16, as the result's video tile: its radius, its shadow and its play mark (glass, the one thing on
 * the video). Desktop: the mark at the lower left over the result's shade, always there. Phone: the mark in the
 * middle, only while paused. A tap plays and pauses the page's clock.
 *
 * The picture follows the clock (`useTilePicture`): the scrub still at the time, and over it the beat clip whose
 * window covers the time, from when that clip has a picture. One `<video>`, silent, inline, no controls. No stills
 * (an older run): the beat's own still, else the cover. A still that does not load leaves the tile's sunken ground.
 */
export function SourceTile({ model, size }: { model: RemixPageModel; size: "desktop" | "hero" }) {
  const { playing, toggle, attachVideo, clipLoaded, clipPaused, clipPlaying, clipMeasured, clipFailed } = useRemixPlayhead();
  const { load, showing, still } = useTilePicture();
  const lit = useLitBeat();
  const picture = still ?? model.beats[lit]?.still ?? model.source.cover;
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <div data-part="source-tile" className={cn(TILE, "w-full")}>
      <div className={cn("absolute inset-0 overflow-hidden bg-surface-sunken", RADIUS[size], SHADOW[size])}>
        {picture && picture !== broken && (
          // eslint-disable-next-line @next/next/no-img-element -- a signed still that expires; nothing to optimise
          <img
            data-part="tile-still"
            src={picture}
            alt=""
            draggable={false}
            onError={() => setBroken(picture)}
            className={cn("absolute inset-0 block h-full w-full", TILE_CROP)}
          />
        )}
        {load && (
          <video
            ref={attachVideo}
            src={load}
            muted
            playsInline
            preload="auto"
            aria-hidden
            onLoadedMetadata={(e) => clipMeasured(srcOf(e), e.currentTarget.duration)}
            onLoadedData={(e) => clipLoaded(srcOf(e))}
            onPause={(e) => clipPaused(srcOf(e), e.currentTarget.ended)}
            onPlaying={(e) => clipPlaying(srcOf(e))}
            onError={(e) => clipFailed(srcOf(e))}
            className={cn("absolute inset-0 block h-full w-full", TILE_CROP)}
            style={{ opacity: showing ? 1 : 0 }}
          />
        )}
        {size === "desktop" && (
          // The result's shade under the controls, so the mark reads on a light frame.
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[34%] bg-linear-to-t from-scrim to-transparent" />
        )}
      </div>
      <button
        type="button"
        aria-label={playing ? "Pause" : "Play"}
        onClick={toggle}
        className={cn(
          "absolute inset-0 flex cursor-pointer",
          RADIUS[size],
          size === "desktop" ? "items-end justify-start px-5 pb-[18px]" : "items-center justify-center",
        )}
      >
        {(size === "desktop" || !playing) && <PlayMark size={size} playing={playing} />}
      </button>
    </div>
  );
}

/**
 * Under the tile, as the result's count: "39.8M views on @tom's original" (the views as the run's proof holds them,
 * once on the page, in the chat pointer's `viewsLabel`; with likes, "39.8M views, 2.4M likes"). Under it, the post itself with its sound, on its
 * platform, in a new tab: the app keeps no sound.
 */
export function SourceCaption({ source }: { source: RemixPageModel["source"] }) {
  const { views, likes, url } = source;
  const whose = originalOf(source.handle);
  return (
    <div>
      <div className="@container flex min-h-[34px] items-center justify-center">
        <p data-part="source-caption" className={UNDER_LINE}>
          {views !== null ? (
            <>
              <span className={cn("text-3xl font-bold tracking-[-0.04em] text-foreground tabular-nums", UNDER_FIRST_LINE)}>
                {viewsLabel(views)}
              </span>{" "}
              <span className="text-ui text-foreground-secondary">
                {likes !== null ? `views, ${viewsLabel(likes)} likes` : `views on ${whose}`}
              </span>
            </>
          ) : (
            <span className="text-ui text-foreground-secondary">{source.handle ? whose : "The original"}</span>
          )}
        </p>
      </div>
      {url && (
        <div className="mt-1 flex justify-center">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="tap-44 rounded-lg px-1 py-1 text-meta font-medium text-foreground-secondary hover:text-foreground"
          >
            Watch with sound
          </a>
        </div>
      )}
    </div>
  );
}
