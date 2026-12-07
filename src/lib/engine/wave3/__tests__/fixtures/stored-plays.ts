/**
 * Three real plays of ONE unchanged file, as prod stored them (engine 3.23.0, 9.5 s clip, five scenes;
 * `analysis_results.heatmap` of rows e8yGBItsSKSZ, knFYXQmqNSeP, tcA2_VChgnS1, read 2026-12-06).
 *
 * The page scored them 7%, 81% and 80% "watched to the end". In the first, five of the six heavy
 * viewers left together; in the other two they all stayed. Nothing here is invented: ids, attention
 * values and leaving seconds are the stored ones. Only the viewers' intents are missing from the
 * stored shape, so the helper below fills them with one fixed value.
 */
import type { FoldResponse } from "../../fold-prompts";
import type { PersonaSlot } from "../../persona-registry";
import type { SegmentGrid } from "../../../types";

type StoredViewer = {
  id: string;
  archetype: string;
  slot_type: "fyp" | "niche" | "loyalist" | "cross_niche";
  attentions: number[];
  swipe_predicted_at: number | null;
};

export const STORED_SEGMENTS = [
  { idx: 0, t_start: 0, t_end: 3, is_hook_zone: true, visual_event: "scene 1", audio_event: "" },
  { idx: 1, t_start: 3, t_end: 5, is_hook_zone: false, visual_event: "scene 2", audio_event: "" },
  { idx: 2, t_start: 5, t_end: 7, is_hook_zone: false, visual_event: "scene 3", audio_event: "" },
  { idx: 3, t_start: 7, t_end: 9, is_hook_zone: false, visual_event: "scene 4", audio_event: "" },
  { idx: 4, t_start: 9, t_end: 9.5, is_hook_zone: false, visual_event: "scene 5", audio_event: "" },
] as unknown as SegmentGrid[];

const v = (
  id: string,
  archetype: string,
  slot_type: StoredViewer["slot_type"],
  attentions: number[],
  swipe_predicted_at: number | null,
): StoredViewer => ({ id, archetype, slot_type, attentions, swipe_predicted_at });

/** Row e8yGBItsSKSZ: the page said 7%. */
const PLAY_LEFT_TOGETHER: StoredViewer[] = [
  v("fyp-1-tough_crowd-general", "tough_crowd", "fyp", [0.9, 0.05, 0, 0, 0], 3),
  v("fyp-2-lurker-general", "lurker", "fyp", [0.4, 0.35, 0.3, 0.2, 0], 7),
  v("fyp-3-high_engager-general", "high_engager", "fyp", [0.6, 0.5, 0.4, 0, 0], 5),
  v("fyp-4-saver-general", "saver", "fyp", [0.5, 0.45, 0.4, 0.35, 0.2], 9),
  v("fyp-5-sharer-general", "sharer", "fyp", [0.7, 0.6, 0.1, 0, 0], 5),
  v("fyp-6-purposeful_viewer-general", "purposeful_viewer", "fyp", [0.8, 0.75, 0.7, 0.6, 0.4], 9),
  v("niche_deep-1-niche_deep_buyer-general", "niche_deep_buyer", "niche", [0.9, 0.85, 0.8, 0.75, 0.6], null),
  v("niche_deep-2-niche_deep_scout-general", "niche_deep_scout", "niche", [0.8, 0.1, 0, 0, 0], 3),
  v("loyalist-1-loyalist-general", "loyalist", "loyalist", [0.95, 0.9, 0.85, 0.8, 0.7], null),
  v("cross_niche-1-cross_niche_curiosity-lifestyle", "cross_niche_curiosity", "cross_niche", [0.5, 0.4, 0.15, 0, 0], 5),
];

/** Row knFYXQmqNSeP: the page said 81%. */
const PLAY_STAYED_A: StoredViewer[] = [
  v("fyp-1-tough_crowd-general", "tough_crowd", "fyp", [0.8, 0.05, 0, 0, 0], 3),
  v("loyalist-1-loyalist-general", "loyalist", "loyalist", [0.95, 0.9, 0.85, 0.8, 0.75], null),
  v("fyp-3-high_engager-general", "high_engager", "fyp", [0.7, 0.6, 0.5, 0.4, 0.3], null),
  v("fyp-4-saver-general", "saver", "fyp", [0.6, 0.55, 0.5, 0.45, 0.4], null),
  v("fyp-2-lurker-general", "lurker", "fyp", [0.65, 0.6, 0.55, 0.5, 0.45], null),
  v("fyp-5-sharer-general", "sharer", "fyp", [0.6, 0.55, 0.5, 0.45, 0.4], null),
  v("fyp-6-purposeful_viewer-general", "purposeful_viewer", "fyp", [0.8, 0.75, 0.7, 0.65, 0.6], null),
  v("niche_deep-1-niche_deep_buyer-general", "niche_deep_buyer", "niche", [0.9, 0.85, 0.8, 0.75, 0.7], null),
  v("niche_deep-2-niche_deep_scout-general", "niche_deep_scout", "niche", [0.5, 0.3, 0.1, 0, 0], 5),
  v("cross_niche-1-cross_niche_curiosity-lifestyle", "cross_niche_curiosity", "cross_niche", [0.4, 0.35, 0.3, 0.25, 0.2], null),
];

/** Row tcA2_VChgnS1: the page said 80%. */
const PLAY_STAYED_B: StoredViewer[] = [
  v("fyp-1-tough_crowd-general", "tough_crowd", "fyp", [0.85, 0.05, 0, 0, 0], 3),
  v("fyp-2-lurker-general", "lurker", "fyp", [0.6, 0.7, 0.75, 0.8, 0.85], null),
  v("fyp-3-high_engager-general", "high_engager", "fyp", [0.7, 0.8, 0.85, 0.9, 0.95], null),
  v("fyp-4-saver-general", "saver", "fyp", [0.5, 0.6, 0.7, 0.8, 0.9], null),
  v("fyp-5-sharer-general", "sharer", "fyp", [0.6, 0.7, 0.65, 0.6, 0.55], null),
  v("fyp-6-purposeful_viewer-general", "purposeful_viewer", "fyp", [0.9, 0.95, 0.95, 0.95, 0.95], null),
  v("niche_deep-1-niche_deep_buyer-general", "niche_deep_buyer", "niche", [0.8, 0.85, 0.9, 0.95, 1], null),
  v("niche_deep-2-niche_deep_scout-general", "niche_deep_scout", "niche", [0.4, 0.3, 0.1, 0, 0], 5),
  v("loyalist-1-loyalist-general", "loyalist", "loyalist", [0.95, 0.98, 0.99, 1, 1], null),
  v("cross_niche-1-cross_niche_curiosity-lifestyle", "cross_niche_curiosity", "cross_niche", [0.5, 0.4, 0.2, 0, 0], 5),
];

/** A stored viewer as the model's answer had it: swiped from the first scene at or after the stored second. */
function asFoldViewer(viewer: StoredViewer): FoldResponse["personas"][number] {
  const at = viewer.swipe_predicted_at;
  const first = at == null ? -1 : STORED_SEGMENTS.findIndex((s) => s.t_start >= at);
  return {
    archetype: viewer.archetype,
    persona_id: viewer.id,
    watch_through_pct: 50,
    share_intent: 20,
    comment_intent: 20,
    save_intent: 20,
    rewatch_intent: 20,
    scroll_past_second: at ?? 0,
    segment_reactions: viewer.attentions.map((attention, i) => ({
      attention,
      swipe_predicted: first >= 0 && i >= first,
    })),
  };
}

const asPlay = (viewers: StoredViewer[]): FoldResponse => ({ personas: viewers.map(asFoldViewer) });

export const STORED_PLAY_LEFT_TOGETHER = asPlay(PLAY_LEFT_TOGETHER);
export const STORED_PLAY_STAYED_A = asPlay(PLAY_STAYED_A);
export const STORED_PLAY_STAYED_B = asPlay(PLAY_STAYED_B);

/** The ten viewers the three plays were asked for, in the order of the first stored row. */
export const STORED_SLOTS = PLAY_LEFT_TOGETHER.map((viewer) => ({
  persona_id: viewer.id,
  archetype: viewer.archetype,
  slot_type: viewer.slot_type === "niche" ? "niche_deep" : viewer.slot_type,
  niche: "general",
})) as unknown as PersonaSlot[];
