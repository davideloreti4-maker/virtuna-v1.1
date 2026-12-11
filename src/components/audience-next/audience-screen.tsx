"use client";

import { useCallback, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";

import { STAGE } from "@/components/result/stage";
import { usePushedTitle } from "@/components/result/use-pushed-title";
import { MenuButton } from "@/components/shell/menu-button";
import { PlaceTopBar } from "@/components/shell/place-top-bar";
import { ChevronIcon } from "@/components/thread-next/field-icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { splitFirst, type AudiencePage } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";
import { cn } from "@/lib/utils";

import { Figures } from "./figures";
import { GroupsCard } from "./groups-card";
import { LockedCard, type AudienceLock, type PageLock } from "./locked-card";
import { PaleRing, RingCard } from "./ring-card";
import { IdentityCard } from "./source-card";
import { TextsCard } from "./texts-card";
import { VideosCard } from "./videos-card";

/**
 * Audience (spec 2026-11-25-audience, sections 3.1 to 3.4, 3.7 and 3.9; spec 2026-12-07-audience-ring-first):
 * one page about the audience Attila simulates for, the audience itself first. Presentational: the container
 * reads nothing here and the screen sends nothing; every action is a handler.
 *
 *   phone                                         (a desk, from a body 920 wide: the same blocks in two
 *                                                  columns, ring, actions and groups on the right; `COLUMN`)
 *   ( the ring of 1,000 )                         ring, and under it the read's first sentence
 *   A made-up crowd of quick scrollers …
 *   (N) Your account                        (···) identity: the title, its line, Used for new chats; Read
 *       TikTok · read 14 Aug · 12 videos           again only when the read is old; More is the container's
 *   Followers · Likes · Posts · Usual views       figures (those known)
 *   [ Try a video on them → ] [ Ideas for them ]  actions (Ideas only with what works; one wrapping row)
 *   Who they are ········ share of your viewers   groups (four rows, then "All 10")
 *   What works / What falls flat / Interests      texts (each text's first sentence and More)
 *   Your videos Attila read                       videos
 *
 * Every block is a direct child of the body with `data-block`, in the phone's order; a block with nothing to
 * show is not drawn. A thin read has no caption and no texts (the model empties them). States: an audience,
 * none yet (the pale ring and the invitation), loading (the outline), failed (one card and Try again);
 * `building` (a read running again) replaces the body under the same header.
 *
 * The title: on `/audience` (now only the invitation, the overview being its own screen) the page's `h1`
 * "Audience", the phone's band taken back as Library's. Pushed (`/audience/[id]`, `/audience/general`), the
 * shell's header names the audience and has Back on a phone, so the header row is a desk's only: a link back
 * to the overview over the audience's name.
 */

export type AudienceScreenState =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "none" }
  | { kind: "audience"; page: AudiencePage };

export interface AudienceScreenProps {
  state: AudienceScreenState;
  /** /audience/[id], /audience/general: the shell's Back and title. */
  pushed: boolean;
  /** The group whose sheet is open. */
  focus: Archetype | null;
  /** A group's row or wedge: its sheet. `from` is the row's button (a wedge has none). */
  onPickGroup(group: Archetype, from: HTMLElement | null): void;
  onTry(): void;
  /** Ideas for them: drawn only with the page's `ideasPrompt`. */
  onIdeas(): void;
  onRetry(): void;
  /** The identity row's Read again, only when given, the audience can be read again and its read is old. */
  onReadAgain?(from: HTMLElement): void;
  /** The button whose request is on its way: busy, and a press does nothing. */
  busy?: "try" | "ideas" | null;
  /** The identity row's slot (the container's More), for an audience only. */
  menu?: ReactNode;
  /** The phone's way into the drawer (the creator's picture), before the heading, in every state; on
   *  `/audience` only (there, now the invitation's): a pushed page has the shell's Back there. */
  opener?: ReactNode;
  /** Replaces the body while a read runs. */
  building?: ReactNode;
  /** The funnel's reveal: the ring and its caption sharp, the figures, groups, texts and videos blurred and inert,
   *  one locked card under the ring in place of the main buttons (none yet while `"pending"`), no More and no Read
   *  again, and a wedge opens no sheet. Null or absent: the page exactly as before. */
  locked?: PageLock | null;
}

const S = AUDIENCE_STRINGS;

/** The overview: where a pushed page's way back leads. */
const OVERVIEW_HREF = "/audience";

/** Where "Build my audience" and "Describe one instead" lead (`/audience/new` keeps choosing a row from these). */
const NEW_FROM_ACCOUNT_HREF = "/audience/new?door=connect";
const NEW_FROM_DESCRIPTION_HREF = "/audience/new?door=describe";

/** The global `h1` tracking is unlayered and beats a utility: set inline (Library's). */
const HEADING_STYLE: CSSProperties = { letterSpacing: "-0.035em" };

/** The ring's card: the text result's stage (`STAGE`), the ring centred, 24 above and below. */
const RING_STAGE = cn("flex flex-col items-center overflow-hidden rounded-3xl py-6 shadow-[var(--shadow-rest)] max-md:rounded-[var(--radius-phone-card)]", STAGE);

/** The ink buttons: full width (their corners are the button's own, radius 10). */
const WIDE = "w-full";

/**
 * A desk's two columns (spec 2026-11-25-audience 3.4; 2026-12-07-audience-ring-first), from a body 920 wide
 * as the result page's, without changing the DOM's order (a screen reader and the keyboard read the phone's
 * order at every width). The right column's blocks float right, 432 wide, each clearing the last; a float
 * never sits higher than a block before it (CSS 2, 9.5.1 rule 6), so the right column reads ring, actions,
 * groups and the left identity, figures, texts, videos, with no gaps. The left blocks keep clear of it: 432
 * and the 20 between. The body holds its floats (`flow-root`) and, being no longer a flex column there,
 * takes margins for the phone's 12 gap: none above the first block of each column.
 */
const RIGHT = "@min-[920px]:float-right @min-[920px]:clear-right @min-[920px]:w-[432px]";
const LEFT = "@min-[920px]:mr-[452px]";
const BELOW = "@min-[920px]:mt-3";
const COLUMN: Readonly<Record<string, string>> = {
  ring: RIGHT,
  identity: LEFT,
  figures: cn(LEFT, BELOW),
  actions: cn(RIGHT, BELOW),
  groups: cn(RIGHT, BELOW),
  texts: cn(LEFT, BELOW),
  videos: cn(LEFT, BELOW),
  invite: LEFT,
};

/** A locked block's blur. Inline, never a class: the build's CSS pipeline strips filter effects from classes. */
const LOCK_BLUR: CSSProperties = { filter: "blur(8px)" };

function Block({ name, className, locked, children }: { name: string; className?: string; locked?: boolean; children?: ReactNode }) {
  return (
    <div
      data-block={name}
      className={cn(COLUMN[name], className)}
      style={locked ? LOCK_BLUR : undefined}
      inert={locked || undefined}
      aria-hidden={locked || undefined}
    >
      {children}
    </div>
  );
}

/** The drawing's arrow (`I.arrow`, stroke 2.2), after the main button's words. */
export function ArrowGlyph() {
  return (
    <svg aria-hidden width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d="M4.5 12h15M13.5 6l6 6-6 6" />
    </svg>
  );
}

function Actions({ ideas, busy, onTry, onIdeas }: { ideas: boolean; busy: AudienceScreenProps["busy"]; onTry(): void; onIdeas(): void }) {
  // A busy button stays in the tab order (`aria-disabled`, not `disabled`: that would drop the focus).
  const state = (name: "try" | "ideas") => ({ "aria-busy": busy === name || undefined, "aria-disabled": busy === name || undefined });
  const unlessBusy = (name: "try" | "ideas", run: () => void) => () => {
    if (busy !== name) run();
  };
  return (
    // One row that wraps: side by side when both fit, each the row's full width when not. Measured
    // 2026-12-07: 213 + 152 + the 8 between = 373, so a phone's body (358 at 390) stacks them and the desk's
    // 432 column holds them in one row. Each grows from its own width, so the main one stays the wider.
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="primary" size="lg" {...state("try")} onClick={unlessBusy("try", onTry)} className="grow basis-auto aria-busy:cursor-progress aria-busy:opacity-70">
        {S.tryVideo}
        <ArrowGlyph />
      </Button>
      {ideas && (
        <Button type="button" variant="secondary" size="lg" {...state("ideas")} onClick={unlessBusy("ideas", onIdeas)} className="grow basis-auto aria-busy:cursor-progress aria-busy:opacity-70">
          {S.ideas}
        </Button>
      )}
    </div>
  );
}

/** The ring's card: the ring (pale with no groups), and under it the read's first sentence when there is one, then
 *  the locked card while the page is locked. */
function RingHero({ page, focus, onPick, lock }: { page: AudiencePage; focus: Archetype | null; onPick(group: Archetype): void; lock: AudienceLock | null }) {
  const caption = splitFirst(page.summary)?.first ?? null;
  return (
    <>
      {page.groups.length > 0 ? <RingCard wedges={page.wedges} groups={page.groups} focus={focus} onPick={onPick} /> : <PaleRing />}
      {caption && (
        <p data-part="caption" className="mt-4 line-clamp-3 max-w-[340px] break-words px-5 text-center text-ui text-balance text-foreground">
          {caption}
        </p>
      )}
      {lock && <LockedCard lock={lock} />}
    </>
  );
}

function AudienceBody({ page, props }: { page: AudiencePage; props: AudienceScreenProps }) {
  const { focus, onPickGroup } = props;
  const lock = props.locked ?? null;
  // A boolean, not the lock: the funnel hands a new lock object on every render, and the ring is memoised.
  const locked = lock !== null;
  // Locked: a wedge opens no sheet (the groups are part of what the dollar unlocks).
  const pickFromRing = useCallback(
    (group: Archetype) => {
      if (!locked) onPickGroup(group, null);
    },
    [onPickGroup, locked],
  );
  const { works, flat } = page.texts;
  return (
    <>
      <Block name="ring" className={RING_STAGE}>
        <RingHero page={page} focus={focus} onPick={pickFromRing} lock={lock === "pending" ? null : lock} />
      </Block>
      <Block name="identity">
        <IdentityCard page={page} menu={locked ? undefined : props.menu} onReadAgain={locked ? undefined : props.onReadAgain} />
      </Block>
      {page.figures.length > 0 && (
        <Block name="figures" locked={locked}>
          <Figures figures={page.figures} />
        </Block>
      )}
      {!locked && (
        <Block name="actions">
          <Actions ideas={page.ideasPrompt !== null} busy={props.busy} onTry={props.onTry} onIdeas={props.onIdeas} />
        </Block>
      )}
      {page.groups.length > 0 && (
        <Block name="groups" locked={locked}>
          <GroupsCard groups={page.groups} whose={page.whose} focus={focus} onPick={onPickGroup} />
        </Block>
      )}
      {(works || flat || page.interests.length > 0) && (
        <Block name="texts" locked={locked}>
          <TextsCard texts={page.texts} interests={page.interests} />
        </Block>
      )}
      {page.videos && (
        <Block name="videos" locked={locked}>
          <VideosCard videos={page.videos} whose={page.whose} />
        </Block>
      )}
    </>
  );
}

/** No audience of the creator's own (spec 3.7): the pale ring, what Attila simulates for now, the one step. */
function NoneBody() {
  return (
    <>
      <Block name="ring" className={RING_STAGE}>
        <PaleRing />
      </Block>
      <Block name="invite">
        <div className="px-1.5 pb-4 pt-2">
          <h2 className="text-[20px] font-[720] leading-[26px] tracking-[-0.02em] text-foreground">{S.noneTitle}</h2>
          <p className="mt-1.5 text-ui text-foreground-secondary">{S.noneText}</p>
        </div>
        <Button asChild variant="primary" size="lg" className={WIDE}>
          <Link href={NEW_FROM_ACCOUNT_HREF}>{S.buildMine}</Link>
        </Button>
        <Link href={NEW_FROM_DESCRIPTION_HREF} className="mt-1 flex h-11 items-center justify-center text-ui font-[620] text-foreground">
          {S.describeInstead}
        </Link>
      </Block>
    </>
  );
}

/** The screen's own outline (spec 3.9): quiet blocks where the ring, the identity, the figures, the buttons
 *  and the groups will be, busy, with one line for screen readers. */
function LoadingBody() {
  const quiet = "rounded-3xl bg-surface shadow-[var(--shadow-rest)] max-md:rounded-[var(--radius-phone-card)]";
  return (
    <>
      <p role="status" className="sr-only">
        {S.loading}
      </p>
      <Block name="ring" className={cn("h-[334px]", quiet)} />
      <Block name="identity" className={cn("h-16", quiet)} />
      <Block name="figures" className="ghost-bar h-[62px] rounded-2xl bg-surface-sunken" />
      <Block name="actions" className="ghost-bar h-[50px] rounded-xl bg-surface-sunken" />
      <Block name="groups" className={cn("h-[300px]", quiet)} />
    </>
  );
}

/** A read that failed (spec 3.9): one card, an alert and Try again (Earn's pattern). */
function FailedBody({ onRetry }: { onRetry(): void }) {
  return (
    <Card className="p-[18px]">
      <p role="alert" className="text-ui text-foreground">
        {S.loadFailed}
      </p>
      <Chip surface="card" onClick={onRetry} className="mt-3">
        {S.tryAgain}
      </Chip>
    </Card>
  );
}

/** The audience's title. Locked (the funnel's reveal, its waiting frame included), a creator's audience reads
 *  "@creator's audience", as the creator path says it everywhere; unlocked, its name, as always. */
function titleOf(page: AudiencePage, locked: boolean): string {
  return locked && page.kind === "other" && page.handle ? FUNNEL_WORDS.audienceOf(page.handle, false) : page.name;
}

export function AudienceScreen(props: AudienceScreenProps) {
  const { state, pushed, opener, building } = props;
  const page = state.kind === "audience" ? state.page : null;
  const locked = (props.locked ?? null) !== null;
  usePushedTitle(pushed ? (page ? titleOf(page, locked) : S.title) : "");

  const loading = state.kind === "loading";

  let body: ReactNode;
  if (state.kind === "audience") body = <AudienceBody page={state.page} props={props} />;
  else if (state.kind === "none") body = <NoneBody />;
  else if (state.kind === "failed") body = <FailedBody onRetry={props.onRetry} />;
  else body = <LoadingBody />;

  return (
    <div data-testid="audience-next" className="flex w-full flex-1 flex-col">
      {/* Phone, the place itself: the Claude app's top bar (owner 2026-12-10), the menu and the place's name. */}
      {!pushed && <PlaceTopBar leading={opener} title={S.title} titleAs="div" />}
      {/* 16 under the top bar's band on a phone: the Claude app's ~26 between its bar's pieces and the page. Pushed, the first
          card 25 under the header's buttons, as every pushed page. 20 at the sides on a phone, as the Claude app's pages of cards. */}
      <div className={cn("mx-auto flex w-full max-w-[1012px] flex-col px-4 pb-6 max-md:px-5 md:pb-12", pushed ? "max-md:pt-3" : "max-md:pt-4")}>
        {/* Phone: the header row sits where the band was, 44 tall, as Library's. Pushed, the phone has no row
            at all: the shell's pushed header names the page and has Back. A desk's pushed row: the way back
            over the audience's name. */}
        <header
          className={cn(
            "flex items-center gap-3 md:h-auto md:pb-[22px] md:pt-11",
            // Phone: pushed, the shell's header names the page; the place itself, its top bar does. The heading
            // stays for the outline, unseen.
            pushed ? "max-md:hidden md:flex-col md:items-start md:gap-1" : "max-md:sr-only",
          )}
        >
          {pushed && (
            <Link href={OVERVIEW_HREF} data-part="back" className="inline-flex items-center gap-1 text-meta font-[560] text-foreground-secondary hover:text-foreground max-md:hidden">
              <ChevronIcon size={14} strokeWidth={2.1} aria-hidden className="rotate-180" />
              {S.title}
            </Link>
          )}
          <h1 className="line-clamp-2 break-words text-3xl font-bold leading-[35px] text-foreground max-md:text-2xl" style={HEADING_STYLE}>
            {pushed && page ? titleOf(page, locked) : S.title}
          </h1>
        </header>

        {/* `@container`: the body's own width decides its layout (the sidebar's width varies). From 920 the
            body is two columns (`COLUMN`). A read standing in for it keeps to the new audience page's 560. */}
        <div className="@container mt-3 md:mt-0">
          {building ? (
            <div className="max-w-[560px]">{building}</div>
          ) : (
            <div data-audience-body="" aria-busy={loading || undefined} className="flex flex-col gap-3 @min-[920px]:flow-root">
              {body}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const noop = () => {};

/** The loading state on its own, for the routes' `loading.tsx`: nothing to hand it but `pushed`. On
 *  `/audience` (the invitation's outline) it draws the opener too, so the heading does not move when the page lands. */
export function AudienceNextLoading({ pushed }: { pushed: boolean }) {
  return (
    <AudienceScreen
      state={{ kind: "loading" }}
      pushed={pushed}
      opener={pushed ? undefined : <MenuButton variant="lines" />}
      focus={null}
      onPickGroup={noop}
      onTry={noop}
      onIdeas={noop}
      onRetry={noop}
    />
  );
}
