import { notFound } from "next/navigation";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import type { ResultRow } from "@/lib/result/types";
import { DevResult } from "./dev-result";

/**
 * /dev/result — the result page on a recorded run, for looking at it (and for
 * `scripts/result-shots.cjs`). Dev-only: the /dev layout opens it in production too (signed in; owner 2026-12-07).
 *
 *   /dev/result?fixture=<name>[&frames=<base>][&video=<url>][&processing=1][&t=<seconds>][&again=1]
 *              [&runframes=<n>][&own=1][&cover=<url>][&elapsed=<seconds>][&land=<seconds>][&spoken=<words>]
 *
 * - fixture: early (default), middle, opening, leak, holds, ending, no-groups, no-audience; and two rows
 *   that kept their plays (engine 3.27.0, so the score has a range): plays-steady (three plays that
 *   agree), plays-split (one play far from the others) and plays-talking (the first real 3.27.0 run in
 *   production, a 12.7 s talking clip, 7 Dec 2026); plays-cohorts (the same clip and scenes with the audience of a
 *   paid engine 3.29.0 test run, 7 Dec 2026: each viewer also answers for a cohort of 100)
 * - frames: every scene gets the frame `<base>/<index>.jpg` (the stored frames expire)
 * - video: plays this address as the run's video
 * - processing=1: the run is still in flight, started `elapsed` seconds ago (now when not given).
 *   The running screen shows a moment built from the parameters below instead of listening to the
 *   run's stream (none given: just opened, no frames, no cover, the clock counting):
 *   - runframes: n scene frames have arrived, `<frames base>/<i>.jpg` as `frames` gives them
 *   - own=1: the `video` address plays as the creator's own video (a run this tab started)
 *   - cover: the post's cover the stream named (a link run)
 *   - elapsed: the clock stands at these seconds (it does not count, so a shot is stable)
 *   - handle / views: the post's author and views, as a link run's `source` names them
 *   - groups=1: the roster has landed (the ten groups); scenes: the frame job's scene count
 *   - land: the running moment turns into the result after these seconds, so the landing can be
 *     looked at
 * - spoken: every scene's transcript says these words (the moment quotes them)
 * - again=1: shows "Simulate again" on a run without an audience (dormant in the app; do not press it on a real file)
 * - t: the playhead starts there instead of at rest
 */
const FIXTURES = {
  early: () => import("@/lib/result/__tests__/fixtures/early.json"),
  middle: () => import("@/lib/result/__tests__/fixtures/middle.json"),
  opening: () => import("@/lib/result/__tests__/fixtures/opening.json"),
  leak: () => import("@/lib/result/__tests__/fixtures/leak.json"),
  holds: () => import("@/lib/result/__tests__/fixtures/holds.json"),
  ending: () => import("@/lib/result/__tests__/fixtures/ending.json"),
  "no-groups": () => import("@/lib/result/__tests__/fixtures/no-groups.json"),
  "no-audience": () => import("@/lib/result/__tests__/fixtures/no-audience.json"),
  "plays-steady": () => import("@/lib/result/__tests__/fixtures/plays-steady.json"),
  "plays-split": () => import("@/lib/result/__tests__/fixtures/plays-split.json"),
  "plays-talking": () => import("@/lib/result/__tests__/fixtures/plays-talking.json"),
  "plays-cohorts": () => import("@/lib/result/__tests__/fixtures/plays-cohorts.json"),
} as const;

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || undefined;

export default async function DevResultPage({ searchParams }: { searchParams: Promise<Params> }) {
  // The result page exists in the new look only; with the flag off this page does not exist either.
  if (!NEW_LOOK_ENABLED) notFound();
  const params = await searchParams;
  const name = one(params.fixture) ?? "early";
  if (!(name in FIXTURES)) notFound();
  const loaded = await FIXTURES[name as keyof typeof FIXTURES]();
  const row = JSON.parse(JSON.stringify(loaded.default)) as ResultRow;
  const spoken = one(params.spoken);
  // The recorded runs carry no transcript; `spoken` puts these words on every scene.
  if (spoken && row.heatmap?.segments) {
    row.verbatim = { segments: row.heatmap.segments.map((s) => ({ idx: s.idx, spoken_text: spoken })) };
  }
  const t = one(params.t);
  const count = (value: string | undefined) => {
    // `one` never gives "" (that would read as 0); without a value, Number gives NaN.
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 ? n : undefined;
  };

  return (
    <DevResult
      row={row}
      frames={one(params.frames) ?? null}
      video={one(params.video) ?? null}
      processing={one(params.processing) === "1"}
      simulateAgain={one(params.again) === "1"}
      t={t != null && Number.isFinite(Number(t)) ? Number(t) : undefined}
      run={{
        frames: count(one(params.runframes)),
        own: one(params.own) === "1",
        cover: one(params.cover),
        elapsed: count(one(params.elapsed)),
        handle: one(params.handle),
        views: count(one(params.views)),
        groups: one(params.groups) === "1",
        scenes: count(one(params.scenes)),
      }}
      land={count(one(params.land))}
    />
  );
}
