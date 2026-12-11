/*
 * The app's thread, as the landing draws it: a message, the field, and the answer cards (the video's, the remix, the
 * script, the hook pack). Drawn for the example account with the app's own words and sizes (app.module.css); each part
 * names the app file it mirrors. The glyphs are the app's own components: plain SVG, nothing behind them.
 *
 * Owner 2026-12-04: no name and no brand mark stand above an answer (thread-next/assistant-label.tsx).
 */
import Image from "next/image";
import type { ReactNode } from "react";

import { AudienceIcon, PlusIcon } from "@/components/shell/icons";
import { CopyIcon, ExpandIcon, ExternalIcon, FilmIcon, PencilIcon, RetryIcon, UploadIcon } from "@/components/thread-next/answer-icons";
import { ChevronIcon, DocIcon, SendIcon, SkillsIcon } from "@/components/thread-next/field-icons";
import { leadOf, leadSentence } from "@/lib/thread-next/pack-lead";
import { pickLine } from "@/lib/thread-next/pick-line";
import { cn } from "@/lib/utils";

import { EXAMPLE_CLIP_POSTER, provenPic, SAMPLE } from "../../sample";
import { bigGauge, CLIP, HEADLINE, miniCurveAt, ringOf, SENTENCE, smallGauge, timecode, timesLabel, twoLines, viewsLabel, dotsPath } from "../panel-kit";
import { testingOf } from "./pack-engine";

/** The field's placeholder inside a chat with turns (thread-next/field-copy.ts `NEXT_PLACEHOLDER_BY_TOOL.chat`). */
export const REPLY = "Reply…";
/** What the test slots and the cards' buttons say (remix-answer.tsx, script-answer.tsx, pack-answer.tsx). */
export const LABELS = {
  testHook: "Test the hook",
  testOpening: "Test the opening",
  wouldStop: "would stop to watch",
  scriptIt: "Script it",
  film: "How to film it",
  script: "Script",
  addTake: "Add your take",
  open: "Open simulation",
  packDone: "Would stop to watch",
  outOf: "out of 100",
  best: "Best",
  scriptBest: "Script the best",
} as const;
/** The words a press on a card's button sends as the creator's turn (app/home/composer.tsx `handleWriteScript`). */
export const SCRIPT_ASK = "Write the script from this hook.";

/** A part of the thread the player brings in: shown (`in`), then landed (`on`). The server draws it landed. */
export function Part({ k, children, className }: { k: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("ax-part in on", className)} data-k={k}>
      {children}
    </div>
  );
}

/**
 * A message of hers, at the column's end edge (thread-next/user-turn.tsx): the bubble, or her video's tile alone.
 * `edit`: the question of a turn the app lets her edit (the thread's last, typed, the chat's own blocks:
 * lib/thread-next/turn-ops.ts `isReplaceable`) carries the Edit pencil beside the bubble, on its start side. The app
 * shows it once the answer has ended, always on touch and on hover with a mouse; here it shows on touch screens while
 * the answer under it is the latest one (app.module.css `.ax-edit`).
 */
export function Said({ children, edit = false }: { children: string; edit?: boolean }) {
  return (
    <div className="ax-you ax-land">
      <p>
        {children}
        {edit && (
          <span className="ax-edit">
            <PencilIcon aria-hidden />
          </span>
        )}
      </p>
    </div>
  );
}
/** Her video in the thread. `eager`: fetch the picture at once and first (the hero's story slides this screen in from
    the side, where a lazy picture would wait until it is on screen, and at Low priority it queued behind the clip's
    599 kB); the tour leaves it lazy. */
export function SaidVideo({ eager = false }: { eager?: boolean }) {
  return (
    <div className="ax-you">
      <div className="ax-tile" role="img" aria-label={`Video, ${timecode(CLIP)}`}>
        <Image src={EXAMPLE_CLIP_POSTER} alt="" width={104} height={140} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} />
        <span className="ax-num">{timecode(CLIP)}</span>
      </div>
    </div>
  );
}

/** The pulse glyph of an empty gauge and of "Test all" (thread-next/answer-gauge.tsx `PulseGlyph`). */
export function PulseGlyph({ size = 20 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 12h3l2.2-6 3.6 12 2.4-8 1.4 2h4.4" />
    </svg>
  );
}

/* the running gauge's small ring (answer-gauge.tsx `smallRing`): ten wedges, 120 dots, the first 52% lit */
const RUN_SHARES = [16, 14, 12, 12, 9, 9, 8, 7, 7, 6];
function runningRing(size: number) {
  const layout = ringOf(
    RUN_SHARES.map((share, i) => ({ name: String(i), share })),
    { r1: size * 0.25, R: size / 2 - 0.5, n: 120, gapDeg: 7, pad: 1 },
  );
  let before = 0;
  const lit: { x: number; y: number }[] = [];
  const pale: { x: number; y: number }[] = [];
  layout.wedges.forEach((wedge, i) => {
    const share = RUN_SHARES[i]!;
    const on = Math.round(Math.max(0, Math.min(1, (52 - before) / share)) * wedge.dots.length);
    before += share;
    lit.push(...wedge.dots.slice(0, on));
    pale.push(...wedge.dots.slice(on));
  });
  return { box: layout.size, width: +(layout.pitch * 0.66).toFixed(2), lit: dotsPath(lit), pale: dotsPath(pale) };
}
const RUNNING = new Map<number, ReturnType<typeof runningRing>>();

/**
 * The small gauge (thread-next/answer-gauge.tsx `SmallGauge`), every state in one drawing: the track, the pulse of an
 * empty one, the turning ring of a running one, the arc and number of a done one. Which shows is read off the nearest
 * `data-g` (app.module.css), so a player moves it by writing that one word; `value` is the number it ends on.
 */
export function Gauge({ size = 46, value, ring = false }: { size?: number; value?: number; ring?: boolean }) {
  const g = smallGauge(size);
  let run = RUNNING.get(size);
  if (ring && !run) RUNNING.set(size, (run = runningRing(size)));
  return (
    <span className="ax-g" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <path className="ax-g-tr" d={g.d} strokeWidth={g.stroke} />
        {value !== undefined && (
          <>
            <path className="ax-g-v" d={g.d} pathLength={100} strokeWidth={g.stroke} strokeDasharray={`${value} 100`} />
            <text className="ax-g-n" x={g.m} y={g.baseline} textAnchor="middle" fontSize={g.fontSize}>
              {value}
            </text>
          </>
        )}
      </svg>
      {ring && run && (
        <svg className="ax-g-ring" width={size} height={size} viewBox={`0 0 ${run.box} ${run.box}`}>
          <path className="pale" d={run.pale} strokeWidth={run.width} />
          <path d={run.lit} strokeWidth={run.width} />
        </svg>
      )}
      <span className="ax-g-p">
        <PulseGlyph size={size >= 40 ? 15 : 12} />
      </span>
    </span>
  );
}

/** One line of a card that can be tested, not tested yet: one outlined button, the empty gauge at 30 and its label,
    in the app's words ("Test the hook", test-status.tsx). The app now draws a plain pill there (`TestStatus`); the
    landing keeps this drawing and takes only the app's words (owner 2026-12-08). With `value`, the gauge also holds
    its running ring and the number it ends on, so a player can take it through running to done by writing `data-g`
    (and the label's words). */
export function Slot({ label, value }: { label: string; value?: number }) {
  return (
    <span className="ax-slot" data-g="empty">
      <Gauge size={30} value={value} ring={value !== undefined} />
      <span data-slot-label="">{label}</span>
    </span>
  );
}
/** The same line once tested: the gauge with its number and "would stop to watch". */
export function SlotDone({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("ax-slot", className)} data-g="done">
      <Gauge size={30} value={value} />
      <span>{LABELS.wouldStop}</span>
    </span>
  );
}

/** The arrow at the end of a free primary (thread-next/answer-card.tsx `ArrowGlyph`). */
export const ARROW = (
  <svg aria-hidden width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.5 12h15M13.5 6l6 6-6 6" />
  </svg>
);
/** A card's one primary (answer-card.tsx `AnswerPrimary`): the icon and the label at its start, the arrow at its end. */
export function Primary({ icon, label, arrow = false, className }: { icon?: ReactNode; label: string; arrow?: boolean; className?: string }) {
  return (
    <span className={cn("ax-pri", className)}>
      <span>
        {icon}
        <span>{label}</span>
      </span>
      {arrow && ARROW}
    </span>
  );
}
const FILM = (
  <span className="ax-quiet">
    <FilmIcon size={17} aria-hidden />
    {LABELS.film}
  </span>
);
/** The bookmark of a card's quiet Save (thread-next/answer-icons.tsx `BookmarkIcon`, not saved). */
const SAVE = (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.5 4.5h13v15l-6.5-3.8-6.5 3.8z" />
  </svg>
);
const COPY = (
  <span className="ax-ib">
    <CopyIcon aria-hidden />
  </span>
);
const COPY_SAVE = (
  <>
    {COPY}
    <span className="ax-ib">{SAVE}</span>
  </>
);

/** The result's gauge at 140 (result/gauge.tsx through thread-next/video-answer.tsx `BigGauge`): a 270° arc from
    135°, the thread's stronger track, the number with its small "%", "watch to" over "the end". */
function BigGauge() {
  const g = bigGauge(140);
  return (
    <div className="ax-dial" role="img" aria-label={`${HEADLINE.value}% ${HEADLINE.label}`} style={{ width: g.size, height: g.height }}>
      <svg width={g.size} height={g.size} viewBox={`0 0 ${g.size} ${g.size}`} aria-hidden="true">
        <path d={g.d} fill="none" stroke="var(--a-gtrack)" strokeWidth={g.stroke} strokeLinecap="round" />
        <path d={g.d} pathLength={100} fill="none" stroke="var(--a-fg)" strokeWidth={g.stroke} strokeLinecap="round" strokeDasharray={`${HEADLINE.value} 100`} />
        <text x={g.m} y={g.numberBase} textAnchor="middle">
          <tspan fontSize={g.number} fontWeight={700} letterSpacing="-0.055em" fill="var(--a-fg)">
            {HEADLINE.value}
          </tspan>
          <tspan dx={1} fontSize={g.percent} fontWeight={500} letterSpacing="-0.02em" fill="var(--a-fg3)">
            %
          </tspan>
        </text>
        {twoLines(HEADLINE.label).map((line, i) => (
          <text key={line} x={g.m} y={(g.labelBase + i * g.labelStep).toFixed(2)} textAnchor="middle" fontSize={g.label} fill="var(--a-fg2)">
            {line}
          </text>
        ))}
      </svg>
    </div>
  );
}

/* the small line is drawn for the phone's box (329 x 72) and stretched to the box it gets; its strokes keep their width */
const MINI = miniCurveAt(329, 72);
const MINI_CLIP = "attila-ax-mini";
/**
 * The video card, done (thread-next/video-answer.tsx): the picture, the gauge, the still small line with the named
 * scene banded in coral and the clip's two ends under it, the sentence, and the one primary, "Open simulation".
 * `id` keeps two cards on one page apart (the line's clip path); `eager` fetches the picture at once and first (SaidVideo).
 */
export function VideoCard({ id = MINI_CLIP, eager = false }: { id?: string; eager?: boolean }) {
  return (
    <div className="ax-card">
      <div className="ax-vd">
        <span className="ax-th">
          <Image
            src={EXAMPLE_CLIP_POSTER}
            alt=""
            width={240}
            height={427}
            sizes="120px"
            loading={eager ? "eager" : "lazy"}
            fetchPriority={eager ? "high" : undefined}
          />
        </span>
        <BigGauge />
        <div className="ax-cv" aria-hidden="true">
          <svg viewBox="0 0 329 72" preserveAspectRatio="none">
            <defs>
              <clipPath id={id}>
                <rect x={MINI.band.x} y={-4} width={MINI.band.width} height={80} />
              </clipPath>
            </defs>
            <rect x={MINI.band.x} y={0} width={MINI.band.width} height={MINI.base} fill="var(--a-accent)" opacity={0.08} />
            <path d={MINI.fill} fill="rgba(239,239,239,0.04)" />
            <path d={MINI.baseLine} stroke="var(--a-line)" />
            {MINI.ticks.map((d) => (
              <path key={d} d={d} stroke="var(--a-line)" strokeWidth={1.5} />
            ))}
            <path d={MINI.line} fill="none" stroke="var(--a-fg)" strokeWidth={2} strokeLinecap="round" />
            <path d={MINI.line} fill="none" stroke="var(--a-accent)" strokeWidth={2.6} strokeLinecap="round" clipPath={`url(#${id})`} />
          </svg>
          <p>
            <span>{timecode(0)}</span>
            <span>{timecode(CLIP)}</span>
          </p>
        </div>
        <p className="ax-say">{SENTENCE}</p>
      </div>
      <Primary icon={<ExpandIcon size={20} aria-hidden />} label={LABELS.open} arrow />
    </div>
  );
}

const SOURCE = SAMPLE.proven[0]!;
/** The remix card's line under the source's handle (source-strip.tsx `sourceStatsOf`): "10× their average · 154K views". */
export const SOURCE_STATS = `${timesLabel(SOURCE.times)} their average · ${viewsLabel(SOURCE.views)} views`;
/**
 * The remix card (thread-next/remix-answer.tsx): the source row, HER adapted hook in quotes as the headline, the slot
 * "Test the hook", the borrowed format as numbered steps, "Script it" with "How to film it", then Copy and Save.
 * `hook`: the number the hook's test ends on, for a player that runs it (steal/steal-engine.ts).
 */
export function RemixCard({ hook }: { hook?: number } = {}) {
  return (
    <div className="ax-card ax-rx">
      <div className="ax-src ax-land ax-l0">
        <Image src={provenPic(SOURCE.img)} alt="" width={80} height={112} />
        <div>
          <b>{SOURCE.by}</b>
          <span>{SOURCE_STATS}</span>
        </div>
        <ExternalIcon size={16} aria-hidden />
      </div>
      <p className="ax-hl ax-land ax-l1">{`“${SAMPLE.remix.hook}”`}</p>
      <div className="ax-land ax-l2">
        <Slot label={LABELS.testHook} value={hook} />
      </div>
      <ol className="ax-steps ax-land ax-l3">
        {SAMPLE.remix.steps.map((step, i) => (
          <li key={step}>
            <i>{i + 1}</i>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <div className="ax-foot ax-land ax-l4">
        <div className="ax-film">
          <Primary icon={<DocIcon size={20} aria-hidden />} label={LABELS.scriptIt} className="ax-go" />
          {FILM}
        </div>
      </div>
      <div className="ax-acts ax-land ax-l4">
        {COPY_SAVE}
      </div>
    </div>
  );
}

/** The script's beats as its card holds them: the opening (the adapted hook, named "Hook") at 0:00, then the rest. */
export const BEATS = [{ at: timecode(0), name: "Hook", line: SAMPLE.remix.hook }, ...SAMPLE.remix.script];
/**
 * The script card (thread-next/script-answer.tsx): "Script", its length, Copy and Save; the beats on a time rail, each
 * with its name; under the opening the slot "Test the opening"; "Add your take" with "How to film it".
 */
export function ScriptCard() {
  return (
    <div className="ax-card ax-sc">
      <div className="ax-ch">
        <b>{LABELS.script}</b>
        <span className="ax-ch-r">
          {SAMPLE.remix.length}
          {COPY_SAVE}
        </span>
      </div>
      <ol className="ax-beats">
        {BEATS.map((beat, i) => (
          <li key={beat.at} className={`ax-beat ax-land ax-l${i}`}>
            <span>{beat.at}</span>
            <i aria-hidden="true" />
            <div>
              <p className="ax-bn">{beat.name}</p>
              <p className="ax-bx">{beat.line}</p>
              {i === 0 && <Slot label={LABELS.testOpening} />}
            </div>
          </li>
        ))}
      </ol>
      <div className={`ax-foot ax-land ax-l${BEATS.length}`}>
        <div className="ax-film">
          <Primary icon={<UploadIcon size={20} aria-hidden />} label={LABELS.addTake} arrow />
          {FILM}
        </div>
      </div>
    </div>
  );
}

type Hook = { readonly text: string; readonly score: number };
/** What a hook pack says around its rows, from the app's own rules (pack-answer.tsx, pack-lead.ts, pick-line.ts). */
export function packWords(hooks: readonly Hook[]) {
  const n = hooks.length;
  const lead = leadOf(hooks.map((h) => h.score));
  return {
    count: `${n} hook${n === 1 ? "" : "s"}`,
    /** the pack's primary before a test, as the app's (owner 2026-12-10 dropped "on your audience"; a pack of one says "Test") */
    all: n === 1 ? "Test" : `Test all ${n}`,
    /** the primary once every row has its number: the clear best, else the highest by its place */
    script: lead.best !== null ? LABELS.scriptBest : `Script hook ${(lead.top ?? 0) + 1}`,
    /** the row "Best" marks: the leader, when it leads by 10 or more */
    best: lead.best,
    /** under the card until every row has its number: the writer's pick and its reason */
    pick: pickLine(hooks.map((h, i) => ({ rank: i + 1, why: i === 0 ? SAMPLE.pick : null, text: h.text, simulated: false }))),
    /** under the card once it has: who leads, and by how much */
    lead: leadSentence("hook", lead),
    /** the progress line while they are tested: "Testing 2 of 5" (`testingOf`) */
    of: (k: number) => testingOf(k, n),
  };
}
/**
 * The hook pack (thread-next/pack-answer.tsx) and the line under it (answer-sentence.tsx), in its three states:
 * - not tested: "5 hooks", an empty gauge on every row, "Test all 5", and under the card the
 *   writer's pick;
 * - while they are tested: "Would stop to watch", the progress line and "Testing 2 of 5";
 * - tested (what the server draws): the numbers, "out of 100", "Best" under the leader, "Script the best", and the
 *   measured line. The player moves between them with `data-hk` on the pack and `data-g` on each row (pack-engine.ts).
 */
export function HooksCard({ hooks }: { hooks: readonly Hook[] }) {
  const w = packWords(hooks);
  return (
    <div className="ax-pack" data-hk="scored">
      <div className="ax-card ax-hk">
        <div className="ax-ch">
          <span>
            <span data-on="unscored">{w.count}</span>
            <span data-on="running scored">{LABELS.packDone}</span>
          </span>
          <span className="ax-num" data-on="scored">
            {LABELS.outOf}
          </span>
        </div>
        <ul className="ax-rows">
          {hooks.map((h, i) => (
            <li key={h.text} className={`ax-row ax-land ax-l${i}`} data-g="done">
              <span className="ax-gc">
                <Gauge value={h.score} ring />
                {w.best === i && (
                  <span className="ax-best" data-on="scored">
                    {LABELS.best}
                  </span>
                )}
              </span>
              <span className="ax-rt">{h.text}</span>
              <ChevronIcon size={14} strokeWidth={2.1} aria-hidden />
            </li>
          ))}
        </ul>
        <div className={`ax-land ax-l${hooks.length}`}>
          <div className="ax-foot" data-on="unscored">
            <Primary icon={<PulseGlyph />} label={w.all} className="ax-all5" />
          </div>
          <div className="ax-prog" data-on="running">
            <div className="ax-bar">
              <i style={{ transform: "scaleX(1)" }} />
            </div>
            <span>{w.of(hooks.length)}</span>
          </div>
          <div className="ax-foot" data-on="scored">
            <Primary icon={<DocIcon size={20} aria-hidden />} label={w.script} />
          </div>
        </div>
      </div>
      <p className={`ax-line ax-land ax-l${hooks.length + 1}`}>
        <span data-on="unscored running">{w.pick}</span>
        <span data-on="scored">{w.lead}</span>
      </p>
    </div>
  );
}

/** The next-step chips under the last answer (thread-next/followup-chips.tsx; the labels: lib/tools/chat-followups.ts). */
export const CHIPS = {
  chat: ["Give me ideas", "Write hooks", "Draft a script"],
  remix: ["More like this", "Write hooks", "Draft a script"],
  script: ["Make it punchier", "Different angle", "Hooks for this"],
  hooks: ["More hooks", "Which is strongest?", "Punch them up"],
} as const;
/** What the chip "Hooks for this" sends as her turn (chat-followups.ts, the script turn's third chip). */
export const HOOKS_ASK = "Write a few hooks for this script.";
export function Chips({ labels }: { labels: readonly string[] }) {
  return (
    <div className="ax-chips ax-land">
      {labels.map((label) => (
        <span key={label}>{label}</span>
      ))}
    </div>
  );
}

/**
 * What stands under the latest answer only (thread-turn-next.tsx): its quiet actions (`copy`: a plain answer's Copy;
 * `retry`: Try again, on a turn the app lets her try again), its next-step chips, then the chat's mark at rest.
 */
export function Tail({
  chips,
  copy = false,
  retry = false,
  last = false,
}: {
  chips: readonly string[];
  copy?: boolean;
  retry?: boolean;
  last?: boolean;
}) {
  return (
    <div className="ax-tail ax-turn" hidden={!last}>
      {(copy || retry) && <TurnActions copy={copy} retry={retry} />}
      <Chips labels={chips} />
      <Mark />
    </div>
  );
}

/** The chat's mark at rest under the latest answer (thread-next/audience-mark.tsx): seven dots, muted. */
export function Mark() {
  return (
    <svg className="ax-mk ax-land" aria-hidden="true" width={14} height={14} viewBox="0 0 16 16">
      {[
        [8, 8, 1.75],
        [8, 2.75, 1.55],
        [12.55, 5.38, 1.55],
        [12.55, 10.62, 1.55],
        [8, 13.25, 1.55],
        [3.45, 10.62, 1.55],
        [3.45, 5.38, 1.55],
      ].map(([cx, cy, r]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill="currentColor" />
      ))}
    </svg>
  );
}

/** A turn's quiet actions, Copy · Try again (thread-next/turn-actions.tsx `TurnActions`): 34 targets in the muted ink,
    8 to the left so the first glyph lines up with the text, 4 up; each glyph at 18 (ui/icon-button.tsx). */
function TurnActions({ copy = false, retry = false }: { copy?: boolean; retry?: boolean }) {
  return (
    <div className="ax-ta ax-land">
      {copy && (
        <span className="ax-copy">
          <CopyIcon aria-hidden />
        </span>
      )}
      {retry && (
        <span className="ax-retry">
          <RetryIcon aria-hidden />
        </span>
      )}
    </div>
  );
}

/**
 * The message field in a chat (thread-next/thread-field.tsx): the text alone on its row ("Reply…"), then one toolbar:
 * "+", Skills, the audience the next run reads for, and the send, faded while there is nothing to send.
 */
export function Field() {
  return (
    <div className="ax-field" aria-hidden="true">
      <p>{REPLY}</p>
      <div className="ax-bar2">
        <span>
          <PlusIcon size={17} strokeWidth={2} aria-hidden />
        </span>
        <span>
          <SkillsIcon size={16} strokeWidth={1.9} aria-hidden />
          Skills
        </span>
        <span className="ax-aud-b">
          <AudienceIcon size={16} strokeWidth={1.9} aria-hidden />
          <span>
            <em>{"Audience: "}</em>
            {SAMPLE.creator.handle}
          </span>
          <ChevronIcon size={13} strokeWidth={2.2} aria-hidden />
        </span>
        <i />
        <span className="ax-send">
          <SendIcon size={16} strokeWidth={2.4} aria-hidden />
        </span>
      </div>
    </div>
  );
}
