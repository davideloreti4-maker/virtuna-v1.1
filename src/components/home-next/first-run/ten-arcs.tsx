"use client";

import { useMemo } from "react";

/** The radius the arcs are drawn on: inside the box by half the stroke and half a pixel (a full circle drawn over them
 *  uses the same, so it closes the ring exactly). */
export const arcRadius = (size: number, stroke: number): number => size / 2 - stroke / 2 - 0.5;

/** Ten arcs round a circle, clockwise from 12 o'clock, `gapDeg` between them (the face's build ring, the result ring). */
export function arcPaths(size: number, stroke: number, gapDeg: number): string[] {
  const c = size / 2;
  const r = arcRadius(size, stroke);
  const span = 36 - gapDeg;
  const at = (a: number) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
  return Array.from({ length: 10 }, (_, i) => {
    const a0 = ((-90 + i * 36 + gapDeg / 2) * Math.PI) / 180;
    const a1 = a0 + (span * Math.PI) / 180;
    return `M${at(a0)} A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${at(a1)}`;
  });
}

export function TenArcs({
  size,
  stroke,
  gapDeg = 8,
  linecap = "round",
  tone,
}: {
  size: number;
  stroke: number;
  gapDeg?: number;
  linecap?: "round" | "butt";
  tone(i: number): { color: string; opacity: number };
}) {
  const paths = useMemo(() => arcPaths(size, stroke, gapDeg), [size, stroke, gapDeg]);
  return (
    <svg aria-hidden viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="block shrink-0">
      {paths.map((d, i) => {
        const t = tone(i);
        return (
          <path
            key={i}
            data-arc={i}
            d={d}
            fill="none"
            stroke={t.color}
            strokeWidth={stroke}
            strokeLinecap={linecap}
            style={{ opacity: t.opacity }}
            className="motion-safe:transition-opacity motion-safe:duration-[450ms]"
          />
        );
      })}
    </svg>
  );
}
