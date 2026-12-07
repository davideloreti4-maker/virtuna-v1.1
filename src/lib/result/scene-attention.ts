import { RESTING_DRIVE, type DriveInput } from "@/lib/brain/cortex-sim";
import type { Audience } from "./types";

/**
 * Attention, scene by scene (owner 2026-12-07: the Brain page moves into Engagement, its signals made
 * useful). The brain model (`cortex-sim`) is grounded on the still-watching line only, so its four
 * curves rose the same way on every clip. Read per scene and stimulus-locked instead (its attention
 * drive, before the haemodynamic lag that pushed every curve ~5 s late), it says which scenes hold
 * attention and where it breaks: the thing an editor can act on. A model of attention, not a scan.
 *
 * The level leaves out the model's onset jolt (`neuralDrive`'s `onset`): every clip has it, and it
 * called the opening "locked in" on a run where a third leave in it.
 */

/** A scene's attention in a word, highest first; "Breaks" is the scene that loses the most. */
export type AttentionWord = "Locked in" | "Holding" | "Breaks" | "Drifting" | "Lost them";

export interface SceneAttention {
  index: number;
  /** Seconds. */
  t0: number;
  t1: number;
  /** 0 to 100: the model's attention over the scene, above its resting level, out of its headroom. */
  level: number;
  word: AttentionWord;
  /** The share of the audience that leaves in this scene, whole percent. */
  lost: number;
}

export interface AttentionRead {
  scenes: SceneAttention[];
  /** The scene where attention breaks: the one that loses the most (the earlier on a tie), when it
   *  loses at least `BREAK_MIN` points. Null when no scene does. */
  breaks: number | null;
}

/** Points of the audience a scene must lose before it is called the break. */
export const BREAK_MIN = 5;
/** Samples of the drive across one scene. */
const SAMPLES = 6;
/** The attention network's resting drive, and its drive with the whole audience still watching. */
const REST = RESTING_DRIVE.dorsal_attention;
const FULL = 0.82;
/** The attention drive at a share still watching, without the onset (`neuralDrive`, grounded). */
const attentionDrive = (r: number) => 0.1 + 0.72 * r * r;

/** The level's lower edges for each word. */
const WORDS: ReadonlyArray<[number, Exclude<AttentionWord, "Breaks">]> = [
  [80, "Locked in"],
  [50, "Holding"],
  [25, "Drifting"],
];

/** A level in a word (the break is named by `attentionOf`, not by its level). */
export function attentionWord(level: number): Exclude<AttentionWord, "Breaks"> {
  return WORDS.find(([edge]) => level >= edge)?.[1] ?? "Lost them";
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** The run's scenes with their attention, from the model's grounded drive (`brainTrackOf(model).drive`). */
export function attentionOf(audience: Audience, drive: DriveInput): AttentionRead {
  const { retentionAt, durationS } = drive;
  let breaks: number | null = null;
  let most = 0;
  const scenes = audience.scenes.map((scene, k): SceneAttention => {
    const span = scene.t1 - scene.t0;
    let sum = 0;
    for (let i = 0; i < SAMPLES; i++) {
      const t = scene.t0 + (span * (i + 0.5)) / SAMPLES;
      // A drive without a line (none on a video result) reads as the whole audience watching.
      sum += attentionDrive(retentionAt ? clamp01(retentionAt(durationS > 0 ? t / durationS : 0)) : 1);
    }
    const level = Math.round(clamp01((sum / SAMPLES - REST) / (FULL - REST)) * 100);
    const lost = Math.max(0, Math.round(audience.points[k]![1] - audience.points[k + 1]![1]));
    // Strictly more: the earlier scene keeps a tie.
    if (lost >= BREAK_MIN && lost > most) {
      most = lost;
      breaks = k;
    }
    return { index: k, t0: scene.t0, t1: scene.t1, level, word: attentionWord(level), lost };
  });
  if (breaks !== null) scenes[breaks]!.word = "Breaks";
  return { scenes, breaks };
}
