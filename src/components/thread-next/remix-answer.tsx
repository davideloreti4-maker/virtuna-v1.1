"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

import { BackIcon } from "@/components/shell/icons";
import { REMIX_PAGE_ENABLED } from "@/lib/flags/remix-page";
import type { HookProof, RemixCardBlock } from "@/lib/tools/blocks";
import { landStyle } from "@/lib/thread-next/landing";
import { remixBeatsOf, remixFilmOf, type RemixBeatRow, type RemixFilm } from "@/lib/thread-next/remix-film";
import { formatSteps } from "@/lib/thread-next/remix-steps";
import { sourceFiguresOf } from "@/lib/thread-next/run-source";
import { cn } from "@/lib/utils";

import { AnswerCard, AnswerPrimary, AnswerSecondary, CardHeader, PROSE, keepHyphens } from "./answer-card";
import type { GaugeState } from "./answer-gauge";
import { VideoIcon } from "./answer-icons";
import { WithFilmButton } from "./film-button";
import { FILM_TITLE, RemixFilmSheet } from "./film-sheet";
import { quoted } from "@/lib/thread-next/quoted";
import { ChevronIcon, DocIcon } from "./field-icons";
import { useLandedNews } from "./landed-news";
import { ProofCover } from "./proof-cover";
import { QuietCopyButton, useCopyText } from "./sheet-actions";
import { useAdoptDetail } from "./side-panel";
import { SourceStrip, theirOpening } from "./source-strip";
import { TestStatus } from "./test-status";
import { NO_RING, useFocusHold } from "./use-focus-hold";

/**
 * The remix card (spec §4.4; reworked in the design pass of 2026-12-10): one card for a run of remix
 * blocks, with a pager when there are several. Top to bottom:
 *
 * - The header: "Remix", and at its right the adapted hook's Copy and the page's Save (as the script
 *   card's header carries its Copy). They sat in a row of their own under the buttons, which left the
 *   card ending on two lone icons and 40 px of nothing.
 * - The original: the run's source strip (`SourceStrip`, as the hook pack's and the script's: the cover,
 *   "@handle", its stats by `sourceStatsOf`; it opens the video in the app), with the borrowed format
 *   under the stats as one line ("A dare › The reveal › The recipe", `formatSteps`). The format belongs
 *   to the original, so it sits with it; it used to be a grid of numbered grey discs in the card's
 *   middle, two columns spread across a desk's 720. A card with no receipt but a cover (an older block,
 *   `coverUrl`) draws the plain row with "Original video", never a handle or numbers it does not hold.
 * - The adapted hook in quotes as the headline; under it its test (`TestStatus`, the text `adaptedHook`;
 *   owner 2026-12-08), the script's opening's slot: the pill "Test the hook" (no cost shown), "Waiting",
 *   "Testing" over its bar, then the number as a chip and "would stop to watch" (a link to its result
 *   page when it has one); after a failure "Couldn't test" and the pill again. The pill leaves as its
 *   test starts: focus goes to the slot's box, which stays (`useFocusHold`, final review F1). What lands
 *   is said once in a polite region; a page flip says nothing (`HookTest`, one per page).
 * - The one primary "Script it" (no cost shown): `onScript(adaptedHook)` of the page shown. With it,
 *   when the page has a decode or a plan (`remixFilmOf`), the quiet "How to film it" (`WithFilmButton`,
 *   as on the script card), which opens that page's sheet (`RemixFilmSheet`: the original and why it
 *   worked, their beats beside yours with the original's stills, the shoot). The page's beats are read
 *   when its sheet first opens, once (`loadBeats`, the blueprint route by default), only for a page with
 *   a `blueprintId`.
 * - Two or more remixes: a pager closes the card, "Remix 2 of 3" between "Previous" and "Next" (44 to
 *   tap, disabled at either end).
 * - In a landing (thread feel §4.3, `[data-thread-landing] .land`): the source, the headline, the slot,
 *   the buttons and the pager come in one after another (`remixLands`). The card takes its height at once.
 *
 * With the remix page on (`REMIX_PAGE_ENABLED`, `remixPage` here; remix page spec 2026-12-11 §1), a page whose
 * remix has its blueprint is a pointer to its own page instead (`RemixPointer`): "Remix of @handle" heads it, the
 * original's still beside its views and this version's line, under it the line's test (today's slot, polish round
 * 1), then Open (`/remix/<blueprintId>?v=<variant>`, a link; it waits while a test runs in the thread, `busy`) and
 * Script it. Its format and "How to film it" live on the page, so the pointer has none, and nothing of it opens a
 * sheet, a panel or a dialog. The pager stays, each page pointing to its own version. Any other remix (the switch
 * off, a block without a blueprint) is the card above, unchanged.
 */

/**
 * The source row's markup: the cover, "@handle" and its stats. Shared with the remix's outline
 * (`answer-outline.tsx`), which draws the post the run fetched in it before the card exists.
 * `handle` null draws no handle line (an evidence item may carry a picture only).
 */
export function SourceRowView({
  cover,
  handle,
  stats,
  detail = null,
  className,
  style,
}: {
  cover: string | null;
  handle: string | null;
  stats: string | null;
  /** A line under the stats (the borrowed format). */
  detail?: React.ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={cn("mt-2.5 flex items-center gap-[11px] rounded-xl bg-foreground/5 p-2.5", className)} style={style}>
      <ProofCover src={cover} />
      <div className="min-w-0 flex-1">
        {handle !== null && <p className="truncate text-reading font-[620] leading-[21px] text-foreground">@{handle}</p>}
        {stats && <p className="text-meta leading-[21px] text-foreground-secondary tabular-nums">{stats}</p>}
        {detail && <div className="mt-0.5 text-meta leading-[18px] text-foreground-secondary">{detail}</div>}
      </div>
    </div>
  );
}

/** The borrowed format as one line, its steps apart by a small chevron: "A dare › The reveal › The recipe". */
function FormatLine({ steps }: { steps: readonly string[] }) {
  return (
    <span data-part="format" className={cn("flex flex-wrap items-center gap-x-1 gap-y-0.5", PROSE)}>
      <span className="sr-only">Format: </span>
      {/* The chevron rides at the END of each step but the last, so a wrapped line ends on "Tools ›" and
          the next starts on a word, never on a chevron. */}
      {steps.map((step, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          <span>{step}</span>
          {i < steps.length - 1 && (
            <>
              <ChevronIcon size={11} strokeWidth={2.2} aria-hidden className="shrink-0 text-foreground-muted" />
              <span className="sr-only">, then </span>
            </>
          )}
        </span>
      ))}
    </span>
  );
}

/**
 * The card's original: the receipt as the run's source strip (it opens the video in the app), the
 * borrowed format under its stats. A card with no receipt but a cover (an older block, `coverUrl`)
 * draws the plain row with the line "Original video", never a handle or numbers it does not hold.
 */
function SourceRow({
  proof,
  coverUrl,
  steps,
  className,
  style,
}: {
  proof: HookProof | null | undefined;
  coverUrl: string | null;
  steps: readonly string[];
  className?: string;
  style?: CSSProperties;
}) {
  const detail = steps.length > 0 ? <FormatLine steps={steps} /> : null;
  if (!proof) return <SourceRowView cover={coverUrl} handle={null} stats="Original video" detail={detail} className={className} style={style} />;
  // The receipt's cover, else the card's own (an older block carried it there only).
  const shown = proof.coverUrl?.trim() ? proof : { ...proof, coverUrl };
  return (
    <div className={className} style={style}>
      <SourceStrip proof={shown} detail={detail} />
    </div>
  );
}

/** Whether the card has a source to show: a receipt, or at least the cover it was adapted from. */
function hasSource(props: RemixCardBlock["props"]): boolean {
  return !!props.proof || !!props.coverUrl?.trim();
}

/**
 * The beats of a remix's blueprint, from the route the old card read (`GET /api/remix/blueprint/[id]`):
 * its answer as sent. The `loadBeats` contract: a read that failed (a network error, an answer that is
 * not ok) rejects, and is tried again on the next open; whatever it resolves to is an answer, read by
 * `remixBeatsOf` (beats or none) and not asked again (spec §4 point 2).
 */
export async function readBlueprint(blueprintId: string): Promise<unknown> {
  const res = await fetch(`/api/remix/blueprint/${encodeURIComponent(blueprintId)}`);
  if (!res.ok) throw new Error(`blueprint read: ${res.status}`);
  return res.json();
}

/** What a read found is kept under its blueprint and the card's variant (one blueprint serves a run's pages). */
function readKey(film: RemixFilm): string | null {
  return film.blueprintId === null ? null : `${film.blueprintId}#${film.variant}`;
}

/**
 * "Script it" and, when the page has notes, "How to film it" with its sheet: one page's, keyed by
 * page and read key, so a read that answers after the page changed or the card went away finds this
 * part gone and sets nothing. What a read that answered found is kept by the card, by blueprint and
 * variant (`read`, `onRead`), so going back to a page does not read it again. A read dropped that way
 * is not kept, nor is one that failed: the next open reads again.
 */
function RemixFoot({
  film,
  primary,
  read,
  onRead,
  loadBeats,
  source,
}: {
  film: RemixFilm | null;
  primary: React.ReactNode;
  /** The original post (the card's receipt), which the sheet opens. */
  source: HookProof | null;
  /** The beats this page's read found, once it has settled. */
  read: readonly RemixBeatRow[] | undefined;
  onRead: (rows: readonly RemixBeatRow[]) => void;
  loadBeats: (blueprintId: string) => Promise<unknown>;
}) {
  // Whether the sheet is open (null until the first press, so a card never pressed carries none), the
  // button it hands the focus back to, and whether the read is running.
  const [open, setOpen] = useState<boolean | null>(null);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [pending, setPending] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const id = film?.blueprintId ?? null;
  const openSheet = () => {
    setOpen(true);
    if (!film || id === null || read !== undefined || pending) return;
    setPending(true);
    // A reader that throws at once counts as a read that failed.
    new Promise<unknown>((resolve) => resolve(loadBeats(id))).then(
      (answer) => {
        if (!mounted.current) return;
        setPending(false);
        onRead(remixBeatsOf(answer, film.variant));
      },
      () => {
        // Failed: no rows now, and nothing kept, so the next open reads again.
        if (!mounted.current) return;
        setPending(false);
      },
    );
  };
  // Desktop side panel (owner 2026-12-10): this page's copy after the fold (or the next page, after a flip)
  // opens its "How to film it" again when the panel was showing one (`useAdoptDetail`).
  useAdoptDetail(film ? [FILM_TITLE] : [], openSheet);

  if (!film) return primary;

  return (
    <>
      <WithFilmButton primary={primary} expanded={open === true} onOpen={openSheet} buttonRef={setButton} />
      {open !== null && (
        <RemixFilmSheet film={film} beats={pending ? "pending" : (read ?? [])} source={source} open={open} onOpenChange={setOpen} returnFocus={button} />
      )}
    </>
  );
}

/** The header's quiet actions: Copy of the adapted hook (as the old card's), then Save when the card is given one. */
function HookActions({ hook, save }: { hook: string; save?: React.ReactNode }) {
  const { copied, copy } = useCopyText(hook);
  return (
    <span data-part="hook-actions" className="-my-1.5 -mr-1.5 flex items-center">
      <QuietCopyButton label="Copy hook" copied={copied} onCopy={copy} />
      {save}
    </span>
  );
}

function Pager({ index, count, onPage, style }: { index: number; count: number; onPage: (next: number) => void; style?: CSSProperties }) {
  const arrow =
    "tap-44 flex size-11 shrink-0 items-center justify-center rounded-lg text-foreground-secondary transition-colors duration-150 hover:text-foreground focus-visible:text-foreground disabled:cursor-default disabled:opacity-35 disabled:hover:text-foreground-secondary";
  return (
    <div className="land -mb-2 mt-1.5 flex items-center justify-center gap-1" style={style}>
      <button type="button" aria-label="Previous" disabled={index === 0} onClick={() => onPage(index - 1)} className={arrow}>
        <BackIcon size={18} strokeWidth={2.1} aria-hidden />
      </button>
      {/* Says what the arrows page through; three bare dots did not (critic 2026-11-23). The section
          is named the same for a screen reader, so this one is hidden from it. */}
      <span aria-hidden data-part="pager-label" className="px-1.5 text-meta font-[560] text-foreground-secondary tabular-nums">
        Remix {index + 1} of {count}
      </span>
      <button type="button" aria-label="Next" disabled={index === count - 1} onClick={() => onPage(index + 1)} className={arrow}>
        <ChevronIcon size={18} strokeWidth={2.1} aria-hidden />
      </button>
    </div>
  );
}

/** A remix page's hook test, as `RemixAnswer`'s `hookOf` gives it. */
type HookTestOf = { state: GaugeState; failed?: boolean; onSimulate?: () => void; href?: string | null };

/**
 * A page's hook test: the slot (`TestStatus`, the script's opening's) in its one box, and the polite region
 * that says what lands in it, "The hook: 41% would stop to watch" or "The hook: couldn't test"
 * (`useLandedNews`, as the script's opening). The card mounts one per page (`key={index}`): a flip to
 * another page starts its region from that page's state, so a page already tested is not said as if it
 * had just landed. The pressed pill leaves as its test starts: focus goes to the box, which stays
 * (`useFocusHold`, final review F1; no ring: a place, not a control).
 */
function HookTest({ text, hook, style }: { text: string; hook: HookTestOf; style: CSSProperties }) {
  const hold = useFocusHold();
  const box = useRef<HTMLDivElement>(null);
  const failed = hook.failed ?? false;
  const onSimulate = hook.onSimulate;
  const onTest = onSimulate
    ? () => {
        hold(() => box.current);
        onSimulate();
      }
    : undefined;
  const news = useLandedNews(hook.state, failed, "The hook");
  return (
    <>
      {/* One element whatever the slot is (the pill, Waiting, Testing, the number, its link), so its
          number is not landed again; 40 tall in every state, so the steps below never jump. */}
      <div ref={box} data-part="hook-test" tabIndex={-1} className="land mt-0.5 flex h-10 items-center" style={{ ...style, ...NO_RING }}>
        <TestStatus variant="slot" state={hook.state} failed={failed} text={text} label="Test the hook" onTest={onTest} href={hook.href ?? null} />
      </div>
      {/* Mounted with the slot, empty, so a change is heard; never what the page already showed. */}
      <p aria-live="polite" aria-atomic="true" data-part="hook-news" className="sr-only">
        {news}
      </p>
    </>
  );
}

/**
 * A remix page's places in a landing (thread feel §4.3), one after another in the card's order: the
 * source row, the headline, the slot, the steps, the button, the pager; a part the page does not
 * have takes no place. `last` is the place of the card's last part.
 */
function cardLands(item: RemixCardBlock, paged: boolean) {
  let next = 0;
  const source = hasSource(item.props) ? next++ : null;
  const headline = next++;
  const slot = next++;
  const button = next++;
  const pager = paged ? next++ : null;
  return { source, headline, slot, button, pager, last: next - 1 };
}

/** The pointer's places: the still with its line, the slot, the actions, the pager. */
function pointerLands(paged: boolean) {
  let next = 0;
  const body = next++;
  const slot = next++;
  const actions = next++;
  const pager = paged ? next++ : null;
  return { body, slot, actions, pager, last: next - 1 };
}

/**
 * The page a remix points to (`/remix/[blueprintId]`, `?v=` its version: its place in the blueprint's scripts,
 * absent is 0), or null when it is today's card: the remix page off, or no blueprint to open it on.
 */
function remixPageOf(item: RemixCardBlock, remixPage: boolean): string | null {
  const { blueprintId, blueprintVariant } = item.props;
  return remixPage && blueprintId ? `/remix/${encodeURIComponent(blueprintId)}?v=${blueprintVariant ?? 0}` : null;
}

/**
 * The places a remix takes in a landing, the pointer's when it points to its page (`remixPage`, the
 * build's switch unless given). The thread reads `last` from it, to land its chips after the card.
 */
export function remixLands(item: RemixCardBlock, paged: boolean, remixPage: boolean = REMIX_PAGE_ENABLED) {
  return remixPageOf(item, remixPage) !== null ? pointerLands(paged) : cardLands(item, paged);
}

/**
 * The pointer to a remix's page (remix page spec §1), in the card's grammar: the header "Remix of @handle"
 * ("Remix" with no receipt) with the page's Copy hook and Save; the original's still (the source row's cover,
 * the receipt's else the card's own; none when it has neither) beside its views, said once ("854K views", the
 * source strip's figure, never its multiple), and this version's line in quotes; under it the line's test, today's
 * slot in today's spacing (`HookTest`, one per page; polish round 1, owner 2026-12-11); then Open, the ink, a link
 * to the page ("Open remix of @handle" to a screen reader), and Script it beside it (the page has no Script it of
 * its own yet). While a test runs in the thread (`busy`) Open waits as the thread's result links do: leaving would
 * drop every test in it (final review I2), so it is drawn as an action with nowhere to go, disabled, its words and
 * its name unchanged.
 */
function RemixPointer({
  item,
  href,
  index,
  hook,
  busy,
  onScript,
  save,
  paged,
}: {
  item: RemixCardBlock;
  /** Its page (`remixPageOf`). */
  href: string;
  index: number;
  /** Its line's test, as `RemixAnswer`'s `hookOf` gives it. */
  hook: HookTestOf;
  /** A test runs in the thread: Open waits. */
  busy: boolean;
  onScript?: (adaptedHook: string) => void;
  save?: React.ReactNode;
  paged: boolean;
}) {
  const { adaptedHook, proof, coverUrl } = item.props;
  const land = pointerLands(paged);
  const handle = proof?.handle.trim().replace(/^@+/, "") || null;
  const views = proof ? sourceFiguresOf(proof).views : null;
  const cover = proof?.coverUrl?.trim() || coverUrl?.trim() || null;
  return (
    <>
      <CardHeader
        left={<b className="block truncate text-reading font-[640] leading-[21px] text-foreground">{handle ? `Remix of @${handle}` : "Remix"}</b>}
        right={<HookActions key={index} hook={adaptedHook} save={save} />}
      />
      {/* pb-1 as today's headline's, so the slot sits as far under the line as it does on today's card. */}
      <div data-part="remix-pointer" className="land flex items-start gap-3 px-0.5 pb-1 pt-1" style={landStyle(land.body)}>
        {hasSource(item.props) && <ProofCover src={cover} slim />}
        <div className={cn("min-w-0 flex-1", PROSE)}>
          {views && <p className="text-meta leading-[18px] text-foreground-secondary tabular-nums">{views} views</p>}
          <p className={cn("text-pretty text-subhead font-[620] leading-[26px] tracking-[-0.018em] text-foreground", views && "mt-0.5")}>
            {keepHyphens(quoted(adaptedHook))}
          </p>
        </div>
      </div>
      {/* Per page, as on today's card: a flip mounts the next page's test afresh, so its region starts from that page's state. */}
      <HookTest key={index} text={adaptedHook} hook={hook} style={landStyle(land.slot)} />
      <div className="land mt-3 flex flex-wrap items-center gap-2 md:mt-4" style={landStyle(land.actions)}>
        {/* The video page's mark (a frame with a play mark), never the expand glyph's arrows (no arrows in buttons);
            named for the remix it opens, so a screen reader's list of links tells one Open from another. No href
            while busy: the shared action is then a disabled button (no href, no onClick). */}
        <AnswerPrimary
          icon={<VideoIcon size={20} aria-hidden className="shrink-0" />}
          label="Open"
          ariaLabel={handle ? `Open remix of @${handle}` : "Open remix"}
          href={busy ? undefined : href}
        />
        <AnswerSecondary
          icon={<DocIcon size={20} aria-hidden className="shrink-0" />}
          label="Script it"
          onClick={onScript ? () => onScript(adaptedHook) : undefined}
        />
      </div>
    </>
  );
}

export function RemixAnswer({
  items,
  hookOf,
  onScript,
  save,
  loadBeats = readBlueprint,
  remixPage = REMIX_PAGE_ENABLED,
  busy = false,
}: {
  items: RemixCardBlock[];
  /** The adapted hook's test: its state, whether its last run failed, what a tap on the pill does, and its result page (step 2). */
  hookOf: (adaptedHook: string) => HookTestOf;
  onScript?: (adaptedHook: string) => void;
  /** The quiet Save of a page (`CardSave`, type "remix"), beside its Copy; none: no Save is drawn. */
  save?: (item: RemixCardBlock, index: number) => React.ReactNode;
  /** Reads a page's beats for its "How to film it" (the blueprint route by default; a test or the dev page hands in an answer). */
  loadBeats?: (blueprintId: string) => Promise<unknown>;
  /** The remix page's switch (`REMIX_PAGE_ENABLED` unless given; /dev/answers forces it): on, a remix with its blueprint points to its page. */
  remixPage?: boolean;
  /** A test runs in the thread (the text sim's `busy`): the pointer's Open waits. Today's card ignores it. */
  busy?: boolean;
}) {
  const [page, setPage] = useState(0);
  // What each read that answered found, by blueprint and variant (`readKey`): kept for the life of the card.
  const [reads, setReads] = useState<Readonly<Record<string, readonly RemixBeatRow[]>>>({});
  const index = Math.max(0, Math.min(page, items.length - 1));
  const item = items[index];
  if (!item) return null;

  const { adaptedHook, formatBorrowed, proof, coverUrl } = item.props;
  const source = hasSource(item.props);
  const steps = formatSteps(formatBorrowed);
  const paged = items.length > 1;
  const pageHref = remixPageOf(item, remixPage);
  const land = cardLands(item, paged);
  const film = remixFilmOf(item.props);
  const key = film ? readKey(film) : null;

  const body = pageHref ? (
    <RemixPointer
      item={item}
      href={pageHref}
      index={index}
      hook={hookOf(adaptedHook)}
      busy={busy}
      onScript={onScript}
      save={save?.(item, index)}
      paged={paged}
    />
  ) : (
    <>
      <CardHeader
        left={<b className="block text-reading font-[640] leading-[21px] text-foreground">Remix</b>}
        right={<HookActions key={index} hook={adaptedHook} save={save?.(item, index)} />}
      />
      {source && (
        <SourceRow proof={proof} coverUrl={coverUrl?.trim() || null} steps={steps} className="land" style={landStyle(land.source ?? 0)} />
      )}
      <p
        className={cn("land px-0.5 pb-1 text-pretty text-subhead font-[620] leading-[26px] tracking-[-0.018em] text-foreground", source ? "pt-3.5" : "pt-1", PROSE)}
        style={landStyle(land.headline)}
      >
        {keepHyphens(quoted(adaptedHook))}
      </p>
      {/* Per page: a flip mounts the next page's test afresh, so its region starts from that page's state. */}
      <HookTest key={index} text={adaptedHook} hook={hookOf(adaptedHook)} style={landStyle(land.slot)} />
      {/* No original to sit with, or an original whose strip quotes its opening instead: the format under the
          slot, on its own line, so it is never lost. */}
      {(!source || (proof && theirOpening(proof))) && steps.length > 0 && (
        <div className="land px-0.5 pt-1 text-meta leading-[18px] text-foreground-secondary" style={landStyle(land.slot)}>
          <FormatLine steps={steps} />
        </div>
      )}
      <div className="land mt-3 md:mt-4" style={landStyle(land.button)}>
        <RemixFoot
          // Per page, and per remix on it: a remix replaced in place starts with no read of its own running.
          key={`${index}:${key ?? ""}`}
          film={film}
          source={proof ?? null}
          primary={
            <AnswerPrimary
              icon={<DocIcon size={20} aria-hidden className="shrink-0" />}
              label="Script it"
              onClick={onScript ? () => onScript(adaptedHook) : undefined}
            />
          }
          read={key === null ? undefined : reads[key]}
          onRead={(rows) => {
            if (key !== null) setReads((r) => ({ ...r, [key]: rows }));
          }}
          loadBeats={loadBeats}
        />
      </div>
    </>
  );

  return (
    <AnswerCard>
      {paged ? (
        <section aria-label={`Remix ${index + 1} of ${items.length}`}>
          {body}
          <Pager index={index} count={items.length} onPage={setPage} style={landStyle(remixLands(item, paged, remixPage).pager ?? 0)} />
        </section>
      ) : (
        body
      )}
    </AnswerCard>
  );
}
