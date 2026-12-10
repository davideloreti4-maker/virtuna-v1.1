/**
 * The logo wall under the hero's window (band.tsx): who it is made for, what it is built on, whose it is.
 *
 * A model is shown as "Built on" only while the app's code calls it: `evidence` is what a call looks like in the
 * source (a model id), and `__tests__/logos.test.ts` fails if a "model" cell has no such call under src/. Nothing is
 * shown as coming (owner 2026-12-07: the "Coming soon" cells for Claude, ChatGPT and the App Store are gone); a model
 * joins the wall as kind "model" in the pull request that makes the code call it.
 * A cell that is not `live` is drawn only in a preview build, as an open slot (proof-data.ts PROOF_PREVIEW).
 *
 * Gemini: removed 2026-12-10, when the dead Gemini code was deleted (engine program Part 1a); no code calls it.
 */
export type LogoCell = {
  name: string;
  /** model: the code calls it today ("Built on") */
  kind: "platform" | "model" | "company";
  live: boolean;
  /** for a model: a pattern that only a call to it in the source matches */
  evidence?: RegExp;
};

export const LOGOS: readonly LogoCell[] = [
  { name: "TikTok", kind: "platform", live: true },
  { name: "Instagram", kind: "platform", live: true },
  { name: "YouTube", kind: "platform", live: true },
  { name: "Qwen", kind: "model", live: true, evidence: /["'`]qwen\d[\w.-]*["'`]/ },
  // the company, as the footer's © line names it (owner 2026-12-06: Attila Labs, not Numen Machines)
  { name: "Attila Labs", kind: "company", live: true },
];
