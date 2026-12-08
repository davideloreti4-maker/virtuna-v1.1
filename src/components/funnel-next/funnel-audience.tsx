"use client";

import { AudienceNext, type AudienceNextRead } from "@/components/audience-next/audience-next";
import type { ServerFacts } from "@/lib/funnel-next/facts";

import { FunnelFlow } from "./funnel-flow";

/** The audience page inside the funnel (`/audience/[id]`): the flow decides the lock; the page draws itself with it.
 *  A creator's audience (a target read) is the creator path when no answers are kept. */
export function FunnelAudience({ facts, read }: { facts: ServerFacts; read: AudienceNextRead }) {
  const audienceId = read.kind === "audience" ? read.page.id : "";
  const isOwn = read.kind !== "audience" || read.page.kind !== "other";
  return <FunnelFlow facts={facts} place={{ kind: "audience", audienceId, isOwn, render: (lock) => <AudienceNext read={read} locked={lock} /> }} />;
}
