"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PHONE_COLUMN, ShimmerBox, type Viewport } from "@/components/result/first-block";
import { RADIUS, TILE } from "@/components/result/player";
import { ResultHeader } from "@/components/result/result-header";
import { usePushedTitle } from "@/components/result/use-pushed-title";
import { useIsMobileHydrated } from "@/hooks/useIsMobile";
import type { RemixPageModel } from "@/lib/remix/page-model";
import { cn } from "@/lib/utils";
import { useShellStore } from "@/stores/shell-store";
import { BeatsCard } from "./beat-row";
import { PinnedPlayer, useScrolledPast } from "./pinned-player";
import { RemixPlayheadProvider } from "./playhead";
import { SourceCaption, SourceTile } from "./remix-video";
import { VerdictCard } from "./verdict-card";

/**
 * The remix page (remix page spec §1–2, 2026-12-11; the look the owner picked on screenshots, variant C, "beat by
 * beat"): the simulation result page's sibling, built from its parts. The original (its beat clips and stills on one
 * clock), the remix beat by beat in one card, then a compact verdict and the actions. Every number appears once.
 *
 * `RemixPage` reads the model (`GET /api/remix/page/[id]?v=`); `RemixPageView` draws one (the dev page draws a fixed
 * one through it).
 */

interface ViewProps {
  model: RemixPageModel;
  /** Stand the clock paused at this time (the dev page's `?t=`); none: play from 0:00 on its own. */
  startAt?: number | null;
  /** Another version was asked for; the switch shows only with this and more than one version. */
  onVersion?: (version: number) => void;
  /** The script handoff with this version; Script it shows only with it (the production page has none yet). */
  onScript?: (version: number) => void;
  /** Open the simulation of this version; the verdict's link shows only with it. */
  onSeeAudience?: () => void;
  /** The page's measurement of the window, when the page already took it (no loading frame between). */
  viewport?: Viewport;
}

const titleOf = (model: RemixPageModel) => (model.source.handle ? `Remix of @${model.source.handle}` : "Remix");

/** The page's column: the result's desktop header row (back and title) and the phone's pushed header's title. */
function RemixScreen({ title, children }: { title: string; children: React.ReactNode }) {
  usePushedTitle(title);
  return (
    <div className="flex min-h-full flex-col">
      <ResultHeader title={title} />
      <div className="flex-1">{children}</div>
    </div>
  );
}

/**
 * Phone (the result's `PhoneResult`): one column. The video card (the original and its views), then the beats and
 * the verdict, 18 apart. Once the video card has scrolled under the header the pinned player stands there, so the
 * video stays in view while the rows are read (only when there are rows to read).
 */
function PhoneRemix({ model, ...actions }: ViewProps) {
  const videoCard = useRef<HTMLDivElement>(null);
  const scrolled = useScrolledPast(videoCard);
  return (
    <div className={PHONE_COLUMN}>
      <Card ref={videoCard} data-remix="source" className="px-3.5 pb-4 pt-5">
        <div className="mx-auto w-[clamp(140px,53%,200px)]">
          <SourceTile model={model} size="hero" />
        </div>
        <div className="mt-4">
          <SourceCaption source={model.source} />
        </div>
      </Card>
      <div className="mt-[18px] flex flex-col gap-[18px]">
        <BeatsCard model={model} onVersion={actions.onVersion} />
        <VerdictCard model={model} onScript={actions.onScript} onSeeAudience={actions.onSeeAudience} />
      </div>
      {scrolled && model.beats.length > 0 && <PinnedPlayer model={model} />}
    </div>
  );
}

/**
 * Wide window (the result's `WideFrame`): a 980 grid, 32 under the header row. The original large at the left with
 * its views under it, held in view while the page scrolls (from a 740-tall window); at the right the beats, then the
 * verdict, 16 apart.
 */
function DesktopRemix({ model, ...actions }: ViewProps) {
  return (
    <div className="px-8 pb-12 pt-8">
      <div className="mx-auto grid max-w-[980px] grid-cols-[minmax(0,372fr)_minmax(0,588fr)] items-start gap-5">
        <div className="min-w-0 [@media(min-height:740px)]:sticky [@media(min-height:740px)]:top-8">
          <SourceTile model={model} size="desktop" />
          <div className="mt-[18px]">
            <SourceCaption source={model.source} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <BeatsCard model={model} onVersion={actions.onVersion} />
          <VerdictCard model={model} onScript={actions.onScript} onSeeAudience={actions.onSeeAudience} />
        </div>
      </div>
    </div>
  );
}

/**
 * The page's frame with its boxes and no text: while the model loads, and for the one frame before the window is
 * measured. Laid out by CSS (the route's loading file has no measurement): the video card and one card on a phone,
 * the tile and one card on a wide window.
 */
export function RemixFrame() {
  return (
    <div aria-busy="true">
      <div className={cn(PHONE_COLUMN, "md:hidden")}>
        <Card className="px-3.5 pb-4 pt-5">
          <div className="mx-auto w-[clamp(140px,53%,200px)]">
            <ShimmerBox className={cn(TILE, "w-full", RADIUS.hero)} />
          </div>
          <div className="mt-4 h-[34px]" />
        </Card>
        <Card className="mt-[18px] h-[350px]" />
      </div>
      <div className="hidden px-8 pb-12 pt-8 md:block">
        <div className="mx-auto grid max-w-[980px] grid-cols-[minmax(0,372fr)_minmax(0,588fr)] items-start gap-5">
          <ShimmerBox className={cn(TILE, "w-full", RADIUS.desktop)} />
          <Card className="h-[420px]" />
        </div>
      </div>
    </div>
  );
}

/** The route's loading look (`/remix/[id]/loading.tsx`): the header with no title yet, and the frame. */
export function RemixLoading() {
  return (
    <RemixScreen title="">
      <RemixFrame />
    </RemixScreen>
  );
}

/** One line and the one way on, in the result page's dead-end style. */
function DeadEnd({ line, action, onAction }: { line: string; action: string; onAction: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 px-4 pt-24 text-center">
      <p className="text-title font-[640] text-foreground">{line}</p>
      <Button variant="secondary" onClick={onAction}>
        {action}
      </Button>
    </div>
  );
}

/** A model drawn: the frame until the window is measured, then the phone's or the wide window's layout. */
export function RemixPageView({ model, startAt = null, viewport, ...actions }: ViewProps) {
  const measured = useIsMobileHydrated();
  const { isMobile, hydrated } = viewport ?? measured;
  return (
    <RemixScreen title={titleOf(model)}>
      {hydrated ? (
        // One clock for the page's life: another version plays the same original, so it keeps the time.
        <RemixPlayheadProvider beats={model.beats} media={model.media} startAt={startAt}>
          {isMobile ? <PhoneRemix model={model} {...actions} /> : <DesktopRemix model={model} {...actions} />}
        </RemixPlayheadProvider>
      ) : (
        <RemixFrame />
      )}
    </RemixScreen>
  );
}

type Load = { kind: "loading" } | { kind: "ready"; model: RemixPageModel } | { kind: "gone" } | { kind: "failed" };

/** The route answers these when the remix is not the user's to see (signed out, a bad id or version, none such). */
const GONE = new Set([400, 401, 403, 404]);

/**
 * `/remix/[id]`: reads the model for the version in the address (none: the card's own), and draws it. Another version
 * replaces `?v=` (no history) and is read in turn; the page stays on the current one until it lands. Not the user's,
 * or not there: "This remix isn't available." and Home. A read that failed: "Couldn't load this remix." and Try
 * again.
 */
export function RemixPage({
  blueprintId,
  initialVersion,
  onScript,
}: {
  blueprintId: string;
  /** `?v=` when it is a plain number; null: ask for none, the card's own version. */
  initialVersion: number | null;
  onScript?: (version: number) => void;
}) {
  const router = useRouter();
  const viewport = useIsMobileHydrated();
  const [version, setVersion] = useState(initialVersion);
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ kind: "loading" });

  useEffect(() => {
    const abort = new AbortController();
    // `v` only as a number: the route answers 400 to an empty one.
    const query = version === null ? "" : `?v=${version}`;
    // The id is one whole path segment and the query is added outside the template, so the 401 guard
    // (`session-401-coverage.test.ts`) resolves this fetch to `/api/remix/page/[id]`.
    const id = encodeURIComponent(blueprintId);
    const read = async () => {
      const res = await fetch(`/api/remix/page/${id}` + query, { signal: abort.signal });
      if (!res.ok) {
        console.error(`[remix-page] GET /api/remix/page/${blueprintId}${query} answered ${res.status}`);
        setLoad(GONE.has(res.status) ? { kind: "gone" } : { kind: "failed" });
        return;
      }
      const body = (await res.json()) as { model?: RemixPageModel };
      if (!body.model) throw new Error("the answer holds no model");
      setLoad({ kind: "ready", model: body.model });
    };
    read().catch((err: unknown) => {
      if (abort.signal.aborted) return;
      console.error("[remix-page] the read failed", err);
      setLoad({ kind: "failed" });
    });
    return () => abort.abort();
  }, [blueprintId, version, attempt]);

  const onVersion = (next: number) => {
    setVersion(next);
    router.replace(`/remix/${encodeURIComponent(blueprintId)}?v=${next}`, { scroll: false });
  };

  switch (load.kind) {
    case "ready":
      return <RemixPageView model={load.model} viewport={viewport} onVersion={onVersion} onScript={onScript} />;
    case "loading":
      return <RemixLoading />;
    case "gone":
      return (
        <RemixScreen title="">
          <DeadEnd
            line="This remix isn't available."
            action="Home"
            onAction={() => {
              // Home is a new start: the back-to-Library marker a chat opened from Library left set is dropped.
              useShellStore.getState().setThreadBack(null);
              router.push("/home");
            }}
          />
        </RemixScreen>
      );
    case "failed":
      return (
        <RemixScreen title="">
          <DeadEnd
            line="Couldn't load this remix."
            action="Try again"
            onAction={() => {
              setLoad({ kind: "loading" });
              setAttempt((n) => n + 1);
            }}
          />
        </RemixScreen>
      );
  }
}
