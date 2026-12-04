"use client";

/**
 * The guide's layer in the new-look shell (funnel spec 3.3): the coach card for the screen the address
 * is (building 1, Audience 2, Discover 3, a video 4) while the guide is active, the build pill while the
 * build runs and the creator is elsewhere, and on Home a Continue card for a guide neither finished nor
 * closed. While the build runs, the Audience and video cards say the 1,000 are still being built. Arriving on
 * a guided screen raises the stored step. Bottom on a phone (above a docked footer: `--guide-dock`),
 * bottom-right on a desk; on Home at the top, clear of the composer.
 */
import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useGuideDetails } from "@/hooks/queries/use-guide";
import { sourceOf } from "@/lib/guide/guide-build-plan";
import {
  BUILDING_HREF,
  DISCOVER_GUIDE_HREF,
  GUIDE_PARAM,
  GUIDE_TOTAL,
  guideScreenOf,
  resumeHrefOf,
  stepToReach,
  type GuideScreen,
} from "@/lib/guide/guide-steps";
import { GUIDE_WORDS, coachBody } from "@/lib/guide/guide-words";
import { cn } from "@/lib/utils";
import { useShellStore } from "@/stores/shell-store";

import { BuildPill } from "./build-pill";
import { CoachCard, type CoachAction } from "./coach-card";
import { useGuideBuild } from "./guide-build-provider";
import { useGuideReserve } from "./use-guide-dock";

function Stack({ top, reserve, children }: { top: boolean; reserve: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useGuideReserve(ref, reserve);
  return (
    <div
      ref={ref}
      data-guide=""
      className={cn(
        "pointer-events-none fixed inset-x-3 flex flex-col gap-2 md:inset-x-auto md:right-6 md:w-[360px]",
        top
          ? "top-[calc(env(safe-area-inset-top)+56px)] md:top-6"
          : "bottom-[calc(var(--guide-dock,env(safe-area-inset-bottom))+12px)] md:bottom-6",
      )}
      style={{ zIndex: "calc(var(--z-sticky) + 1)" }}
    >
      {children}
    </div>
  );
}

export function GuideLayer(): React.JSX.Element | null {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const { read, active, reach, dismiss } = useGuideDetails();
  const build = useGuideBuild();
  const threadOpen = useShellStore((s) => s.threadOpen);
  // Where "Watch it build" put the card away, for this visit only.
  const [hiddenOn, setHiddenOn] = useState<string | null>(null);
  // A new address is a new visit: the card put away on the last one shows again here.
  if (hiddenOn !== null && hiddenOn !== pathname) setHiddenOn(null);

  const screen = guideScreenOf(pathname, params);
  const target = stepToReach(read, screen, params.get(GUIDE_PARAM) === "1");
  useEffect(() => {
    if (target !== null) reach(target);
  }, [target, reach]);

  if (!read) return null;
  const onHome = pathname === "/home";
  // Home with a chat open is the chat: the Continue card would sit over its words. Home itself only.
  const onHomeItself = onHome && !threadOpen;
  const hide = () => setHiddenOn(pathname);
  // Put away at once (the stored read's change reaches this render a tick later), and for good.
  const close = () => {
    hide();
    dismiss();
  };

  const pill =
    build.outcome === "running" && screen !== 1 ? <BuildPill startedAt={build.startedAt} onOpen={() => router.push(BUILDING_HREF)} /> : null;

  let card: React.ReactNode = null;
  // Home: a guide left mid-way (not closed) offers to go on. Its X closes the guide, as every card's does:
  // a closed guide shows nothing on Home again.
  if (onHomeItself && active && hiddenOn !== pathname) {
    card = (
      <CoachCard
        step={read.step}
        total={GUIDE_TOTAL}
        title={GUIDE_WORDS.label}
        body={GUIDE_WORDS.resumeBody}
        actions={[{ label: GUIDE_WORDS.resume, onClick: () => router.push(resumeHrefOf(read)) }]}
        onDismiss={close}
      />
    );
  } else if (active && screen !== null && hiddenOn !== pathname && !(screen === 1 && build.outcome !== "running")) {
    const actions: Record<GuideScreen, CoachAction[]> = {
      1: [
        { label: GUIDE_WORDS.watch, onClick: hide },
        { label: GUIDE_WORDS.lookAround, onClick: () => router.push(DISCOVER_GUIDE_HREF) },
      ],
      2: [
        {
          label: GUIDE_WORDS.nextNiche,
          onClick: () => {
            reach(3);
            router.push(DISCOVER_GUIDE_HREF);
          },
        },
      ],
      3: [],
      4: [],
    };
    const handle = build.request && "handle" in build.request ? build.request.handle : read.tiktokHandle;
    card = (
      <CoachCard
        step={screen}
        total={GUIDE_TOTAL}
        title={GUIDE_WORDS.label}
        body={coachBody(screen, {
          handle,
          source: sourceOf({ outcome: build.outcome, request: build.request, tiktokHandle: read.tiktokHandle }),
          notice: build.notice,
          query: params.get("q") ?? "",
          building: build.outcome === "running",
        })}
        actions={actions[screen]}
        onDismiss={close}
      />
    );
  }

  if (!card && !pill) return null;
  return (
    // A card at the foot keeps the room it covers at the page's foot (a desk): the content scrolls clear.
    <Stack top={onHome} reserve={!onHome && card !== null}>
      {pill}
      {card}
    </Stack>
  );
}
