"use client";

import { Fragment } from "react";
import { Card } from "@/components/ui/card";
import { STRIP_CROP } from "@/components/result/first-block";
import type { RemixPageBeat, RemixPageModel } from "@/lib/remix/page-model";
import type { DiffToken } from "@/lib/remix/word-diff";
import { cn } from "@/lib/utils";
import { CARD, LABEL, beatTimes, lowerFirst, swapLine } from "./parts";
import { useLitBeat, useRemixPlayhead } from "./playhead";
import { VersionSwitch } from "./version-switch";

/** The quiet column naming each line: whose it is, or what the row says (13, the page's labels). */
const GUTTER = "text-meta text-foreground-secondary";

/** A side's line, else (a silent beat) its on-screen text as written, a caption's own line breaks kept; else none. */
const lineOr = (line: string | null, shown: string | null) => line ?? (shown ? `On screen: ${shown}` : null);

/** Your line's words: the runs it changed on the soft fill, as one mark each with their punctuation. */
function YourWords({ tokens }: { tokens: readonly DiffToken[] }) {
  const runs: DiffToken[] = [];
  for (const token of tokens) {
    const last = runs[runs.length - 1];
    if (last && last.changed === token.changed) last.text += ` ${token.text}`;
    else runs.push({ ...token });
  }
  return runs.map((run, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      {run.changed ? (
        <mark className="rounded-[5px] bg-active px-1 py-px text-foreground [box-decoration-break:clone]">{run.text}</mark>
      ) : (
        run.text
      )}
    </Fragment>
  ));
}

/**
 * One beat. The original's still for the beat (the result's strip-tile radius and hairline; ringed in ink while the
 * clock is in this beat) with its times under it; the beat's name (ink, always: variant C's grey names read as
 * disabled) and why it works; then the lines: @tom's ("Same words" where yours keeps it), yours (ink, 18, the words
 * it changed on a soft fill), the swap where there is one, the shot. A silent side shows its on-screen text instead;
 * a side with neither has no line at all, never an empty one. The row plays the original from its beat.
 */
function BeatRow({ beat, index, owner, current, onPlay }: { beat: RemixPageBeat; index: number; owner: string; current: boolean; onPlay: () => void }) {
  const theirs = beat.same ? "Same words" : lineOr(beat.theirs, beat.theirsOnScreen);
  const yours = beat.yours !== null ? <YourWords tokens={beat.tokens} /> : lineOr(null, beat.yoursOnScreen);
  return (
    <button
      type="button"
      data-beat={index}
      data-current={current ? "" : undefined}
      aria-current={current ? "true" : undefined}
      onClick={onPlay}
      className="-mx-2 my-1 block w-[calc(100%+16px)] cursor-pointer rounded-lg px-2 py-3 text-left motion-safe:transition-colors motion-safe:duration-150 hover:bg-hover"
    >
      {/* Phone: the still and the beat's name side by side, the lines under both at the card's full width. Wide: the
          lines under the name, beside the still. */}
      <span className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3.5 md:gap-x-4">
        <span className="flex w-16 flex-col items-center gap-1.5 md:row-span-2">
          <span
            data-part="beat-still"
            className={cn(
              "relative block h-[100px] w-14 overflow-hidden rounded-lg bg-surface-sunken motion-safe:transition-shadow motion-safe:duration-150",
              current ? "shadow-[0_0_0_2px_var(--color-foreground)]" : "shadow-[0_0_0_1px_var(--color-border)]",
            )}
          >
            {beat.still && (
              // eslint-disable-next-line @next/next/no-img-element -- a signed still that expires; nothing to optimise
              <img
                key={beat.still}
                src={beat.still}
                alt=""
                draggable={false}
                loading="lazy"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
                className={cn("block h-full w-full", STRIP_CROP)}
              />
            )}
          </span>
          <span className="whitespace-nowrap text-meta text-foreground-secondary tabular-nums">{beatTimes(beat)}</span>
        </span>
        <span className="min-w-0">
          <span data-part="beat-name" className="block text-ui font-semibold text-foreground">
            {beat.name}
          </span>
          {beat.why && (
            <span data-part="beat-why" className="mt-0.5 block text-ui text-foreground-secondary">
              {beat.why}
            </span>
          )}
        </span>
        <span className="col-span-2 mt-3.5 grid grid-cols-[minmax(40px,auto)_minmax(0,1fr)] items-baseline gap-x-2.5 gap-y-1.5 md:col-span-1 md:col-start-2 md:mt-3 md:grid-cols-[minmax(44px,auto)_minmax(0,1fr)] md:gap-x-3">
          {theirs !== null && (
            <>
              <span className={cn(GUTTER, "block max-w-[88px] truncate")} title={owner}>
                {owner}
              </span>
              <span data-line="theirs" className="whitespace-pre-line text-ui text-foreground-secondary">
                {theirs}
              </span>
            </>
          )}
          {yours !== null && (
            <>
              <span className={GUTTER}>You</span>
              <span data-line="yours" className="whitespace-pre-line text-subhead font-medium text-foreground">
                {yours}
              </span>
            </>
          )}
          {beat.swap && (
            <>
              <span className={GUTTER}>Swap</span>
              <span data-line="swap" className="text-ui text-foreground">
                {swapLine(beat.swap)}
              </span>
            </>
          )}
          {beat.shot && (
            <>
              <span className={GUTTER}>Shot</span>
              <span data-line="shot" className="whitespace-pre-line text-ui text-foreground-secondary">
                {beat.shot}
              </span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}

/**
 * The remix, beat by beat (the page's main card). Its header: "Why it went viral" over the whole-video line (22), or
 * "Beat by beat" over the rows when the run wrote no such line; "Remixed for …" at the right when the run says whom
 * for; the version switch under it when the run wrote more than one version and there are rows for it to change. Then
 * one row per beat. A timing the run never read gets one plain line in their place, never invented rows, and no
 * "Beat by beat" over it.
 */
export function BeatsCard({ model, onVersion }: { model: RemixPageModel; onVersion?: (version: number) => void }) {
  const lit = useLitBeat();
  const { seek } = useRemixPlayhead();
  const owner = model.source.handle ? `@${model.source.handle}` : "Original";
  const rows = model.beats.length > 0;
  const label = model.whyPlain ? "Why it went viral" : rows ? "Beat by beat" : null;
  const header = label !== null || model.madeFor !== null;
  return (
    <Card data-remix="beats" className={cn(CARD, rows && "pb-1.5 md:pb-2")}>
      {header && (
        <div className="flex items-baseline justify-between gap-3">
          {label && <h2 className={LABEL}>{label}</h2>}
          {model.madeFor && <span className={cn(LABEL, "ml-auto min-w-0 text-right")}>Remixed for {lowerFirst(model.madeFor)}</span>}
        </div>
      )}
      {onVersion && rows && model.versionCount > 1 && (
        <VersionSwitch version={model.version} count={model.versionCount} onChange={onVersion} />
      )}
      {model.whyPlain && <p className="mt-1 text-heading font-semibold text-foreground">{model.whyPlain}</p>}
      {rows ? (
        <ol aria-label="Beat by beat" className="mt-3 divide-y divide-border">
          {model.beats.map((beat, k) => (
            <li key={k}>
              <BeatRow beat={beat} index={k} owner={owner} current={k === lit} onPlay={() => seek(beat.start)} />
            </li>
          ))}
        </ol>
      ) : (
        <p className={cn("text-ui text-foreground-secondary", header && "mt-3")}>
          We couldn&apos;t read this video&apos;s timing, so there&apos;s no beat-by-beat for it.
        </p>
      )}
    </Card>
  );
}
