"use client";

import { Avatar } from "@/components/ui/avatar";
import { isReady, litOf, statusOf } from "@/lib/funnel-v3/first-run-state";
import { cn } from "@/lib/utils";

import { initialsOf } from "../greeting";
import type { HomeFace } from "../home-screen";
import { useFirstRun } from "./first-run-provider";
import { arcRadius, TenArcs } from "./ten-arcs";

const FACE = 52;
const STROKE = 2.5;

/**
 * The face with the build ring (the v6 board's Home: 52, ten arcs at 2.5 with round caps, lit 1 and unlit 0.13, lit 3,
 * 7, 10 by step; a full circle fades in once done) and the picture 40 inside. Opens the build sheet.
 */
export function FirstRunFace({ fallback }: { fallback: HomeFace | null }) {
  const f = useFirstRun();
  if (!f.read) return null;
  const fr = f.read;
  const lit = litOf(fr);
  const done = isReady(fr);
  const picture = fr.build?.avatarUrl ?? fallback?.picture ?? null;
  const initials = initialsOf(fr.build?.displayName || fr.handle || "You").slice(0, 1);
  return (
    <button
      type="button"
      onClick={f.openSheet}
      aria-label={statusOf(fr).text}
      data-first-run-face={lit}
      className="relative size-[52px] shrink-0 rounded-full"
    >
      <span className="absolute inset-0">
        <TenArcs size={FACE} stroke={STROKE} gapDeg={9} tone={(i) => ({ color: "var(--color-foreground)", opacity: i < lit ? 1 : 0.13 })} />
      </span>
      <svg
        aria-hidden
        viewBox={`0 0 ${FACE} ${FACE}`}
        width={FACE}
        height={FACE}
        className="absolute inset-0 motion-safe:transition-opacity motion-safe:delay-300 motion-safe:duration-[600ms]"
        style={{ opacity: done ? 1 : 0 }}
      >
        <circle cx={FACE / 2} cy={FACE / 2} r={arcRadius(FACE, STROKE)} fill="none" stroke="var(--color-foreground)" strokeWidth={STROKE} />
      </svg>
      <Avatar src={picture ?? undefined} alt="" fallback={initials} size="md" className="absolute left-1.5 top-1.5" />
    </button>
  );
}

/** The status line under the greeting (13: a spinner while busy, one dot once ready). Opens the build sheet. */
export function FirstRunStatus() {
  const f = useFirstRun();
  if (!f.read) return null;
  const s = statusOf(f.read);
  return (
    <button
      type="button"
      onClick={f.openSheet}
      data-first-run-status={s.tone}
      className={cn(
        "mt-1 flex max-w-full items-center gap-2 text-left text-meta md:mx-auto",
        s.tone === "done" ? "font-semibold text-foreground" : s.tone === "problem" ? "text-foreground" : "text-foreground-secondary",
      )}
    >
      {s.busy && <span aria-hidden className="size-3 shrink-0 rounded-full border-[1.8px] border-foreground/15 border-t-foreground motion-safe:animate-spin" />}
      {s.tone === "done" && <span aria-hidden className="size-2 shrink-0 rounded-full bg-above" />}
      <span role="status" aria-live="polite" className={cn("min-w-0 tabular-nums", s.tone === "problem" ? "text-pretty" : "truncate")}>
        {s.text}
      </span>
    </button>
  );
}
