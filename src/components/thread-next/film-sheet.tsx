"use client";

import type { FilmNotes, FilmPlanRow } from "@/lib/thread-next/film-notes";
import { foldLead } from "@/lib/thread-next/first-sentence";
import { quoted } from "@/lib/thread-next/quoted";
import type { RemixBeatRow, RemixFilm } from "@/lib/thread-next/remix-film";
import type { HookProof } from "@/lib/tools/blocks";
import { cn } from "@/lib/utils";

import { PROSE, keepHyphens } from "./answer-card";
import { AnswerSheet } from "./answer-sheet";
import { MoreButton, useFold } from "./fold-more";
import { QuietCopyButton, useCopyText } from "./sheet-actions";
import { SourceStrip } from "./source-strip";

export { quoted };

/**
 * "How to film it" (thread depth spec §3.2; second part §4): what to shoot, in the look's own sheet
 * (`AnswerSheet`: from the bottom on a phone, a dialog 560 wide from 768), opened from a card's quiet
 * button. Two of them, one shape (design pass 2026-12-10), in sections as the hook's detail sheet has
 * them (a hairline over each, its name in the secondary ink, 13 / 620):
 *
 * - A remix's (`RemixFilmSheet`): "Why the original worked" (the video itself, the source strip that
 *   opens it in the app, then the reason, folded once when long); "Beat by beat" (each beat of the
 *   original beside yours: its still, its name and span, then rows "Theirs" (their words), "Yours" (what
 *   you say, the one line in the ink), "Shot", "On screen" and "Fix" (where the original sagged); while
 *   the beats are read, two ghost rows); "The shoot" (the plan's rows).
 * - A script's (`FilmSheet`): "Beat by beat" (each beat's name, span and its cue), "The shoot".
 *
 * Copy beside the heading takes the whole plan as plain text. Nothing in either costs anything, so
 * neither has a button of its own. Closing hands the focus back to the card's button (`returnFocus`).
 */

/** A section of the sheet: a hairline over it (none over the first), its name, then its body. */
function Section({ label, kind, children }: { label: string; kind: string; children: React.ReactNode }) {
  return (
    <section data-sheet={kind} className="border-t border-border px-0.5 py-3 first:border-t-0 first:pt-2">
      <h3 className="text-meta font-[620] leading-[18px] text-foreground-secondary">{label}</h3>
      {children}
    </section>
  );
}

/**
 * The name column, 64: "On screen" whole at 12 (never wrapped), so every value in a beat starts on one line
 * (a 72 column at 13 left the values 200 wide there, every line wrapping).
 */
const FACTS = "grid grid-cols-[4rem_minmax(0,1fr)] gap-x-2.5 gap-y-1.5 md:gap-x-3";
const FACT_NAME = "whitespace-nowrap pt-px text-label font-[560] leading-5 text-foreground-muted";
const FACT_TEXT = cn("min-w-0 text-pretty text-reading leading-5 text-foreground-secondary", PROSE);

/** One name and its value. `lead`: the value the row is for, in the ink and a step larger. */
function Fact({ name, children, lead = false, kind }: { name: string; children: React.ReactNode; lead?: boolean; kind: string }) {
  return (
    <>
      <dt className={FACT_NAME}>{name}</dt>
      <dd data-fact={kind} className={cn(FACT_TEXT, lead && "text-ui font-[540] leading-[21px] text-foreground")}>
        {children}
      </dd>
    </>
  );
}

/** A beat's name and span on one baseline: "Hook 0 to 3 s". */
function BeatHead({ name, span }: { name: string | null; span: string | null }) {
  if (!name && !span) return null;
  return (
    <div className="flex items-baseline gap-2">
      {name && <h4 className="text-meta font-[640] leading-[18px] text-foreground">{name}</h4>}
      {span && (
        <span data-part="film-span" className="text-label leading-[18px] text-foreground-muted tabular-nums">
          {span}
        </span>
      )}
    </div>
  );
}

/** The plan's rows ("Shots", "Text on screen", "Setup", "Edit") as names and values. */
function ThePlan({ plan }: { plan: readonly FilmPlanRow[] }) {
  if (plan.length === 0) return null;
  return (
    <Section label="The shoot" kind="film-plan">
      <dl className={cn(FACTS, "mt-2")}>
        {plan.map((row) => (
          <Fact key={row.label} name={row.label === "Text on screen" ? "On screen" : row.label} kind="plan">
            {keepHyphens(row.text)}
          </Fact>
        ))}
      </dl>
    </Section>
  );
}

/** Rows between two beats: a hairline, 12 each side. */
const BEAT = "border-t border-border/60 py-3 first:border-t-0 first:pt-2 last:pb-0";

/** Both sheets' title, and their key in the desktop side panel (`useAdoptDetail`: the card's copy after the fold opens it again). */
export const FILM_TITLE = "How to film it";

export function FilmSheet({
  notes,
  open,
  onOpenChange,
  returnFocus,
}: {
  notes: FilmNotes;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The card's "How to film it": the sheet is not opened by a Radix trigger, so it hands focus back itself. */
  returnFocus: HTMLElement | null;
}) {
  const { copied, copy } = useCopyText(scriptPlanText(notes));
  return (
    <AnswerSheet
      open={open}
      onOpenChange={onOpenChange}
      title={FILM_TITLE}
      returnFocus={returnFocus}
      headingAside={<QuietCopyButton label="Copy plan" copied={copied} onCopy={copy} />}
    >
      <div className={cn("mt-1", PROSE)}>
        {notes.beats.length > 0 && (
          <Section label="Beat by beat" kind="film-beats">
            <ol className="m-0 list-none p-0">
              {notes.beats.map((beat, i) => (
                <li key={`beat-${i}`} data-sheet="film-beat" className={BEAT}>
                  <BeatHead name={beat.name} span={beat.span} />
                  <p className={cn("mt-1 text-pretty text-ui leading-[21px] text-foreground", PROSE)}>{keepHyphens(beat.cue)}</p>
                </li>
              ))}
            </ol>
          </Section>
        )}
        <ThePlan plan={notes.plan} />
      </div>
    </AnswerSheet>
  );
}

/**
 * "Why the original worked": the video (the run's source strip, which opens it in the app; a layer
 * above this sheet), then the reason. A long reason shows its first sentence and one "More" that opens
 * it whole with the turn under it, the focus moving to it; short ones show whole.
 */
function WhyOriginal({ why, source }: { why: RemixFilm["why"]; source: HookProof | null }) {
  const { open, openFold, wholeRef } = useFold();
  if (!why && !source) return null;
  const lead = why ? foldLead(why.text) : null;
  const folded = !open && lead !== null;
  return (
    <Section label="Why the original worked" kind="film-why">
      {source && <SourceStrip proof={source} nested className="mt-2" />}
      {why && (
        <div className={cn("text-pretty text-ui leading-[21px] text-foreground", source ? "mt-2.5" : "mt-1", PROSE)}>
          {folded ? (
            <p>
              {keepHyphens(lead)} <MoreButton onOpen={openFold} />
            </p>
          ) : (
            <>
              <p ref={open ? wholeRef : undefined} tabIndex={open ? -1 : undefined}>
                {keepHyphens(why.text)}
              </p>
              {why.sub && <p className="mt-1.5 text-reading leading-5 text-foreground-secondary">{keepHyphens(why.sub)}</p>}
            </>
          )}
        </div>
      )}
    </Section>
  );
}

/** The original's still at a beat, 9 : 16; an empty tile when the read cut none or it fails to load. */
function BeatFrame({ src }: { src: string | null }) {
  return (
    // `self-start`: a stretched flex item loses its aspect ratio (a tall row drew the still 44 × 145).
    <span data-part="beat-frame" className="relative mt-0.5 block aspect-[9/16] w-10 shrink-0 self-start overflow-hidden rounded-md bg-surface-sunken md:w-14 md:rounded-lg">
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- a signed address that expires; next/image has nothing to optimise
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
          className="block size-full object-cover"
        />
      )}
    </span>
  );
}

/** One beat: the original's still (when any beat has one), then its name and the rows it has. */
function RemixBeat({ beat, framed }: { beat: RemixBeatRow; framed: boolean }) {
  return (
    <li data-sheet="film-remix-beat" className={cn(BEAT, framed && "flex gap-3")}>
      {framed && <BeatFrame src={beat.frame} />}
      <div className="min-w-0 flex-1">
        <BeatHead name={beat.name} span={beat.span} />
        <dl className={cn(FACTS, beat.name || beat.span ? "mt-1.5" : null)}>
          {beat.theirs && (
            <Fact name="Theirs" kind="theirs">
              {keepHyphens(quoted(beat.theirs))}
            </Fact>
          )}
          {beat.say && (
            <Fact name="Yours" kind="yours" lead>
              {keepHyphens(quoted(beat.say))}
            </Fact>
          )}
          {beat.shot && (
            <Fact name="Shot" kind="shot">
              {keepHyphens(beat.shot)}
            </Fact>
          )}
          {beat.onScreen && (
            <Fact name="On screen" kind="on-screen">
              {keepHyphens(quoted(beat.onScreen))}
            </Fact>
          )}
          {beat.repair && (
            <Fact name="Fix" kind="fix">
              {keepHyphens(beat.repair)}
            </Fact>
          )}
        </dl>
      </div>
    </li>
  );
}

/**
 * A beat row standing in while the beats are read: the still's tile and the look's ghost bars
 * (`.ghost-bar`: a slow light passes over them, still under reduced motion), about a real row's room.
 */
function FilmGhost() {
  return (
    <div aria-hidden="true" data-part="film-ghost" className={cn(BEAT, "flex gap-3")}>
      <span className="ghost-bar mt-0.5 block aspect-[9/16] w-10 shrink-0 self-start rounded-md md:w-14 md:rounded-lg" />
      <span className="min-w-0 flex-1">
        <span className="flex h-[18px] items-center">
          <span className="ghost-bar block h-[9px] w-1/5 rounded-full" />
        </span>
        <span className="mt-1.5 flex h-5 items-center">
          <span className="ghost-bar block h-[11px] w-[88%] rounded-full" />
        </span>
        <span className="mt-1.5 flex h-5 items-center">
          <span className="ghost-bar block h-[11px] w-3/5 rounded-full" />
        </span>
      </span>
    </div>
  );
}

export function RemixFilmSheet({
  film,
  beats,
  source = null,
  open,
  onOpenChange,
  returnFocus,
}: {
  film: RemixFilm;
  /** "pending" while the read runs; then its rows (none when it found no beats or there was none to read). */
  beats: "pending" | readonly RemixBeatRow[];
  /** The original post, attributed (the card's receipt): the sheet opens it. None: no video row. */
  source?: HookProof | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus: HTMLElement | null;
}) {
  const pending = beats === "pending";
  const rows = pending ? [] : beats;
  // Stills only when the read cut any: a column of empty tiles reads as broken, not as "none".
  const framed = rows.some((b) => b.frame !== null);
  const { copied, copy } = useCopyText(remixPlanText(film, rows, source));
  return (
    <AnswerSheet
      open={open}
      onOpenChange={onOpenChange}
      title={FILM_TITLE}
      returnFocus={returnFocus}
      headingAside={<QuietCopyButton label="Copy plan" copied={copied} onCopy={pending ? undefined : copy} />}
    >
      <div className={cn("mt-1", PROSE)} aria-busy={pending ? true : undefined}>
        <WhyOriginal why={film.why} source={source} />
        {(pending || rows.length > 0) && (
          <Section label="Beat by beat" kind="film-beats">
            {pending ? (
              <>
                <FilmGhost />
                <FilmGhost />
              </>
            ) : (
              <ol className="m-0 list-none p-0">
                {rows.map((beat, i) => (
                  <RemixBeat key={`beat-${i}`} beat={beat} framed={framed} />
                ))}
              </ol>
            )}
          </Section>
        )}
        <ThePlan plan={film.plan} />
      </div>
    </AnswerSheet>
  );
}

// ─── Copy plan: the sheet as plain text ─────────────────────────────────────────────────────────

const beatTitle = (name: string | null, span: string | null) => [name, span ? `(${span})` : null].filter(Boolean).join(" ");
const planLines = (plan: readonly FilmPlanRow[]) => plan.map((row) => `${row.label}: ${row.text}`);

/** A script's plan as text: each beat's name and cue, then the shoot. */
export function scriptPlanText(notes: FilmNotes): string {
  const beats = notes.beats.map((b) => [beatTitle(b.name, b.span), b.cue].filter(Boolean).join("\n"));
  return [...beats, planLines(notes.plan).join("\n")].filter((p) => p.length > 0).join("\n\n");
}

/** A remix's plan as text: the original and why it worked (the turn too), each beat (theirs, yours, the shot, on screen, the fix), then the shoot. */
export function remixPlanText(film: RemixFilm, beats: readonly RemixBeatRow[], source: HookProof | null): string {
  const handle = source?.handle.trim().replace(/^@+/, "");
  const head = [handle ? `Remix of @${handle}` : null, source?.videoUrl?.trim() || null, film.why?.text ?? null, film.why?.sub ?? null]
    .filter(Boolean)
    .join("\n");
  const rows = beats.map((b) =>
    [
      beatTitle(b.name, b.span),
      b.theirs ? `Theirs: ${quoted(b.theirs)}` : null,
      b.say ? `Yours: ${quoted(b.say)}` : null,
      b.shot ? `Shot: ${b.shot}` : null,
      b.onScreen ? `On screen: ${quoted(b.onScreen)}` : null,
      b.repair ? `Fix: ${b.repair}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return [head, ...rows, planLines(film.plan).join("\n")].filter((p) => p.length > 0).join("\n\n");
}
