// src/lib/engine/qwen/roles.ts
/**
 * roles.ts — the ONE place a model is named (engine program Part 1, spec
 * docs/superpowers/specs/2026-12-10-three-models-design.md; owner 2026-12-10: "these are the only
 * models we want to run on: qwen4-max, qwen3.8-flash, if needed for audio/video qwen3.8-omni-flash").
 *
 * Every call site names a ROLE and asks `roleModel(role)` at call time. A guard test
 * (model-allowlist.test.ts) fails if a model id appears anywhere else in src/ (cost.ts's price table
 * excepted). Pure module: no imports, so any file, client or server, may use it.
 *
 * Groups: `words` = text creators read; `utility` = shapes words or structure, scores nothing;
 * `groupA` = scores nothing, moves to the three in Part 1a-ii; `groupB` = feeds a number creators see,
 * moves only with an owner-approved sample (spec §3.3). LEGACY models may only sit on groupA/groupB
 * roles, and only until their move.
 *
 * Override one role for a rollback: QWEN_ROLE_<ROLE>=<model> (dots become underscores, upper case),
 * e.g. QWEN_ROLE_CHAT_ANONYMOUS=qwen3.8-flash. The value is trimmed; only allowed models are honoured,
 * and any other value warns once and falls back to the registry's model. Full policy: docs/MODEL-POLICY.md.
 */

export const MODEL = {
  max: "qwen4-max",
  flash: "qwen3.8-flash",
  omni: "qwen3.8-omni-flash",
} as const;

/** Owner 2026-12-10: none of the three makes embeddings, so search keeps its embedding model. */
export const EMBEDDING_MODEL = "text-embedding-v3";
/** Instagram audio for the audience watch, until the 5-reel test against MODEL.omni (spec §3.3). */
export const ASR_MODEL = "qwen3-asr-flash";

/** Still running until their move (Part 1a-ii / Group B samples). NEVER add a model here. */
export const LEGACY = {
  flash37: "qwen3.7-flash",
  omni35: "qwen3.5-omni-flash",
} as const;

export const ALLOWED_MODELS: ReadonlySet<string> = new Set<string>([
  ...Object.values(MODEL),
  EMBEDDING_MODEL,
  ASR_MODEL,
  ...Object.values(LEGACY),
]);

export type RoleGroup = "words" | "utility" | "groupA" | "groupB";

export interface RoleSpec {
  model: string;
  group: RoleGroup;
  /** Where the role is called, so a reader can find it without grepping. */
  where: string;
}

export const ROLES = {
  // ── words creators read ──────────────────────────────────────────────────────────────────────
  chat: { model: MODEL.max, group: "words", where: "chat-model.ts, chat-agent-loop.ts (signed-in, creative chat on)" },
  web: { model: MODEL.max, group: "words", where: "tools/web-tool.ts" },
  write: { model: MODEL.max, group: "words", where: "qwen/creative.ts creative(): hooks, ideas, script, remix writing" },
  // ── utility (already on the three) ──────────────────────────────────────────────────────────────
  utility: { model: MODEL.flash, group: "utility", where: "distill-query, fold-thread-summary, remix/decode, the closing line in api/tools/{hooks,ideas,script,refine}" },
  // ── group A: moves in Part 1a-ii ────────────────────────────────────────────────────────────────
  "chat.fallback": { model: LEGACY.flash37, group: "groupA", where: "chat with creative chat off; chat-runner.ts; the default model in skill-dispatch.ts and corpus-tool.ts loops" },
  "chat.anonymous": { model: LEGACY.flash37, group: "groupA", where: "a /go visitor's chat turn (gate: scripts/live-chat-anon.mjs 6/6 refused, 0 leaked)" },
  "chat.analyze": { model: LEGACY.flash37, group: "groupA", where: "api/analyze/[id]/chat/route.ts" },
  "write.fallback": { model: LEGACY.flash37, group: "groupA", where: "hooks/ideas/script runners and remix/adapt.ts when their creative tool is off" },
  "remix.revise": { model: LEGACY.flash37, group: "groupA", where: "engine/remix/revise.ts when the remix creative tool is off (creative() sends the write role when on)" },
  "grounding.adapt": { model: LEGACY.flash37, group: "groupA", where: "grounding/adapt.ts when the skill's creative tool is off (creative() sends the write role when on)" },
  "grounding.extract": { model: LEGACY.flash37, group: "groupA", where: "grounding/extract.ts (the request) and grounding/orchestrator.ts (the row's model label)" },
  "judge.checkable": { model: LEGACY.flash37, group: "groupA", where: "tools/runners/checkable-judge.ts" },
  pillars: { model: LEGACY.flash37, group: "groupA", where: "content-pillars/cluster.ts" },
  "edit.agent": { model: LEGACY.flash37, group: "groupA", where: "edit/agent/model.ts, edit/agent/loop.ts, api/edit/agent-calls.ts" },
  "decode.live": { model: LEGACY.flash37, group: "groupA", where: "decode/live-decode.ts" },
  intelligence: { model: LEGACY.flash37, group: "groupA", where: "ai/strategy-analysis.ts, ai/viral-explainer.ts (competitor intelligence); ai/intelligence-service.ts (the cache row's model label)" },
  // ── group B: feeds a number creators see; moves only with an owner-approved sample ──────────────
  apollo: { model: LEGACY.flash37, group: "groupB", where: "engine/apollo-judge.ts; aggregator.ts label" },
  fold: { model: LEGACY.flash37, group: "groupB", where: "engine/wave3/fold.ts" },
  "text.read": { model: LEGACY.flash37, group: "groupB", where: "engine/flash/run-flash-text-mode.ts, run-predict-panel.ts" },
  characterize: { model: LEGACY.flash37, group: "groupB", where: "audience/characterize-content.ts" },
  lanes: { model: LEGACY.flash37, group: "groupB", where: "engine/lanes/synthesize-lanes.ts" },
  simulate: { model: LEGACY.flash37, group: "groupB", where: "tools/runners/simulate-runner.ts" },
  "pipeline.read": { model: LEGACY.flash37, group: "groupB", where: "engine/pipeline.ts (text-only read)" },
  "sim1.read": { model: LEGACY.flash37, group: "groupB", where: "engine/stimulus/tier.ts sim1ModelForTier (the profile-runner READ, both tiers)" },
  "stimulus.vision": { model: LEGACY.flash37, group: "groupB", where: "engine/stimulus/vision.ts" },
  "calibrate.synth": { model: LEGACY.flash37, group: "groupB", where: "audience/enrich-signature.ts synth" },
  "audience.watch": { model: LEGACY.flash37, group: "groupB", where: "audience/enrich-signature.ts watch" },
  "profile.bake.text": { model: LEGACY.flash37, group: "groupB", where: "audience/profile-bake.ts text call" },
  "omni.video": { model: LEGACY.omni35, group: "groupB", where: "qwen/omni-analysis.ts, audience/profile-bake.ts person-video, aggregator.ts label" },
  "split.video": { model: LEGACY.flash37, group: "groupB", where: "qwen/split/run.ts video + merge legs" },
  "split.audio": { model: LEGACY.omni35, group: "groupB", where: "qwen/split/run.ts audio leg" },
  asr: { model: ASR_MODEL, group: "groupB", where: "qwen/transcribe.ts" },
  embedding: { model: EMBEDDING_MODEL, group: "utility", where: "grounding/embedder.ts" },
} as const satisfies Record<string, RoleSpec>;

export type Role = keyof typeof ROLES;

export function roleEnvKey(role: Role): string {
  return `QWEN_ROLE_${role.replace(/\./g, "_").toUpperCase()}`;
}

/** Override keys already warned about, so a rejected override warns once, not on every call. */
const warnedOverrideKeys = new Set<string>();

/**
 * The model for `role`: its env override (trimmed) when set and allowed, else the registry's. Read at
 * call time. An override naming a model outside ALLOWED_MODELS is ignored with one warning per key.
 */
export function roleModel(role: Role): string {
  // scripts/ is not type-checked, so an unknown role can reach here at run time.
  if (!Object.prototype.hasOwnProperty.call(ROLES, role)) {
    throw new Error(`unknown model role "${role}" (roles.ts)`);
  }
  const fallback = ROLES[role].model;
  const key = roleEnvKey(role);
  const override = process.env[key]?.trim();
  if (!override) return fallback;
  if (ALLOWED_MODELS.has(override)) return override;
  if (!warnedOverrideKeys.has(key)) {
    warnedOverrideKeys.add(key);
    console.warn(`[roles] ${key}="${override}" is not an allowed model and is ignored; using ${fallback}`);
  }
  return fallback;
}

/** The env vars that named models before the registry. They are no longer read. */
const RETIRED_MODEL_ENV = [
  "QWEN_REASONING_MODEL",
  "QWEN_APOLLO_MODEL",
  "QWEN_CALIBRATE_MODEL",
  "QWEN_WATCH_MODEL",
  "QWEN_OMNI_MODEL",
  "QWEN_ASR_MODEL",
  "QWEN_UNBOUND_CHAT_MODEL",
  "QWEN_UTILITY_MODEL",
  "QWEN_CREATIVE_MODEL",
  "QWEN_DECODE_MODEL",
  "QWEN_EMBEDDING_MODEL",
  "FLASH_MODEL",
  "FOLD_MODEL",
  "EMBEDDING_MODEL",
] as const;

export function legacyModelEnvSet(env: NodeJS.ProcessEnv = process.env): string[] {
  return RETIRED_MODEL_ENV.filter((name) => !!env[name]);
}
