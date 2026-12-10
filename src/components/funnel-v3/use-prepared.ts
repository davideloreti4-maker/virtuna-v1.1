"use client";
// Temporary stub so /start builds: Task 13 replaces this file with what runs behind the screens (the anonymous
// session, the lead writes, the prepared checkout). Its shape is Task 13's.
import type { FunnelV3Answers } from "@/lib/funnel-v3/answers";

export function usePrepared(_answers: FunnelV3Answers) {
  return {
    session: "idle" as const,
    checkout: null,
    checkoutState: "idle" as const,
    ensureSession() {},
    writeLead(_patch: Record<string, unknown>) {},
    prepareCheckout: async () => null,
    retry() {},
  };
}
