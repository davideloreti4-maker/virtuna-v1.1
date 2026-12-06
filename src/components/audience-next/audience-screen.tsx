"use client";

import { useCallback, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";

import { STAGE } from "@/components/result/stage";
import { usePushedTitle } from "@/components/result/use-pushed-title";
import { MenuButton } from "@/components/shell/menu-button";
import { ChevronIcon } from "@/components/thread-next/field-icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import type { AudiencePage } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";
import { cn } from "@/lib/utils";

import { Figures } from "./figures";
import { GroupsCard } from "./groups-card";
import { ReadCard } from "./read-card";
import { PaleRing, RING_SCALE, RingCard, SmallPaleRing } from "./ring-card";
import { IdentityCard } from "./source-card";
import { TextsCard } from "./texts-card";
import { VideosCard } from "./videos-card";

/**
 * Audience (spec 2026-11-25-audience, sections 3.1 to 3.3, 3.7 and 3.9; spec 2026-12-06-audience-insight-first,
 * section 4): one page about the audience Attila simulates for, led by what the read says. Presentational:
 * the container reads nothing here and the screen sends nothing; every action is a handler.
 *
 *   one column of 720, the same at every width (the inner layouts by the body's own width)
 *   < Audience                                     the header, a desk's when pushed: the way back, then
 *   @nia.tests                                     the audience's name as the h1
 *   (N) TikTok · 86.5M followers              (···)   identity (Read again only when the read is old;
 *       Read 4 months ago · Used for new chats          More is the container's slot)
 *       [Read again]
 *   A made-up crowd of quick scrollers …           read: the summary, then the interests as words
 *   (Visual effects) (AI art) (Magic)
 *   What works with them | What falls flat         texts (side by side from 560)
 *   [ Try a video on them → ] [ Ideas for them ]   actions (Ideas only with what works; side by side from 560)
 *   Who they are ········ share of your viewers    groups: the ring, small, beside the rows from 600
 *   Your videos Attila read                        videos, the figures one row under the heading (with no
 *   48.2K Followers  1.9M Likes  214 Posts         videos, a figures block holds them)
 *
 * With no read (no summary and neither text, or a thin read, whose summary and interests are not drawn) the
 * groups come right after the identity. Every block is a direct child of the body with `data-block`, in this
 * order at every width; a block with nothing to show is not drawn. States: an audience, none yet (the pale
 * ring and the invitation), loading (the outline), failed (one card and Try again); `building` (a read
 * running again) replaces the body under the same header.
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
}

const S = AUDIENCE_STRINGS;

/** The overview: where a pushed page's way back leads. */
const OVERVIEW_HREF = "/audience";

/** Where "Build my audience" and "Describe one instead" lead (`/audience/new` keeps choosing a row from these). */
const NEW_FROM_ACCOUNT_HREF = "/audience/new?door=connect";
const NEW_FROM_DESCRIPTION_HREF = "/audience/new?door=describe";

/** The global `h1` tracking is unlayered and beats a utility: set inline (Library's). */
const HEADING_STYLE: CSSProperties = { letterSpacing: "-0.035em" };

/** The ring's card when there is no audience yet: the text result's stage (`STAGE`), the ring centred, 24 above and below. */
const RING_STAGE = cn("flex justify-center overflow-hidden rounded-3xl py-6 shadow-[var(--shadow-rest)]", STAGE);

/** The ink buttons: full width (their corners are the button's own, radius 10). */
const WIDE = "w-full";

function Block({ name, className, children }: { name: string; className?: string; children?: ReactNode }) {
  return (
    <div data-block={name} className={className}>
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
    <div className="flex flex-col gap-2 @min-[560px]:flex-row">
      <Button type="button" variant="primary" size="lg" {...state("try")} onClick={unlessBusy("try", onTry)} className="w-full aria-busy:cursor-progress aria-busy:opacity-70 @min-[560px]:flex-1">
        {S.tryVideo}
        <ArrowGlyph />
      </Button>
      {ideas && (
        <Button type="button" variant="secondary" size="lg" {...state("ideas")} onClick={unlessBusy("ideas", onIdeas)} className="w-full aria-busy:cursor-progress aria-busy:opacity-70 @min-[560px]:flex-1">
          {S.ideas}
        </Button>
      )}
    </div>
  );
}

function AudienceBody({ page, props }: { page: AudiencePage; props: AudienceScreenProps }) {
  const { focus, onPickGroup } = props;
  const pickFromRing = useCallback((group: Archetype) => onPickGroup(group, null), [onPickGroup]);
  const grouped = page.groups.length > 0;
  const { works, flat } = page.texts;
  // A thin read is no read (spec section 4): the niche search stood in, so its summary is not the account's.
  const hasRead = !page.thin && (page.summary !== null || works !== null || flat !== null);
  const groups = (
    <Block name="groups">
      <GroupsCard
        groups={page.groups}
        whose={page.whose}
        focus={focus}
        onPick={onPickGroup}
        lead={
          grouped ? <RingCard wedges={page.wedges} groups={page.groups} focus={focus} onPick={pickFromRing} scale={RING_SCALE} /> : <SmallPaleRing />
        }
      />
    </Block>
  );
  return (
    <>
      <Block name="identity">
        <IdentityCard page={page} menu={props.menu} onReadAgain={props.onReadAgain} />
      </Block>
      {/* No read yet: who they are leads, as the ring did. */}
      {!hasRead && groups}
      {!page.thin && (page.summary !== null || page.interests.length > 0) && (
        <Block name="read">
          <ReadCard summary={page.summary} interests={page.interests} />
        </Block>
      )}
      {(works || flat) && (
        <Block name="texts">
          <TextsCard texts={page.texts} />
        </Block>
      )}
      <Block name="actions">
        <Actions ideas={page.ideasPrompt !== null} busy={props.busy} onTry={props.onTry} onIdeas={props.onIdeas} />
      </Block>
      {hasRead && groups}
      {page.videos ? (
        <Block name="videos">
          <VideosCard videos={page.videos} whose={page.whose} figures={page.figures} />
        </Block>
      ) : (
        page.figures.length > 0 && (
          <Block name="figures">
            <Card className="px-4 py-3">
              <Figures figures={page.figures} compact />
            </Card>
          </Block>
        )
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

/** The screen's own outline (spec 3.9): quiet blocks where the identity, the read, the buttons and the
 *  groups will be, busy, with one line for screen readers. */
function LoadingBody() {
  const quiet = "rounded-3xl bg-surface shadow-[var(--shadow-rest)]";
  return (
    <>
      <p role="status" className="sr-only">
        {S.loading}
      </p>
      <Block name="identity" className={cn("h-16", quiet)} />
      <Block name="read" className="ghost-bar h-24 rounded-2xl bg-surface-sunken" />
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

export function AudienceScreen(props: AudienceScreenProps) {
  const { state, pushed, opener, building } = props;
  const page = state.kind === "audience" ? state.page : null;
  usePushedTitle(pushed ? (page?.name ?? S.title) : "");

  const loading = state.kind === "loading";

  let body: ReactNode;
  if (state.kind === "audience") body = <AudienceBody page={state.page} props={props} />;
  else if (state.kind === "none") body = <NoneBody />;
  else if (state.kind === "failed") body = <FailedBody onRetry={props.onRetry} />;
  else body = <LoadingBody />;

  return (
    <div data-testid="audience-next" className={cn("flex w-full flex-1 flex-col", !pushed && "max-md:-mt-[var(--mobile-nav-band)]")}>
      <div className="mx-auto flex w-full max-w-[720px] flex-col px-4 pb-6 md:pb-12">
        {/* Phone: the header row sits where the band was, 44 tall, as Library's. Pushed, the phone has no row
            at all: the shell's pushed header names the page and has Back. A desk's pushed row: the way back
            over the audience's name. */}
        <header
          className={cn(
            "flex h-11 items-center gap-3 pl-1 max-md:mt-1.5 md:h-auto md:pb-[22px] md:pl-0 md:pt-11",
            pushed && "max-md:hidden md:flex-col md:items-start md:gap-1",
          )}
        >
          {opener && !pushed && (
            <div data-part="opener" className="flex shrink-0 md:hidden">
              {opener}
            </div>
          )}
          {pushed && (
            <Link href={OVERVIEW_HREF} data-part="back" className="inline-flex items-center gap-1 text-meta font-[560] text-foreground-secondary hover:text-foreground max-md:hidden">
              <ChevronIcon size={14} strokeWidth={2.1} aria-hidden className="rotate-180" />
              {S.title}
            </Link>
          )}
          <h1 className="line-clamp-2 break-words text-3xl font-bold leading-[35px] text-foreground max-md:text-2xl" style={HEADING_STYLE}>
            {pushed && page ? page.name : S.title}
          </h1>
        </header>

        {/* `@container`: the body's own width decides its inner layouts (the sidebar's width varies): the
            texts and the buttons side by side from 560, the ring beside the groups from 600. A read standing
            in for it keeps to the new audience page's 560. */}
        <div className="@container mt-3 md:mt-0">
          {building ? (
            <div className="max-w-[560px]">{building}</div>
          ) : (
            <div data-audience-body="" aria-busy={loading || undefined} className="flex flex-col gap-3">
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
      opener={pushed ? undefined : <MenuButton variant="picture" />}
      focus={null}
      onPickGroup={noop}
      onTry={noop}
      onIdeas={noop}
      onRetry={noop}
    />
  );
}
