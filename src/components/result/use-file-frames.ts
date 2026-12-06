"use client";

import { useEffect, useMemo, useState } from "react";
import type { Scene, VideoModel } from "@/lib/result/types";
import { useSignedVideo } from "./use-signed-video";

/** A still's height: twice the moment's 114, so it is sharp on a 2x screen (the strip is 38 to 46). */
const STILL_PX = 228;
/** The file's first frame, or one seek, taking longer than this gives up on the rest. */
const STEP_MS = 10_000;

/**
 * Stills from the creator's own file for the scenes that have no stored frame (the extract job
 * never ran for the run), as `{ scene index → blob address }`, filled in one by one. The server takes
 * a scene's frame at its start (`filmstrip/extract.ts`, `-ss t_start`); so does this.
 *
 * One hidden video, loaded once from the signed address (the storage answers cross-origin reads, so
 * the canvas can be read back), seeks to each scene and draws it small. Anything that fails (no file,
 * a refused read, a decode error, a phone that will not load a video off-screen) stops it, and the
 * page keeps what it had: the scenes without a picture. Every address is let go on unmount.
 *
 * `coming`: stills are on their way (a file to take them from, and the taking has not ended), so the
 * line keeps its strip's place instead of growing one when the first still lands.
 */
export function useFileFrames(model: VideoModel): { frames: Record<number, string>; coming: boolean } {
  const missing = useMemo(() => model.audience.scenes.filter((scene) => !scene.frame), [model]);
  const { src, status } = useSignedVideo(missing.length > 0 ? model.videoPath : null);
  const [taken, setTaken] = useState<{ src: string; frames: Record<number, string>; done: boolean } | null>(null);

  useEffect(() => {
    if (!src || missing.length === 0) return;
    let cancelled = false;
    const addresses: string[] = [];
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = src;

    (async () => {
      try {
        await step(video, "loadeddata");
        for (const scene of missing) {
          if (cancelled) return;
          video.currentTime = stillTime(scene, video.duration);
          await step(video, "seeked");
          const blob = await still(video);
          if (cancelled) return;
          // No image from the canvas: stop, and let the taking end below (else the strip waits for good).
          if (!blob) break;
          const address = URL.createObjectURL(blob);
          addresses.push(address);
          setTaken((prev) => ({ src, frames: { ...(prev?.src === src ? prev.frames : {}), [scene.index]: address }, done: false }));
        }
      } catch {
        // The page keeps the scenes as they were.
      }
      if (!cancelled) setTaken((prev) => ({ src, frames: prev?.src === src ? prev.frames : {}, done: true }));
    })();

    return () => {
      cancelled = true;
      video.removeAttribute("src");
      video.load();
      for (const address of addresses) URL.revokeObjectURL(address);
    };
  }, [src, missing]);

  const mine = taken && taken.src === src ? taken : null;
  // Coming: a file to take them from, and the taking has not ended (the address may still be on its way).
  const coming = missing.length > 0 && model.videoPath != null && status !== "missing" && !mine?.done;
  return { frames: mine?.frames ?? NONE, coming };
}

const NONE: Record<number, string> = {};

/** The scene's start, as the server takes it, kept inside the file (the engine's last scene can run past its end). */
function stillTime(scene: Scene, duration: number): number {
  const end = Number.isFinite(duration) && duration > 0 ? duration - 0.05 : scene.t0;
  return Math.max(0, Math.min(scene.t0 + 0.05, end));
}

function step(video: HTMLVideoElement, event: "loadeddata" | "seeked"): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error(`no ${event}`)), STEP_MS);
    const ok = () => done();
    const fail = () => done(new Error("video error"));
    function done(error?: Error) {
      clearTimeout(timer);
      video.removeEventListener(event, ok);
      video.removeEventListener("error", fail);
      if (error) reject(error);
      else resolve();
    }
    video.addEventListener(event, ok, { once: true });
    video.addEventListener("error", fail, { once: true });
  });
}

/** The frame on screen, small, as a JPEG. Null when the canvas cannot make one. */
function still(video: HTMLVideoElement): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.height = STILL_PX;
  canvas.width = Math.max(1, Math.round((STILL_PX * video.videoWidth) / Math.max(1, video.videoHeight)));
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
}
