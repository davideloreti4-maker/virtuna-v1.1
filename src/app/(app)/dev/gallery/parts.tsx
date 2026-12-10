"use client";

import { useEffect, useRef, useState } from "react";

import type { ToolId } from "@/components/app/home/composer-controls";
import { LockedCard } from "@/components/audience-next/locked-card";
import { viewOf } from "@/components/editor/__tests__/views";
import { AccountCard } from "@/components/funnel-next/cards/account-card";
import { BuildFailedCard } from "@/components/funnel-next/cards/build-failed-card";
import { BuildingCard } from "@/components/funnel-next/cards/building-card";
import { IsItYouCard } from "@/components/funnel-next/cards/is-it-you-card";
import { LensCard } from "@/components/funnel-next/cards/lens-card";
import { PayFirstCard } from "@/components/funnel-next/cards/pay-first-card";
import { PlatformCard } from "@/components/funnel-next/cards/platform-card";
import { TestingCard } from "@/components/funnel-next/cards/testing-card";
import { UnreadableCard } from "@/components/funnel-next/cards/unreadable-card";
import { UploadCard } from "@/components/funnel-next/cards/upload-card";
import { SearchIcon as LibrarySearchIcon } from "@/components/library-next/library-icons";
import { BAR_ROOM, PHONE_BAND } from "@/components/shell/band";
import { EDGE_REACH, GlassButton, ScrollEdge } from "@/components/shell/glass";
import * as ShellIcons from "@/components/shell/icons";
import { PlaceTopBar } from "@/components/shell/place-top-bar";
import { PushedHeader } from "@/components/shell/pushed-header";
import { AnswerCard, AnswerFoot, AnswerPrimary, CardHeader } from "@/components/thread-next/answer-card";
import { PulseGlyph, SmallGauge, type GaugeState } from "@/components/thread-next/answer-gauge";
import * as AnswerIcons from "@/components/thread-next/answer-icons";
import { AudienceMark } from "@/components/thread-next/audience-mark";
import { AudienceSheet } from "@/components/thread-next/audience-sheet";
import { EditAnswerView } from "@/components/thread-next/edit-answer";
import { ShowAllToggle } from "@/components/thread-next/fallback-answer";
import * as FieldIcons from "@/components/thread-next/field-icons";
import { MoreButton } from "@/components/thread-next/fold-more";
import { FollowupChips } from "@/components/thread-next/followup-chips";
import { JumpButton } from "@/components/thread-next/jump-button";
import { MoreSheet, SKILL_MENU, type Lens } from "@/components/thread-next/more-sheet";
import { EvidenceRow, RunStatus } from "@/components/thread-next/run-status";
import { CopyButton, QuietCopyButton, QuietSaveButton, SaveButton } from "@/components/thread-next/sheet-actions";
import { StreamedAnswer } from "@/components/thread-next/streamed-text";
import { TurnActions } from "@/components/thread-next/turn-actions";
import { CutOffLine, TurnStatusLine } from "@/components/thread-next/turn-status-line";
import { WebSourcesRow } from "@/components/thread-next/web-sources-row";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { applyEvent, startBuild, type BuildState } from "@/lib/audience-next/build-state";
import type { BuildEvent } from "@/lib/audience-next/build-stream";
import { lockedAction } from "@/lib/funnel-next/actions";
import type { FunnelEvidence } from "@/lib/funnel-next/build";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import type { RunEvidence } from "@/lib/tools/evidence";
import type { WebSource } from "@/lib/tools/web-sources";
import { nextFollowups } from "@/lib/thread-next/next-followups";
import { cn } from "@/lib/utils";

import { COVERS } from "../audience/dev-new-audience";
import { DevField, type DevFieldState } from "../field/dev-field";
import { AUDIENCES } from "../home/dev-home";
import type { PartId } from "./catalog";

/**
 * The exhibits /dev/gallery draws itself (`kind: "part"` in `catalog.ts`): the real parts on local state
 * and fixtures. Every handler stays on the page; nothing is sent, copied to a server or saved.
 */

const noop = () => {};

/** A labelled row of specimens. */
function Row({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      {label && <p className="text-meta text-foreground-muted">{label}</p>}
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

/** One specimen with its name under it. */
function Specimen({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex min-h-[46px] items-center justify-center">{children}</div>
      <code className="font-mono text-[11px] text-foreground-muted">{name}</code>
    </div>
  );
}

// ─── Edit ───────────────────────────────────────────────────────────────────────────────────────

const EDIT_READY = viewOf();
/** A take still on its way up, as the card's own test draws it: no cut, no look, no length, no picture. */
const EDIT_UPLOADING = viewOf({
  take: { ...EDIT_READY.take, status: "uploading", ms: null, posterUrl: null, previewUrl: null, asset: null },
  edit: null,
  look: null,
  head: null,
  shown: null,
  turns: [],
});

function EditPart({ which }: { which: "ready" | "uploading" | "failed" | "gone" }) {
  const view = which === "ready" ? EDIT_READY : which === "uploading" ? EDIT_UPLOADING : null;
  return <EditAnswerView id={EDIT_READY.id} view={view} failed={which === "failed" || which === "gone"} gone={which === "gone"} onRetry={noop} />;
}

// ─── Chat ───────────────────────────────────────────────────────────────────────────────────────

const PROSE = `Short answer: **the confession opening** holds longer for your audience.

- It names a cost in the first second ("I wasted $400 on…"), and your viewers stay to see if it was worth it.
- A question opening asks them to do work before they care.

Try it on your next meal-prep video: open on the receipt, not on the question.`;
const WORDS = PROSE.split(/(\s+)/);

/** A chat answer as it streams in, a few words at a time, starting over when it is whole. */
function StreamingPart() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((k) => (k >= WORDS.length + 12 ? 0 : k + 2)), 90);
    return () => clearInterval(id);
  }, []);
  return <StreamedAnswer text={WORDS.slice(0, n).join("")} live />;
}

const WEB_ANSWER = `Post on **weekday evenings, 6 to 9 pm**, this week: that is when a meal-prep audience is on the app.

- Tuesday and Thursday are the strongest.
- Sunday morning is a good second slot: it is when they plan the week's food.`;
const WEB_SOURCES: WebSource[] = [
  { url: "https://www.tiktok.com/business/en/blog/best-time-to-post-on-tiktok", title: "Best time to post on TikTok" },
  { url: "https://later.com/blog/best-time-to-post-on-tiktok/" },
  { url: "https://sproutsocial.com/insights/best-times-to-post-on-tiktok/" },
  { url: "https://blog.hootsuite.com/best-time-to-post-on-tiktok/" },
];

/** A web answer as the thread lands it: its words, the Sources row under them, then its Copy row. */
function WebSourcesPart() {
  return (
    <div className="flex flex-col gap-3">
      <StreamedAnswer text={WEB_ANSWER} live={false} />
      <WebSourcesRow sources={WEB_SOURCES} />
      <TurnActions copyText={WEB_ANSWER} />
    </div>
  );
}

/** What a turn had delivered when it ended early. */
const CUT_SHORT = `Short answer: **the confession opening** holds longer for your audience.

- It names a cost in the first second ("I wasted $400 on…"), and your viewers`;

function TurnEndPart({ how }: { how: "stopped" | "cut-off" }) {
  return (
    <div className="flex flex-col gap-3">
      <StreamedAnswer text={CUT_SHORT} live={false} />
      {how === "stopped" ? (
        <TurnStatusLine status="stopped" turnId="gallery-stopped" resumable={false} ask="" />
      ) : (
        <CutOffLine onRetry={noop} />
      )}
    </div>
  );
}

// ─── Field ──────────────────────────────────────────────────────────────────────────────────────

function FieldPart({ state, brief = false }: { state: DevFieldState; brief?: boolean }) {
  // DevField docks the field at its box's foot, as a thread does: the box is the thread's last screenful.
  return (
    <div className={brief ? "relative h-[220px]" : "relative h-[140px]"}>
      <DevField state={state} withBrief={brief} />
    </div>
  );
}

// ─── Sheets ─────────────────────────────────────────────────────────────────────────────────────

function MoreSheetPart() {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [tool, setTool] = useState<ToolId>("chat");
  return (
    <>
      <Button ref={anchorRef} variant="secondary" onClick={() => setOpen(true)}>
        Open More {tool !== "chat" && `· ${SKILL_MENU.find((s) => s.id === tool)?.label}`}
      </Button>
      <MoreSheet
        open={open}
        onOpenChange={setOpen}
        skills={SKILL_MENU.filter((s) => s.id !== "edit")}
        selected={tool}
        onSelectSkill={(id) => {
          setTool(id);
          setOpen(false);
        }}
        onReadFile={noop}
        anchorRef={anchorRef}
      />
    </>
  );
}

function AudienceSheetPart() {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [id, setId] = useState(AUDIENCES[0]!.id);
  const [lens, setLens] = useState<Lens>("tiktok");
  return (
    <>
      <Button ref={anchorRef} variant="secondary" onClick={() => setOpen(true)}>
        Open Audience · {AUDIENCES.find((a) => a.id === id)?.name}
      </Button>
      <AudienceSheet
        open={open}
        onOpenChange={setOpen}
        audiences={AUDIENCES}
        selectedId={id}
        onSelect={(a) => {
          setId(a.id);
          setOpen(false);
        }}
        onNewAudience={() => setOpen(false)}
        lens={lens}
        onLensChange={setLens}
        anchorRef={anchorRef}
        side="bottom"
      />
    </>
  );
}

// ─── Placeholders ───────────────────────────────────────────────────────────────────────────────

function SkeletonPart() {
  return (
    <div className="flex max-w-[420px] flex-col gap-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-11 shrink-0 rounded-lg" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SpinnerPart() {
  return (
    <Row>
      <Specimen name="sm">
        <Spinner size="sm" />
      </Specimen>
      <Specimen name="md">
        <Spinner size="md" />
      </Specimen>
      <Specimen name="lg">
        <Spinner size="lg" />
      </Specimen>
      <Specimen name="value=40">
        <Spinner size="lg" value={40} />
      </Specimen>
    </Row>
  );
}

// ─── Controls ───────────────────────────────────────────────────────────────────────────────────

const VARIANTS = ["primary", "secondary", "ghost", "quiet", "destructive"] as const;
const SIZES = ["sm", "md", "lg", "xl"] as const;

function ButtonsPart() {
  return (
    <div className="flex flex-col gap-5">
      {VARIANTS.map((v) => (
        <Row key={v} label={v}>
          {SIZES.map((s) => (
            <Button key={s} variant={v} size={s}>
              {s}
            </Button>
          ))}
          <Button variant={v} disabled>
            disabled
          </Button>
        </Row>
      ))}
    </div>
  );
}

function ChipsPart() {
  const [picked, setPicked] = useState("TikTok");
  return (
    <div className="flex flex-col gap-5">
      <Row label='surface="ground" · a filter'>
        {["TikTok", "Instagram", "YouTube"].map((p) => (
          <Chip key={p} selected={picked === p} onClick={() => setPicked(p)}>
            {p}
          </Chip>
        ))}
        <Chip>3 more</Chip>
        <Chip disabled>disabled</Chip>
      </Row>
      <Row label='surface="card" · under a card'>
        <Chip surface="card">Try again</Chip>
        <Chip surface="card" selected>
          selected
        </Chip>
        <Chip surface="card" disabled>
          disabled
        </Chip>
      </Row>
    </div>
  );
}

function IconButtonsPart() {
  return (
    <div className="flex flex-col gap-5">
      {(["ground", "card", "quiet"] as const).map((surface) => (
        <Row key={surface} label={`surface="${surface}"`}>
          <IconButton surface={surface} aria-label="Menu">
            <ShellIcons.MenuIcon />
          </IconButton>
          <IconButton surface={surface} aria-label="Compose">
            <ShellIcons.ComposeIcon />
          </IconButton>
          <IconButton surface={surface} aria-label="Add">
            <ShellIcons.PlusIcon />
          </IconButton>
          <IconButton surface={surface} aria-label="Disabled" disabled>
            <ShellIcons.PlusIcon />
          </IconButton>
        </Row>
      ))}
    </div>
  );
}

function FollowupsPart() {
  return (
    <div className="flex flex-col gap-5">
      {(["hooks", "script", "remix", "chat"] as const).map((kind) => (
        <Row key={kind} label={`after ${kind}`}>
          <FollowupChips followups={nextFollowups(kind)} onPick={noop} />
        </Row>
      ))}
    </div>
  );
}

// ─── Gauges ─────────────────────────────────────────────────────────────────────────────────────

const GAUGE_STATES: { name: string; state: GaugeState }[] = [
  { name: "empty", state: { kind: "empty" } },
  { name: "waiting", state: { kind: "waiting" } },
  { name: "running", state: { kind: "running" } },
  { name: "done 18", state: { kind: "done", value: 18 } },
  { name: "done 46", state: { kind: "done", value: 46 } },
  { name: "done 81", state: { kind: "done", value: 81 } },
];

const HOOK = "This is $5 of food. It fed me for three days.";

function GaugesPart() {
  return (
    <Row>
      {GAUGE_STATES.map((g) => (
        <Specimen key={g.name} name={g.name}>
          <SmallGauge state={g.state} label={HOOK} onSimulate={noop} />
        </Specimen>
      ))}
    </Row>
  );
}

// ─── Card ───────────────────────────────────────────────────────────────────────────────────────

function CardAnatomyPart() {
  return (
    <div className="max-w-[720px]">
      <AnswerCard>
        <CardHeader
          left={
            <span className="inline-flex items-center gap-1.5">
              <FieldIcons.BulbIcon size={15} aria-hidden />
              CardHeader left
            </span>
          }
          right={<QuietSaveButton saved={false} onToggle={noop} />}
        />
        <p className="pt-1 text-reading text-foreground">The card&apos;s body: 14 / 22 in the ink. A card is its hairline and nothing else.</p>
        <p className="mt-1 text-reading text-foreground-secondary">Secondary lines in the secondary ink.</p>
        <AnswerFoot>
          <AnswerPrimary icon={<FieldIcons.PenIcon size={20} aria-hidden className="shrink-0" />} label="AnswerPrimary · the one action" onClick={noop} trailingArrow />
        </AnswerFoot>
      </AnswerCard>
    </div>
  );
}

function CardActionsPart() {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <Row label="Round (no longer in the thread) · press to toggle">
        <CopyButton copied={copied} onCopy={() => setCopied((c) => !c)} />
        <SaveButton saved={saved} onToggle={() => setSaved((s) => !s)} />
      </Row>
      <Row label="Quiet (on a card, and beside a sheet's heading)">
        <QuietCopyButton copied={copied} onCopy={() => setCopied((c) => !c)} />
        <QuietSaveButton saved={saved} onToggle={() => setSaved((s) => !s)} />
      </Row>
      <Row label="Done">
        <CopyButton copied onCopy={noop} />
        <SaveButton saved onToggle={noop} />
        <QuietCopyButton copied onCopy={noop} />
        <QuietSaveButton saved onToggle={noop} />
      </Row>
    </div>
  );
}

function FoldsPart() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex max-w-[520px] flex-col gap-5">
      <Row label="MoreButton">
        <p className="text-reading text-foreground-secondary">
          A folded paragraph ends here…{" "}
          <MoreButton onOpen={noop} />
        </p>
      </Row>
      <Row label="ShowAllToggle · press it">
        <div className="w-full">
          <ShowAllToggle open={open} controls="gallery-fold" onToggle={() => setOpen((o) => !o)} />
          {open && (
            <p id="gallery-fold" className="pb-2 text-reading text-foreground-secondary">
              The rest of the list.
            </p>
          )}
        </div>
      </Row>
      <Row label="JumpButton">
        <JumpButton shown onClick={noop} />
      </Row>
    </div>
  );
}

const EVIDENCE: RunEvidence = {
  headline: "Reading 3 real videos matched to this subject",
  items: [1, 2, 3].map((n) => ({ kind: "video" as const, label: `creator_${n}`, metric: `${n * 7}K views` })),
};

function EvidencePart() {
  return (
    <div className="flex max-w-[720px] flex-col gap-4">
      <RunStatus words="Finding proven outliers" note="Usually about 40 seconds" />
      <EvidenceRow evidence={EVIDENCE} />
    </div>
  );
}

// ─── Phone chrome ───────────────────────────────────────────────────────────────────────────────

/** A phone-wide piece of the page's ground, where the phone's chrome floats. */
function PhoneGround({ className, style, children }: { className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return (
    <div className={cn("relative w-[390px] max-w-full overflow-hidden rounded-3xl bg-background shadow-[var(--shadow-rest)]", className)} style={style}>
      {children}
    </div>
  );
}

const PAGE_WORDS = [
  "Short answer: the confession opening holds longer for your audience.",
  "It names a cost in the first second (\"I wasted $400 on…\"), and your viewers stay to see if it was worth it.",
  "A question opening asks them to do work before they care. Most of them swipe before the second line.",
  "Try it on your next meal-prep video: open on the receipt, not on the question.",
  "Then cut to the first container being filled, under two seconds in.",
  "Keep the price on screen until the end: it is the reason they stay.",
];

/** The page's words, as they scroll under the chrome. */
function PageWords({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3 px-5", className)}>
      {PAGE_WORDS.map((p) => (
        <p key={p} className="text-prose text-foreground">
          {p}
        </p>
      ))}
    </div>
  );
}

/** The menu's glass button as `MenuButton variant="lines"` draws it (without its phone-only class and the drawer). */
const MENU_BUTTON = (
  <GlassButton aria-label="Open menu">
    <ShellIcons.MenuIcon aria-hidden />
  </GlassButton>
);
const NEW_CHAT_BUTTON = (
  <GlassButton aria-label="New chat">
    <ShellIcons.ComposeIcon aria-hidden />
  </GlassButton>
);

const GLASS_GLYPHS = [
  { name: "Menu", Icon: ShellIcons.MenuIcon },
  { name: "Back", Icon: ShellIcons.BackIcon },
  { name: "New chat", Icon: ShellIcons.ComposeIcon },
  { name: "Search", Icon: LibrarySearchIcon },
] as const;

function GlassButtonsPart() {
  return (
    <div className="flex flex-col gap-5">
      <Row label="On the ground">
        <PhoneGround className="flex flex-wrap items-start gap-4 px-5 py-4">
          {GLASS_GLYPHS.map(({ name, Icon }) => (
            <Specimen key={name} name={name}>
              <GlassButton aria-label={name}>
                <Icon aria-hidden />
              </GlassButton>
            </Specimen>
          ))}
          <Specimen name="disabled">
            <GlassButton aria-label="Disabled" disabled>
              <ShellIcons.ComposeIcon aria-hidden />
            </GlassButton>
          </Specimen>
        </PhoneGround>
      </Row>
      <Row label="Over the page's words">
        <PhoneGround className="h-[160px] pt-4">
          <PageWords />
          <div className="absolute inset-x-5 top-7 flex gap-3">
            {GLASS_GLYPHS.map(({ name, Icon }) => (
              <GlassButton key={name} aria-label={name}>
                <Icon aria-hidden />
              </GlassButton>
            ))}
          </div>
        </PhoneGround>
      </Row>
    </div>
  );
}

/** `PlaceTopBar` is fixed to the window and hidden from 768: the transform makes this box its containing block,
 *  and the arbitrary variant shows it at every width. */
function TopBarGround({ children }: { children: React.ReactNode }) {
  return (
    <PhoneGround className="[transform:translateZ(0)] [&_[data-place-bar]]:flex" style={{ height: PHONE_BAND + 16 }}>
      {children}
    </PhoneGround>
  );
}

function PlaceTopBarPart() {
  return (
    <div className="flex flex-col gap-5">
      <Row label="Discover · Audience: the menu, the place's name">
        <TopBarGround>
          <PlaceTopBar leading={MENU_BUTTON} title="Discover" titleAs="div" />
        </TopBarGround>
      </Row>
      <Row label="Library: Search at the right">
        <TopBarGround>
          <PlaceTopBar
            leading={MENU_BUTTON}
            title="Library"
            titleAs="div"
            trailing={
              <GlassButton aria-label="Search">
                <LibrarySearchIcon />
              </GlassButton>
            }
          />
        </TopBarGround>
      </Row>
      <Row label="Home: no name (the greeting is the heading), New chat at the right">
        <TopBarGround>
          <PlaceTopBar leading={MENU_BUTTON} trailing={NEW_CHAT_BUTTON} />
        </TopBarGround>
      </Row>
    </div>
  );
}

/** The shell's band on a phone: `PHONE_BAND` tall, the 44 row `BAR_ROOM` under its top, 20 from each side. */
function Band({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col px-5", className)} style={{ height: PHONE_BAND, paddingTop: BAR_ROOM }}>
      {children}
    </div>
  );
}

function PushedHeaderPart() {
  return (
    <div className="flex flex-col gap-5">
      <Row label="A thread: its title, who it is for">
        <PhoneGround>
          <Band>
            <PushedHeader title="Hooks for a meal-prep video" subtitle="For Busy students" onBack={noop} trailing={NEW_CHAT_BUTTON} titleAs="div" />
          </Band>
        </PhoneGround>
      </Row>
      <Row label="A chat not opened from Library: the menu in Back's place; a long title cut">
        <PhoneGround>
          <Band>
            <PushedHeader title="When should I post on TikTok this week for a meal-prep audience?" onBack={noop} leading={MENU_BUTTON} trailing={NEW_CHAT_BUTTON} titleAs="div" />
          </Band>
        </PhoneGround>
      </Row>
      <Row label="A screen with its own heading: no pill">
        <PhoneGround>
          <Band>
            <PushedHeader title="" onBack={noop} trailing={NEW_CHAT_BUTTON} titleAs="div" />
          </Band>
        </PhoneGround>
      </Row>
    </div>
  );
}

function ScrollEdgePart() {
  return (
    <div className="flex flex-col gap-5">
      <Row label='side="top": under the header, as the shell lays it while the page is scrolled'>
        <PhoneGround className="h-[300px]">
          <PageWords className="pt-6" />
          <ScrollEdge side="top" foot={`${PHONE_BAND}px`} className="absolute inset-x-0 top-0" style={{ height: PHONE_BAND + EDGE_REACH }} />
          <Band className="absolute inset-x-0 top-0">
            <PushedHeader title="Hooks for a meal-prep video" subtitle="For Busy students" onBack={noop} trailing={NEW_CHAT_BUTTON} titleAs="div" />
          </Band>
        </PhoneGround>
      </Row>
      <Row label='side="bottom": where Home docks its field (the field left out)'>
        <PhoneGround className="h-[220px]">
          <PageWords className="pt-4" />
          <ScrollEdge side="bottom" foot="8px" className="absolute inset-x-0 bottom-0 h-[100px]" />
        </PhoneGround>
      </Row>
    </div>
  );
}

// ─── Funnel ─────────────────────────────────────────────────────────────────────────────────────

const NIA = "nia.tests";
/** The creator path's handle. */
const MAYA = "maya.cooks";

// Made-up stills standing in for the account's picture, drawn here so the preview needs no network (the covers are
// /dev/audience's).
const still = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const PICTURE = still(
  `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="#c9b8a3"/><circle cx="64" cy="52" r="24" fill="#8a7563"/><ellipse cx="64" cy="118" rx="44" ry="34" fill="#8a7563"/></svg>`,
);
/** The stream's evidence frame as the funnel keeps it (`FunnelEvidence`). */
const FUNNEL_EVIDENCE: FunnelEvidence = { handle: NIA, name: "Nia · meal prep on a budget", followers: 48_200, picture: PICTURE, covers: COVERS.slice(0, 6) };
/** The sentence for a build that read the account and failed after it (`runCalibration`, src/lib/audience-next/run-calibration.ts). */
const OURS = `We read @${NIA} fine — building the audience from it is what failed. Nothing is wrong with the handle; try again.`;

// The build's state by the real reducer, on made-up events in the server's own step names (as /dev/audience's).
const BUILD_START = startBuild({ handle: NIA, type: "personal", platform: "tiktok", goalIntent: "grow", name: `@${NIA}` });
const [READ, WATCH] = BUILD_START.plan as [string, string, string];
const stage = (name: string, status: "active" | "done"): BuildEvent => ({ type: "stage", name, status });
const buildAt = (events: BuildEvent[]): BuildState => events.reduce(applyEvent, BUILD_START);
const BUILD_READING = buildAt([stage(READ, "active")]);
const BUILD_WATCHING = buildAt([stage(READ, "active"), stage(READ, "done"), stage(WATCH, "active")]);
const BUILD_FAILED = buildAt([stage(READ, "active"), stage(READ, "done"), stage(WATCH, "active"), { type: "error", message: OURS, unreadable: false }]);

/**
 * A card as `FunnelOverlay` draws it, without the dialog: on a phone a sheet at the screen's foot, the screen's
 * full width; from 768 a 440 card in the middle. Over the app dimmed by the scrim (the app blurred behind it is
 * left out).
 */
function FunnelSheet({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex flex-col justify-end overflow-hidden bg-background pt-16 max-md:-mx-4 md:items-center md:justify-center md:rounded-3xl md:px-6 md:py-14 md:shadow-[var(--shadow-rest)]">
      <div aria-hidden className="absolute inset-0 bg-scrim" />
      <div className="relative w-full rounded-t-4xl bg-float px-5 pb-7 pt-6 text-foreground shadow-[var(--shadow-float)] md:w-[440px] md:rounded-4xl md:p-6">
        {children}
      </div>
    </div>
  );
}

/** The reveal's card under the ring of a locked audience page (432: the page's column on a desk). */
function LockedPart({ isOwn, notice }: { isOwn: boolean; notice: string | null }) {
  return (
    <div className="flex w-full max-w-[432px] flex-col items-center rounded-3xl bg-background pb-6 shadow-[var(--shadow-rest)]">
      <LockedCard lock={{ action: lockedAction(isOwn), notice, onUnlock: noop }} />
    </div>
  );
}

/** The funnel's parts drawn in its sheet: all but the reveal's, which sits on the page. */
type FunnelCardId = Exclude<Extract<PartId, `funnel-${string}`>, "funnel-locked-own" | "funnel-locked-creator">;

function FunnelCard({ part }: { part: FunnelCardId }) {
  switch (part) {
    case "funnel-platform":
      return <PlatformCard handle={NIA} onAnswer={noop} />;
    case "funnel-is-it-you":
      return <IsItYouCard handle={NIA} onAnswer={noop} />;
    case "funnel-lens":
      return <LensCard onAnswer={noop} />;
    case "funnel-building-reading":
      return <BuildingCard handle={NIA} isOwn state={BUILD_READING} evidence={null} ours={null} onRetry={noop} onOtherHandle={noop} />;
    case "funnel-building":
      return <BuildingCard handle={NIA} isOwn state={BUILD_WATCHING} evidence={FUNNEL_EVIDENCE} ours={null} onRetry={noop} onOtherHandle={noop} />;
    case "funnel-building-ours":
      return <BuildingCard handle={NIA} isOwn state={BUILD_FAILED} evidence={FUNNEL_EVIDENCE} ours={OURS} onRetry={noop} onOtherHandle={noop} />;
    case "funnel-build-failed":
      return <BuildFailedCard onRetry={noop} onOtherHandle={noop} />;
    case "funnel-unreadable":
      return <UnreadableCard handle={NIA} platform="tiktok" onCreator={noop} />;
    case "funnel-pay-first-own":
      return <PayFirstCard isOwn handle={NIA} onPay={noop} />;
    case "funnel-pay-first-creator":
      return <PayFirstCard isOwn={false} handle={MAYA} onPay={noop} />;
    case "funnel-account":
      // Drawn only: Send code changes the signed-in account's email (`updateUser`), Google links to it.
      return (
        <div inert>
          <AccountCard userId="gallery" next="/dev/gallery?tab=funnel" onDone={async () => false} />
        </div>
      );
    case "funnel-upload-creator":
    case "funnel-upload-latest":
      // Drawn only: a picked file would go to storage.
      return (
        <div inert>
          <UploadCard
            lead={part === "funnel-upload-creator" ? FUNNEL_WORDS.upload.creatorLead(MAYA) : FUNNEL_WORDS.upload.missingLatest}
            userId="gallery"
            onUploaded={noop}
          />
        </div>
      );
    case "funnel-testing":
      return <TestingCard isOwn failed={false} onRetry={noop} />;
    case "funnel-test-failed":
      return <TestingCard isOwn failed onRetry={noop} onUpload={noop} />;
  }
}

// ─── Marks ──────────────────────────────────────────────────────────────────────────────────────

function MarksPart() {
  return (
    <Row>
      <Specimen name="AudienceMark working">
        <AudienceMark state="working" size={20} />
      </Specimen>
      <Specimen name="AudienceMark rest">
        <AudienceMark state="rest" size={20} />
      </Specimen>
      <Specimen name="14 working">
        <AudienceMark state="working" />
      </Specimen>
      <Specimen name="PulseGlyph">
        <PulseGlyph size={20} />
      </Specimen>
    </Row>
  );
}

// ─── Icons ──────────────────────────────────────────────────────────────────────────────────────

type IconModule = Record<string, unknown>;
const iconsOf = (mod: IconModule) =>
  Object.entries(mod).filter(
    (entry): entry is [string, (p: { size?: number; "aria-hidden"?: boolean }) => React.JSX.Element] =>
      /Icon$/.test(entry[0]) && typeof entry[1] === "function",
  );

const ICON_SETS: { name: string; icons: ReturnType<typeof iconsOf> }[] = [
  { name: "shell/icons", icons: iconsOf(ShellIcons) },
  { name: "thread-next/answer-icons", icons: iconsOf(AnswerIcons) },
  { name: "thread-next/field-icons", icons: iconsOf(FieldIcons) },
];

function IconsPart() {
  return (
    <div className="flex flex-col gap-6">
      {ICON_SETS.map((set) => (
        <Row key={set.name} label={set.name}>
          {set.icons.map(([name, Icon]) => (
            <div key={name} className="flex w-[92px] flex-col items-center gap-2 rounded-lg py-3 text-foreground">
              <Icon size={20} aria-hidden />
              <code className="max-w-full truncate font-mono text-[10px] text-foreground-muted">{name.replace(/Icon$/, "")}</code>
            </div>
          ))}
        </Row>
      ))}
    </div>
  );
}

// ─── Type ───────────────────────────────────────────────────────────────────────────────────────

const TYPE_ROLES: { cls: string; note: string }[] = [
  { cls: "text-3xl font-bold tracking-[-0.035em]", note: "place title (PlaceHeader)" },
  { cls: "text-stat font-[640]", note: "--text-stat 27" },
  { cls: "text-heading font-[640]", note: "--text-heading 22" },
  { cls: "text-subhead font-[640]", note: "--text-subhead 18" },
  { cls: "text-title font-[640]", note: "--text-title 16" },
  { cls: "text-ui font-[560]", note: "--text-ui 15" },
  { cls: "text-prose", note: "--text-prose 15 · answers" },
  { cls: "text-reading", note: "--text-reading 14" },
  { cls: "text-meta", note: "--text-meta 13" },
  { cls: "text-label", note: "--text-label 12" },
  { cls: "text-caption", note: "--text-caption 11" },
];

function TypePart() {
  return (
    <div className="flex flex-col gap-4">
      {TYPE_ROLES.map((r) => (
        <div key={r.cls} className="flex flex-col gap-0.5 border-b border-border pb-3">
          <p className={`${r.cls} text-foreground`}>Three hooks for meal prep</p>
          <code className="font-mono text-[11px] text-foreground-muted">
            {r.cls} · {r.note}
          </code>
        </div>
      ))}
    </div>
  );
}

// ─── Colour ─────────────────────────────────────────────────────────────────────────────────────

const TOKENS = [
  "background",
  "sidebar",
  "surface",
  "float",
  "surface-elevated",
  "surface-sunken",
  "border",
  "border-hover",
  "foreground",
  "foreground-secondary",
  "foreground-muted",
  "action",
  "action-foreground",
  "hover",
  "active",
  "track",
  "gauge-track",
  "above",
  "above-soft",
  "below",
  "below-soft",
  "glass",
  "scrim",
  "accent",
] as const;

function ColorsPart() {
  // Read from the page, so the values are the painted theme's; read again whenever <html>'s theme changes.
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    const root = document.documentElement;
    const read = () => {
      const style = getComputedStyle(root);
      setValues(Object.fromEntries(TOKENS.map((t) => [t, style.getPropertyValue(`--color-${t}`).trim()])));
    };
    read();
    const watch = new MutationObserver(read);
    watch.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
      {TOKENS.map((t) => (
        <div key={t} className="flex flex-col gap-2">
          <div className="h-14 rounded-xl shadow-[var(--shadow-rest)]" style={{ background: `var(--color-${t})` }} />
          <div className="flex flex-col">
            <code className="font-mono text-[11px] text-foreground">--color-{t}</code>
            <code className="font-mono text-[10px] text-foreground-muted">{values[t] || "…"}</code>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── The dispatch ───────────────────────────────────────────────────────────────────────────────

export function GalleryPart({ part }: { part: PartId }) {
  switch (part) {
    case "edit-ready":
      return <EditPart which="ready" />;
    case "edit-uploading":
      return <EditPart which="uploading" />;
    case "edit-failed":
      return <EditPart which="failed" />;
    case "edit-gone":
      return <EditPart which="gone" />;
    case "streamed-answer":
      return (
        <>
          <StreamedAnswer text={PROSE} live={false} />
          <TurnActions copyText={PROSE} />
        </>
      );
    case "web-sources":
      return <WebSourcesPart />;
    case "turn-stopped":
      return <TurnEndPart how="stopped" />;
    case "turn-cut-off":
      return <TurnEndPart how="cut-off" />;
    case "streamed-live":
      return <StreamingPart />;
    case "field-rest":
      return <FieldPart state="rest" />;
    case "field-hooks":
      return <FieldPart state="hooks" />;
    case "field-typed":
      return <FieldPart state="typed" />;
    case "field-simulate":
      return <FieldPart state="simulate" />;
    case "field-brief":
      return <FieldPart state="simulate" brief />;
    case "field-streaming":
      return <FieldPart state="streaming" />;
    case "more-sheet":
      return <MoreSheetPart />;
    case "audience-sheet":
      return <AudienceSheetPart />;
    case "skeleton":
      return <SkeletonPart />;
    case "spinner":
      return <SpinnerPart />;
    case "buttons":
      return <ButtonsPart />;
    case "chips":
      return <ChipsPart />;
    case "icon-buttons":
      return <IconButtonsPart />;
    case "followups":
      return <FollowupsPart />;
    case "gauges":
      return <GaugesPart />;
    case "marks":
      return <MarksPart />;
    case "card-actions":
      return <CardActionsPart />;
    case "card-anatomy":
      return <CardAnatomyPart />;
    case "folds":
      return <FoldsPart />;
    case "evidence":
      return <EvidencePart />;
    case "glass-buttons":
      return <GlassButtonsPart />;
    case "place-top-bar":
      return <PlaceTopBarPart />;
    case "pushed-header":
      return <PushedHeaderPart />;
    case "scroll-edge":
      return <ScrollEdgePart />;
    case "icons":
      return <IconsPart />;
    case "type":
      return <TypePart />;
    case "colors":
      return <ColorsPart />;
    case "funnel-locked-own":
      return <LockedPart isOwn notice={null} />;
    case "funnel-locked-creator":
      return <LockedPart isOwn={false} notice={FUNNEL_WORDS.reveal.paymentFailed} />;
    case "funnel-platform":
    case "funnel-is-it-you":
    case "funnel-lens":
    case "funnel-building-reading":
    case "funnel-building":
    case "funnel-building-ours":
    case "funnel-build-failed":
    case "funnel-unreadable":
    case "funnel-pay-first-own":
    case "funnel-pay-first-creator":
    case "funnel-account":
    case "funnel-upload-creator":
    case "funnel-upload-latest":
    case "funnel-testing":
    case "funnel-test-failed":
      return (
        <FunnelSheet>
          <FunnelCard part={part} />
        </FunnelSheet>
      );
  }
}
