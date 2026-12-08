/**
 * source-frames.ts — a remix's frames from the moment its decode starts (owner 2026-12-08).
 *
 * The wait's "Working out why it worked" ran ~1.5 min with nothing under it (live run 2026-12-08), while
 * the run already cut the source's frames — 30 scrub + up to 8 beat frames in one ffmpeg pass
 * (beat-frames.ts) — but only AFTER the decode, because the beat frames need the beats. The scrub frames
 * need only the video's length, which the scrape returns. So the same pass now starts with the decode:
 *
 *   1. the step draws `WAIT_FRAMES` empty slots at once (`onFrames`);
 *   2. the grid pass runs (`extractGrid`, the only read of the source) and stays on disk;
 *   3. the six frames the wait shows (`waitPicks`, spread over the video) are stored first, each told
 *      as it lands so the strip fills in; then the other 24 scrub frames;
 *   4. after the decode, `finish` picks the beat frames from the SAME grid (no second read of the source)
 *      and drops the grid — the beat frames exactly as `extractBeatFrames` stores them.
 *
 * Owner-approved cost (2026-12-08): none added per run on success — the same pass, the same uploads, the
 * same keys (`<blueprintId>/scrub/<i>.jpg`, `<blueprintId>/<beatIndex>.jpg`). A run that ends without its
 * cards calls `discard`, which removes what this stored (the `filmstrips` bucket is never reaped).
 *
 * The runner awaits `finish` or `discard` before `cleanup()` drops the temp mp4: both wait for the grid
 * pass, the only reader of the source. Never throws; every wait inside is bounded (the pass by its own
 * timeout, each upload phase by `EXTRACT_BUDGET_MS`).
 */
import { extractGrid, type FrameGrid } from "@/lib/engine/filmstrip/extract-grid";
import { SCRUB_PREFIX, uploadFrameAndGetSignedUrl, uploadScrubFrame } from "@/lib/engine/filmstrip/storage";
import type { BlueprintBeat } from "@/lib/engine/remix/blueprint";
import { createLogger } from "@/lib/logger";
import { createServiceClient } from "@/lib/supabase/service";
import type { EvidenceItem } from "@/lib/tools/evidence";
import { EXTRACT_BUDGET_MS, MAX_BEAT_FRAMES, SCRUB_FRAME_COUNT, sampleAt, scrubTimes } from "./beat-frames";

const log = createLogger({ module: "remix.source-frames" });

/** How many frames the wait shows: a sixth of the column each, the rail's strip at its largest. */
export const WAIT_FRAMES = 6;

/** Which scrub frames the wait shows: `shown` of the `total`, spread evenly ([2, 7, 12, 17, 22, 27]). */
export function waitPicks(total = SCRUB_FRAME_COUNT, shown = WAIT_FRAMES): number[] {
  return Array.from({ length: shown }, (_, k) => Math.floor(((k + 0.5) * total) / shown));
}

export interface WaitFrames {
  /** The frames stored so far, in order (`idx` 0..slots-1). */
  items: EvidenceItem[];
  /** How many the step shows; 0 takes the empty slots back (nothing will come). */
  slots: number;
}

export interface SourceFrames {
  /** Resolves once the grid pass, the only read of the source, is over. */
  readonly read: Promise<void>;
  /** After the decode: the beat frames from the same grid (none for null), then the grid is dropped. Once. */
  finish(beats: BlueprintBeat[] | null): Promise<{ beatFrames: number; scrubFrames: number }>;
  /** The run ended without its cards: what this stored is removed, the grid dropped. Once. */
  discard(): Promise<void>;
}

export function startSourceFrames(
  videoUrl: string,
  blueprintId: string,
  durationS: number,
  onFrames?: (frames: WaitFrames) => void,
): SourceFrames {
  const tell = (frames: WaitFrames) => {
    try {
      onFrames?.(frames);
    } catch {
      /* the wait's pictures are an enhancement — never stop the frames for them */
    }
  };
  /** Every object this stored, so a discard removes exactly these. */
  const stored: string[] = [];
  let grid: FrameGrid | null = null;
  let stopped = false;

  tell({ items: [], slots: WAIT_FRAMES });
  const startedAt = Date.now();

  const read = extractGrid(videoUrl, durationS).then((g) => {
    grid = g;
  });

  const scrub: Promise<number> = read.then(async () => {
    if (!grid) {
      tell({ items: [], slots: 0 });
      return 0;
    }
    const times = scrubTimes(durationS, SCRUB_FRAME_COUNT);
    const buffers = await grid.pick(times);
    const picks = waitPicks();
    const order = [...picks, ...times.map((_, i) => i).filter((i) => !picks.includes(i))];
    const shown: EvidenceItem[] = [];
    let count = 0;
    for (const i of order) {
      if (stopped || Date.now() - startedAt > EXTRACT_BUDGET_MS) break;
      const buffer = buffers[i];
      if (!buffer || buffer.length === 0) continue;
      const uri = await uploadScrubFrame(blueprintId, i, buffer).catch(() => null);
      if (!uri) continue;
      stored.push(`${blueprintId}/${SCRUB_PREFIX}/${i}.jpg`);
      count += 1;
      const k = picks.indexOf(i);
      if (k !== -1) {
        shown.push({ kind: "frame", image: uri, idx: k });
        tell({ items: [...shown], slots: WAIT_FRAMES });
      }
    }
    if (shown.length === 0) tell({ items: [], slots: 0 });
    return count;
  });

  let finishing: Promise<{ beatFrames: number; scrubFrames: number }> | null = null;
  let discarding: Promise<void> | null = null;

  const finish = (beats: BlueprintBeat[] | null) => {
    finishing ??= (async () => {
      const scrubFrames = await scrub;
      let beatFrames = 0;
      try {
        if (grid && !stopped && beats && beats.length > 0) {
          const targets = beats.slice(0, MAX_BEAT_FRAMES);
          const buffers = await grid.pick(targets.map(sampleAt));
          const beganAt = Date.now();
          for (const [i, beat] of targets.entries()) {
            if (stopped || Date.now() - beganAt > EXTRACT_BUDGET_MS) break;
            const buffer = buffers[i];
            if (!buffer || buffer.length === 0) continue;
            // The beat's OWN index, never the loop counter (beat-frames.ts: a merged set can skip one).
            const uri = await uploadFrameAndGetSignedUrl(blueprintId, beat.index, buffer).catch(() => null);
            if (!uri) continue;
            stored.push(`${blueprintId}/${beat.index}.jpg`);
            beatFrames += 1;
          }
        }
      } finally {
        await grid?.dispose();
      }
      log.info("remix frames persisted", { blueprintId, beatFrames, scrubFrames, ms: Date.now() - startedAt });
      return { beatFrames, scrubFrames };
    })();
    return finishing;
  };

  const discard = () => {
    discarding ??= (async () => {
      stopped = true;
      await scrub;
      await finishing?.catch(() => null);
      await grid?.dispose();
      if (stored.length === 0) return;
      try {
        // supabase-js RETURNS a storage error rather than throwing it: read it.
        const { error } = await createServiceClient().storage.from("filmstrips").remove([...stored]);
        if (error) log.warn("remix frames discard failed", { blueprintId, error: error.message });
      } catch (err) {
        log.warn("remix frames discard failed", { blueprintId, error: err instanceof Error ? err.message : String(err) });
      }
    })();
    return discarding;
  };

  return { read, finish, discard };
}
