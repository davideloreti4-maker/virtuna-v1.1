"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";

import { PlaceHeader } from "@/components/shell/place-header";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { paintTheme, readThemeChoice, type ResolvedTheme } from "@/lib/theme/theme";
import { cn } from "@/lib/utils";

import { DevAnswerTurn, DevTextResult, sheetOf, type DevAnswersState } from "../answers/dev-answers";
import { PAGES, TABS, pageHref, type Exhibit, type GallerySection, type PageGroup, type PartId, type TabId } from "./catalog";
import { GalleryPart } from "./parts";

/**
 * /dev/gallery (`page.tsx`): the tabs, the sections and the exhibits of `catalog.ts`. The exhibits are the
 * real parts: a thread turn through /dev/answers' own `DevAnswerTurn`, a sheet through its `sheetOf`, the
 * gallery's own `parts.tsx`, or a whole screen's dev page in a frame. The theme switch paints this page
 * and its frames without storing a choice; leaving the page paints the stored one back.
 */

/** Below the shell's phone band, then flush on a desk: where the tab bar sticks. */
const STICKY_TOP = "top-[calc(env(safe-area-inset-top)+var(--mobile-nav-band,0px))] md:top-0";

/** Parts drawn across the content's width; every other part sits in the thread's 720 column. */
const WIDE_PARTS: ReadonlySet<PartId> = new Set<PartId>(["buttons", "icons", "colors", "gauges"]);

/** Where an exhibit opens alone, if it has a page of its own. */
function aloneHref(e: Exhibit, theme: ResolvedTheme): string | null {
  switch (e.kind) {
    case "answer":
    case "sheet":
    case "result":
      return `/dev/answers?state=${e.state}&skin=${theme}`;
    case "frame":
      return e.href;
    case "part":
      return e.part.startsWith("field-")
        ? `/dev/field?state=${e.part === "field-brief" ? "simulate&brief=1" : e.part.slice("field-".length)}`
        : null;
  }
}

// ─── Exhibits ───────────────────────────────────────────────────────────────────────────────────

/** A thread turn in the thread's column. The landing gets a Replay. */
function AnswerExhibit({ state }: { state: DevAnswersState }) {
  const [run, setRun] = useState(0);
  return (
    <div className="flex w-full max-w-[720px] flex-col gap-5">
      {state === "wl" && (
        <div>
          <Chip onClick={() => setRun((n) => n + 1)}>Replay</Chip>
        </div>
      )}
      <DevAnswerTurn key={run} state={state} />
    </div>
  );
}

/** A sheet, mounted (and so opened) on a press; each press mounts a fresh one. */
function SheetExhibit({ state }: { state: DevAnswersState }) {
  const [n, setN] = useState(0);
  return (
    <>
      <Button variant="secondary" className="self-start" onClick={() => setN((k) => k + 1)}>
        Open sheet
      </Button>
      {n > 0 && <Fragment key={n}>{sheetOf(state)}</Fragment>}
    </>
  );
}

/** Paints `theme` on a same-origin frame's page, as the gallery paints its own. */
function paintFrame(frame: HTMLIFrameElement | null, theme: ResolvedTheme) {
  try {
    frame?.contentDocument?.documentElement.setAttribute("data-theme", theme);
  } catch {
    // Not loaded yet, or not same-origin: it keeps its own theme.
  }
}

/** A whole screen at phone size, loaded as it scrolls into view. */
function PhoneFrame({ href, title, theme }: { href: string; title: string; theme: ResolvedTheme }) {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => paintFrame(ref.current, theme), [theme]);
  return (
    <iframe
      ref={ref}
      src={href}
      title={title}
      loading="lazy"
      onLoad={() => paintFrame(ref.current, theme)}
      className="h-[760px] w-[390px] max-w-full shrink-0 rounded-3xl bg-background shadow-[var(--shadow-rest)]"
    />
  );
}

function ExhibitBody({ e, theme }: { e: Exhibit; theme: ResolvedTheme }) {
  switch (e.kind) {
    case "answer":
      return <AnswerExhibit state={e.state} />;
    case "sheet":
      return <SheetExhibit state={e.state} />;
    case "result":
      return (
        <div className="w-full overflow-hidden rounded-3xl bg-background shadow-[var(--shadow-rest)]">
          <DevTextResult state={e.state} />
        </div>
      );
    case "part":
      // In the thread's column, as the thread draws its parts; the kit's sheets of specimens get the width.
      return WIDE_PARTS.has(e.part) ? (
        <GalleryPart part={e.part} />
      ) : (
        <div className="w-full max-w-[720px]">
          <GalleryPart part={e.part} />
        </div>
      );
    case "frame":
      return <PhoneFrame href={e.href} title={e.label} theme={theme} />;
  }
}

function ExhibitView({ e, theme }: { e: Exhibit; theme: ResolvedTheme }) {
  const alone = aloneHref(e, theme);
  return (
    <article id={`x-${e.id}`} className="flex min-w-0 scroll-mt-[120px] flex-col gap-4">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-title font-[640] text-foreground">{e.label}</h3>
        {"state" in e && (
          <code className="font-mono text-[11px] text-foreground-muted">{e.state}</code>
        )}
        {alone && (
          <Link href={alone} target="_blank" className="text-meta text-foreground-secondary underline-offset-2 hover:text-foreground hover:underline">
            Open alone ↗
          </Link>
        )}
        {e.note && <p className="w-full max-w-[68ch] text-reading text-foreground-secondary">{e.note}</p>}
      </header>
      <ExhibitBody e={e} theme={theme} />
    </article>
  );
}

function SectionView({ section, theme }: { section: GallerySection; theme: ResolvedTheme }) {
  const framesOnly = section.exhibits.every((e) => e.kind === "frame");
  return (
    <section id={`s-${section.id}`} className="flex scroll-mt-[120px] flex-col gap-8">
      <div className="flex flex-col gap-1 border-b border-border pb-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-heading font-[640] text-foreground">{section.label}</h2>
          <code className="font-mono text-[12px] text-foreground-muted">{section.code}</code>
        </div>
        {section.note && <p className="max-w-[68ch] text-reading text-foreground-secondary">{section.note}</p>}
      </div>
      <div className={framesOnly ? "flex flex-wrap gap-x-6 gap-y-10" : "flex flex-col gap-14"}>
        {section.exhibits.map((e) => (
          <ExhibitView key={e.id} e={e} theme={theme} />
        ))}
      </div>
    </section>
  );
}

// ─── Overview ───────────────────────────────────────────────────────────────────────────────────

function OverviewView({ onGo, onPage }: { onGo: (tab: TabId, target: string) => void; onPage: (group: PageGroup, state: string) => void }) {
  return (
    <div className="flex flex-col gap-12">
      {TABS.filter((t) => t.sections.length > 0).map((tab) => (
        <div key={tab.id} className="flex flex-col gap-5">
          <div className="flex items-baseline gap-3 border-b border-border pb-3">
            <h2 className="text-heading font-[640] text-foreground">{tab.label}</h2>
            <span className="text-meta tabular-nums text-foreground-muted">
              {tab.sections.reduce((n, s) => n + s.exhibits.length, 0)}
            </span>
          </div>
          {tab.sections.map((s) => (
            <div key={s.id} className="flex flex-col gap-2.5">
              <p className="text-meta text-foreground-secondary">{s.label}</p>
              <div className="flex flex-wrap gap-2">
                {s.exhibits.map((e) => (
                  <Chip key={e.id} surface="card" onClick={() => onGo(tab.id, `x-${e.id}`)}>
                    {e.label}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
      <div className="flex flex-col gap-5">
        <div className="flex items-baseline gap-3 border-b border-border pb-3">
          <h2 className="text-heading font-[640] text-foreground">Pages</h2>
          <span className="text-meta tabular-nums text-foreground-muted">{PAGES.reduce((n, g) => n + g.states.length, 0)}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {PAGES.map((g) => (
            <Chip key={g.id} surface="card" onClick={() => onPage(g, g.states[0]!)}>
              {g.label} · {g.states.length}
            </Chip>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Pages ──────────────────────────────────────────────────────────────────────────────────────

type PagePick = { group: PageGroup; state: string };

/** A desk-sized screen drawn at half size. */
const DESK = { w: 1280, h: 800, scale: 0.5 };

function PagesView({ pick, onPick, theme }: { pick: PagePick; onPick: (p: PagePick) => void; theme: ResolvedTheme }) {
  const [desk, setDesk] = useState(false);
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => paintFrame(ref.current, theme), [theme]);
  const href = pageHref(pick.group, pick.state);
  return (
    <div className="flex flex-col-reverse gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
      <div className="flex flex-col gap-8">
        {PAGES.map((g) => (
          <div key={g.id} className="flex flex-col gap-2.5">
            <div className="flex items-baseline gap-3">
              <h2 className="text-title font-[640] text-foreground">{g.label}</h2>
              <code className="font-mono text-[11px] text-foreground-muted">
                {g.path}?{g.param}=
              </code>
            </div>
            <div className="flex flex-wrap gap-2">
              {g.states.map((s) => (
                <Chip key={s} surface="card" selected={pick.group.id === g.id && pick.state === s} onClick={() => onPick({ group: g, state: s })}>
                  {s}
                </Chip>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3 lg:sticky lg:top-[64px]">
        <div className="flex flex-wrap items-center gap-2">
          <Chip selected={!desk} onClick={() => setDesk(false)}>
            Phone
          </Chip>
          <Chip selected={desk} onClick={() => setDesk(true)}>
            Desk · ½
          </Chip>
          <Link href={href} target="_blank" className="ml-auto text-meta text-foreground-secondary underline-offset-2 hover:text-foreground hover:underline">
            {href} ↗
          </Link>
        </div>
        <div
          className="overflow-hidden rounded-3xl bg-background shadow-[var(--shadow-rest)]"
          style={desk ? { width: DESK.w * DESK.scale, height: DESK.h * DESK.scale } : { width: 390, height: 760 }}
        >
          <iframe
            key={`${href}-${desk}`}
            ref={ref}
            src={href}
            title={`${pick.group.label} · ${pick.state}`}
            onLoad={() => paintFrame(ref.current, theme)}
            className="origin-top-left bg-background"
            style={desk ? { width: DESK.w, height: DESK.h, transform: `scale(${DESK.scale})` } : { width: 390, height: 760 }}
          />
        </div>
      </div>
    </div>
  );
}

// ─── The page ───────────────────────────────────────────────────────────────────────────────────

export function DevGallery({ initialTab }: { initialTab: TabId }) {
  const [tab, setTab] = useState<TabId>(initialTab);
  const [theme, setTheme] = useState<ResolvedTheme>("dark");
  const [pick, setPick] = useState<PagePick>({ group: PAGES[0]!, state: PAGES[0]!.states[0]! });
  const target = useRef<string | null>(null);

  // The theme as painted when the page opens; leaving paints the stored choice back.
  useEffect(() => {
    const painted = document.documentElement.getAttribute("data-theme");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads <html> once mounted; a lazy initial state would differ from the server's draw
    if (painted === "light" || painted === "dark") setTheme(painted);
    return () => {
      paintTheme(readThemeChoice());
    };
  }, []);

  const choose = (next: ResolvedTheme) => {
    setTheme(paintTheme(next));
  };

  // A new tab starts at its top, or at the exhibit an Overview chip named.
  useEffect(() => {
    const id = target.current;
    target.current = null;
    if (id) {
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    } else {
      // The shell's scroller (`<main>`), else the window.
      (document.querySelector("main") ?? window).scrollTo({ top: 0 });
    }
  }, [tab]);

  // Only Overview names an exhibit, and its chips always go to another tab, so the effect above runs.
  const go = (next: TabId, at: string | null = null) => {
    target.current = at;
    setTab(next);
    window.history.replaceState(null, "", `?tab=${next}`);
  };

  const current = TABS.find((t) => t.id === tab)!;

  return (
    <div className="min-h-full bg-background text-foreground">
      <div className="mx-auto w-full max-w-[1120px] px-4 md:px-8">
        <PlaceHeader title="Gallery">
          <Chip selected={theme === "light"} onClick={() => choose("light")}>
            Light
          </Chip>
          <Chip selected={theme === "dark"} onClick={() => choose("dark")}>
            Dark
          </Chip>
        </PlaceHeader>
      </div>

      <div className={cn("sticky z-20 bg-background", STICKY_TOP)}>
        <div className="mx-auto w-full max-w-[1120px] px-4 md:px-8">
          <div
            role="tablist"
            aria-label="Gallery"
            className="-mx-4 flex gap-6 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden"
          >
            {TABS.map((t) => {
              const on = t.id === tab;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => go(t.id)}
                  className={cn(
                    "relative h-11 shrink-0 whitespace-nowrap text-reading font-[560] transition-colors duration-150",
                    on ? "text-foreground" : "text-foreground-secondary hover:text-foreground",
                  )}
                >
                  {t.label}
                  {on && <span aria-hidden className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-foreground" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-10 px-4 pb-32 pt-6 md:px-8">
        <div className="flex flex-col gap-4">
          <p className="max-w-[72ch] text-reading text-foreground-secondary">{current.blurb}</p>
          {current.sections.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {current.sections.map((s) => (
                <Chip key={s.id} surface="card" onClick={() => document.getElementById(`s-${s.id}`)?.scrollIntoView({ block: "start" })}>
                  {s.label}
                </Chip>
              ))}
            </div>
          )}
        </div>

        {tab === "overview" ? (
          <OverviewView
            onGo={go}
            onPage={(group, state) => {
              setPick({ group, state });
              go("pages");
            }}
          />
        ) : tab === "pages" ? (
          <PagesView pick={pick} onPick={setPick} theme={theme} />
        ) : (
          <div className="flex flex-col gap-20">
            {current.sections.map((s) => (
              <SectionView key={s.id} section={s} theme={theme} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
