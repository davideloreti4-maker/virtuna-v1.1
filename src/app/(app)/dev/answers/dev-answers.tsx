"use client";

import { useEffect, useState } from "react";

import { TextResultView, type TextResultState } from "@/components/result/text-result";
import { AccountAnswer } from "@/components/thread-next/account-answer";
import { AskPanel } from "@/components/thread-next/ask-panel";
import { ComposedAnswer } from "@/components/thread-next/composed-answer";
import { NextAssistantTurn } from "@/components/thread-next/assistant-label";
import type { GaugeState } from "@/components/thread-next/answer-gauge";
import { AnswerSheet } from "@/components/thread-next/answer-sheet";
import { PackSentence } from "@/components/thread-next/answer-sentence";
import { FallbackAnswer } from "@/components/thread-next/fallback-answer";
import { FollowupChips } from "@/components/thread-next/followup-chips";
import { LandingGroup } from "@/components/thread-next/landing-group";
import { PackAnswer, packLastLand, type PackQueue, type PackRow } from "@/components/thread-next/pack-answer";
import { RemixAnswer } from "@/components/thread-next/remix-answer";
import { RunSteps, StepsLine, useRunClock } from "@/components/thread-next/run-steps";
import { ScriptAnswer } from "@/components/thread-next/script-answer";
import { QuietCopyButton, QuietSaveButton } from "@/components/thread-next/sheet-actions";
import { HookSheetBody, IdeaSheetBody, type SheetGauge } from "@/components/thread-next/sheet-body";
import { SidePanel, SidePanelHost } from "@/components/thread-next/side-panel";
import { StreamedAnswer } from "@/components/thread-next/streamed-text";
import { NextUserTurn, type UserTurnVideo } from "@/components/thread-next/user-turn";
import { VideoAnswerView, posterOf } from "@/components/thread-next/video-answer";
import { VideoRunning } from "@/components/thread-next/video-running";
import {
  ACCOUNT_READ_BARE,
  ACCOUNT_READ_FULL,
  BLUEPRINT_ANSWER,
  HOOK_1_POPULATION,
  IDEAS_4,
  IDEA_SHEET_PROVEN,
  MEAL_PREP_HOOKS,
  ONE_SOURCE_HOOKS,
  ONE_SOURCE_IDEAS,
  REMIX_CAMERA,
  REMIX_DECODED,
  REMIX_FILMED,
  RUN_SOURCE,
  SCRIPT_AI,
  SCRIPT_FILMED,
  SCRIPT_ONE_SOURCE,
  SCRIPT_PLANNED,
  SEALS_DONE,
  COMPOSED_CLOSING,
  composed,
  composedBrief,
  composedComparison,
  population,
  proof,
  remix,
} from "@/components/thread-next/__tests__/fixtures/answers";
import middle from "@/lib/result/__tests__/fixtures/middle.json";
import { timecode } from "@/lib/result/format";
import { resultHref } from "@/lib/result/href";
import { textResultOf } from "@/lib/result/text-result";
import type { ResultRow, ResultState } from "@/lib/result/types";
import { videoStateOf } from "@/lib/result/video-model";
import type { AskUserBlock, HookCardBlock, HookProof, IdeaCardBlock } from "@/lib/tools/blocks";
import type { ChatTurnKind } from "@/lib/tools/chat-followups";
import type { RunStep } from "@/lib/tools/run-steps";
import { FollowupContext, type FollowupHandler } from "@/lib/followup-context";
import { AskAnswersContext, type AskAnswers, type AskRecord } from "@/lib/thread-next/ask-answers";
import { fallbackOf } from "@/lib/thread-next/fallback-lines";
import { landStyle } from "@/lib/thread-next/landing";
import { nextFollowups } from "@/lib/thread-next/next-followups";
import { rowProofOf } from "@/lib/thread-next/row-proof";
import { stopNumberOf } from "@/lib/thread-next/stop-number";
import { paintTheme, readThemeChoice } from "@/lib/theme/theme";

/**
 * The answer states on fixtures, for /dev/answers (`page.tsx`). The cards, the gauges, the turn,
 * the bubble and the chips are the real parts. Text numbers come from fixture seals through the
 * real `stopNumberOf`; the line under a pack is the thread's own `PackSentence` (Attila's pick before
 * the numbers, the measured sentence once every row has one); the video's numbers come from the
 * recorded run `middle` through the real `videoStateOf`, the model `/simulation/[id]` renders. Every
 * handler does nothing, so the controls look as they do in a thread; nothing is sent.
 *
 * The wait (spec 2026-12-07 §3, §9): the real `RunSteps` rail on step fixtures written as the server sends
 * them, the run's clock from 41 s in (the real `useRunClock`), a fixed pipeline's next steps dim (the real
 * `plannedSteps`); before the first step "Thinking". No outline. w2, wap and wt play their pictures landing. `wl` plays a landing: w3's steps, then the p3 pack in its place inside
 * the real `LandingGroup`, its steps folded to one line above it (`StepsLine`); `wc` is an answered chat.
 *
 * The ask-back panel (Part 2): the real `AskPanel` inside the two contexts a thread gives it, the thread's answers
 * and a send that does nothing (a Submit here shows the panel answered, as in a thread before its reload).
 */

export type DevAnswersState =
  | "p3"
  | "p3v"
  | "p3n"
  | "p4"
  | "p5"
  | "p12"
  | "p8"
  | "p9"
  | "p9b"
  | "p10"
  | "p10b"
  | "p10c"
  | "p10p"
  | "p11"
  | "p11b"
  | "p11c"
  | "p11d"
  | "p13"
  | "p14"
  | "p15"
  | "p16"
  | "p16b"
  | "p16c"
  | "d3"
  | "p7"
  | "p7l"
  | "p7n"
  | "p6"
  | "p6b"
  | "p6i"
  | "s3"
  | "s4"
  | "s5"
  | "s5f"
  | "s12"
  | "s6"
  | "p6r"
  | "p6f"
  | "s10"
  | "s10r"
  | "s11w"
  | "s11r"
  | "s11d"
  | "s11n"
  | "s11f"
  | "w1"
  | "w2"
  | "w3"
  | "w4"
  | "w5"
  | "w5p"
  | "w5f"
  | "w5o"
  | "w6"
  | "w7"
  | "wa"
  | "wap"
  | "wl"
  | "wc"
  | "wo"
  | "wf"
  | "wt"
  | "ask1"
  | "ask3"
  | "askr"
  | "askd";
export type DevAnswersSkin = "light" | "dark";

const empty: GaugeState = { kind: "empty" };
const sealed = (key: string): GaugeState => {
  const value = stopNumberOf(SEALS_DONE[key]);
  return value === null ? empty : { kind: "done", value };
};

/** The result page a tested text opens here (the drawing's P7): the sheet's link. */
const RESULT_HREF = "/dev/answers?state=p7";

/** The pack's rows as the thread builds them: a hook's proven video through the real `rowProofOf`, its
 *  rank and plain reason for the line under the pack (Attila's pick). No row links: its result is in its sheet. */
const hookRows = (states: (key: string, i: number) => GaugeState, blocks: readonly HookCardBlock[] = MEAL_PREP_HOOKS): PackRow[] =>
  blocks.map((b, i) => {
    const state = states(b.props.hookLine, i);
    return {
      key: b.props.hookLine,
      text: b.props.hookLine,
      state,
      proof: rowProofOf(b.props.proof),
      rank: b.props.rank,
      why: b.props.why,
    };
  });

const withProof = (block: HookCardBlock, p: HookProof): HookCardBlock => ({ ...block, props: { ...block.props, proof: p } });

/** p3v: the three kinds of proven video a row can show: a cover and views (hook 1's own), views
 *  without a cover, a cover without views. Made-up handles. */
const PROOF_KINDS: readonly HookCardBlock[] = [
  MEAL_PREP_HOOKS[0]!,
  withProof(MEAL_PREP_HOOKS[1]!, proof({ handle: "creator_one", views: 854_000 })),
  withProof(MEAL_PREP_HOOKS[2]!, proof({ handle: "creator_two", coverUrl: "/covers/c9.jpg" })),
];

/** p3n: the same hooks as a pack written before the plain reasons: no `why` on any block. */
const NO_REASONS: readonly HookCardBlock[] = MEAL_PREP_HOOKS.map(({ type, props: { why: _why, ...props } }) => ({ type, props }));

const ideaRows = (blocks: readonly IdeaCardBlock[] = IDEAS_4): PackRow[] =>
  blocks.map((b) => ({ key: b.props.title, text: b.props.title, sub: b.props.angle || b.props.take || null, state: empty }));

/** The recorded run, its scenes given `<base>/<index>.jpg` when the page has a frames base. */
function recordedRow(frames: string | null): ResultRow {
  const row = middle as unknown as ResultRow;
  if (!frames || !row.heatmap) return row;
  const base = frames.replace(/\/+$/, "");
  const segments = row.heatmap.segments ?? [];
  return {
    ...row,
    heatmap: { ...row.heatmap, segments: segments.map((s, i) => ({ ...s, keyframe_uri: `${base}/${i}.jpg` })) },
    variants: { ...row.variants, filmstrip_segments: segments.map((s, i) => ({ idx: s.idx, keyframe_uri: `${base}/${i}.jpg` })) },
  };
}

/** The opening tested: a seal's number, read the real way. */
const OPENING_DONE: GaugeState = { kind: "done", value: stopNumberOf({ population: population(41) }) ?? 0 };

/**
 * p11's remix on a blueprint (made up), so with `remixPage=1` it points to a page; without, a blueprint alone
 * changes nothing on today's card (no decode, no plan: no "How to film it").
 */
const REMIX_CAMERA_PAGED = { ...REMIX_CAMERA, props: { ...REMIX_CAMERA.props, blueprintId: "bp-dev-camera" } };

/** p11b: a run's three versions on one blueprint (made up), as a run writes them: version n is the blueprint's script n. */
const MORE_REMIXES = [
  REMIX_CAMERA,
  remix("Nobody tells you the cheapest protein is in the freezer aisle", {
    formatBorrowed: "Cold open → List → Payoff",
    proof: proof({ handle: "nia.tests", views: 1_200_000 }),
  }),
  remix("I ate on $20 a week for a month, here is the list", { proof: proof({ handle: "dij.arc", views: 21000 }) }),
].map((r, i) => ({ ...r, props: { ...r.props, blueprintId: "bp-dev-run1", blueprintVariant: i } }));

interface DevTurn {
  ask: string;
  video?: UserTurnVideo | null;
  answer: React.ReactNode;
  /** Under the card: the pack's line (`PackSentence`: Attila's pick or the computed sentence), as the thread's turn draws it. */
  sentence?: React.ReactNode;
  chips: ChatTurnKind | null;
  /** The turns after this one (an answered panel: the answer's bubble and the reply). */
  after?: React.ReactNode;
}

const HOOKS_ASK = "3 hooks for a video about meal prep for busy students";

const noop = () => {};
const emptyHook = () => ({ state: empty, onSimulate: noop });

/** p16c's video (D4): 2.4× their average, under the 3× bar, so every surface prints its views alone. */
const D4_VIDEO = proof({ handle: "lacapture", videoUrl: "/clips/lacapture", multiplier: 2.4, baselineLabel: "vs their usual views", views: 154_000 });

type RemixHookState = "s11w" | "s11r" | "s11d" | "s11n" | "s11f";
/** The remix hook's test in each state (s11w to s11f), as the thread hands it to the card: waiting, testing,
 *  its number with its result page, its number without one (a test elsewhere in the thread still waits), and
 *  couldn't test. The number is a seal's, read the real way. */
const REMIX_HOOK_TESTS: Record<RemixHookState, { state: GaugeState; failed?: boolean; onSimulate?: () => void; href?: string | null }> = {
  s11w: { state: { kind: "waiting" } },
  s11r: { state: { kind: "running" } },
  s11d: { state: { kind: "done", value: stopNumberOf({ population: population(33) }) ?? 0 }, href: RESULT_HREF },
  s11n: { state: { kind: "done", value: stopNumberOf({ population: population(33) }) ?? 0 }, href: null },
  s11f: { state: empty, failed: true, onSimulate: noop },
};

function packTurn(ask: string, kind: "hook" | "idea", rows: PackRow[], queue: PackQueue | null, chips: ChatTurnKind | null, source: HookProof | null = null): DevTurn {
  return {
    ask,
    // `onOpen`: the rows as the thread draws them, each one button; `source`: the run's one video, when it has one.
    answer: <PackAnswer kind={kind} rows={rows} queue={queue} source={source} onSimulateAll={noop} onScript={noop} onOpen={noop} />,
    sentence: <PackSentence kind={kind} rows={rows} />,
    chips,
  };
}

/** A made-up 9:16 cover. */
const cover = (id: number) => `https://picsum.photos/id/${id}/180/320`;

/** The videos the one-source pick compared, as the find step carries them (derive.ts `fromFind`): pictures
 *  only, every one the pick compared (at most six), kept once the step is done (made up). */
const COMPARED = [1011, 1012, 1015, 1016, 1018, 1019].map((id) => ({ kind: "video" as const, image: cover(id) }));

/** A grounded hooks run's steps as the server sends them (spec 2026-12-07 §1.1; a made-up creator). */
const FIND_WORKING: RunStep = { id: "find", words: "Looking through proven videos", status: "active", evidence: { slots: 6 } };
const FIND_DONE: RunStep = { id: "find", words: "Looked through proven videos", status: "done", evidence: { items: COMPARED } };
const PICKED: RunStep = {
  id: "source",
  words: "Picked the video to build on",
  status: "done",
  evidence: { source: { handle: "study.with.nia", image: cover(1062), href: "/clips/study-with-nia", metric: "2.1M views" } },
};
const W3_STEPS: RunStep[] = [FIND_DONE, PICKED, { id: "write", words: "Writing hooks on its shape", status: "active" }];
const W3_DONE: RunStep[] = [FIND_DONE, PICKED, { id: "write", words: "Wrote hooks on its shape", status: "done" }];
/**
 * A script from a hook is carried (script route's anchor pin): it looks nothing through, so its find step
 * has no covers, and it builds on the video the hook was built on — the same chip (derive.ts, carried).
 */
const W4_STEPS: RunStep[] = [
  { id: "find", words: "Found the video it was built on", status: "done" },
  { ...PICKED, words: "Building on the same video" },
  { id: "write", words: "Writing your script on its beats", status: "active" },
];
/**
 * A remix run (made up), as the server sends it since 2026-12-08: the post it fetched is the run's source,
 * a chip on its get step from the moment the scrape returns (while the video is still being fetched); the
 * decode step draws six slots as it starts and its frames fill them as each is stored (source-frames.ts).
 * The same video as REMIX_FILMED's receipt, so the answered fixtures read as one run.
 */
const REMIX_POST = { handle: "creator_one", image: cover(1025), href: "/clips/creator-one", metric: "854K views" };
const REMIX_FRAMES = [0, 1, 2, 3, 4, 5].map((idx) => ({ kind: "frame" as const, image: cover(201 + idx * 7), idx }));
const remixGet = (status: "active" | "done"): RunStep => ({
  id: "get",
  words: status === "active" ? "Getting the video" : "Got the video",
  status,
  evidence: { source: REMIX_POST },
});
const remixDecode = (frames: number): RunStep => ({
  id: "decode",
  words: "Working out why it worked",
  status: "active",
  evidence: { slots: 6, ...(frames > 0 ? { items: REMIX_FRAMES.slice(0, frames) } : {}) },
});
const W5_STEPS: RunStep[] = [remixGet("done"), remixDecode(3)];
/** w5p: the chip while the video is fetched, then the decode's six slots, then a frame every 600 ms. */
const W5P_FRAMES: readonly (readonly [number, RunStep[]])[] = [
  [0, [remixGet("active")]],
  [1_400, [remixGet("done"), remixDecode(0)]],
  ...[1, 2, 3, 4, 5, 6].map((n): readonly [number, RunStep[]] => [1_400 + n * 600, [remixGet("done"), remixDecode(n)]]),
];
/** w5f / w5o: the answered remix's stored steps (a done step keeps its frames, not its slots). */
const W5_DONE: RunStep[] = [
  remixGet("done"),
  { id: "decode", words: "Worked out why it worked", status: "done", evidence: { items: REMIX_FRAMES } },
  { id: "adapt", words: "Reworked it for your audience", status: "done" },
];
const W6_STEPS: RunStep[] = [{ id: "find", words: "Finding videos", status: "active" }];
/** A chat that searched the web (made-up query and pages). */
const WEB_DONE: RunStep[] = [
  { id: "tool:1:0", words: "Searched the web", status: "done", evidence: { query: "best time to post on TikTok this week" } },
  { id: "tool:1:0:read", words: "Read these pages", status: "done", evidence: { pages: ["later.com", "sproutsocial.com", "buffer.com", "digiday.com"] } },
];
const W7_STEPS: RunStep[] = [...WEB_DONE, { id: "tool:2:0", words: "Looking through proven videos", status: "active", evidence: { query: "posting time" } }];
const WEB_ANSWER = "Weekday mornings did best for creators your size this month. Try Tuesday first, then compare.";
/** An account read's two phases, as the stream sends them (made up). */
const WA_STEPS: RunStep[] = [
  { id: "profile", words: "Finding your profile", status: "active" },
  { id: "posts", words: "Reading your recent posts", status: "active" },
];
const PROFILE_DONE: RunStep = {
  id: "profile",
  words: "Found your profile",
  status: "done",
  evidence: { items: [{ kind: "profile", image: "https://picsum.photos/id/64/96/96", label: "nia.makes", metric: "48K followers" }] },
};
const POSTS_DONE: RunStep = {
  id: "posts",
  words: "Read your recent posts",
  status: "done",
  evidence: { items: [0, 1, 2, 3, 4, 5].map((idx) => ({ kind: "frame" as const, image: cover(30 + idx), idx })) },
};
/** A hooks run that stopped while writing, as a reload draws it (the cross where it stopped). */
const WF_STEPS: RunStep[] = [FIND_DONE, PICKED, { id: "write", words: "Writing hooks on its shape", status: "failed" }];
/**
 * PR B's shape, drawn now so the rail is built for it (owner 2026-12-08): a video test's post, then its
 * frames filling a strip whose slots come from the extractor's plan, as the old Test filmstrip did.
 */
const WT_POST: RunStep = {
  id: "get",
  words: "Got your video",
  status: "done",
  evidence: { items: [{ kind: "video", image: cover(1074), label: "nia.makes", metric: "12.4K views", href: "/clips/nia-makes" }] },
};
const wtFrames = (n: number): RunStep => ({
  id: "watch",
  words: "Watching it frame by frame",
  status: "active",
  evidence: { slots: 9, items: Array.from({ length: n }, (_, idx) => ({ kind: "frame" as const, image: cover(100 + idx * 3), idx })) },
});

/** The wait of a run, as the turn draws it: its steps on the rail, the run's clock on the one being worked on. */
function DevWait({ skill, steps, startedAt }: { skill: string; steps: RunStep[]; startedAt: number }) {
  const clock = useRunClock(startedAt);
  return <RunSteps steps={steps} plan={skill} note={clock} working={steps.length === 0 ? "Thinking" : null} />;
}

/** Steps that change over time as a stream sends them: each entry after its delay (ms from mount). */
function DevPlayback({ skill, frames, startedAt }: { skill: string; frames: readonly (readonly [number, RunStep[]])[]; startedAt: number }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    const timers = frames.map(([ms], i) => setTimeout(() => setAt(i), ms));
    return () => timers.forEach(clearTimeout);
  }, [frames]);
  return <DevWait skill={skill} steps={frames[at]![1]} startedAt={startedAt} />;
}

/** w2: the find step working, its six slots empty, then the compared covers landing in them. */
const W2_FRAMES: readonly (readonly [number, RunStep[]])[] = [
  [0, [FIND_WORKING]],
  [1_400, [{ ...FIND_WORKING, evidence: { slots: 6, items: COMPARED } }]],
];
/** wap: the profile found (its picture), then the posts read after a moment. */
const WAP_FRAMES: readonly (readonly [number, RunStep[]])[] = [
  [0, [PROFILE_DONE, WA_STEPS[1]!]],
  [900, [PROFILE_DONE, POSTS_DONE]],
];
/** wt: frames landing one after another into their slots. */
const WT_FRAMES: readonly (readonly [number, RunStep[]])[] = [0, 1, 2, 3, 4, 5].map((n) => [n * 700, [WT_POST, wtFrames(n)]] as const);

/** How long p11c's read takes, so its two ghost rows can be seen. */
const BEATS_READ_MS = 900;

/**
 * p11c's read as a real one answers (design pass 2026-12-10): the fixture's two scripts, the original's
 * beats WITH what was said in them (the shared fixture's are silent) and a still per beat, so the sheet
 * shows their beat beside yours. The stills are the landing's covers, served by this site.
 */
const ORIGINAL_SAID: readonly { spoken: string | null; on_screen_text: string | null }[] = [
  { spoken: "Jake, if you scroll past this, I’m eating your leftover pizza.", on_screen_text: null },
  { spoken: "Three ingredients. One pan. Ten minutes.", on_screen_text: "3 ingredients" },
  { spoken: null, on_screen_text: "Wait for it…" },
  { spoken: "And that’s dinner for the whole week.", on_screen_text: null },
  { spoken: "Your move, Jake.", on_screen_text: null },
];
const BLUEPRINT_ANSWER_SEEN = {
  ...BLUEPRINT_ANSWER,
  blueprint: {
    ...BLUEPRINT_ANSWER.blueprint,
    beats: BLUEPRINT_ANSWER.blueprint.beats.map((beat, i) => ({ ...beat, ...ORIGINAL_SAID[i] })),
  },
  frames: { 0: "/landing/c8.webp", 1: "/landing/c2.webp", 2: "/landing/c4.webp", 3: "/landing/c5.webp", 4: "/landing/c7.webp" },
};

/** p11c's card: REMIX_FILMED with a cover this site serves (the fixture's is not), so the card reads as a real one. */
const REMIX_FILMED_SEEN = {
  ...REMIX_FILMED,
  props: { ...REMIX_FILMED.props, proof: REMIX_FILMED.props.proof ? { ...REMIX_FILMED.props.proof, coverUrl: "/landing/c8.webp" } : null },
};

/** p11c's read: the answer above, after a moment; nothing is fetched. */
const readFixedBeats = () => new Promise<unknown>((resolve) => setTimeout(() => resolve(BLUEPRINT_ANSWER_SEEN), BEATS_READ_MS));

/** How long `wl` waits before its pack lands. */
const LANDING_AFTER_MS = 2_500;

/**
 * The ask-back panel (Part 2), as a thread stores it: ask1 the chat model's one question, ask3 its three (the second
 * multi), askr the router's own confirm panel (decide.ts `confirmPanel`'s words), askd ask1 answered. Made-up asks.
 */
const ask = (askId: string, props: Omit<AskUserBlock["props"], "askId">): AskUserBlock => ({ type: "ask-user", props: { askId, ...props } });
const ASK_PLATFORM: AskUserBlock["props"]["questions"][number] = {
  question: "Which platform will you post it on?",
  header: "Platform",
  options: [
    { label: "TikTok", description: "Fast cuts, sound on, the hook in the first second." },
    { label: "Instagram", description: "Reels, with a cover that reads at a small size." },
    { label: "Both", description: "One cut that works on each feed." },
  ],
  multi: false,
};
const ASK_ONE = ask("5b0c3f0e-8a5d-4c1e-9f2a-1d2e3f4a5b6c", { origin: "model", questions: [ASK_PLATFORM], toolCallId: "call_dev_1" });
const ASK_THREE = ask("6c1d4a1f-9b6e-4d2f-8a3b-2e3f4a5b6c7d", {
  origin: "model",
  toolCallId: "call_dev_3",
  questions: [
    { ...ASK_PLATFORM, question: "Which platform should the week be for?" },
    {
      question: "Which kinds of posts do you want in the mix?",
      header: "Post types",
      options: [
        { label: "Behind the scenes", description: "How the cart runs on a normal morning." },
        { label: "Recipes", description: "One drink, start to finish." },
        { label: "Regulars", description: "The people who come back, and what they order." },
        { label: "Tips", description: "Short how-tos for better coffee at home." },
      ],
      multi: true,
    },
    {
      question: "How many posts can you make this week?",
      header: "Volume",
      options: [
        { label: "Three", description: "One every other day." },
        { label: "Five", description: "One each weekday." },
        { label: "Seven", description: "One a day." },
      ],
      multi: false,
    },
  ],
});
const ROUTER_TOPIC = "morning routines for night shift nurses";
const ASK_ROUTER = ask("7d2e5b2a-ac7f-4e3a-9b4c-3f4a5b6c7d8e", {
  origin: "router",
  questions: [
    {
      question: `Make ideas about “${ROUTER_TOPIC}”, or just answer?`,
      header: "Next step",
      options: [
        { label: "Make ideas", description: `Runs on “${ROUTER_TOPIC}”.` },
        { label: "Just answer", description: "Answer in the chat. Nothing runs." },
      ],
      multi: false,
    },
  ],
  intents: [
    { kind: "run", skill: "ideas", topic: ROUTER_TOPIC },
    { kind: "chat", ask: `something on ${ROUTER_TOPIC}` },
  ],
  other: { kind: "route" },
});
const noSend: FollowupHandler = () => {};

/** A panel in the contexts a thread gives it: open, or answered with `answered`'s picks. */
function DevAsk({ block, intro, answered }: { block: AskUserBlock; intro?: string; answered?: AskRecord }) {
  const value: AskAnswers = answered
    ? { answered: new Map([[block.props.askId, answered]]), openAskId: null }
    : { answered: new Map(), openAskId: block.props.askId };
  return (
    <FollowupContext.Provider value={noSend}>
      <AskAnswersContext.Provider value={value}>
        {intro ? <StreamedAnswer text={intro} live={false} /> : null}
        <AskPanel block={block} />
      </AskAnswersContext.Provider>
    </FollowupContext.Provider>
  );
}

function turnOf(state: DevAnswersState, ctx: { frames: string | null; startedAt: number; remixPage: boolean }): DevTurn | null {
  const row = recordedRow(ctx.frames);
  const firstFrame = ctx.frames ? `${ctx.frames.replace(/\/+$/, "")}/0.jpg` : null;
  const recorded = videoStateOf(row);
  const tile: UserTurnVideo = {
    posterUrl: firstFrame,
    durationLabel: recorded.kind === "result" ? timecode(recorded.model.clipS) : null,
  };
  const videoTurn = (view: ResultState, chips: ChatTurnKind | null): DevTurn => ({
    ask: "Simulate this",
    video: tile,
    answer: <VideoAnswerView state={view} posterUrl={posterOf(view, firstFrame)} href={resultHref(row.id)} />,
    chips,
  });

  switch (state) {
    case "p3":
    case "p6b":
      return packTurn(HOOKS_ASK, "hook", hookRows(() => empty), null, "hooks");
    case "p3v":
      return packTurn(HOOKS_ASK, "hook", hookRows(() => empty, PROOF_KINDS), null, "hooks");
    case "p3n":
      return packTurn(HOOKS_ASK, "hook", hookRows(() => empty, NO_REASONS), null, "hooks");
    // Hook 1 landed (its seal), hook 2 runs, hook 3 waits its turn: "2 of 3". The drawing shows no chips here.
    case "p4":
      return packTurn(
        HOOKS_ASK,
        "hook",
        hookRows((key, i) => (i === 0 ? sealed(key) : i === 1 ? { kind: "running" } : { kind: "waiting" })),
        { done: 1, total: 3 },
        null,
      );
    case "p5":
    case "p6":
      return packTurn(HOOKS_ASK, "hook", hookRows(sealed), null, "hooks");
    case "p12":
    case "p6i":
      return packTurn("4 ideas for next week", "idea", ideaRows(), null, "ideas");
    // One proven video per run (spec 2026-12-07 §2.1): the header, the strip under it (design pass 2026-12-10), the
    // status slot through its states. s6, p6r and p6f open a sheet over the same pack.
    case "s3":
    case "s6":
      return packTurn(HOOKS_ASK, "hook", hookRows(() => empty, ONE_SOURCE_HOOKS), null, "hooks", RUN_SOURCE);
    case "p6r":
      return packTurn(HOOKS_ASK, "hook", hookRows((_, i) => (i === 0 ? { kind: "running" } : empty), ONE_SOURCE_HOOKS), { done: 0, total: 1 }, null, RUN_SOURCE);
    case "p6f":
      return packTurn(
        HOOKS_ASK,
        "hook",
        hookRows(() => empty, ONE_SOURCE_HOOKS).map((r, i) => (i === 0 ? { ...r, failed: true } : r)),
        null,
        "hooks",
        RUN_SOURCE,
      );
    case "s4":
      return packTurn(
        HOOKS_ASK,
        "hook",
        hookRows((key, i) => (i === 0 ? sealed(key) : i === 1 ? { kind: "running" } : { kind: "waiting" }), ONE_SOURCE_HOOKS),
        { done: 1, total: 3 },
        null,
        RUN_SOURCE,
      );
    case "s5":
      return packTurn(HOOKS_ASK, "hook", hookRows(sealed, ONE_SOURCE_HOOKS), null, "hooks", RUN_SOURCE);
    case "s5f":
      return packTurn(
        HOOKS_ASK,
        "hook",
        hookRows((key, i) => (i === 1 ? empty : sealed(key)), ONE_SOURCE_HOOKS).map((r, i) => (i === 1 ? { ...r, failed: true } : r)),
        null,
        "hooks",
        RUN_SOURCE,
      );
    case "s12":
      return packTurn("4 ideas for next week", "idea", ideaRows(ONE_SOURCE_IDEAS), null, "ideas", RUN_SOURCE);
    // The script on the run's video (spec §2.4): the compact strip, and its opening's test.
    case "s10":
    case "s10r":
      return {
        ask: "Script an AI simulation video",
        answer: <ScriptAnswer block={SCRIPT_ONE_SOURCE} opener={{ state: state === "s10" ? empty : { kind: "running" }, onSimulate: noop }} onAddTake={noop} />,
        chips: "script",
      };
    case "p8":
      return {
        ask: "Simulate this",
        video: tile,
        answer: <VideoRunning file={null} analysisId={row.id} startedAt={ctx.startedAt} />,
        chips: null,
      };
    case "p9":
    case "d3":
      return videoTurn(recorded, "test");
    case "p9b":
      return videoTurn({ kind: "loading" }, null);
    case "p10":
    case "p10b":
      return {
        ask: "Script an AI simulation video",
        answer: (
          <ScriptAnswer block={SCRIPT_AI} opener={{ state: state === "p10" ? empty : OPENING_DONE, onSimulate: noop }} onAddTake={noop} />
        ),
        chips: "script",
      };
    // "How to film it" (thread depth §3.2): cues on three beats and a plan with its edit; a plan alone.
    // The card holds the sheet's state itself, so pressing the button opens it here as in a thread.
    case "p10c":
    case "p10p":
      return {
        ask: "Script an AI simulation video",
        answer: <ScriptAnswer block={state === "p10c" ? SCRIPT_FILMED_MADE : SCRIPT_PLANNED} opener={{ state: empty, onSimulate: noop }} onAddTake={noop} save={<QuietSaveButton saved={false} onToggle={noop} />} />,
        chips: "script",
      };
    case "p11":
      return {
        ask: "Remix @lacapture’s video",
        answer: (
          <RemixAnswer
            items={[REMIX_CAMERA_PAGED]}
            hookOf={emptyHook}
            onScript={noop}
            save={() => <QuietSaveButton saved={false} onToggle={noop} />}
            remixPage={ctx.remixPage}
          />
        ),
        chips: "remix",
      };
    case "p11b":
      return {
        ask: "Remix @lacapture’s video",
        answer: <RemixAnswer items={MORE_REMIXES} hookOf={emptyHook} onScript={noop} remixPage={ctx.remixPage} />,
        chips: "remix",
      };
    // "How to film it" on a remix (thread depth, second part §4): a decode, beats and a plan (the beats
    // from a fixed answer, after a moment); a decode only. The card holds the sheet's state itself.
    case "p11c":
    case "p11d":
      return {
        ask: "Remix @creator_one’s video",
        answer: (
          <RemixAnswer
            items={[state === "p11c" ? REMIX_FILMED_SEEN : REMIX_DECODED]}
            hookOf={emptyHook}
            onScript={noop}
            loadBeats={readFixedBeats}
            remixPage={ctx.remixPage}
          />
        ),
        chips: "remix",
      };
    // The remix hook's test in the script's slot (owner 2026-12-08, Q4), past p11's pill: waiting, testing, the
    // number with its page, the number without one (Q2: a test elsewhere in the thread still waits), failed.
    case "s11w":
    case "s11r":
    case "s11d":
    case "s11n":
    case "s11f":
      return {
        ask: "Remix @lacapture’s video",
        answer: <RemixAnswer items={[REMIX_CAMERA]} hookOf={() => REMIX_HOOK_TESTS[state]} onScript={noop} remixPage={ctx.remixPage} />,
        chips: "remix",
      };
    // The fallback card's look, drawn on a composed card's lines (in a thread a composed card has its own
    // card now, p16; this keeps the fallback's look on a fixture with more than three lines).
    case "p13": {
      const { title, lines } = fallbackOf(composed());
      return { ask: "Compare my two hooks", answer: <FallbackAnswer title={title} lines={lines} />, chips: null };
    }
    // The chat's composed card (owner 2026-12-06): p16 a real comparison with its receipts, reason and note,
    // and the closing line under it as the turn draws it (no Copy: the card's own Copy holds the title);
    // p16b a brief with figures, beats, rows, a quote, tags and a drawer folded behind "Show all".
    case "p16":
      return {
        ask: "confession opening versus question opening, which holds attention longer, and why?",
        answer: (
          <>
            <ComposedAnswer block={composedComparison()} />
            <StreamedAnswer text={COMPOSED_CLOSING} live={false} />
          </>
        ),
        chips: "chat",
      };
    case "p16b":
      return { ask: "Give me a brief for this week", answer: <ComposedAnswer block={composedBrief()} />, chips: null };
    // One video, one reading (D4, owner 2026-12-08): a remix card and a composed comparison on the same
    // 2.4× video in one turn both say "154K views" (the 2.4× is under the 3× bar); the comparison's other
    // receipts: one past 100× ("100×+"), one with a stored 0 views (no count).
    case "p16c":
      return {
        ask: "Remix @lacapture’s video, then compare it with two others",
        answer: (
          <div className="flex flex-col gap-4">
            <RemixAnswer items={[remix("I ate on $20 a week for a month", { proof: D4_VIDEO })]} hookOf={emptyHook} onScript={noop} remixPage={ctx.remixPage} />
            <ComposedAnswer
              block={composedComparison({
                receipts: {
                  "row-a": D4_VIDEO,
                  "row-b": proof({ handle: "ethantianyiqi", videoUrl: "/clips/ethan", multiplier: 2594, baselineLabel: "vs followers", views: 26156711 }),
                  "row-c": proof({ handle: "renshawjay", multiplier: 12, baselineLabel: "vs their usual views", views: 0 }),
                },
              })}
            />
          </div>
        ),
        chips: null,
      };
    // The account read's own card (thread depth, second part §3): everything; no fix, covers or picture.
    case "p14":
    case "p15":
      return {
        ask: "Read my account",
        answer: <AccountAnswer block={state === "p14" ? ACCOUNT_READ_FULL : ACCOUNT_READ_BARE} onIdeas={noop} save={<QuietSaveButton saved={false} onToggle={noop} />} />,
        chips: "account",
      };
    case "w1":
      return { ask: "What should I post this week?", answer: <DevWait skill="chat" steps={[]} startedAt={ctx.startedAt} />, chips: null };
    case "w2":
      return { ask: HOOKS_ASK, answer: <DevPlayback skill="hooks" frames={W2_FRAMES} startedAt={ctx.startedAt} />, chips: null };
    case "w3":
    case "wl":
      return { ask: HOOKS_ASK, answer: <DevWait skill="hooks" steps={W3_STEPS} startedAt={ctx.startedAt} />, chips: null };
    case "w4":
      return { ask: "Write the script for hook 2.", answer: <DevWait skill="script" steps={W4_STEPS} startedAt={ctx.startedAt} />, chips: null };
    case "w5":
      return { ask: "Remix this video", answer: <DevWait skill="remix" steps={W5_STEPS} startedAt={ctx.startedAt} />, chips: null };
    case "w5p":
      return { ask: "Remix this video", answer: <DevPlayback skill="remix" frames={W5P_FRAMES} startedAt={ctx.startedAt} />, chips: null };
    case "w5f":
    case "w5o":
      // The answered remix, its steps folded above its card ("Built on @creator_one · 3 steps"); w5o opens them.
      return {
        ask: "Remix this video",
        answer: (
          <>
            <StepsLine steps={W5_DONE} defaultOpen={state === "w5o"} />
            <RemixAnswer items={[REMIX_FILMED]} hookOf={emptyHook} onScript={noop} remixPage={ctx.remixPage} />
          </>
        ),
        chips: "remix",
      };
    case "w6":
      return { ask: "Find outliers in my niche", answer: <DevWait skill="explore" steps={W6_STEPS} startedAt={ctx.startedAt} />, chips: null };
    case "w7":
      return { ask: "When should I post on TikTok this week?", answer: <DevWait skill="chat" steps={W7_STEPS} startedAt={ctx.startedAt} />, chips: null };
    case "wc":
    case "wo":
      // wo: the same answered chat, its steps opened ("Hide earlier steps", the check on the last).
      return {
        ask: "When should I post on TikTok this week?",
        answer: (
          <>
            <StepsLine steps={WEB_DONE} defaultOpen={state === "wo"} />
            <StreamedAnswer text={WEB_ANSWER} live={false} />
          </>
        ),
        chips: "chat",
      };
    case "wf":
      // A hooks run that stopped while writing, reopened later: its steps open, the cross where it stopped.
      return { ask: HOOKS_ASK, answer: <StepsLine steps={WF_STEPS} defaultOpen />, chips: null };
    case "wt":
      // PR B's shape: a video test's frames filling their slots.
      return { ask: "Test this video", answer: <DevPlayback skill="test" frames={WT_FRAMES} startedAt={ctx.startedAt} />, chips: null };
    case "wa":
      // The account read's two phases, both running, the profile not in yet.
      return { ask: "Read my account", answer: <DevWait skill="account" steps={WA_STEPS} startedAt={ctx.startedAt} />, chips: null };
    case "wap":
      // The profile found (its picture), then the posts read after a moment.
      return { ask: "Read my account", answer: <DevPlayback skill="account" frames={WAP_FRAMES} startedAt={ctx.startedAt} />, chips: null };
    case "ask1":
      return {
        ask: "What should my first video for the coffee cart be?",
        answer: <DevAsk block={ASK_ONE} intro="Good question. One thing first, so the idea fits where it goes." />,
        chips: null,
      };
    case "ask3":
      return {
        ask: "Plan my posting week",
        answer: <DevAsk block={ASK_THREE} intro="Three quick questions, then I will lay out the week." />,
        chips: null,
      };
    case "askr":
      // The router's own panel: no words of the model's above it.
      return { ask: `something on ${ROUTER_TOPIC}`, answer: <DevAsk block={ASK_ROUTER} />, chips: null };
    case "askd":
      return {
        ask: "What should my first video for the coffee cart be?",
        answer: (
          <DevAsk
            block={ASK_ONE}
            intro="Good question. One thing first, so the idea fits where it goes."
            answered={{ text: "Instagram", picks: [{ q: 0, options: [1] }] }}
          />
        ),
        chips: null,
        after: (
          <>
            <NextUserTurn text="Instagram" />
            <NextAssistantTurn>
              <StreamedAnswer
                text="Then open on the pour. Film the milk going in from above, hold on the finished cup for a beat, and put the price on screen in the first two seconds."
                live={false}
              />
              <FollowupChips followups={nextFollowups("chat")} onPick={noop} className="-mt-0.5" />
            </NextAssistantTurn>
          </>
        ),
      };
    case "p7":
    case "p7l":
    case "p7n":
      return null;
  }
}

/**
 * wl: w3's steps, then after `LANDING_AFTER_MS` the p3 pack in its place, landing as a live turn's
 * does, its steps folded to one line above it: inside `LandingGroup` from 0 ms, the rows one after
 * another, the button, the chips 3 after.
 */
function DevLanding({ wait }: { wait: DevTurn }) {
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLanded(true), LANDING_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  const pack = packTurn(HOOKS_ASK, "hook", hookRows(() => empty), null, "hooks");
  return (
    <>
      <NextUserTurn text={wait.ask} />
      <NextAssistantTurn>
        {landed ? (
          <>
            <StepsLine steps={W3_DONE} />
            <LandingGroup sinceMs={0}>
              {pack.answer}
              {pack.sentence}
              <div className="land -mt-0.5" style={landStyle(packLastLand(MEAL_PREP_HOOKS.length) + 3)}>
                <FollowupChips followups={nextFollowups("hooks")} onPick={noop} />
              </div>
            </LandingGroup>
          </>
        ) : (
          wait.answer
        )}
      </NextAssistantTurn>
    </>
  );
}

/** The sheet, open when the page opens; it holds its own state, so Escape, the scrim and the handle close it.
 *  Copy and Save beside its heading, as the thread draws them (nothing is copied or saved here). */
function DevSheet({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <AnswerSheet
      open={open}
      onOpenChange={setOpen}
      title={title}
      headingAside={
        <>
          <QuietCopyButton copied={false} onCopy={noop} />
          <QuietSaveButton saved={false} onToggle={noop} />
        </>
      }
    >
      {children}
    </AnswerSheet>
  );
}

/** Hook 1's result as the sheet reads it once tested: the result page's own model (p7's numbers). */
const HOOK_1_RESULT = textResultOf(HOOK_1_POPULATION)!;

/** The sheet open over its pack: presentational, so nothing is sent, copied or saved. Opens as it
 *  mounts; /dev/gallery mounts it on a press. Null for a state with no sheet. */
export function sheetOf(state: DevAnswersState): React.ReactNode {
  if (state === "p6" || state === "p6b") {
    const hook = MEAL_PREP_HOOKS[0]!.props;
    const gauge: SheetGauge = {
      state: state === "p6" ? { kind: "done", value: HOOK_1_RESULT.value } : empty,
      failed: false,
      text: hook.hookLine,
      href: state === "p6" ? RESULT_HREF : null,
      onSimulate: noop,
      result: state === "p6" ? HOOK_1_RESULT : null,
    };
    return (
      <DevSheet title={hook.hookLine}>
        <HookSheetBody hook={hook} gauge={gauge} onScript={noop} />
      </DevSheet>
    );
  }
  if (state === "p6i") {
    const idea = IDEA_SHEET_PROVEN.props;
    return (
      <DevSheet title={idea.title}>
        <IdeaSheetBody idea={idea} gauge={{ state: empty, failed: false, text: idea.title, href: null, onSimulate: noop }} onScript={noop} onHooks={noop} />
      </DevSheet>
    );
  }
  // The sheet on the run's video: not tested (their opening under Built on), running, failed.
  if (state === "s6" || state === "p6r" || state === "p6f") {
    const hook = ONE_SOURCE_HOOKS[0]!.props;
    const gauge: SheetGauge = {
      state: state === "p6r" ? { kind: "running" } : empty,
      failed: state === "p6f",
      text: hook.hookLine,
      href: null,
      onSimulate: noop,
      result: null,
    };
    return (
      <DevSheet title={hook.hookLine}>
        <HookSheetBody hook={hook} gauge={gauge} onScript={noop} />
      </DevSheet>
    );
  }
  return null;
}

/** p10c's script with what the card shows under its header: its format and topic, and the video it is built on. */
const SCRIPT_FILMED_MADE = {
  ...SCRIPT_FILMED,
  props: { ...SCRIPT_FILMED.props, format: "Talking head with a screen recording", topic: "Testing a video before posting", proof: IDEA_SHEET_PROVEN.props.proof },
};

/** The states drawn as the hook's result page (P7) rather than as a turn. */
export type DevTextResultState = "p7" | "p7l" | "p7n";
const isTextResultState =(state: DevAnswersState): state is DevTextResultState =>
  state === "p7" || state === "p7l" || state === "p7n";

/** The hook's result page (P7): the result, loading, or not found. Also mounted by /dev/gallery. */
export function DevTextResult({ state }: { state: DevTextResultState }) {
  const view: TextResultState =
    state === "p7"
      ? { kind: "result", text: MEAL_PREP_HOOKS[0]!.props.hookLine, model: HOOK_1_RESULT, source: MEAL_PREP_HOOKS[0]!.props.proof ?? null }
      : state === "p7l"
        ? { kind: "loading" }
        : { kind: "not-found" };
  return <TextResultView state={view} as="hook" onScript={noop} />;
}

/**
 * One state's turn: the creator's ask, the answer, the pack's line and the chips (`wl` plays its
 * landing). Also mounted by /dev/gallery, so both pages draw a state the same way. Nothing for the
 * result-page states (`DevTextResult` draws those).
 */
export function DevAnswerTurn({
  state,
  frames = null,
  startedAt: givenStart,
  remixPage = false,
}: {
  state: DevAnswersState;
  frames?: string | null;
  /** The running card's start; 41 seconds before the first draw when not given, as drawn. */
  startedAt?: number;
  /** The remix page's switch for this page (`remixPage=1`): a remix with its blueprint points to its page. Off: today's cards, whatever the build's switch. */
  remixPage?: boolean;
}) {
  const [ownStart] = useState(() => Date.now() - 41_000);
  const s = turnOf(state, { frames, startedAt: givenStart ?? ownStart, remixPage });
  if (!s) return null;
  if (state === "wl") return <DevLanding wait={s} />;
  return (
    <>
      <NextUserTurn text={s.ask} video={s.video} />
      <NextAssistantTurn>
        {s.answer}
        {s.sentence}
        {s.chips && <FollowupChips followups={nextFollowups(s.chips)} onPick={noop} className="-mt-0.5" />}
      </NextAssistantTurn>
      {s.after}
    </>
  );
}

export function DevAnswers({
  state,
  skin,
  frames,
  remixPage = false,
}: {
  state: DevAnswersState;
  skin: DevAnswersSkin;
  frames: string | null;
  /** `remixPage=1`: the remix page's switch on for this page (remix page plan, Task 7). */
  remixPage?: boolean;
}) {
  // The skin for this page only: painted, not stored; the stored choice comes back on leaving.
  useEffect(() => {
    paintTheme(skin);
    return () => {
      paintTheme(readThemeChoice());
    };
  }, [skin]);
  // The running card's clock, as drawn: 41 seconds in when the page opens.
  const [startedAt] = useState(() => Date.now() - 41_000);

  if (isTextResultState(state)) {
    return (
      <div className="min-h-full bg-background">
        <DevTextResult state={state} />
      </div>
    );
  }

  return (
    // A thread, so its details dock in the side panel on a desk wide enough (owner 2026-12-10, spec PR P rule 7):
    // the page is the thread's row, the turn's column (it scrolls on its own from md) and the panel at its right.
    <SidePanelHost enabled>
      <div className="flex min-h-full bg-background md:h-full md:min-h-0">
        <div className="min-w-0 flex-1 md:overflow-y-auto">
          {/* The drawing's thread starts 110 from the top on a phone (under the 57 band <main> keeps, `PHONE_BAND`)
              and 90 on a desk; the column is the drawing's (16 gutters on a phone, 720 on a desk, and 16 at its
              sides once the panel narrows it). */}
          <div className="mx-auto flex w-full max-w-[752px] flex-col gap-5 px-4 pb-16 pt-[53px] md:pt-[90px]">
            <DevAnswerTurn state={state} frames={frames} startedAt={startedAt} remixPage={remixPage} />
          </div>
        </div>
        <SidePanel />
        {sheetOf(state)}
      </div>
    </SidePanelHost>
  );
}
