import type { FunnelV3Answers } from "./answers";

export const V3_STEPS = ["goal", "account", "locked"] as const;
export type V3Step = (typeof V3_STEPS)[number];
export type V3Pay = "email" | "card" | null;

export function firstOpenStep(a: FunnelV3Answers): V3Step {
  if (!a.goal) return "goal";
  if (!a.handle && !a.noAccount) return "account";
  return "locked";
}

/** The step to show: the one asked for, never past the first unanswered question. */
export function resolveStep(requested: V3Step | null, a: FunnelV3Answers): V3Step {
  const open = firstOpenStep(a);
  if (requested === null) return open;
  return V3_STEPS.indexOf(requested) <= V3_STEPS.indexOf(open) ? requested : open;
}

/** The checkout sheet's step: only over the locked screen; the card step only once an email is kept. */
export function resolvePay(requested: V3Pay, step: V3Step, a: FunnelV3Answers): V3Pay {
  if (step !== "locked" || requested === null) return null;
  return requested === "card" && !a.email ? "email" : requested;
}

export function previousStep(step: V3Step): V3Step | null {
  const i = V3_STEPS.indexOf(step);
  return i > 0 ? V3_STEPS[i - 1]! : null;
}

export function stepParamOf(v: string | null): V3Step | null {
  return (V3_STEPS as readonly string[]).includes(v ?? "") ? (v as V3Step) : null;
}

export function payParamOf(v: string | null): V3Pay {
  return v === "email" || v === "card" ? v : null;
}

export function v3Href(step: V3Step, pay: V3Pay = null, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams({ step });
  if (pay) q.set("pay", pay);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return `/start?${q.toString()}`;
}

/** The header's filled segments: one per question (goal, account); null on the locked screen, which shows Back alone. */
export function filledOf(step: V3Step): 1 | 2 | null {
  return step === "locked" ? null : ((V3_STEPS.indexOf(step) + 1) as 1 | 2);
}
