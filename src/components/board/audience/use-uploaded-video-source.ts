'use client';
import { useEffect, useState } from 'react';
import type { PredictionResult } from '@/lib/engine/types';

/**
 * Resolve a *playable* video source for the Audience retention scrubber.
 *
 * Real video is surfaced for BOTH uploaded videos AND link analyses — `tiktok_url`
 * and `video_url` (TikTok or Instagram) (reading-ux S1 2026-06-15, Option A): uploads
 * persist the owner's file, and link runs re-host the real mp4 into an owner-prefixed
 * Storage path that `/api/videos/sign` can mint a URL for. Text mode has no video.
 *
 * Precedence:
 *   1. `pendingObjectUrl` — the locally selected file's blob URL, present on a
 *      fresh run (zero network, frame-accurate). Wins when set.
 *   2. A short-lived signed URL from `/api/videos/sign` when the persisted row
 *      is `input_mode === 'video_upload'`, `'tiktok_url'` or `'video_url'` with a
 *      `video_storage_path` (permalink reload by the owner). 404 → `missing`
 *      (deleted by the 30-day retention cron / re-host failed / never up).
 *   3. Otherwise none — the caller falls back to the static curve.
 */
export type VideoSourceStatus = 'idle' | 'loading' | 'ready' | 'missing';

export interface UploadedVideoSource {
  src: string | null;
  status: VideoSourceStatus;
}

/** Fields carried on the persisted analysis row but absent from PredictionResult's type. */
type VideoCarrier = {
  input_mode?: string | null;
  video_storage_path?: string | null;
};

export function useUploadedVideoSource(
  result: PredictionResult | null,
  pendingObjectUrl: string | null,
): UploadedVideoSource {
  const carrier = result as (PredictionResult & VideoCarrier) | null;
  // reading-ux S1 (2026-06-15): video_upload and both link modes persist an
  // owner-prefixed, signable video_storage_path. Each resolves a real source.
  const path =
    (carrier?.input_mode === 'video_upload' ||
      carrier?.input_mode === 'tiktok_url' ||
      carrier?.input_mode === 'video_url') &&
    carrier.video_storage_path
      ? carrier.video_storage_path
      : null;

  const shouldSign = !pendingObjectUrl && !!path;

  // The signing RESULT lives in state keyed by the path it belongs to; every
  // setState happens inside an async callback (never synchronously in the
  // effect). Loading is derived — if there's no resolved entry for the current
  // path yet, a sign is in flight.
  const [resolved, setResolved] = useState<{ key: string; value: UploadedVideoSource } | null>(
    null,
  );

  useEffect(() => {
    if (!shouldSign || !path) return;

    let cancelled = false;
    const settle = (value: UploadedVideoSource) => {
      if (!cancelled) setResolved({ key: path, value });
    };

    fetch(`/api/videos/sign?path=${encodeURIComponent(path)}`)
      .then(async (r) => {
        if (cancelled) return;
        if (r.status === 404) return settle({ src: null, status: 'missing' });
        if (!r.ok) return settle({ src: null, status: 'idle' });
        const body = (await r.json()) as { url?: string };
        settle(body.url ? { src: body.url, status: 'ready' } : { src: null, status: 'idle' });
      })
      .catch(() => settle({ src: null, status: 'idle' }));

    return () => {
      cancelled = true;
    };
  }, [shouldSign, path]);

  if (pendingObjectUrl) return { src: pendingObjectUrl, status: 'ready' };
  if (!path) return { src: null, status: 'idle' };
  if (resolved && resolved.key === path) return resolved.value;
  return { src: null, status: 'loading' };
}
