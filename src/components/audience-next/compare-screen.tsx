"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { usePushedTitle } from "@/components/result/use-pushed-title";
import { ChevronIcon } from "@/components/thread-next/field-icons";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import type { SwitcherChoice } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS, biggestGap, groupsClose, openAudience, pickerLabel } from "@/lib/audience-next/audience-words";
import { compareHref, compareOf, sharedInterests, swapPick, type CompareSide, type Pair } from "@/lib/audience-next/compare-model";
import type { Invite } from "@/lib/audience-next/overview-model";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";

import { AudienceSwitcher } from "./audience-switcher";
import { CompareReads } from "./compare-reads";
import { CompareRowView } from "./compare-row";
import { audienceHref } from "./overview-card";
import { INVITE } from "./overview-screen";

/**
 * Compare (spec 2026-12-05-audience-overview, 3.4), a pushed page: two pickers ("vs" between them), the
 * headline, the ten groups by the size of their gap, a way to each side's page. A pick replaces the address
 * (`router.replace`), so the browser's Back leaves Compare in one step, not once per pick (the shell's Back
 * always pushes `/audience`); the server reads the new pair. In a 720 column (the reads read best at that measure); the phone's pushed header names the page, the `h1` is for a desk.
 */

const S = AUDIENCE_STRINGS;
const HEADING_STYLE: CSSProperties = { letterSpacing: "-0.035em" };

export type CompareState = { kind: "loading" } | { kind: "failed" } | { kind: "compare"; sides: CompareSide[]; pair: Pair; invite: Invite };

function Picker({
  side,
  pair,
  sides,
  invite,
}: {
  side: "a" | "b";
  pair: Pair;
  sides: CompareSide[];
  invite: Invite;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const current = sides.find((s) => s.id === pair[side])!;
  const choices: SwitcherChoice[] = sides.map((s) => ({ id: s.id, name: s.name, label: s.name, line: s.line, face: s.face, selected: s.id === current.id }));
  const words = INVITE[invite];
  return (
    <AudienceSwitcher
      name={current.name}
      face={current.face}
      label={pickerLabel(side, current.name)}
      title={S.compare}
      subtitle={S.compareLine}
      choices={choices}
      open={open}
      onOpenChange={setOpen}
      onPick={(choice) => {
        setOpen(false);
        const next = swapPick(pair, side, choice.id);
        if (next.a !== pair.a || next.b !== pair.b) router.replace(compareHref(next));
      }}
      newRow={{ name: words.name, line: words.line }}
      onNew={() => {
        setOpen(false);
        router.push(words.href);
      }}
    />
  );
}

function Comparison({ sides, pair, invite }: { sides: CompareSide[]; pair: Pair; invite: Invite }) {
  const [openRow, setOpenRow] = useState<Archetype | null>(null);
  const a = sides.find((s) => s.id === pair.a)!;
  const b = sides.find((s) => s.id === pair.b)!;
  const { rows, biggest, scale, spread } = compareOf(a, b);
  return (
    <>
      <div className="flex items-center justify-center gap-3">
        <div className="flex min-w-0 max-w-[45%] justify-end">
          <Picker side="a" pair={pair} sides={sides} invite={invite} />
        </div>
        <span className="shrink-0 text-meta text-foreground-secondary">{S.versus}</span>
        <div className="flex min-w-0 max-w-[45%] justify-start">
          <Picker side="b" pair={pair} sides={sides} invite={invite} />
        </div>
      </div>
      <CompareReads a={a} b={b} shared={sharedInterests(a.read, b.read)} />
      <p className="mt-5 text-title font-[640] text-foreground max-md:text-lead max-md:font-normal!">{biggest ? biggestGap(biggest.name, biggest.a!, biggest.b!) : spread === 0 ? S.noGap : groupsClose(spread)}</p>
      <Card className="mt-3 px-4 py-1 max-md:px-5">
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <CompareRowView
              key={row.group}
              row={row}
              aName={a.name}
              bName={b.name}
              scale={scale}
              open={openRow === row.group}
              onToggle={() => setOpenRow((now) => (now === row.group ? null : row.group))}
            />
          ))}
        </ul>
      </Card>
      <div className="mt-3 flex flex-col">
        {[a, b]
          .filter((s) => s.hasPage)
          .map((s) => (
            <Link key={s.id} href={audienceHref(s.id)} className="flex h-12 items-center justify-between rounded-xl px-1 text-ui font-[560] text-foreground transition-colors hover:bg-hover max-md:h-[52px] max-md:text-lead max-md:font-normal!">
              {openAudience(s.name)}
              <ChevronIcon size={16} strokeWidth={2.1} aria-hidden className="text-foreground-muted" />
            </Link>
          ))}
      </div>
    </>
  );
}

export function CompareScreen({ state }: { state: CompareState }) {
  const router = useRouter();
  usePushedTitle(S.compare);
  return (
    <div data-testid="audience-compare" className="flex w-full flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-[720px] flex-col px-4 pb-6 max-md:px-5 md:pb-12">
        <h1 className="hidden text-3xl font-bold leading-[35px] text-foreground md:block md:pb-[22px] md:pt-11" style={HEADING_STYLE}>
          {S.compare}
        </h1>
        <div className="mt-6 md:mt-0" aria-busy={state.kind === "loading" || undefined}>
          {state.kind === "compare" && <Comparison key={`${state.pair.a}:${state.pair.b}`} sides={state.sides} pair={state.pair} invite={state.invite} />}
          {state.kind === "loading" && (
            <>
              <p role="status" className="sr-only">
                {S.compareLoading}
              </p>
              <div aria-hidden className="h-[420px] rounded-3xl bg-surface shadow-[var(--shadow-rest)] max-md:rounded-[var(--radius-phone-card)]" />
            </>
          )}
          {state.kind === "failed" && (
            <Card className="p-[18px]">
              <p role="alert" className="text-ui text-foreground">
                {S.overviewLoadFailed}
              </p>
              <Chip surface="card" onClick={() => router.refresh()} className="mt-3">
                {S.tryAgain}
              </Chip>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
