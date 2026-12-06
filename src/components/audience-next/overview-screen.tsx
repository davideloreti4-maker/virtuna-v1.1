"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { PlusIcon } from "@/components/shell/icons";
import { MenuButton } from "@/components/shell/menu-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import { COMPARE_HREF } from "@/lib/audience-next/compare-model";
import type { AudienceOverview, Invite } from "@/lib/audience-next/overview-model";

import { OverviewCard } from "./overview-card";

/**
 * `/audience` (spec 2026-12-06-audience-insight-first, section 5): the title row (the drawer's opener on a
 * phone, the page's `h1`, Compare when some audience has groups, New audience from two audiences: in the
 * row from md, the grid's last card on a phone), one card per audience that leads with its read, and the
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

export type OverviewState = { kind: "loading" } | { kind: "failed" } | { kind: "overview"; overview: AudienceOverview };

function InviteCard({ name, line, href }: { name: string; line: string; href: string }) {
  return (
    <Link
      href={href}
      className="flex h-full min-h-[132px] flex-col items-center justify-center gap-1 rounded-3xl border border-dashed border-border-hover p-4 text-center transition-colors duration-150 hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)]"
    >
      <PlusIcon size={18} strokeWidth={2} aria-hidden className="text-foreground-secondary" />
      <span className="text-ui font-[560] text-foreground">{name}</span>
      <span className="text-meta text-foreground-secondary">{line}</span>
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
          <div className="h-[176px] rounded-3xl bg-surface shadow-[var(--shadow-rest)]" />
          <div className="h-[176px] rounded-3xl bg-surface shadow-[var(--shadow-rest)]" />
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
    <div data-testid="audience-overview" className="flex w-full flex-1 flex-col max-md:-mt-[var(--mobile-nav-band)]">
      <div className="mx-auto flex w-full max-w-[1012px] flex-col px-4 pb-6 md:pb-12">
        <header className="flex h-11 items-center gap-3 pl-1 max-md:mt-1.5 md:h-auto md:pb-[22px] md:pl-0 md:pt-11">
          <div data-part="opener" className="flex shrink-0 md:hidden">
            <MenuButton variant="picture" />
          </div>
          <h1 className="shrink-0 text-3xl font-bold leading-[35px] text-foreground max-md:text-2xl" style={HEADING_STYLE}>
            {S.title}
          </h1>
          {(canCompare || newInHeader) && (
            <div className="ml-auto flex items-center gap-2">
              {canCompare && (
                <Button asChild variant="secondary" size="sm" className="whitespace-nowrap">
                  <Link href={COMPARE_HREF}>{S.compare}</Link>
                </Button>
              )}
              {newInHeader && (
                <Button asChild variant="secondary" size="sm" className="whitespace-nowrap max-md:hidden">
                  <Link href={INVITE.new.href}>{S.newAudience}</Link>
                </Button>
              )}
            </div>
          )}
        </header>
        <div className="mt-3 md:mt-0" aria-busy={state.kind === "loading" || undefined}>
          {state.kind === "overview" && <Cards overview={state.overview} />}
          {state.kind === "loading" && <Loading />}
          {state.kind === "failed" && <Failed onRetry={() => router.refresh()} />}
        </div>
      </div>
    </div>
  );
}
