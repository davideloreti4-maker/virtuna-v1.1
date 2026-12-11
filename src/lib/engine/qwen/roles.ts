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
 * `groupA` = scores nothing, on the three since Part 1a-ii (two held back); `groupB` = feeds a number
 * creators see, moves only with an owner-approved sample (spec §3.3). LEGACY models may only sit on groupB
 * roles and on the Group A roles held back in Part 1a-ii (HELD_BACK in roles.test.ts), and only until
 * their move.
 *
 * Override one role for a rollback: QWEN_ROLE_<ROLE>=<model> (dots become underscores, upper case),
 * e.g. QWEN_ROLE_CHAT_ANALYZE=qwen3.7-flash. The value is trimmed; only allowed models are honoured,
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

/** Still running until their move (Group B samples, Part 1b; the two Group A roles held back in Part 1a-ii; a Group A role may be overridden back to one for a rollback). NEVER add a model here. */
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
  router: { model: MODEL.flash, group: "utility", where: "tools/router/router.ts (one call per typed signed-in chat turn, CHAT_ROUTER)" },
  // ── group A: scores nothing; on qwen3.8-flash since Part 1a-ii (2026-12-10), thinking off; two held back ──
  "chat.fallback": { model: MODEL.flash, group: "groupA", where: "persona and meet chat (chat-runner.ts, live); chat with creative chat off; the default model in skill-dispatch.ts and corpus-tool.ts loops" },
  // held on qwen3.7-flash (Part 1a-ii): the artefact guard blanked 11 holes in qwen3.8-flash's 5 answers vs 1 on qwen3.7-flash, owner's call; docs/engine/GROUP-A-MOVE-REPORT.md
  "chat.anonymous": { model: LEGACY.flash37, group: "groupA", where: "a /go visitor's chat turn (gate: scripts/live-chat-anon.mjs 6/6 refused, 0 leaked)" },
  "chat.analyze": { model: MODEL.flash, group: "groupA", where: "api/analyze/[id]/chat/route.ts" },
  "write.fallback": { model: MODEL.flash, group: "groupA", where: "hooks/ideas/script runners and remix/adapt.ts when their creative tool is off" },
  "remix.revise": { model: MODEL.flash, group: "groupA", where: "engine/remix/revise.ts when the remix creative tool is off (creative() sends the write role when on)" },
  "grounding.adapt": { model: MODEL.flash, group: "groupA", where: "grounding/adapt.ts when the skill's creative tool is off (creative() sends the write role when on)" },
  // held on qwen3.7-flash (Part 1a-ii): qwen3.8-flash paraphrased the connective words in 3/3 hook templates, until Part 3's lock maps; docs/engine/GROUP-A-MOVE-REPORT.md
  "grounding.extract": { model: LEGACY.flash37, group: "groupA", where: "grounding/extract.ts (the request) and grounding/orchestrator.ts (the row's model label)" },
  "judge.checkable": { model: MODEL.flash, group: "groupA", where: "tools/runners/checkable-judge.ts" },
  pillars: { model: MODEL.flash, group: "groupA", where: "content-pillars/cluster.ts" },
  "edit.agent": { model: MODEL.flash, group: "groupA", where: "edit/agent/model.ts, edit/agent/loop.ts, api/edit/agent-calls.ts" },
  "decode.live": { model: MODEL.flash, group: "groupA", where: "decode/live-decode.ts (no caller in src/ on 2026-12-10; scripts/verify-apify-first.ts only)" },
  intelligence: { model: MODEL.flash, group: "groupA", where: "ai/strategy-analysis.ts, ai/viral-explainer.ts (competitor intelligence); ai/intelligence-service.ts (the cache row's model label)" },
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
