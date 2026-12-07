/**
 * The logo wall under the hero's window (band.tsx): who it is made for, what it is built on, whose it is.
 *
 * A model is shown as "Built on" only while the app's code calls it: `evidence` is what a call looks like in the
 * source (a model id), and `__tests__/logos.test.ts` fails if a "model" cell has no such call under src/. A model the
 * owner has announced but the code does not call yet is kind "next": named under "Coming soon", in words, no mark.
 * A cell that is not `live` is drawn only in a preview build, as an open slot (proof-data.ts PROOF_PREVIEW).
 *
 * Gemini: the code calls it (embeddings, and model ids in the engine), but docs/ENV.md lists its key as dead. It is
 * live here on the owner's word (2026-12-06) that it is in use; drop it if the key is not set in production.
 */
export type LogoCell = {
  name: string;
  /**
   * model: the code calls it today ("Built on"). next: the owner has said it is being added ("Coming soon"): named in
   * words, with no mark, and never as something Attila is built on until a call exists. soon: where the app is coming.
   */
  kind: "platform" | "model" | "next" | "company" | "soon";
  live: boolean;
  /** for a model: a pattern that only a call to it in the source matches */
  evidence?: RegExp;
};

export const LOGOS: readonly LogoCell[] = [
  { name: "TikTok", kind: "platform", live: true },
  { name: "Instagram", kind: "platform", live: true },
  { name: "YouTube", kind: "platform", live: true },
  { name: "Qwen", kind: "model", live: true, evidence: /["'`]qwen\d[\w.-]*["'`]/ },
  { name: "Gemini", kind: "model", live: true, evidence: /["'`]gemini-[\w.-]+["'`]/ },
  // being added (owner 2026-12-06). When the source calls one, logos.test.ts says so: change its kind to "model".
  { name: "Claude", kind: "next", live: true, evidence: /["'`]claude-[\w.-]+["'`]|api\.anthropic\.com/ },
  { name: "ChatGPT", kind: "next", live: true, evidence: /["'`]gpt-[\w.-]+["'`]|api\.openai\.com/ },
  // the company, as the footer's © line names it (owner 2026-12-06: Attila Labs, not Numen Machines)
  { name: "Attila Labs", kind: "company", live: true },
  // the owner's plan, said as a plan (2026-12-06): words only, no store badge, until the app is listed
  { name: "the App Store", kind: "soon", live: true },
];
