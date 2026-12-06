"use client";

import { useId } from "react";

import type { CompareRow, Words } from "@/lib/audience-next/compare-model";
import { compareRowLabel, percentWord } from "@/lib/audience-next/audience-words";
import { cn } from "@/lib/utils";

/**
 * One group on Compare (spec 2026-12-05-audience-overview, 3.4): the left side's percent and bar (growing toward
 * the middle), the group's name, the right side's bar and percent. The larger bar is full ink, the smaller faint;
 * a side without the group shows a dash and no bar. A row with words on either side is a button that opens them
 * in place; the bars are hidden from screen readers, the row's name says both percents.
 */

function Side({ value, scale, faint, inward }: { value: number | null; scale: number; faint: boolean; inward: "left" | "right" }) {
  const toRight = inward === "right"; // the left side's bar grows toward the middle, on its right
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", toRight && "flex-row-reverse")}>
      <span className={cn("flex h-2 min-w-0 flex-1", toRight ? "justify-end" : "justify-start")}>
        {value !== null && (
          <span className={cn("h-2 rounded-[3px]", faint ? "bg-foreground/30" : "bg-foreground")} style={{ width: `${(value / scale) * 100}%` }} />
        )}
      </span>
      <span className={cn("w-9 shrink-0 tabular-nums text-meta text-foreground-secondary", toRight ? "text-left" : "text-right")}>{percentWord(value)}</span>
    </span>
  );
}

function Said({ name, words }: { name: string; words: Words | null }) {
  if (!words) return null;
  return (
    <p>
      <span className="font-[560] text-foreground">{name}</span> {words.quoted ? `“${words.text}”` : words.text}
    </p>
  );
}

export function CompareRowView({
  row,
  aName,
  bName,
  scale,
  open,
  onToggle,
}: {
  row: CompareRow;
  aName: string;
  bName: string;
  scale: number;
  open: boolean;
  onToggle(): void;
}) {
  const id = useId();
  const hasWords = row.aWords !== null || row.bWords !== null;
  const label = compareRowLabel(row.name, aName, row.a, bName, row.b);
  const larger = row.a === null || row.b === null || row.a === row.b ? null : row.a > row.b ? "a" : "b";
  const line = (
    <span aria-hidden className="grid w-full grid-cols-[minmax(0,1fr)_minmax(96px,132px)_minmax(0,1fr)] items-center gap-2">
      <Side value={row.a} scale={scale} faint={larger === "b"} inward="right" />
      <span className="truncate text-center text-meta text-foreground">{row.name}</span>
      <Side value={row.b} scale={scale} faint={larger === "a"} inward="left" />
    </span>
  );
  return (
    <li data-compare-row={row.group}>
      {hasWords ? (
        <button type="button" aria-expanded={open} aria-controls={`${id}-words`} aria-label={label} onClick={onToggle} className="flex min-h-11 w-full items-center py-1.5 text-left">
          {line}
        </button>
      ) : (
        <div role="group" aria-label={label} className="flex min-h-11 items-center py-1.5">
          {line}
        </div>
      )}
      {hasWords && (
        <div id={`${id}-words`} hidden={!open} className="flex flex-col gap-1.5 pb-3 text-meta text-foreground-secondary">
          <Said name={aName} words={row.aWords} />
          <Said name={bName} words={row.bWords} />
        </div>
      )}
    </li>
  );
}
