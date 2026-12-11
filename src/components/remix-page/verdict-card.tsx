"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { RemixPageModel } from "@/lib/remix/page-model";
import { remixVersionText } from "@/lib/remix/version-text";
import { cn } from "@/lib/utils";
import { FilmItSheet, shootRows } from "./film-it-sheet";
import { CARD, Chevron, LABEL, originalOf } from "./parts";

/**
 * The verdict, compact, then the actions (spec §2.3). With a verdict: the creator's number in the count's number
 * style (the result's "457", 30), the original's under it, quieter; the honest label (projected, never measured);
 * the way to the simulation as the result's "Who left >" link, when the page has one to open. No curve, no per-beat
 * grid: those live on the simulation page. Each number once.
 *
 * Without a verdict the card holds only its one action: Film it (primary), the shoot plan in a sheet, with Copy for
 * this version as text. No Script it (polish round 1, owner 2026-12-11): the page already is the script; the chat's
 * card keeps its own.
 */
export function VerdictCard({ model, onSeeAudience }: { model: RemixPageModel; onSeeAudience?: () => void }) {
  const { verdict } = model;
  const rows = shootRows(model);
  const canFilm = rows.length > 0;
  // Mounted on first open (as the chat's "How to film it"), then kept so it can close with its motion.
  const [open, setOpen] = useState<boolean | null>(null);
  const [filmButton, setFilmButton] = useState<HTMLButtonElement | null>(null);
  if (!verdict && !canFilm) return null;
  return (
    <Card data-remix="verdict" className={CARD}>
      {verdict && (
        <>
          <h2 className={LABEL}>Your audience</h2>
          <p className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold leading-[30px] tracking-[-0.04em] text-foreground tabular-nums">{verdict.yours}</span>{" "}
            <span className="text-ui text-foreground">
              {verdict.mode === "end" ? "of 100 watch yours to the end" : "of 100 stop for yours"}
            </span>
          </p>
          <p className="mt-1.5 flex items-baseline gap-2 text-foreground-secondary">
            <span className="text-title font-semibold tabular-nums">{verdict.original}</span>{" "}
            <span className="text-ui">for {originalOf(model.source.handle)}</span>
          </p>
          <p className="mt-3 text-ui text-foreground-secondary">Projected for your audience, before you film.</p>
          {onSeeAudience && (
            <button
              type="button"
              data-part="open-simulation"
              onClick={onSeeAudience}
              className="tap-44 -ml-1 mt-2 flex items-center gap-0.5 rounded-lg px-1 py-1 text-meta font-medium text-foreground-secondary hover:text-foreground"
            >
              See how your audience reacts
              <Chevron />
            </button>
          )}
        </>
      )}
      {canFilm && (
        <>
          <Button ref={setFilmButton} variant="primary" size="lg" className={cn("w-full", verdict && "mt-4")} aria-haspopup="dialog" onClick={() => setOpen(true)}>
            Film it
          </Button>
          {open !== null && <FilmItSheet rows={rows} text={remixVersionText(model)} open={open} onOpenChange={setOpen} returnFocus={filmButton} />}
        </>
      )}
    </Card>
  );
}
