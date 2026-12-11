/**
 * build-progress.ts — what a running build shows (spec 2026-12-10 part 2, "its `onEvent` writes `step`,
 * `videos_read`, the avatar, the name and the latest cover to the row, at most once a second").
 *
 * `step` is the number of the three steps done (0 to 3), the same count `build-state.ts` turns into the ring's
 * wedges (0, 3, 7, 10). Pictures are kept only when https (the face and the card draw nothing else).
 */
import type { CalibrationEvent } from "@/lib/audience-next/run-calibration";
import { createLogger } from "@/lib/logger";

import type { AudienceBuildRow } from "./builds";

const log = createLogger({ module: "funnel-v3.build-progress" });

export interface BuildProgress {
  step: number;
  videos_read: number;
  avatar_url: string | null;
  display_name: string | null;
  latest_cover_url: string | null;
}

export const PROGRESS_MIN_GAP_MS = 1000;

/** The table's check is the literal, case-sensitive prefix (`like 'https://%'`): `HTTPS://…` parses as https but
 *  would fail the whole progress write, so it is dropped here. */
const https = (v: unknown): string | null => {
  if (typeof v !== "string" || !v.startsWith("https://")) return null;
  try {
    return new URL(v).protocol === "https:" ? v : null;
  } catch {
    return null;
  }
};

export function progressOfRow(row: AudienceBuildRow): BuildProgress {
  return {
    step: row.step,
    videos_read: row.videos_read,
    avatar_url: row.avatar_url,
    display_name: row.display_name,
    latest_cover_url: row.latest_cover_url,
  };
}

/** The progress after one event of the run; `plan` is the run's three step names, in order. */
export function progressAfter(p: BuildProgress, e: CalibrationEvent, plan: readonly string[]): BuildProgress {
  if (e.event === "stage" && e.data.status === "done") {
    const done = plan.indexOf(e.data.name) + 1;
    return done > p.step ? { ...p, step: done } : p;
  }
  if (e.event === "done") return { ...p, step: plan.length };
  if (e.event === "evidence") {
    const ev = e.data;
    return {
      ...p,
      videos_read: Math.max(p.videos_read, ev.videos.length),
      avatar_url: https(ev.avatarUrl) ?? p.avatar_url,
      display_name: ev.displayName?.trim() ? ev.displayName.trim().slice(0, 100) : p.display_name,
      latest_cover_url: https(ev.videos[0]?.coverUrl) ?? p.latest_cover_url,
    };
  }
  return p;
}

/**
 * Writes the latest progress at most once every `minGapMs`: the first push at once, later ones folded into one write
 * when the gap ends. `flush` writes what is pending now. A failed write is logged and dropped (the next one carries
 * the state); neither `push` nor `flush` ever throws, so the run's `onEvent` can call them as they are.
 */
export function progressWriter(
  write: (p: BuildProgress) => Promise<void>,
  opts: { minGapMs?: number } = {},
): { push(p: BuildProgress): void; flush(): Promise<void> } {
  const gap = opts.minGapMs ?? PROGRESS_MIN_GAP_MS;
  let last = Number.NEGATIVE_INFINITY;
  let pending: BuildProgress | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();

  const writeNow = () => {
    if (!pending) return;
    const p = pending;
    pending = null;
    last = Date.now();
    chain = chain
      .then(() => write(p))
      .catch((e: unknown) => {
        log.warn("build progress write failed", { err: e instanceof Error ? e.message : String(e) });
      });
  };

  return {
    push(p) {
      pending = p;
      if (timer) return;
      const wait = last + gap - Date.now();
      if (wait <= 0) writeNow();
      else
        timer = setTimeout(() => {
          timer = null;
          writeNow();
        }, wait);
    },
    async flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      writeNow();
      await chain;
    },
  };
}
