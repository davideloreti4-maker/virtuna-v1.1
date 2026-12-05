/**
 * guide-steps.ts — the guided first look's steps (funnel spec 3.3). Pure.
 *
 * `creator_profiles.guide_step`: 0 not started, 1–4 a coach card is shown, 5 done. Each guided screen has
 * its own number (the building screen 1, Audience 2, Discover 3, a video 4) and shows its own card while
 * the guide is active, whatever the stored step: the creator may look around (1 → 3) before the build
 * finishes and the toast opens Audience (2). Arriving raises the stored step to the screen's number, never
 * lowers it; only an arrival with `?guide=1` (where `/start` sends: the building screen, or Audience for a
 * creator who already has one) starts a guide that has not started.
 */

import { BUILDING_HREF } from "@/lib/onboarding/start-profile";

export { BUILDING_HREF };

export type GuideStep = 0 | 1 | 2 | 3 | 4 | 5;
export type GuideScreen = 1 | 2 | 3 | 4;

export const GUIDE_TOTAL = 4;
export const GUIDE_DONE = 5;
export const GUIDE_PARAM = "guide";

export const AUDIENCE_HREF = "/audience";
/** The page of the audience new chats use: a server redirect (`/audience` with none). Where the guide lands. */
export const CURRENT_AUDIENCE_HREF = "/audience/current";
export const DISCOVER_GUIDE_HREF = "/feed?guide=1";

export function isGuideStep(value: unknown): value is GuideStep {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= GUIDE_DONE;
}

/** An address under /audience that is not an audience's page. */
const NOT_AN_AUDIENCE = new Set(["new", "compare", "current"]);
const AUDIENCE_PAGE = /^\/audience\/([^/]+)$/;
const VIDEO_PAGE = /^\/feed\/video\/[^/]+$/;

/** The guided screen an address is, or null. Discover counts only on its Videos chip. */
export function guideScreenOf(pathname: string, params: { get(name: string): string | null }): GuideScreen | null {
  if (pathname === "/audience/new") return params.get(GUIDE_PARAM) === "1" ? 1 : null;
  const page = AUDIENCE_PAGE.exec(pathname);
  if (pathname === "/audience" || (page !== null && !NOT_AN_AUDIENCE.has(page[1]!))) return 2;
  if (pathname === "/feed") {
    const tab = params.get("tab");
    return tab === null || tab === "videos" ? 3 : null;
  }
  if (VIDEO_PAGE.test(pathname)) return 4;
  return null;
}

export interface GuideProgress {
  step: GuideStep;
  dismissed: boolean;
}

export function isGuideActive(p: GuideProgress | null): boolean {
  return !!p && p.step >= 1 && p.step <= GUIDE_TOTAL && !p.dismissed;
}

/** The step arriving on `screen` raises the guide to, or null for none. `arrivedGuided`: `?guide=1`. */
export function stepToReach(p: GuideProgress | null, screen: GuideScreen | null, arrivedGuided: boolean): GuideScreen | null {
  if (!p || screen === null) return null;
  if (p.step === 0) return arrivedGuided ? screen : null;
  if (!isGuideActive(p)) return null;
  return screen > p.step ? screen : null;
}

/** Where Home's Resume card goes. */
export function resumeHrefOf(p: { step: GuideStep; hasAudience: boolean }): string {
  if (p.step <= 1) return p.hasAudience ? CURRENT_AUDIENCE_HREF : BUILDING_HREF;
  if (p.step === 2) return CURRENT_AUDIENCE_HREF;
  return DISCOVER_GUIDE_HREF;
}
