"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { DESK_ACTIONS, DESK_HEAD, DESK_PILL, DESK_PILL_QUIET, DESK_TITLE } from "@/components/shell/desk-list";
import { GLASS, GLASS_FILL } from "@/components/shell/glass";
import { PlusIcon } from "@/components/shell/icons";
import { MenuButton } from "@/components/shell/menu-button";
import { LIST_LINE, LIST_NAME } from "@/components/shell/phone-list";
import { PlaceTopBar } from "@/components/shell/place-top-bar";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import { COMPARE_HREF } from "@/lib/audience-next/compare-model";
import type { AudienceOverview, Invite } from "@/lib/audience-next/overview-model";

import { OverviewCard } from "./overview-card";

/**
 * `/audience` (spec 2026-12-06-audience-insight-first, section 5): on a phone the Claude app's top bar, as the other
 * places (owner 2026-12-10: the menu, the place's name, Compare at the right); from md the title row (the page's
 * `h1`, Compare when some audience has groups, New audience from two audiences: in the row from md, the grid's last
 * card on a phone), one card per audience that leads with its read, and the
 * "Compare with another creator" invitation only while there is one audience. One column, two once the column is 720 wide (a container query), in Library's 1012
 * column. States: the overview, loading (the outline), failed (one card and Try again). No audience at all
 * is not this screen: the route shows the audience page's invitation (`AudienceNext`, `none`).
 */

const S = AUDIENCE_STRINGS;

/** The global `h1` tracking is unlayered and beats a utility: set inline (Library's). */
const HEADING_STYLE: CSSProperties = { letterSpacing: "-0.035em" };

export const INVITE: Record<Invite, { name: string; line: string; href: string }> = {
  creator: { name: S.inviteCreator, line: S.doorOtherLine, href: "/audience/new?door=handle" },
  new: { name: S.newAudience, line: S.newAudienceLine, href: "/audience/new" },
};

/** Compare in the phone's top bar: a 44 glass pill holding the word, as the bar's other pieces (glass, the bright
 *  rim). A link, so `pointer-events-auto`: the bar's band lets taps through to the page except on its buttons. */
function BarCompare() {
  return (
    <Link
      href={COMPARE_HREF}
      style={GLASS}
      className={cn(
        "pointer-events-auto inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full px-4 text-meta font-[600] text-foreground",
        GLASS_FILL,
        "duration-150 transition-[color,box-shadow,scale] motion-safe:active:scale-[0.98]",
      )}
    >
      {S.compare}
    </Link>
  );
}

export type OverviewState = { kind: "loading" } | { kind: "failed" } | { kind: "overview"; overview: AudienceOverview };

function InviteCard({ name, line, href }: { name: string; line: string; href: string }) {
  return (
    <Link
      href={href}
      className="flex h-full min-h-[132px] flex-col items-center justify-center gap-1 rounded-3xl border border-dashed max-md:rounded-[var(--radius-phone-card)] md:rounded-2xl border-border-hover p-4 text-center transition-colors duration-150 hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)]"
    >
      <PlusIcon size={18} strokeWidth={2} aria-hidden className="text-foreground-secondary" />
      <span className={cn("text-ui font-[560] text-foreground", LIST_NAME)}>{name}</span>
      <span className={cn("text-meta text-foreground-secondary", LIST_LINE)}>{line}</span>
    </Link>
  );
}

function Cards({ overview }: { overview: AudienceOverview }) {
  return (
    <div className="@container">
      <ul className="grid grid-cols-1 gap-3 @min-[720px]:grid-cols-2">
        {overview.cards.map((card) => (
          <li key={card.id}>
            <OverviewCard card={card} />
          </li>
        ))}
        {overview.invite === "creator" && (
          <li>
            <InviteCard {...INVITE.creator} />
          </li>
        )}
        {/* From two audiences New audience is in the header from md; a phone's header has no room for it
            (at 320 it ran off the edge), so there it closes the grid. */}
        {overview.invite === "new" && (
          <li className="md:hidden">
            <InviteCard {...INVITE.new} />
          </li>
        )}
      </ul>
    </div>
  );
}

function Loading() {
  return (
    <>
      <p role="status" className="sr-only">
        {S.overviewLoading}
      </p>
      <div aria-hidden className="@container">
        <div className="grid grid-cols-1 gap-3 @min-[720px]:grid-cols-2">
          <div className="h-[176px] rounded-3xl bg-surface shadow-[var(--shadow-rest)] max-md:rounded-[var(--radius-phone-card)] md:rounded-2xl md:shadow-none" />
          <div className="h-[176px] rounded-3xl bg-surface shadow-[var(--shadow-rest)] max-md:rounded-[var(--radius-phone-card)] md:rounded-2xl md:shadow-none" />
        </div>
      </div>
    </>
  );
}

function Failed({ onRetry }: { onRetry(): void }) {
  return (
    <Card className="p-[18px]">
      <p role="alert" className="text-ui text-foreground">
        {S.overviewLoadFailed}
      </p>
      <Chip surface="card" onClick={onRetry} className="mt-3">
        {S.tryAgain}
      </Chip>
    </Card>
  );
}

export function OverviewScreen({ state }: { state: OverviewState }) {
  const router = useRouter();
  const canCompare = state.kind === "overview" && state.overview.canCompare;
  const newInHeader = state.kind === "overview" && state.overview.invite === "new";
  return (
    <div data-testid="audience-overview" className="flex w-full flex-1 flex-col">
      {/* Phone: the Claude app's top bar (owner 2026-12-10), as Discover, Library and an audience's page: the
          menu, the place's name, Compare at the right while some audience has groups. */}
      <PlaceTopBar leading={<MenuButton variant="lines" />} title={S.title} titleAs="div" trailing={canCompare ? <BarCompare /> : undefined} />
      {/* 16 under the top bar's band on a phone, as the other places. */}
      <div className="mx-auto flex w-full max-w-[1012px] flex-col px-4 pb-6 max-md:pt-6 md:pb-12">
        {/* Phone: the top bar names the place, so the heading stays for the outline, unseen, and the row's
            actions are a desk's (Compare is in the bar; New audience closes the grid). From 768 Claude desktop's
            Projects (item 10): the title's line holds the actions, Compare the grey pill and New audience the page's
            one white one; the first card 51 under the line (y 140). */}
        <header className={cn("flex items-center gap-3 max-md:sr-only", DESK_HEAD, "md:pb-[51px]")}>
          <h1 className={cn("shrink-0 text-3xl font-bold leading-[35px] text-foreground", DESK_TITLE)} style={HEADING_STYLE}>
            {S.title}
          </h1>
          {(canCompare || newInHeader) && (
            // 1 higher than the title's line's centre (a 2 margin under the centred box): the pills stay at y 58 to 86,
            // Claude's, while the title's line starts 1 lower (`DESK_HEAD`, y 57).
            <div className={cn(DESK_ACTIONS, "max-md:hidden md:mb-0.5")}>
              {canCompare && (
                <Link href={COMPARE_HREF} className={DESK_PILL_QUIET}>
                  {S.compare}
                </Link>
              )}
              {newInHeader && (
                <Link href={INVITE.new.href} className={cn(DESK_PILL, "max-md:hidden")}>
                  {S.newAudience}
                </Link>
              )}
            </div>
          )}
        </header>
        <div aria-busy={state.kind === "loading" || undefined}>
          {state.kind === "overview" && <Cards overview={state.overview} />}
          {state.kind === "loading" && <Loading />}
          {state.kind === "failed" && <Failed onRetry={() => router.refresh()} />}
        </div>
      </div>
    </div>
  );
}
