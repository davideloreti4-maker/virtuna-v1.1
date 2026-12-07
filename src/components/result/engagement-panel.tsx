"use client";

import dynamic from "next/dynamic";
import { memo, useCallback, useMemo, useState } from "react";
import { porcelainLegend, type PorcelainLook } from "@/components/audience-lens/cortex-porcelain";
import { Card } from "@/components/ui/card";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { predictedBold, type NetworkId } from "@/lib/brain/cortex-sim";
import { brainTrackOf } from "@/lib/result/brain-track";
import { sceneIndexAt } from "@/lib/result/curve";
import { timecode } from "@/lib/result/format";
import { barLength, mostLikely } from "@/lib/result/most-likely";
import { attentionOf, type AttentionRead } from "@/lib/result/scene-attention";
import type { Intent, Scene, VideoModel } from "@/lib/result/types";
import { cn } from "@/lib/utils";
import { INTENT_GLYPHS } from "./engagement-icons";
import { STRIP_CROP } from "./first-block";
import { usePlayhead } from "./playhead";
import { usePaintedTheme } from "./use-painted-theme";
import { ActionCountsCard } from "./watch-numbers";

// WebGL (three.js): browser only, never rendered on the server.
const CortexCanvas = dynamic(() => import("@/components/audience-lens/CortexCanvas"), { ssr: false });

/**
 * Engagement (owner 2026-12-07: the Brain page folds in here): what viewers are likely to do, then
 * where their attention holds and breaks, scene by scene.
 *
 * 1. "What viewers are likely to do": the four actions, longest bar first, no numbers and no verdict
 *    words (the intent value is the engine's 0 to 100 index, not a share of viewers). The single
 *    highest carries "Most likely"; a tie for the highest names none.
 * 2. "Attention, scene by scene": the existing 3D brain, driven by the model at the playhead, as a band
 *    across the card's top; under it one row per scene: its frame, its word ("Locked in", "Holding",
 *    "Breaks", "Drifting", "Lost them"), its times, what is said in it, and the model's attention as a
 *    bar (`attentionOf`). The scene that loses the most is the break, with the share it loses; coral
 *    only when it is the scene the sentence names. A row plays the video from its scene; while the
 *    video plays, the scene under the playhead is lit.
 */
export function EngagementPanel({ model }: { model: VideoModel }) {
  return (
    <div data-result="engagement" className="flex flex-col gap-2.5 md:gap-4">
      <ActionCountsCard model={model} />
      {model.intents ? (
        <LikelyActions intents={model.intents} />
      ) : (
        // Every stored run with an audience kept them (7 Dec 2026); an empty card would read as broken.
        <Card data-result="intents" className="px-[18px] pb-[18px] pt-1.5 md:px-[22px] md:pt-2">
          <h2 className={HEADING}>What viewers are likely to do</h2>
          <p className="pt-1 text-ui text-foreground-secondary">This run did not keep them.</p>
        </Card>
      )}
      <Attention model={model} />
    </div>
  );
}

/** A card's heading, at the same place in each card (this page's, and the score's). */
export const HEADING = "px-0.5 pb-[5px] pt-3 text-label font-[560] text-foreground-secondary";

/** A bar of the track's full length, filled in ink to `pct` (0 to 100). Decorative to readers. */
export function Bar({ pct, kind, className }: { pct: number; kind: "intent" | "score" | "attention"; className?: string }) {
  return (
    <div data-bar={kind} aria-hidden="true" className={cn("relative h-2", className)}>
      <div className="h-full overflow-hidden rounded-full bg-track">
        <div data-fill className="h-full rounded-full bg-foreground" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/**
 * "What viewers are likely to do" (`.en-c`, `.en-h`, `.en-r.ra`): the heading, then one row per
 * action, longest bar first, hairlines between the rows. A row: the glyph (18, secondary), the label
 * (76 wide), the bar (`barLength`: a near-zero action still shows a stub), and on the row with the
 * single longest bar "Most likely" at its right end. The other rows keep the tag's room empty:
 * all four tracks are the same length, or the most likely action would get the shortest bar. Rows are
 * 52 tall on the phone and 48 on desktop.
 */
const TAG = "shrink-0 rounded-full bg-action px-2 text-label font-[560] leading-5 text-action-foreground";

function LikelyActions({ intents }: { intents: Intent[] }) {
  const top = mostLikely(intents);
  return (
    <Card data-result="intents" className="px-[18px] pb-2 pt-1.5 md:px-[22px] md:pt-2">
      <h2 className={HEADING}>What viewers are likely to do</h2>
      <ol aria-label="Most likely first">
        {intents.map((intent, i) => {
          const Glyph = INTENT_GLYPHS[intent.id];
          return (
            <li
              key={intent.id}
              className={cn("flex h-[52px] items-center gap-3 md:h-12", i > 0 && "border-t border-border")}
            >
              <Glyph size={18} className="shrink-0 text-foreground-secondary" />
              <span className="w-[76px] shrink-0 text-ui font-[560] text-foreground">{intent.label}</span>
              <Bar kind="intent" pct={barLength(intent.value)} className="min-w-0 flex-1" />
              {top !== null &&
                (intent.id === top ? (
                  <span data-part="most-likely" className={TAG}>
                    Most likely
                  </span>
                ) : (
                  // The tag's room in the other rows, so every track is the same length and the bars
                  // compare. Its words are drawn by CSS only: nothing for a reader, nothing to copy.
                  <span
                    data-part="most-likely-room"
                    aria-hidden="true"
                    className={cn(TAG, "invisible after:content-['Most_likely']")}
                  />
                ))}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

// ── attention ────────────────────────────────────────────────────────────────

/**
 * The brain is handed a new reading at most four times a second while the playhead moves (the
 * reading is taken on quarter seconds; the canvas walks its surface between readings itself). The
 * rows render again only when the lit scene changes: they and the stage are memoised.
 */
function Attention({ model }: { model: VideoModel }) {
  const playhead = usePlayhead();
  const track = useMemo(() => brainTrackOf(model), [model]);
  const read = useMemo(() => attentionOf(model.audience, track.drive), [model.audience, track]);
  const look: PorcelainLook = usePaintedTheme() === "dark" ? "porcelain-dark" : "porcelain-light";
  const reducedMotion = usePrefersReducedMotion();

  const moving = !playhead.resting;
  const t = moving ? Math.min(model.clipS, Math.floor(playhead.t * 4) / 4) : model.clipS;
  const bold = useMemo(() => predictedBold(track.drive, t), [track, t]);
  const lit = moving ? sceneIndexAt(model.audience.scenes, playhead.t) : null;

  return (
    <div>
      <Card data-result="attention" className="overflow-hidden p-0">
        <BrainStage
          seed={track.seed}
          bold={bold}
          t={t}
          look={look}
          reducedMotion={reducedMotion}
          corner={moving ? `At ${timecode(t)}` : null}
        />
        <div className="px-[18px] pb-2 pt-1.5 md:px-[22px] md:pt-2">
          <h2 className={HEADING}>Attention, scene by scene</h2>
          <SceneRows
            scenes={model.audience.scenes}
            read={read}
            named={model.verdict.scene}
            lit={lit}
            playFrom={playhead.playFrom}
          />
        </div>
      </Card>
      <p className="mt-2.5 px-1 text-label leading-4 text-foreground-secondary">
        A model of attention, not a scan. Tap a scene to watch it.
      </p>
    </div>
  );
}

/** The stage behind the brain (`--stage` in the mock), from the theme's tokens. */
const STAGE: Record<PorcelainLook, string> = {
  "porcelain-light":
    "radial-gradient(90% 80% at 50% 40%, var(--color-surface) 0%, color-mix(in srgb, var(--color-surface) 30%, var(--color-background)) 100%)",
  "porcelain-dark":
    "radial-gradient(80% 70% at 50% 42%, color-mix(in srgb, var(--color-surface-elevated) 60%, var(--color-surface)) 0%, var(--color-surface) 100%)",
};

/** The shadow the brain casts on its stage (`--bshadow`, without the dark theme's warm glow). */
const CAST: Record<PorcelainLook, string> = {
  "porcelain-light": "drop-shadow(0 22px 20px color-mix(in srgb, var(--color-foreground) 16%, transparent))",
  "porcelain-dark": "drop-shadow(0 26px 24px color-mix(in srgb, var(--color-scrim) 83%, transparent))",
};

/** The brain's band across the card's top: 208 tall, the brain 232 drawn centred in it. */
const BrainStage = memo(function BrainStage({
  seed,
  bold,
  t,
  look,
  reducedMotion,
  corner,
}: {
  seed: number;
  bold: Record<NetworkId, number>;
  t: number;
  look: PorcelainLook;
  reducedMotion: boolean;
  corner: string | null;
}) {
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const [warm, hot] = porcelainLegend(look);

  return (
    <div
      data-result="brain-stage"
      className="relative h-[208px] overflow-hidden border-b border-border"
      style={{ backgroundImage: STAGE[look] }}
    >
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-x-0 top-[-12px] h-[232px] motion-safe:transition-opacity motion-safe:duration-500",
          ready ? "opacity-100" : "opacity-0",
        )}
        style={{ filter: CAST[look] }}
      >
        <CortexCanvas seed={seed} bold={bold} t={t} look={look} reducedMotion={reducedMotion} onReady={onReady} />
      </div>
      {/* On the phone a touch on the brain scrolls the page: the canvas's turn-it-by-hand control
          would otherwise hold every gesture that starts on it. */}
      <div className="absolute inset-0 @min-[520px]:hidden" />
      {corner && (
        <span className="absolute left-[18px] top-3.5 text-meta font-[560] leading-[21px] text-foreground-secondary tabular-nums md:left-[22px]">
          {corner}
        </span>
      )}
      <span className="absolute right-[18px] top-[15px] flex items-center gap-[7px] text-label leading-[21px] text-foreground-secondary md:right-[22px]">
        <span>calm</span>
        <i
          aria-hidden="true"
          className="block h-[5px] w-11 rounded-full"
          style={{
            backgroundImage: `linear-gradient(90deg, color-mix(in srgb, var(--color-foreground) 10%, transparent), ${warm}, ${hot})`,
          }}
        />
        <span>active</span>
      </span>
    </div>
  );
});

/** The break's tag: coral only on the scene the sentence names (the page's one coral meaning). */
const BREAK_TAG = "shrink-0 rounded-full px-2 text-label font-[560] leading-5 tabular-nums";

const SceneRows = memo(function SceneRows({
  scenes,
  read,
  named,
  lit,
  playFrom,
}: {
  scenes: readonly Scene[];
  read: AttentionRead;
  /** The scene the page's sentence names. */
  named: number | null;
  /** The scene under the playhead while the video moves; null at rest. */
  lit: number | null;
  playFrom: (t: number) => void;
}) {
  return (
    <ol aria-label="Scenes, in order" className="divide-y divide-border">
      {read.scenes.map((s) => {
        const scene = scenes[s.index]!;
        const words = scene.spoken ? `“${scene.spoken}”` : scene.description;
        const isLit = s.index === lit;
        return (
          <li key={s.index} data-scene={s.index} data-word={s.word}>
            <button
              type="button"
              onClick={() => playFrom(s.t0)}
              aria-current={isLit ? "true" : undefined}
              className={cn(
                "-mx-2 my-1 flex w-[calc(100%+16px)] items-center gap-3 rounded-lg px-2 py-1.5 text-left",
                "motion-safe:transition-colors motion-safe:duration-150 hover:bg-hover",
                isLit && "bg-active hover:bg-active",
              )}
            >
              <span className="relative block h-14 w-8 shrink-0 overflow-hidden rounded-md bg-surface-sunken shadow-[0_0_0_1px_var(--color-border)]">
                {scene.frame && (
                  // eslint-disable-next-line @next/next/no-img-element -- a stored frame's signed address
                  <img src={scene.frame} alt="" draggable={false} className={cn("block h-full w-full", STRIP_CROP)} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span data-part="word" className="text-ui font-[560] text-foreground">
                    {s.word}
                  </span>
                  <span className="text-meta text-foreground-secondary tabular-nums">
                    {timecode(s.t0)}–{timecode(s.t1)}
                  </span>
                  <span className="sr-only">. Play from here.</span>
                </span>
                {words && <span className="mt-0.5 block truncate text-meta text-foreground-secondary">{words}</span>}
              </span>
              {s.index === read.breaks && (
                <span
                  data-part="break"
                  className={cn(
                    BREAK_TAG,
                    s.index === named ? "bg-below-soft text-below-text" : "bg-surface-sunken text-foreground-secondary",
                  )}
                >
                  {s.lost}% leave
                </span>
              )}
              <Bar pct={s.level} kind="attention" className="w-14 shrink-0 @min-[440px]:w-28" />
            </button>
          </li>
        );
      })}
    </ol>
  );
});
