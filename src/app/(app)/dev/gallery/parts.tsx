"use client";

import { useEffect, useRef, useState } from "react";

import { creditCost } from "@/lib/pricing";
import { BILLABLE_BY_TOOL, type ToolId } from "@/components/app/home/composer-controls";
import { viewOf } from "@/components/editor/__tests__/views";
import * as ShellIcons from "@/components/shell/icons";
import { AnswerCard, AnswerFoot, AnswerPrimary, CardHeader } from "@/components/thread-next/answer-card";
import { GaugeSlot, PulseGlyph, SmallGauge, type GaugeState } from "@/components/thread-next/answer-gauge";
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
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import type { RunEvidence } from "@/lib/tools/evidence";
import { nextFollowups } from "@/lib/thread-next/next-followups";

import { DevField, type DevFieldState } from "../field/dev-field";
import { AUDIENCES } from "../home/dev-home";
import type { PartId } from "./catalog";

/**
 * The exhibits /dev/gallery draws itself (`kind: "part"` in `catalog.ts`): the real parts on local state
 * and fixtures. Every handler stays on the page; nothing is sent, copied to a server or saved.
 */

const noop = () => {};

const priceOf = (tool: ToolId): number | null => {
  const action = BILLABLE_BY_TOOL[tool];
  return action ? creditCost(action) : null;
};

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
        skills={SKILL_MENU.filter((s) => s.id !== "edit").map((s) => ({ ...s, price: priceOf(s.id) }))}
        selected={tool}
        onSelectSkill={(id) => {
          setTool(id);
          setOpen(false);
        }}
        onReadFile={noop}
        readFilePrice={creditCost("profile")}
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

function GaugeSlotsPart() {
  return (
    <div className="flex flex-col gap-4">
      {GAUGE_STATES.filter((g) => g.name !== "done 18" && g.name !== "done 81").map((g) => (
        <div key={g.name} className="flex items-center gap-4">
          <code className="w-20 font-mono text-[11px] text-foreground-muted">{g.name}</code>
          {/* What the remix card draws for its hook (the script's opening is a `TestStatus` now). */}
          <GaugeSlot state={g.state} label="Test the hook" text={HOOK} onSimulate={noop} />
        </div>
      ))}
    </div>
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
    case "gauge-slots":
      return <GaugeSlotsPart />;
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
    case "icons":
      return <IconsPart />;
    case "type":
      return <TypePart />;
    case "colors":
      return <ColorsPart />;
  }
}
