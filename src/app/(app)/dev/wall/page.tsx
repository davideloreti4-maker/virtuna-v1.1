import { notFound } from "next/navigation";

import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

import { DevWall, type DevWallState } from "./dev-wall";

/**
 * /dev/wall — the $1/limit wall (spec 2026-12-11 §2) in each state, on fixed facts. Nothing sends; the door and the
 * close do nothing, so the wall stays up for a capture. The width picks the look: 1440 the desktop dialog, 393 the
 * phone's sheet. Dev-only (the /dev layout opens it in production too, signed in); with the flag off it does not exist.
 *
 *   /dev/wall?state=plan-spent|pro-spent|studio-spent|trial-spent|trial-door|trial-door-pro|demo|trial-required|ip-cap|no-plan-used|unlocking|activating
 */
type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || undefined;

// Kept here, not imported from the client module: a server file gets a client module's values as references, not
// as the array.
const STATES: readonly DevWallState[] = [
  "plan-spent",
  "pro-spent",
  "studio-spent",
  "trial-spent",
  "trial-door",
  "trial-door-pro",
  "demo",
  "trial-required",
  "ip-cap",
  "no-plan-used",
  "unlocking",
  "activating",
];
const isState = (value: string): value is DevWallState => (STATES as readonly string[]).includes(value);

export default async function DevWallPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!NEW_LOOK_ENABLED) notFound();
  const state = one((await searchParams).state) ?? "plan-spent";
  if (!isState(state)) notFound();
  return <DevWall key={state} state={state} />;
}
