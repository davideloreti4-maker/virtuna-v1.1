import type { HeatmapPayload } from "@/lib/engine/types";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";
import type { ActionCounts, WatchTime } from "./watch-time";

/**
 * The result page of the new look reads a stored simulation through these types
 * (spec: docs/superpowers/specs/2026-11-19-result-page-design.md).
 *
 * Timing, as the engine stores it: a simulated viewer's `swipe_predicted_at` is the START of the
 * scene they leave in. Nothing says when inside that scene. So the share still watching is known
 * at the END of each scene and nowhere in between.
 */

/** What the page reads from `GET /api/analysis/[id]`. Everything is optional: rows vary by age. */
export interface ResultRow {
  id: string;
  engine_version?: string | null;
  input_mode?: string | null;
  video_storage_path?: string | null;
  /** True while the run is in flight (the endpoint derives it). */
  processing?: boolean | null;
  /** When the run was started (ISO). Tells a run in flight from one whose pipeline died. */
  created_at?: string | null;
  heatmap?: HeatmapPayload | null;
  persona_behavioral_aggregate?: {
    share_pct?: number | null;
    comment_pct?: number | null;
    save_pct?: number | null;
    loop_pct?: number | null;
  } | null;
  variants?: {
    filmstrip_segments?: Array<{ idx: number; keyframe_uri?: string | null }> | null;
  } | null;
  /**
   * What the engine heard, per scene (`VerbatimPayload`): the same `idx` as the heatmap's segments
   * (both are cut from one list of segments). Stored only when some scene has words, so a clip
   * nobody speaks in has none.
   */
  verbatim?: {
    segments?: Array<{ idx: number; spoken_text?: string | null }> | null;
  } | null;
}

export interface Scene {
  index: number;
  /** Seconds. */
  t0: number;
  t1: number;
  /** A still of the scene, while its address lasts (about 30 days after the run). */
  frame: string | null;
  /** The engine's one sentence on what is on screen. Null when it has none worth showing. */
  description: string | null;
  /** The words said in the scene, as the engine transcribed them. Null when nothing was heard. */
  spoken: string | null;
}

export interface Viewer {
  group: Archetype;
  /** The share of the audience this viewer carries, 0 to 100. The ten add up to 100. */
  weight: number;
  /** Carries a real share of the result (10% or more). Six of the ten do on most runs. */
  heavy: boolean;
  /** The scene they leave in, or null when they watch to the end. */
  leftScene: number | null;
  /**
   * From engine 3.29.0 the viewer also answers for a cohort of 100 people like them: how many still
   * watch at 1 s and 2 s (`early`) and at the end of each scene (`ends`), as answered. Null on older
   * rows and when the answer was incomplete.
   */
  cohort: { early: readonly [number, number]; ends: readonly number[] } | null;
  /**
   * The viewer's own still-watching line, 0 to 100: their cohort's counts in time order and never
   * going up, or, without a group, 100 until the end of the scene before the one they leave in and 0
   * at its end.
   */
  line: CurvePoint[];
  /** What the viewer's cohort of 100 does, as counts of people (engine 3.29.0). Null without one. */
  actions: { likes: number; comments: number; shares: number; saves: number; follows: number } | null;
}

/** `[seconds, percent still watching]`. */
export type CurvePoint = readonly [t: number, pct: number];

export interface Audience {
  /** The clip's length in seconds: the end of the last scene. */
  clipS: number;
  scenes: Scene[];
  viewers: Viewer[];
  /** 100% at 0:00, then one point at the end of each scene. `points[k + 1]` ends scene k. */
  points: CurvePoint[];
  /**
   * The still-watching line as drawn and read between scenes: every time any viewer's line has a
   * value, the viewers added up by weight. The same as `points` on a run without groups; with groups
   * it also has 0:01 and 0:02.
   */
  line: CurvePoint[];
  /** Every viewer answered for a group of 100 (engine 3.29.0): the line is 1,000 people, not ten. */
  grouped: boolean;
}

export interface Headline {
  /** Whole percent. */
  value: number;
  label: string;
}

export type VerdictKind = "opening" | "early" | "middle" | "ending" | "leak" | "holds";

export interface Verdict {
  kind: VerdictKind;
  sentence: string;
  /** The scene the sentence names. The page's one coral mark. Null when it names none. */
  scene: number | null;
}

export type GroupStatus = "watching" | "leaving" | "left" | "absent";

export interface GroupRow {
  group: Archetype;
  name: string;
  /** False when the run has no viewer of this group. */
  present: boolean;
  /** The group's share of the audience, 0 to 100. */
  weight: number;
  heavy: boolean;
  /** The part of the group's weight still watching at the playhead, 0 to 1. */
  lit: number;
  status: GroupStatus;
  /** The end of the scene its last viewer leaves in (seconds); null while any of them stays. */
  leftBy: number | null;
  /** Every viewer of the group leaves in the scene the sentence names. */
  named: boolean;
  /**
   * The group is people, not one viewer (a grouped run): it "left" once most of them are gone, and
   * `leftBy` is when its share first falls under half.
   */
  most: boolean;
}

export interface Intent {
  id: "share" | "comment" | "rewatch" | "save";
  label: string;
  /** The engine's 0 to 100 intent index. It has no threshold for "low" or "high". */
  value: number;
}

/** The lowest and the highest value over the plays of one run (and the shown value itself). */
export interface Margin {
  low: number;
  high: number;
}

/** A share still watching, whole percent, with its margin; the margin is null without two plays. */
export interface Stop {
  value: number;
  margin: Margin | null;
}

/**
 * The score's breakdown: three stops on the still-watching line, the average watch, and the scene
 * that loses the most. Every number is read off the stored audience; nothing here is graded.
 */
export interface Breakdown {
  /** How many plays the margins come from. Under two there is no margin. */
  plays: number;
  /** Still watching at `hookS` (0:03). Null for a clip that ends before it. */
  hook: Stop | null;
  hookS: number;
  /** Still watching halfway through, at `middleS`. */
  middle: Stop;
  middleS: number;
  /** Watched to the end: the page's one number (`headlineOf`). */
  end: Stop;
  /** Seconds. */
  avgWatchS: { value: number; margin: Margin | null };
  /**
   * The scene that loses the most viewers (the earlier on a tie): its times, the share lost in it
   * (whole percent), and in how many of the plays it is also the scene that loses the most (null
   * without two plays). Null when nobody leaves.
   */
  mostLeave: { t0: number; t1: number; lost: number; agree: number | null } | null;
}

export interface VideoModel {
  id: string;
  /** "Video · 0:29" */
  title: string;
  clipS: number;
  audience: Audience;
  headline: Headline;
  verdict: Verdict;
  /** The scene the sentence names, or null. */
  moment: Scene | null;
  avgWatchS: number;
  breakdown: Breakdown;
  /** TikTok Studio's watch-time numbers, read off the line (`watchTimeOf`). */
  watchTime: WatchTime;
  /** What 1,000 views do, from the cohorts' counts (engine 3.29.0). Null on older runs. */
  actions: ActionCounts | null;
  /** Longest first. Null when the run stored none. */
  intents: Intent[] | null;
  /** The storage path of the video, for `/api/videos/sign`. Null when there is no file to play. */
  videoPath: string | null;
  /** The page is taking stills from the file for scenes without a frame (`useFileFrames`): the line keeps its strip. */
  framesComing?: boolean;
}

export type ResultState =
  | { kind: "loading" }
  /** `startedAt`: when the run began (ms), for the running screen's clock; null when unknown. */
  | { kind: "running"; id: string; startedAt: number | null }
  /** Still marked as in flight long after any run ends: the pipeline died and nothing will arrive. */
  | { kind: "stalled"; id: string }
  | { kind: "no-audience"; id: string; title: string; videoPath: string | null }
  | { kind: "result"; model: VideoModel };
