/**
 * catalog.ts — what /dev/gallery shows, as data: its tabs, their sections, and each exhibit. No JSX, so
 * the drift guard (`__tests__/catalog.test.ts`) can read it without rendering anything.
 *
 * An exhibit is one of:
 * - `answer`: a /dev/answers state drawn as a thread turn (`DevAnswerTurn`), the same parts the thread uses
 * - `sheet`: a /dev/answers state whose sheet opens on a press (`sheetOf`)
 * - `result`: the hook's result page (`DevTextResult`)
 * - `part`: a part drawn by the gallery itself (`parts.tsx`), keyed by `part`
 * - `frame`: another dev page in a phone-sized frame (a whole screen inside the shell)
 *
 * The Pages tab is `PAGES`: every state of every per-screen dev page, opened one at a time in a frame.
 */

import type { DevAnswersState, DevTextResultState } from "../answers/dev-answers";
import type { DevAudienceState } from "../audience/dev-audience";
import type { DevCollectionState } from "../discover/dev-collection";
import type { DevCreatorState } from "../discover/dev-creator";
import type { DevDiscoverState } from "../discover/dev-discover";
import type { DevPullState } from "../discover/dev-pull";
import type { DevVideoState } from "../discover/dev-video";
import type { DevWatchlistState } from "../discover/dev-watchlist";
import type { DevFieldState } from "../field/dev-field";
import type { DevHomeState } from "../home/dev-home";
import type { DevLibraryState } from "../library/dev-library";
import type { DevSettingsState } from "../settings/dev-settings";
import type { DevYouState } from "../you/dev-you";

/** The parts the gallery draws itself (`parts.tsx`). */
export type PartId =
  | "edit-ready"
  | "edit-uploading"
  | "edit-failed"
  | "edit-gone"
  | "streamed-answer"
  | "web-sources"
  | "turn-stopped"
  | "turn-cut-off"
  | "streamed-live"
  | "field-rest"
  | "field-hooks"
  | "field-typed"
  | "field-simulate"
  | "field-brief"
  | "field-streaming"
  | "more-sheet"
  | "audience-sheet"
  | "skeleton"
  | "spinner"
  | "buttons"
  | "chips"
  | "icon-buttons"
  | "followups"
  | "gauges"
  | "marks"
  | "card-actions"
  | "card-anatomy"
  | "folds"
  | "evidence"
  | "glass-buttons"
  | "place-top-bar"
  | "pushed-header"
  | "scroll-edge"
  | "icons"
  | "type"
  | "colors"
  | "funnel-platform"
  | "funnel-is-it-you"
  | "funnel-lens"
  | "funnel-building-reading"
  | "funnel-building"
  | "funnel-building-ours"
  | "funnel-build-failed"
  | "funnel-unreadable"
  | "funnel-pay-first-own"
  | "funnel-pay-first-creator"
  | "funnel-locked-own"
  | "funnel-locked-creator"
  | "funnel-account"
  | "funnel-upload-creator"
  | "funnel-upload-latest"
  | "funnel-testing"
  | "funnel-test-failed";

interface Base {
  id: string;
  label: string;
  note?: string;
}

export type Exhibit =
  | (Base & { kind: "answer"; state: DevAnswersState })
  | (Base & { kind: "sheet"; state: DevAnswersState })
  | (Base & { kind: "result"; state: DevTextResultState })
  | (Base & { kind: "part"; part: PartId })
  | (Base & { kind: "frame"; href: string });

export interface GallerySection {
  id: string;
  label: string;
  /** The component (or file) the section mounts, shown beside its name. */
  code: string;
  note?: string;
  exhibits: Exhibit[];
}

export type TabId = "overview" | "skills" | "loading" | "sheets" | "field" | "results" | "funnel" | "kit" | "pages";

export interface GalleryTab {
  id: TabId;
  label: string;
  blurb: string;
  sections: GallerySection[];
}

const answer = (state: DevAnswersState, label: string, note?: string): Exhibit => ({ kind: "answer", id: state, state, label, note });
const part = (p: PartId, label: string, note?: string): Exhibit => ({ kind: "part", id: p, part: p, label, note });
const frame = (id: string, href: string, label: string, note?: string): Exhibit => ({ kind: "frame", id, href, label, note });

// ─── Skills: every answer a skill lands in the thread, done ─────────────────────────────────────

const SKILLS: GallerySection[] = [
  {
    id: "hooks",
    label: "Hooks",
    code: "PackAnswer kind=hook",
    note: "The pack of three, each row with the proven video it is built on; Attila's pick under it until every row is tested.",
    exhibits: [
      answer("p3", "Not tested", "Three hooks, Attila's pick and its reason under the pack."),
      answer("p5", "All tested", "Every number in; the measured line takes the pick's place."),
      answer("p3v", "The three proof kinds", "A cover and views · views alone · a cover alone."),
      answer("p3n", "No reasons", "A pack written before the plain reasons: no line under it."),
      answer("s3", "Built on one video", "The run's source strip on top, \"3 hooks on its shape\", a Test pill per row."),
      answer("s5", "On one video, all tested", "Every number as a chip; Best beside hook 3; Script the best."),
      answer("s5f", "On one video, a row couldn't test", "Couldn't test under hook 2, its pill again; Test the rest."),
    ],
  },
  {
    id: "ideas",
    label: "Ideas",
    code: "PackAnswer kind=idea",
    exhibits: [
      answer("p12", "Four ideas, not tested"),
      answer("s12", "Four ideas in one video's format", "The source strip; \"4 ideas in its format\"."),
    ],
  },
  {
    id: "script",
    label: "Script",
    code: "ScriptAnswer",
    note: "Beats by name; the opening has its own Test. \"How to film it\" opens its sheet where a script has cues or a plan.",
    exhibits: [
      answer("p10", "Opening not tested"),
      answer("p10b", "Opening tested"),
      answer("p10c", "Cues, a plan and its edit", "Format, topic and the video it is built on in the header; \"How to film it\" opens the sheet."),
      answer("p10p", "A plan, no edit"),
      answer("s10", "On the run's video", "The compact source strip; \"Test the opening\"."),
      answer("s10r", "The opening testing", "\"Testing\" over its bar."),
    ],
  },
  {
    id: "remix",
    label: "Remix",
    code: "RemixAnswer",
    note: "\"Remix\" with Copy and Save in the header; the original as the run's source strip with its format under the stats; the hook, its test, Script it and How to film it (design pass 2026-12-10).",
    exhibits: [
      answer("p11", "One remix"),
      answer("p11b", "Three on the pager"),
      answer("p11c", "Decode, beats and a plan", "Press How to film it: the original and why it worked, then each beat with the original's still, Theirs beside Yours, the shot, on screen and the fix, then the shoot. The beats arrive after 900 ms, so two ghost rows show first."),
      answer("p11d", "Decode only", "The sheet is \"Why the original worked\" alone."),
    ],
  },
  {
    id: "simulate",
    label: "Simulate (video)",
    code: "VideoAnswerView",
    note: "The recorded run `middle`, read by the real videoStateOf. Its frames have expired, so the thumbnail is the plain tile.",
    exhibits: [answer("p9", "Video result")],
  },
  {
    id: "account",
    label: "Account read",
    code: "AccountAnswer",
    exhibits: [
      answer("p14", "Everything", "Picture, counts, two videos, two fixes, both habits (the fixture's pictures are not served here)."),
      answer("p15", "Bare", "No fix, no covers, no picture; most videos long."),
    ],
  },
  {
    id: "chat",
    label: "Chat",
    code: "ComposedAnswer · StreamedAnswer · WebSourcesRow",
    note: "The chat's composed card, and a plain streamed answer.",
    exhibits: [
      answer("p16", "Comparison card", "Receipts, reason, two columns, a note, and the closing line under it."),
      answer("p16b", "Brief card", "Figures, beats, rows, a quote, tags and a drawer behind \"Show all\"."),
      answer("p16c", "One video, one reading", "A remix card and a comparison on the same 2.4× video both say \"154K views\"; 100×+; no \"0 views\"."),
      part("streamed-answer", "Streamed answer, done", "Markdown prose with its Copy row."),
      part("web-sources", "Searched the web, answered", "Its sources under the words, each site a link to its page; above the Copy row."),
    ],
  },
  {
    id: "turn-end",
    label: "A turn that did not finish",
    code: "TurnStatusLine · CutOffLine",
    note: "One muted line under what the turn delivered.",
    exhibits: [
      part("turn-stopped", "Stopped", "Stop pressed: what was on screen stays."),
      part("turn-cut-off", "Cut off", "With Retry the rest, while the turn can be continued; once it cannot, the line alone."),
    ],
  },
  {
    id: "fallback",
    label: "Fallback",
    code: "FallbackAnswer",
    note: "Any block without a card of its own, on a composed card's lines.",
    exhibits: [answer("p13", "Fallback card")],
  },
  {
    id: "edit",
    label: "Edit",
    code: "EditAnswerView",
    note: "The edit's card as the thread reads it from /api/edit/edits/[id]; here on a fixed view.",
    exhibits: [
      part("edit-ready", "Ready"),
      part("edit-uploading", "Take still uploading", "No length, no picture yet."),
      part("edit-failed", "Read failed", "With Try again."),
      part("edit-gone", "Not found", "A 404: nothing to try again."),
    ],
  },
];

// ─── Loading: every wait the creator can see ────────────────────────────────────────────────────

const LOADING: GallerySection[] = [
  {
    id: "waits",
    label: "The wait",
    code: "RunSteps",
    note: "Before an answer lands: the run's steps on the rail as the server reports them, each with the proof it touched, as big as fits; the coral dot and the run's clock on the one being worked on; a fixed pipeline's next steps dim. No card, outline or skeleton while a run works (owner 2026-12-07, 2026-12-08).",
    exhibits: [
      answer("w1", "Chat · before a step", "\"Thinking\" and the clock."),
      answer("w2", "Hooks · first step", "Six empty slots, then the compared covers land in them; the pick and the writing dim."),
      answer("w3", "Hooks · picked and writing", "The compared videos' covers on the find step; the picked video's cover on its own."),
      answer("w4", "Script · on its beats", "A script from a hook: built on the same video, no covers to look through."),
      answer("w5", "Remix · working out why", "The post it fetched as its chip; the decode's frames filling six slots."),
      answer("w5p", "Remix · the wait, playing", "The chip while the video is fetched, then the six slots, then the frames landing."),
      answer("w5f", "Remix · answered", "\"Built on @creator_one · 3 steps\" above the card."),
      answer("w5o", "Remix · reopened", "The chip, the frames, the check on the last step."),
      answer("w6", "Explore · first step"),
      answer("w7", "Chat · searched the web", "Its question under it, the pages by domain."),
      answer("wa", "Account read · both phases running"),
      answer("wap", "Account read · profile found", "The profile picture, then the posts after 900 ms."),
      answer("wt", "Video test · frames (PR B)", "The filmstrip's slots filling one frame after another."),
      part("streamed-live", "Chat · streaming", "The answer arriving word by word; it starts over when whole."),
    ],
  },
  {
    id: "landing",
    label: "Landing",
    code: "LandingGroup · StepsLine",
    note: "The hooks steps, then after 2.5 s the pack lands in their place, row after row, then the chips; the steps fold to one line above it. Replay to see it again.",
    exhibits: [
      answer("wl", "Steps → pack"),
      answer("wc", "Chat · answered", "Its steps folded to one line above the answer."),
      answer("wo", "Chat · reopened", "\"Hide earlier steps\", the check on the last step."),
      answer("wf", "Hooks · stopped", "Reopened after a failure: open, the cross where it stopped."),
    ],
  },
  {
    id: "mid-run",
    label: "Mid-run",
    code: "PackAnswer · VideoRunning · VideoAnswerView",
    exhibits: [
      answer("p4", "Test all at 2 of 3", "Hook 1 sealed, hook 2 running, hook 3 waiting its turn."),
      answer("s4", "On one video, Testing 2 of 3", "Hook 1's number, hook 2 testing over its bar, hook 3 waiting."),
      answer("p8", "Video simulating", "The running dial; the clock from 0:41."),
      answer("p9b", "Video row loading", "The result card before its row is read."),
    ],
  },
  {
    id: "result-loading",
    label: "Result page loading",
    code: "TextResultView",
    exhibits: [{ kind: "result", id: "p7l", state: "p7l", label: "Hook result · loading" }],
  },
  {
    id: "primitives",
    label: "Placeholders",
    code: "Skeleton · Spinner",
    exhibits: [part("skeleton", "Skeleton rows"), part("spinner", "Spinner")],
  },
  {
    id: "screens",
    label: "Screens loading",
    code: "per-screen dev pages",
    note: "Whole screens inside the shell, at phone width. Each frame loads the app, so they load as you scroll.",
    exhibits: [
      frame("library-loading", "/dev/library?state=loading", "Library"),
      frame("discover-loading", "/dev/discover?state=loading", "Discover"),
      frame("creator-loading", "/dev/discover?state=creator-loading", "A creator's page"),
      frame("pull-running", "/dev/discover?state=pull-running", "A pull running"),
      frame("audience-loading", "/dev/audience?state=loading", "Audience"),
      frame("audience-building", "/dev/audience?state=building", "Audience · building"),
      frame("audience-reading", "/dev/audience?state=reading", "Audience · read again"),
      frame("you-loading", "/dev/you?state=loading", "You"),
      frame("settings-loading", "/dev/settings?state=loading", "Settings · plan"),
      frame("home-warming", "/dev/home?state=chats&remixes=warming", "Home · remixes warming"),
      frame("result-running", "/dev/result?fixture=middle&processing=1&elapsed=41", "Video result · running"),
    ],
  },
];

// ─── Sheets ─────────────────────────────────────────────────────────────────────────────────────

const SHEETS: GallerySection[] = [
  {
    id: "answer-sheets",
    label: "A row's sheet",
    code: "AnswerSheet · HookSheetBody · IdeaSheetBody",
    note: "What a pack's row opens. Bottom sheet on a phone, centred panel on a desk.",
    exhibits: [
      { kind: "sheet", id: "p6", state: "p6", label: "Hook · tested" },
      { kind: "sheet", id: "p6b", state: "p6b", label: "Hook · not tested" },
      { kind: "sheet", id: "p6i", state: "p6i", label: "Idea · built on a proven video" },
      { kind: "sheet", id: "s6", state: "s6", label: "Hook · on the run's video", note: "Built on with their opening; Test on your audience." },
      { kind: "sheet", id: "p6r", state: "p6r", label: "Hook · testing", note: "The ring, one wedge lit at a time; \"Testing\"." },
      { kind: "sheet", id: "p6f", state: "p6f", label: "Hook · couldn't test" },
    ],
  },
  {
    id: "field-sheets",
    label: "The field's sheets",
    code: "MoreSheet · AudienceSheet",
    note: "A popover standing on its button from 768 px; a bottom sheet below.",
    exhibits: [part("more-sheet", "More · the skill menu"), part("audience-sheet", "Audience")],
  },
  {
    id: "film-sheets",
    label: "How to film it",
    code: "FilmSheet · RemixFilmSheet",
    note: "Opened from its card: press \"How to film it\". Both in sections: Beat by beat, The shoot (and a remix's Why the original worked first); Copy plan beside the title.",
    exhibits: [answer("p10c", "Script's sheet"), answer("p11c", "Remix's sheet")],
  },
];

// ─── Field ──────────────────────────────────────────────────────────────────────────────────────

const FIELD: GallerySection[] = [
  {
    id: "field",
    label: "Message field",
    code: "ThreadField",
    note: "The thread's field on local state; nothing is sent. Type / for the slash menu.",
    exhibits: [
      part("field-rest", "At rest"),
      part("field-hooks", "A skill picked", "Hooks, with no price."),
      part("field-typed", "Typed"),
      part("field-simulate", "Simulate, waiting for a video"),
      part("field-brief", "With a hook brief", "The brief a card hands over to Simulate."),
      part("field-streaming", "Streaming", "Stop in place of Send."),
    ],
  },
];

// ─── Results ────────────────────────────────────────────────────────────────────────────────────

const RESULTS: GallerySection[] = [
  {
    id: "text-result",
    label: "A text's result",
    code: "TextResultView",
    exhibits: [
      { kind: "result", id: "p7", state: "p7", label: "Hook result" },
      { kind: "result", id: "p7n", state: "p7n", label: "Not found" },
    ],
  },
  {
    id: "video-result",
    label: "A video's result",
    code: "/dev/result",
    note: "The result page on recorded runs; pick one in Pages → Result, or see these.",
    exhibits: [
      frame("result-middle", "/dev/result?fixture=middle", "middle"),
      frame("result-plays-split", "/dev/result?fixture=plays-split", "plays-split", "Three plays, one far from the others."),
      frame("result-no-audience", "/dev/result?fixture=no-audience", "no-audience"),
    ],
  },
];

// ─── Funnel: the sign-up flow at /start, card by card ───────────────────────────────────────────

const FUNNEL: GallerySection[] = [
  {
    id: "platform",
    label: "Where the handle is",
    code: "PlatformCard",
    note: "Only when the landing's field could not tell (a bare @). Two equal answers, neither filled.",
    exhibits: [part("funnel-platform", "TikTok or Instagram")],
  },
  {
    id: "is-it-you",
    label: "Is it you",
    code: "IsItYouCard",
    note: "Their own account (a personal build) or a creator they look up to (a target build).",
    exhibits: [part("funnel-is-it-you", "Is @nia.tests you?")],
  },
  {
    id: "lens",
    label: "The goal",
    code: "LensCard",
    note: "The build starts with the answer.",
    exhibits: [part("funnel-lens", "Views or sales")],
  },
  {
    id: "building",
    label: "Building",
    code: "BuildingCard",
    note: "The account as the stream finds it, then the build's three steps, said for the path.",
    exhibits: [
      part("funnel-building-reading", "Before the account is found", "\"Reading @nia.tests…\" and the first step running."),
      part("funnel-building", "The account found", "Picture, name, followers, four covers; the second step running."),
      part("funnel-building-ours", "Failed on our side", "The route's sentence, Try again, Use a different handle."),
    ],
  },
  {
    id: "build-failed",
    label: "Build failed",
    code: "BuildFailedCard",
    note: "Ended with no audience and no sentence from the route: left past its time, refused, or its session refused twice.",
    exhibits: [part("funnel-build-failed", "No sentence")],
  },
  {
    id: "unreadable",
    label: "Couldn't read the account",
    code: "UnreadableCard",
    note: "Private, unknown or no posts: a creator's @ instead. The failed read made no audience, so the free build is still theirs.",
    exhibits: [part("funnel-unreadable", "A creator's handle instead")],
  },
  {
    id: "pay-first",
    label: "Pay first",
    code: "PayFirstCard",
    note: "Over the daily cap, or a second build after one that worked. One button; its words run to two or three lines on a phone.",
    exhibits: [
      part("funnel-pay-first-own", "Their own account"),
      part("funnel-pay-first-creator", "A creator's", "Names the creator's audience, never \"your audience\"."),
    ],
  },
  {
    id: "reveal",
    label: "The reveal",
    code: "LockedCard",
    note: "No card over the page: the audience page locks itself, and this one action sits under its ring. Drawn here alone.",
    exhibits: [
      part("funnel-locked-own", "Their own account"),
      part("funnel-locked-creator", "A creator's, after a failed payment", "The notice above the button."),
    ],
  },
  {
    id: "account",
    label: "Save your account",
    code: "AccountCard",
    note: "After paying, before anything else. Drawn only, nothing pressable: its buttons would change the signed-in account's email or link Google to it.",
    exhibits: [part("funnel-account", "The email step", "Continue with Google shows outside TikTok's, Instagram's and Threads' in-app browsers.")],
  },
  {
    id: "upload",
    label: "Upload",
    code: "UploadCard",
    note: "Drawn only, nothing pressable: a picked file would go to storage.",
    exhibits: [
      part("funnel-upload-creator", "The creator path", "Their first Test is a video they upload."),
      part("funnel-upload-latest", "Their latest post missing"),
    ],
  },
  {
    id: "testing",
    label: "The first Test",
    code: "TestingCard",
    exhibits: [
      part("funnel-testing", "Running", "Their latest post, played to the audience."),
      part("funnel-test-failed", "Didn't finish", "Try again, and an upload instead when the Test was of their latest post."),
    ],
  },
];

// ─── UI kit ─────────────────────────────────────────────────────────────────────────────────────

const KIT: GallerySection[] = [
  {
    id: "controls",
    label: "Controls",
    code: "Button · Chip · IconButton",
    exhibits: [
      part("buttons", "Buttons", "Five variants, four sizes. Primary is the neutral ink, never the accent."),
      part("chips", "Chips", "On the ground (36) and under a card (32); selected takes the action fill."),
      part("icon-buttons", "Icon buttons"),
      part("followups", "Follow-up chips", "The outlined row under an answer."),
    ],
  },
  {
    id: "gauges",
    label: "Gauges",
    code: "SmallGauge",
    exhibits: [
      part("gauges", "Small gauge", "Empty (Test), waiting, running, done."),
    ],
  },
  {
    id: "card",
    label: "Card anatomy",
    code: "AnswerCard · CardHeader · AnswerPrimary",
    exhibits: [
      part("card-anatomy", "A card", "Header, body, the one primary."),
      part("card-actions", "Card actions", "Copy and Save, round and quiet, each before and after."),
      part("folds", "Folds", "More, Show all / Show less, the jump button."),
      part("evidence", "Evidence row", "The videos a run is reading."),
    ],
  },
  {
    id: "chrome",
    label: "Phone chrome",
    code: "GlassButton · PlaceTopBar · PushedHeader · ScrollEdge",
    note: "The Claude app's top bars: glass pieces floating over the page, nothing behind them. Phone only in the app; drawn here at every width, each on a phone-wide piece of the page's ground.",
    exhibits: [
      part("glass-buttons", "Glass buttons", "One size, 44 round with a 22 glyph; no variants. On the ground, then over words."),
      part("place-top-bar", "A place's top bar", "The menu, the place's name in the middle, the place's own action at the right."),
      part("pushed-header", "Pushed header", "Back, the title in a glass pill, New chat."),
      part("scroll-edge", "Scroll edges", "The page dims and blurs under the header, and fades toward the docked field."),
    ],
  },
  {
    id: "marks",
    label: "Marks",
    code: "AudienceMark · PulseGlyph",
    exhibits: [part("marks", "Marks")],
  },
  {
    id: "icons",
    label: "Icons",
    code: "shell/icons · answer-icons · field-icons",
    exhibits: [part("icons", "Every icon")],
  },
  {
    id: "type",
    label: "Type",
    code: "--text-* roles",
    exhibits: [part("type", "Text roles")],
  },
  {
    id: "colors",
    label: "Colour",
    code: "--color-* (next look)",
    note: "The semantic tokens as this theme paints them, read from the page.",
    exhibits: [part("colors", "Tokens")],
  },
];

// ─── Pages: every state of every per-screen dev page ────────────────────────────────────────────

export interface PageGroup {
  id: string;
  label: string;
  /** The page's path. */
  path: `/dev/${string}`;
  /** The search param that picks the state. */
  param: "state" | "fixture";
  states: readonly string[];
  /** Read in `page.tsx`'s source by the drift guard: the names of the arrays these states must match. */
  source: { file: string; arrays: readonly string[] };
}

// Typed by each page's own state type, so a renamed state fails tsc; the drift guard checks none is missing.
const HOME_STATES: readonly DevHomeState[] = ["empty", "chats", "plain", "picked", "simulate", "noname", "unlimited", "audience"];
const LIBRARY_STATES: readonly DevLibraryState[] = ["chats", "loading", "empty", "drafts", "simulated", "saved", "search", "error"];
const DISCOVER_STATES: readonly (DevDiscoverState | DevVideoState | DevCollectionState | DevWatchlistState | DevPullState | DevCreatorState)[] = [
  "videos",
  "loading",
  "error",
  "filtered",
  "search",
  "nomatch",
  "collections",
  "collection-search",
  "offer",
  "offer-words",
  "offer-link",
  "video",
  "video-plain",
  "video-shaky",
  "video-gone",
  "collection",
  "collection-gone",
  "watchlist",
  "watchlist-empty",
  "watchlist-error",
  "pull-offer",
  "pull-running",
  "pull-done",
  "pull-empty",
  "pull-limit",
  "pull-failed",
  "creator",
  "creator-audience",
  "creator-fresh",
  "creator-reading",
  "creator-held",
  "creator-empty",
  "creator-long",
  "creator-gone",
  "creator-failed",
  "creator-loading",
  "creator-sheet",
];
const AUDIENCE_STATES: readonly DevAudienceState[] = [
  "own",
  "other",
  "described",
  "few",
  "bare",
  "not-default",
  "group",
  "menu",
  "read-again",
  "reading",
  "reading-thin",
  "reading-failed",
  "none",
  "loading",
  "failed",
  "new",
  "new-describe",
  "building",
  "slow",
  "thin",
  "build-failed",
  "overview",
  "overview-one",
  "compare",
  "compare-general",
];
const YOU_STATES: readonly DevYouState[] = ["loading", "empty", "full", "no-account", "read", "not-read", "read-no-account", "open", "failed", "signup"];
const SETTINGS_STATES: readonly DevSettingsState[] = [
  "paid",
  "none",
  "none-used",
  "trial",
  "cancelled",
  "pastdue",
  "studio",
  "usage",
  "usage-trial",
  "usage-full",
  "google",
  "noemail",
  "loading",
  "error",
  "delete-blocked",
  "delete-confirm",
  "delete-failed",
  "delete-whop",
];
const FIELD_STATES: readonly DevFieldState[] = ["rest", "hooks", "typed", "video", "simulate", "more", "streaming"];
/** /dev/result's recorded runs (its FIXTURES). */
const RESULT_FIXTURES = [
  "early",
  "middle",
  "opening",
  "leak",
  "holds",
  "ending",
  "no-groups",
  "no-audience",
  "plays-steady",
  "plays-split",
  "plays-talking",
  "plays-cohorts",
] as const;

export const PAGES: readonly PageGroup[] = [
  { id: "home", label: "Home", path: "/dev/home", param: "state", states: HOME_STATES, source: { file: "home/page.tsx", arrays: ["STATES"] } },
  { id: "library", label: "Library", path: "/dev/library", param: "state", states: LIBRARY_STATES, source: { file: "library/page.tsx", arrays: ["STATES"] } },
  {
    id: "discover",
    label: "Discover",
    path: "/dev/discover",
    param: "state",
    states: DISCOVER_STATES,
    source: { file: "discover/page.tsx", arrays: ["STATES", "VIDEO_STATES", "COLLECTION_STATES", "WATCHLIST_STATES", "PULL_STATES", "CREATOR_STATES"] },
  },
  { id: "audience", label: "Audience", path: "/dev/audience", param: "state", states: AUDIENCE_STATES, source: { file: "audience/page.tsx", arrays: ["STATES"] } },
  { id: "you", label: "You", path: "/dev/you", param: "state", states: YOU_STATES, source: { file: "you/page.tsx", arrays: ["STATES"] } },
  { id: "settings", label: "Settings", path: "/dev/settings", param: "state", states: SETTINGS_STATES, source: { file: "settings/page.tsx", arrays: ["STATES"] } },
  { id: "field", label: "Field", path: "/dev/field", param: "state", states: FIELD_STATES, source: { file: "field/page.tsx", arrays: ["STATES"] } },
  { id: "result", label: "Result", path: "/dev/result", param: "fixture", states: RESULT_FIXTURES, source: { file: "result/page.tsx", arrays: ["FIXTURES"] } },
];

export const pageHref = (group: PageGroup, state: string) => `${group.path}?${group.param}=${encodeURIComponent(state)}`;

// ─── The tabs ───────────────────────────────────────────────────────────────────────────────────

export const TABS: readonly GalleryTab[] = [
  {
    id: "overview",
    label: "Overview",
    blurb: "Everything in the gallery, by tab. Every exhibit mounts the real new-look component on fixtures; nothing here sends anything.",
    sections: [],
  },
  { id: "skills", label: "Skills", blurb: "Every answer a skill lands in the thread, done: the creator's ask, the card, the line under it and the follow-ups.", sections: SKILLS },
  { id: "loading", label: "Loading", blurb: "Every wait the creator sees: the thread's line and outlines, a pack landing, runs mid-flight, and whole screens loading.", sections: LOADING },
  { id: "sheets", label: "Sheets", blurb: "The sheets and popovers. Each opens on a press and closes as in the app (Escape, the scrim, the handle).", sections: SHEETS },
  { id: "field", label: "Field", blurb: "The message field in each state, docked as a thread docks it.", sections: FIELD },
  { id: "results", label: "Results", blurb: "The result pages a simulation opens.", sections: RESULTS },
  {
    id: "funnel",
    label: "Funnel",
    blurb:
      "The sign-up flow at /start, card by card, on @nia.tests: a sheet at the foot of the screen on a phone, a card in the middle on a desk, over the dimmed app. Nothing here sends. Not here: \"Unlocking your trial…\", which asks for the plan as it opens.",
    sections: FUNNEL,
  },
  { id: "kit", label: "UI kit", blurb: "The new look's parts on their own: controls, gauges, the card's anatomy, phone chrome, marks, icons, type and colour.", sections: KIT },
  { id: "pages", label: "Pages", blurb: "Every state of every screen's dev page. Pick one to see it in the frame, or open it alone.", sections: [] },
];

export const isTabId = (value: string): value is TabId => TABS.some((t) => t.id === value);

/** Every /dev/answers state the gallery shows, in any tab. */
export function answerStatesShown(): Set<DevAnswersState> {
  const shown = new Set<DevAnswersState>();
  for (const tab of TABS)
    for (const section of tab.sections)
      for (const e of section.exhibits) if ("state" in e) shown.add(e.state);
  return shown;
}
