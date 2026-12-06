'use client';

import { createContext, useContext } from 'react';
import type { RunEvidence } from '@/lib/tools/evidence';
import { ProgressChecklist, type StageState } from './progress-checklist';

/** What an in-thread field's wait knows: the run it starts, its stages, its plan and its evidence. */
export interface FieldWaitProps {
  /** The run the field starts (`remix`, `explore`, `account`, `test`, `predict`, `profile`, `read`). */
  skill: string;
  stages: StageState[];
  plan?: string[];
  evidence?: RunEvidence | null;
}

/**
 * How an in-thread field (`input-request`) draws its wait. Unset (the legacy look): the spine, exactly
 * as before. The new look's thread renders these fields with the legacy renderer and sets this to its
 * own status line, so a field's wait there is not the charcoal spine on a light page (loading audit
 * 2026-12-05, L7).
 */
export const FieldWaitContext = createContext<((props: FieldWaitProps) => React.ReactNode) | null>(null);

export function FieldWait({ skill, stages, plan, evidence }: FieldWaitProps) {
  const draw = useContext(FieldWaitContext);
  if (draw) return draw({ skill, stages, plan, evidence });
  return <ProgressChecklist stages={stages} plan={plan} evidence={evidence} />;
}
