"use client";

/**
 * Composer — the slim universal home composer (SHELL-02/03/04, D-18/D-21/D-22/D-24).
 *
 * Deliberately NOT ContentForm (RESEARCH Pitfall 5): no Score/Remix intent
 * selector, no Apollo model-tier picker, no 3-mode tab set, no Instagram URL
 * acceptance. (`content-form.tsx` was deleted 2026-08-14 — this composer had superseded it, and
 * its route `/analyze` had been a bare redirect since 2026-07-18. The contrast is kept because it
 * still says what this file refuses to become.) It reuses the validated sub-parts only:
 *   - VideoUpload (bare) for the `+` upload (its existing MP4/MOV + 200MB
 *     validation is the trust-boundary-adjacent UX check; the server re-validates).
 *   - A TikTok-or-Instagram client link check (D-21, `parseVideoLink`) shared with the
 *     server at /api/analyze. Client = fast UX reject; server = trust boundary.
 *   - The proven submit -> create -> navigate loop lifted from Board.tsx
 *     (L300-345) — the home is NOT the Konva board, so this replicates that
 *     flow instead of importing Board.
 *
 * Two layouts (D-24), one component: centered when no Simulation exists
 * (the empty home), bottom-pinned once a Simulation exists (the permalink
 * route). The position is exposed via `data-layout` and read off the route id
 * (mirroring ContentForm's isOnResultRoute = !!params.id). What renders ABOVE
 * the pinned composer is Phase 2; the active follow-up BEHAVIOR is Phase 5 —
 * here it is just the input + the active placeholder.
 *
 * IDEAS ROUTING (Plan 04, D-12/D-07, Pitfall 5):
 *   When activeTool === "idea", submit routes to the Ideas pipeline via
 *   useIdeasStream.start() instead of stream.start. CRITICAL: the Idea path
 *   MUST NOT set pendingSealRef.current = true and MUST NOT call stream.start —
 *   those are exclusive to the Test upload/URL paths so an Idea send never
 *   navigates to /analyze/[id] (T-03-13, WR-05).
 *   The platform chip (D-07) sets the first-class platform param on the Ideas request.
 *   Client-side URL relax for the idea tool is UX-only; the server route independently
 *   validates the ask (WARNING-5, T-03-15).
 *
 *   useIdeasStream drives IdeasThreadView rendered above the composer when active.
 */

import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type SetStateAction } from "react";
// CreditWallRefusal / isCreditWallRefusal went with `askAudience` (step 4) — it was the one
// caller here that had to distinguish "refused" from "failed" to avoid recording a dead ask.
import { reportCredit402 } from "@/lib/billing/credit-wall";
import { reportSession401, SESSION_EXPIRED_MESSAGE } from "@/lib/auth/session-expired";
import { runErrorCopy, runFailureCauseOf } from "@/lib/net/run-failure";
import { createPortal } from "react-dom";
import {
  OpenRoomContext,
  HookTestContext,
  HookWriteScriptContext,
  SimulateVideoContext,
  OutlierGridActionsContext,
} from "@/lib/hook-test-context";
import { InThreadInputContext } from "@/lib/in-thread-input-context";
import { FollowupContext, type FollowupHandler } from "@/lib/followup-context";
import { PlatformContext } from "@/lib/platform-context";
import { ScriptTestContext } from "@/lib/script-test-context";
import { RemixDevelopContext } from "@/lib/remix-develop-context";
import { RemixRefreshContext } from "@/lib/remix-refresh-context";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Plus, Square } from "lucide-react";
import { Paperclip, X as XIcon } from "@phosphor-icons/react";
import { nanoid } from "nanoid";
import dynamic from "next/dynamic";
import { cn } from "@/lib/utils";
import { HORIZONTAL_ENABLED } from "@/lib/flags/horizontal";
import { AMBIENT_V2_ENABLED } from "@/lib/flags/ambient-v2";
import { AmbientOverviewSheet } from "@/components/audience-lens/v2/AmbientOverviewSheet";
import { MOBILE_NAV_BAND } from "@/components/sidebar/Sidebar";
import { PHONE_BAND } from "@/components/shell/band";
import { isSealedSimSeal, type WireSimSealMap } from "@/lib/onboarding/verdict-seal";
import { queryKeys } from "@/lib/queries/query-keys";
import { youKeys } from "@/hooks/queries/use-you";
import {
  setActiveThreadCookie,
  getActiveThreadCookie,
  runChatIdFromCookie,
  newRunNonce,
  NEW_THREAD_SENTINEL,
} from "@/lib/threads/active-thread-cookie";
import { opensIntoThread } from "@/lib/threads/opens-into-thread";
import { ACCOUNT_READ_ASK } from "@/lib/threads/account-read-ask";
import { Button } from "@/components/ui/button";
import { VideoUpload } from "@/components/app/video-upload";
import { useAnalysisStream } from "@/hooks/queries/use-analysis-stream";
import { STREAM_TIMEOUT_ERROR } from "@/lib/engine/stream-errors";
import { useBoardStore } from "@/stores/board-store";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useToast } from "@/components/ui/toast";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useOnline } from "@/hooks/use-online";
import { useTurnChoice } from "@/hooks/use-turn-choice";
import { createClient } from "@/lib/supabase/client";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
import { firstRunHoldOn, holdLinkForFirstRun, holdUploadForFirstRun } from "@/lib/funnel-v3/held-test";
import {
  ComposerControls,
  Ico,
  UpwardPopover,
  SimModelSelector,
  SkillRows,
  SKILLS,
  SKILL_ICON,
  getSkill,
  isSkillVisible,
  type ToolId,
  type Intent,
  type SkillModel,
  type ExploreParams,
} from "./composer-controls";
// ── Composer v8 (CONCEPT_V8_ENABLED — platform concept Phase 1) ──────────────
import { CONCEPT_V8_ENABLED } from "@/lib/flags/concept-v8";
// ── The new look (NEW_LOOK_ENABLED — plan 2026-11-20, the thread field) ──────
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { rememberRunVideo } from "@/lib/result/run-video";
import { ThreadField } from "@/components/thread-next/thread-field";
import { MoreSheet, SKILL_MENU } from "@/components/thread-next/more-sheet";
import { AudienceSheet } from "@/components/thread-next/audience-sheet";
import { estimateNote } from "@/lib/thread-next/audience-choices";
import { SlashMenu, slashMatches } from "@/components/thread-next/slash-menu";
import {
  HOME_PLACEHOLDER_BY_TOOL,
  NEXT_PLACEHOLDER_BY_TOOL,
  fieldSkillLabel,
  videoPlaceholder,
} from "@/components/thread-next/field-copy";
import { HomeNext } from "@/components/home-next/home-next";
import { homeSkillOf } from "@/components/home-next/skill-chips";
// ── The editor's door (plan 2026-11-24-editor-screens-a, Task 16): new look only ──
import { sendToEditor, simulates, stageableVideo, videoSkillOf } from "@/components/editor/start-edit";
import { useEditOpen } from "@/components/editor/use-edit-open";
import { validateVideoFile } from "@/lib/video-file";
import { TextSimProvider } from "@/components/thread-next/text-sim";
import { VideoRunning } from "@/components/thread-next/video-running";
import { ThreadHeader } from "@/components/thread-next/thread-header";
import { JumpButton } from "@/components/thread-next/jump-button";
import { threadAudienceOf } from "@/lib/thread-next/thread-audience";
import { reloadedSeals } from "@/lib/thread-next/seal-reload";
import { takeScriptFrom } from "@/lib/thread-next/script-from";
import { takeRemixFrom, type RemixFrom } from "@/lib/thread-next/remix-from";
import { takeTestFrom, type TestFrom } from "@/lib/thread-next/test-from";
import { REMIX_PLATFORMS } from "@/lib/discover-next/remix";
import { useShellStore } from "@/stores/shell-store";
import { answerIsIn } from "@/lib/thread-next/answer-in";
import { hasResultCard } from "@/lib/thread-next/answer-parts";
import { tellChatStop } from "@/hooks/queries/tell-chat-stop";
import { subscribeLetGoRunsEnded } from "@/lib/thread-next/let-go-runs";
import { noteRunEndedHere, runEndedHere } from "@/lib/thread-next/runs-ended-here";
import { leaveRun, leftRunFor, subscribeLeftRuns, type LeftRun, type LeftRunSink } from "@/lib/thread-next/left-runs";
import { parseStoredRun, type RunStep, type StoredRun } from "@/lib/tools/run-steps";
import type { LeftRunHandoff } from "@/hooks/queries/use-let-go-run";
import { anySheetOpen, subscribeOpenSheets } from "@/lib/thread-next/open-sheets";
import { TurnOpsContext, type TurnOps } from "@/lib/thread-next/turn-ops-context";
import { chooseVersion, newestVersionOf, shownChoiceOf } from "@/lib/thread-next/turn-ops";
import { cleanThreadTitle, isSimulationTurn } from "@/lib/threads/title";
import { ScrollEdge } from "@/components/shell/glass";
import { shownThreadTitle } from "@/components/shell/use-thread-title";
import type { ThreadSummary } from "@/hooks/queries/use-threads";
import { SkillPill, SkillsPanel } from "./v8/skills-panel";
import { AudienceLensChip } from "./v8/audience-lens-chip";


import { useFireSim } from "./v8/use-fire-sim";
import { AudienceSheetV8 } from "./v8/audience-sheet";
import { ChipsRow } from "./v8/chips-row";
import { ArrivalV8 } from "./v8/arrival";
// ── Composer v8 Phase 2 (the shelf) ──────────────────────────────────────────
import { DropShelf } from "./v8/drop-shelf";
import { RemixCarousel } from "@/components/home-next/remix-carousel";
import { useLazyWarm } from "@/lib/surfaces/use-lazy-warm";
import type { LiveDropCard } from "@/lib/surfaces/live-cards";
import type { OutlierPick } from "@/lib/surfaces/outlier-picks";
import { usePlatformLens, LENS_LABEL, audienceProvenance } from "./v8/platform-lens";
import type { Platform } from "./platform-chip";
import { runPlatform } from "@/lib/run-platform";
import { GUIDE_KEY, readGuideApi } from "@/hooks/queries/use-guide";
import type { Audience } from "@/lib/audience/audience-types";
import { goalIntentToLens } from "@/lib/audience/intent-lens";
import { useIdeasStream } from "@/hooks/queries/use-ideas-stream";
import { useHooksStream } from "@/hooks/queries/use-hooks-stream";
import { useChatStream, type ChatStartOutcome } from "@/hooks/queries/use-chat-stream";
import { PersistedThreadStream, type LiveTurn } from "@/components/thread/persisted-thread-stream";
import { useActiveRun } from "@/components/app/home/use-active-run";
import type { ChatTurnKind } from "@/lib/tools/chat-followups";
import { useOutlierGridActions } from "@/components/app/home/use-outlier-grid-actions";
import { isChatAgentThread, lastQuestionOf, orderedAssistantBlocks, orderedTurns } from "@/components/app/home/rehydrate-thread";
import { ThreadIdContext } from "@/lib/save-provenance-context";
import type { RehydrateMessage, RehydrateTurn } from "@/components/app/home/rehydrate-thread";
import { useScriptStream } from "@/hooks/queries/use-script-stream";
import { useRemixStream } from "@/hooks/queries/use-remix-stream";
import { useExploreStream } from "@/hooks/queries/use-explore-stream";
import { useAccountReadStream } from "@/hooks/queries/use-account-read-stream";
import { ThreadLoadingSkeleton } from "@/components/thread/thread-loading";
import { ThreadShell, ThreadAssistantTurn, ThreadUserTurn } from "@/components/thread/thread-shell";
import { ProgressChecklist, type StageState } from "@/components/thread/progress-checklist";
import { SKILL_RUN_META } from "@/components/thread/run-capsule";
import { useTestRunStages } from "@/components/thread/use-test-run-stages";
import { useTestRunEvidence } from "@/components/thread/use-test-run-evidence";
import { SkillRunError } from "@/components/thread/run-notices";
import { Spinner } from "@/components/ui/spinner";
import { AudiencePresence, type AudiencePresenceProps } from "@/components/audience-lens/audience-presence";
import { AmbientOverviewRail } from "@/components/audience-lens/v2/AmbientOverviewRail";
import { AmbientStartHome } from "@/components/audience-lens/v2/AmbientStartHome";
import { SimulateDoorHost } from "@/components/audience-lens/v2/SimulateDoorHost";
import type { BroughtStimulus } from "@/components/audience-lens/v2/AmbientSimulate";
import { GENERAL_AUDIENCE } from "@/lib/audience/audience-repo";
import { BuildChooser } from "./build-chooser";
import { HomeStarter, HomeFirstRunDemo } from "./home-starter";
import { useAmbientFocus, type AmbientCardDescriptor } from "./use-ambient-focus";
import { useThreadAutoscroll } from "./use-thread-autoscroll";
import { buildAmbientDescriptors, resolveFocusDescriptor } from "./ambient-descriptors";
import { detectRefineIntent } from "@/lib/tools/refine";
// Stage B "one brain" — the client half of the lever (default OFF; see one-brain-flag.ts). It
// gates the two client behaviours the stage adds: card CTAs entering the agent loop instead of a
// pinned one-shot (B1), and chips carrying their pack as data (B2).
import { ONE_BRAIN_ENABLED } from "@/lib/tools/one-brain-flag";
// Video link client check (D-21, WR-01): a TikTok or Instagram video link (spec 2026-12-07 §2-C).
// parseVideoLink is the SHARED parser imported by BOTH the composer and the server /api/analyze
// route, so the fast UX reject can never drift from the server check.
import { parseVideoLink } from "@/lib/platform/video-link";
import { consumePendingUpload } from "@/lib/onboarding/pending-upload";
import type { Verb } from "@/lib/room-contract/types";
import { LAUNCH_PARAM } from "@/lib/room-contract/thread-launch";
import { resultHref } from "@/lib/result/href";

// Matches a canonical v1–v5 UUID. Used to gate the per-thread audience pin: only a
// real audience-row UUID (or null=General) may PATCH threads.active_audience_id (uuid
// column); virtual preset ids like "preset-growth" must never reach it (would 500).
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Seam 4 (THE-CONTRACT.md §3) — the verb a surface launch carries → the /home skill it lands
// on. Make defaults to Hooks (the first Make skill), Test to the real-video Read, Ask to the
// room chat. One default per verb; the full verb↔skill SSOT is VERB_BY_TOOL (composer-controls).
const LAUNCH_VERB_TOOL: Record<Verb, ToolId> = {
  Make: "hooks",
  Test: "test",
  Ask: "chat",
};

// Copy — UI-SPEC § Copywriting (all [UAT], lock at THEME-06).
/**
 * The quota wall, loaded ONLY when someone actually hits it.
 *
 * Statically imported, this pulls `CheckoutModal` → Whop Elements (`@whop/elements-react`)
 * into the bundle of /home — the app's hottest route — to render a dialog that appears when a
 * customer runs out of credits, i.e. almost never, and today literally never (enforcement is
 * off). Every visitor was paying to download a checkout embed they will not see.
 */
const ReadingLimitDialog = dynamic(
  () => import("@/components/app/reading-limit-dialog").then((m) => m.ReadingLimitDialog),
  { ssr: false }
);

const PLACEHOLDER_EMPTY = "Paste a TikTok or Instagram link or drop a video…";
const PLACEHOLDER_ACTIVE = "Ask about this simulation…";
const ERROR_NOT_A_VIDEO_LINK =
  "Paste a TikTok or Instagram video link, or upload the file.";
// WR-04 — Test upload pre-flight failures. These branches return BEFORE stream.start,
// so stream.phase never owns the error; without these the button just went dead-quiet.
const ERROR_SESSION_EXPIRED =
  "Your session expired. Refresh the page and sign in again to run this.";
const ERROR_UPLOAD_FAILED =
  "That upload didn't go through. Check your connection and try again.";

/**
 * The front door. The app used to open on `test`, so a brand-new thread greeted the creator
 * with "Paste a TikTok link or drop a video…" — a demand for an asset before they had said a
 * word, and the narrowest of the eight skills. Chat is the one skill that takes a plain
 * sentence, so it is the honest default; every other skill is one pick away.
 *
 * This is the fallback for a thread with nothing to restore from, too (see the rehydration
 * restore) — a new thread lands here, never on whatever the last thread happened to be.
 */
const DEFAULT_TOOL: ToolId = "chat";

/** Rows the v8 `/` menu omits — the default lane itself. Module-scope so the array identity
 *  is stable across renders. Legacy passes nothing and its menu is unchanged. */
const V8_SLASH_HIDDEN: readonly ToolId[] = [DEFAULT_TOOL];

// Placeholder copy per tool.
//
// ⚠️ THE PLACEHOLDER IS NOW THE PER-SKILL INSTRUCTION. The starter grid is the same six
// cards under every skill (THE STARTER CONTRACT), so it no longer teaches what the ARMED
// skill wants from you — this map is the only thing that does. Each line must therefore
// answer "what do I type here, and what happens if I don't?" in the creator's words. A
// vague placeholder ("Ask anything…") is now a dead end, not a small blemish.
const PLACEHOLDER_BY_TOOL: Record<ToolId, string> = {
  test: PLACEHOLDER_EMPTY,
  edit: "Add a raw take to edit…", // never shown: Edit is in no legacy menu (enabled: false)
  // Account takes NO input — the read resolves your own handle. Send runs it.
  account: "No input needed — press send and I'll read your latest posts…",
  idea: "A topic to build ideas around — or leave empty and I'll pick the angles…",
  hooks: "A topic to write hooks for — or leave empty and I'll pick the angles…",
  chat: "Ask about your niche, your audience, or an idea you're weighing…",
  script: "A topic to script — or leave empty to carry in the hook you picked…",
  remix: "Paste a TikTok or Instagram URL — I'll decode why it worked, then rebuild it as yours…",
  explore: "A niche or competitor to scan — or leave empty and I'll pull your niche…",
  // Not-yet-shipped skills (P11/P16) — render as disabled rows in the selector,
  // so these placeholders are never actually reached (kept for the Record contract).
  offer: "Describe a product, price, or positioning to validate…",
  ad: "Paste an ad concept to pre-flight, ROAS-framed…",
  // General verbs (P7 / UX-02) — surfaced only when a General audience is active.
  // The host wiring + per-skill submit semantics land in 07-04; until then the
  // default mode is "socials" so these placeholders are never reached, but the
  // widened ToolId Record contract requires them.
  profile: "Drop a chat or screenshot to build a SIM…",
  simulate: "Type a draft to run through your audience…",
  predict: "Describe a scenario for the analyst panel to read…",
};

// ── The new look's field (NEW_LOOK_ENABLED — plan 2026-11-20, the thread field) ──────────────
// Owner 2026-11-26: the new look's field never shows what a send costs. Every price the field, the
// "/" menu and More would print is null here (the parts print nothing for null); the balance stays
// where it is (sidebar, drawer, Home's phone badge) and the server still charges as before.
const NO_PRICE = (_tool?: ToolId): null => null;

// Where the field sits (reference `.scratch/next-look/part3/design/field-boxes.json`; the phone's
// values are the Claude app's since 2026-12-09): 8px from the phone's edges and 720 wide from 752 up;
// 8px above the bottom on the phone, 24 from md up.
// The thread's bottom reserve is the field's measured height (`--field-reserve`) plus that same
// space. Tailwind only builds class names it finds whole in the source, so the two are written
// out, not derived: the 8 and the 24 in both are pinned by the composer test "the dock and the
// reserve agree" (composer-next-field.flag-on.test.tsx).
// `z-[var(--z-sticky)]`: the thread scrolls under the dock, and parts of it are raised (a hooks card's
// score column is `relative z-[1]`); at `z-index: auto` the dock painted under them, so the rings
// drew over the field (walkthrough 2026-12-04). The sticky layer (200) stays under the sidebar (250),
// the phone's header band (250) and every menu, sheet and toast (400 up).
// `pt-5`: the phone's bottom edge starts 20 above the field (`EDGE_LEAD`), inside the dock's box.
const NEXT_DOCK =
  "pointer-events-none absolute inset-x-0 bottom-0 z-[var(--z-sticky)] pt-5 pb-[8px] md:pt-0 md:pb-[24px]";
// `relative`: "Go to the latest" is placed against it.
const NEXT_DOCK_COLUMN = "relative w-full max-w-[752px] mx-auto px-2 md:px-4";
const NEXT_THREAD_RESERVE = "pb-[calc(var(--field-reserve)+8px)] md:pb-[calc(var(--field-reserve)+24px)]";
// Keyboard focus (thread answers step 1, Task 7): a control reached by Tab scrolls clear of the docked
// field (its block plus the space under it, plus 12) and of the phone's header band, never under them.
const NEXT_THREAD_SCROLL_PAD =
  "scroll-pb-[calc(var(--field-reserve)+20px)] md:scroll-pb-[calc(var(--field-reserve)+36px)] scroll-pt-[var(--nav-pt)] md:scroll-pt-0";
// The room a sent turn takes (thread feel, step 1; persisted-thread-stream.tsx `TURN_ROOM`): the
// window's height less the field's block less this, so that with the turn's top taken 8 under the
// window's visible top its least height ends where the thread's visible part ends. On the phone the
// visible top is under the header band (`--nav-pt`, the region's top padding, which the shell's
// header covers) and the visible end is the space under the field (8) above the field's block;
// from md there is no band and that space is 24. Pinned against the dock's own space by the composer
// test "the room's trim".
const NEXT_THREAD_ROOM_TRIM = "[--thread-room-trim:calc(var(--nav-pt)+16px)] md:[--thread-room-trim:32px]";
// No ground under the docked field (owner 2026-12-09, "remove the background on the composer
// everywhere", as the Claude app): the thread passes under the field and shows beside and below it;
// on a phone the field is glass and shows it through itself, blurred. The solid base with its 24px
// fade that hid the thread there (thread answers step 1) is gone.
// The field at rest as drawn (96), until the first measurement lands.
const NEXT_FIELD_REST_HEIGHT = 96;
// Thread feel §4.6: how long the field shows its send arrow (off) while a stream that has its answer
// in still bills and closes (normally 3 to 4 s) before Stop comes back.
const FINISHING_STOP_MS = 8_000;
// Store a question as the open chat's message, for the skills whose route does not (USER_TURN_TOOLS),
// naming the run it starts when the thread can wait on it after a reload (new look; spec 2026-12-07
// §3.3b). `retry`: a remix or explore Retry, which stores no new question but starts the stored one's run
// again (plan decision 8). Fire-and-forget: the live turn draws it from `lastUserTurn` meanwhile.
function storeUserTurn(text: string, skill?: "remix" | "explore" | "test", retry?: boolean): void {
  void fetch("/api/threads/user-turn", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(skill ? { text, skill, ...(retry ? { retry: true } : {}) } : { text }),
  }).catch(() => {
    /* best-effort — a missed persist only loses the restored question bubble */
  });
}
// The run a client-stored question starts, named on its row (spec 2026-12-07 §3.3b).
const RUN_OF_TOOL: Partial<Record<ToolId, "remix" | "explore" | "test">> = { remix: "remix", explore: "explore", test: "test" };
// Thread depth (Task 2): the longest a follow-up tapped in those seconds waits for that stream to
// close and fold before it is sent anyway (a stream that hangs); set again while one of the look's
// sheets is open (Task 3, `onHeldFollowupDue`).
const HELD_FOLLOWUP_MAX_MS = 8_000;

/**
 * Does history hold a `turn-status` row naming `turnId` (turn durability, spec 2026-12-07 §4.3)? A
 * cut-off turn's row names it, as does the `resumed` marker and a stopped turn's row: the turn is in
 * history, with what it delivered.
 */
function historyNamesTurn(turns: readonly RehydrateTurn[], turnId: string): boolean {
  return turns.some((t) =>
    t.blocks.some((b) => b.type === "turn-status" && (b.props as { turnId?: unknown } | undefined)?.turnId === turnId),
  );
}

// A chat opened while its run still goes on, on the server (a creator who left mid-run and came
// back): its last stored message is the question, with no answer yet. For this long after the
// question was stored the run may still be going, so the chat shows the run's wait and is read
// again every `REOPENED_POLL_MS` until the answer is stored; past it, the question alone, as before.
// This is the legacy rule: a question with no run kept on it (flag off, or a row from before runs
// were kept), which can only tell the run is over by a message after it.
const REOPENED_WAIT_MS = 2 * 60_000;
// A simulation's turn (a dropped video's name, or a video link: `isSimulationTurn`) waits longer: a
// simulation runs 1 to 4 min, and its route's limit is 300 s. This is that limit plus a margin.
// New look (live sample D1, 2026-12-08): a question whose run is kept on it waits this long too, from
// the run's own start. Such a run says when it is over (`ended`), so the window is only the safety net
// for a run whose end is never stored: a chat turn took 133 s live, and its soft deadline is 270 s.
const REOPENED_SIM_WAIT_MS = 5 * 60_000;
const REOPENED_POLL_MS = 3_000;
// After a Stop from a reopened chat turn (live sample D2), the reads that wait for the server to store
// the turn's end (its stop flag is read every 2 s, then the turn saves what it delivered) before the
// turn goes into history as read.
const REOPENED_STOP_READS = 5;
/**
 * The reopened chat's wait (see `REOPENED_WAIT_MS`): the chat it is for, the question's turn (taken out
 * of history while it waits, so the live turn draws it once with the wait under it) with the answer rows
 * stored so far, until when, when its run began (the run kept on the question, else the question's own
 * time), and that run as kept on the question row (new look; spec 2026-12-07 §4, fix B), refreshed by
 * each read. `id` names the wait across those reads; `questionId` is the question's row, so a read can
 * tell a newer question from it. `stopped` counts the reads since this tab stopped its turn (D2), or is
 * null.
 */
type ReopenedWait = {
  id: number;
  threadId: string;
  questionId: string | null;
  turn: RehydrateTurn;
  until: number;
  startedAt: number;
  run: StoredRun | null;
  stopped: number | null;
};
let reopenedWaitIds = 0;
/**
 * Does this run go on past its first answer row, and say when it is over (`ended: "done"`)? Every run kept
 * on a question does but the video test's: its route keeps no steps and never stores its end, so its
 * wait ends at its card, as the legacy rule's does.
 */
function waitsPastAnswers(run: StoredRun | null): run is StoredRun {
  return run !== null && run.skill !== "test";
}
/**
 * The wait after a read of its own chat: the same wait when nothing changed, a refreshed one while its
 * run goes on, or null when it is over (the read then goes on screen):
 * - a newer question than the wait's: over;
 * - new look, a run kept on the question (live sample D1): over once it has `ended` (done, or failed),
 *   else its steps and the turn's rows so far, read again, however many rows are stored;
 * - else (the legacy rule): over at the first message after the question.
 * After a Stop from here, over too once `REOPENED_STOP_READS` reads have not brought the end.
 */
function reopenedWaitAfterRead(wait: ReopenedWait, messages: RehydrateMessage[], now: number): ReopenedWait | null {
  // Flag off, exactly as before: on while the chat's last message is a question.
  if (!NEW_LOOK_ENABLED) return messages[messages.length - 1]?.role === "user" ? wait : null;
  const question = lastQuestionOf(messages);
  if (!question) return null;
  // By its row; a row read without an id (never, from GET /api/threads/open) by its words.
  const same =
    wait.questionId !== null && question.message.id !== undefined
      ? question.message.id === wait.questionId
      : questionTextOf(question.message) === wait.turn.userTurn;
  if (!same) return null;
  const run = parseStoredRun(question.message.run);
  if (run?.ended) return null;
  const stopped = wait.stopped === null ? null : wait.stopped + 1;
  if (stopped !== null && stopped >= REOPENED_STOP_READS) return null;
  if (waitsPastAnswers(run)) {
    const turns = orderedTurns(messages);
    // When the kept run began, as this clock reads it (a stored time ahead of it counts as now).
    const startedAt = Math.min(Date.parse(run.startedAt), now);
    return {
      ...wait,
      run,
      turn: turns[turns.length - 1] ?? wait.turn,
      startedAt,
      // A wait begun by the legacy rule (the run not kept yet when the chat opened) gets the kept run's window.
      until: Math.max(wait.until, startedAt + REOPENED_SIM_WAIT_MS),
      stopped,
    };
  }
  if (question.index < messages.length - 1) return null;
  if (!run && stopped === null) return wait;
  return { ...wait, ...(run ? { run } : {}), stopped };
}
/** A question row's words, as `orderedTurns` reads them. */
function questionTextOf(message: RehydrateMessage): string | null {
  const text = (message.blocks ?? []).find((b) => b.type === "markdown")?.props as { text?: unknown } | undefined;
  return typeof text?.text === "string" ? text.text : null;
}
/** A reopened run's skill, as stored on its question, in the thread's display namespace; anything else waits as a chat. */
const TURN_KINDS: ReadonlySet<string> = new Set<ChatTurnKind>(["chat", "ideas", "hooks", "script", "remix", "explore", "account", "test", "predict", "profile", "read"]);
function turnKindOf(skill: string | null | undefined): ChatTurnKind {
  return skill && TURN_KINDS.has(skill) ? (skill as ChatTurnKind) : "chat";
}
/** No steps: one array, so a reopened wait without any does not draw a new one each render. */
const NO_STEPS: readonly RunStep[] = [];
/**
 * A reopened run whose result cards are stored (live sample D1): its cards are in, as a live run's are once
 * every stage it reported is done (`answerIsIn`), though the run goes on. A reopened run has no stages of
 * its own to report; this one says only that, and names nothing the turn draws.
 */
const REOPENED_CARDS_IN: StageState[] = [{ name: "stored", status: "done" }];
// A chat run that ended stopped or cut off is read into history (final review 2026-12-08): at most this many
// reads, this far apart, until one names its turn. A Stop's rows land a moment after the abort.
const ENDED_EARLY_READS = 3;
const ENDED_EARLY_READ_GAP_MS = 1_500;
// The new look's short placeholders: `@/components/thread-next/field-copy` (shared with /dev/field).

// ── Evidence-drop affordance (D-07 / 05-UI-SPEC Surface 3) ───────────────────
// A MINIMAL, ADDITIVE "drop a chat / screenshot" control on the existing composer.
// It stages a single file (.txt/.md / image / short video — D-09) and POSTs it as
// the evidence stimulus to /api/tools/profile (built in 05-04). The creator (Socials)
// path stays byte-identical — this is a sibling flow, never a rewrite of the field
// /tool selector / submit handlers. Copy is verbatim from the UI-SPEC copywriting contract.
const EVIDENCE_ACCEPT = ".txt,.md,text/plain,text/markdown,image/*,video/*";
const EVIDENCE_ATTACH_LABEL = "Attach a chat or screenshot";
const EVIDENCE_DROP_HINT = "Drop a chat export, screenshot, or short clip";
const EVIDENCE_UNSUPPORTED =
  "That file type isn't supported. Use a .txt or .md file, an image, or a short video.";
const EVIDENCE_RUN_FAILED =
  "That read didn't come through. Try again, or share a bit more of the conversation.";

type EvidenceKind = "file_text" | "image" | "video";

// Map a staged file to its /api/tools/profile evidence kind. .docx/.pdf (and any
// other type) → null (the inline-rejected, D-09). The server re-validates — this
// client check is convenience UX, never the trust boundary (T-05-18).
function classifyEvidence(file: File): EvidenceKind | null {
  const name = file.name.toLowerCase();
  const type = file.type;
  if (name.endsWith(".txt") || name.endsWith(".md") || type === "text/plain" || type === "text/markdown") {
    return "file_text";
  }
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  return null;
}

// Read a file to a bare base64 string (strip the data: URL prefix) so file_text/image
// evidence rides the application/json profile body (mirrors the route's base64 contract).
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("read failed"));
        return;
      }
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

export interface ComposerProps {
  className?: string;
  /** Called whenever the thread-content presence changes (ideas or hooks cards exist/disappear).
   *  Parent (HomePageLayout) uses this to switch between centered and full-height layout. */
  onThreadChange?: (hasThread: boolean) => void;
  /** A skill has been armed from the v2 Start grid — opens the audience rail. */
  onEngagedChange?: (engaged: boolean) => void;
  /** Called when conversation content exists (blocks, streaming, or a submitted turn).
   *  Parent uses this to hide the empty-state welcome hero. */
  onConversationChange?: (hasConversation: boolean) => void;
  /** Called while a thread-switch is rehydrating (A1). Parent keeps the thread shell
   *  mounted + suppresses the welcome hero during the load gap so the layout never
   *  collapses to the centered serif hero between threads. */
  onRehydratingChange?: (rehydrating: boolean) => void;
  /** P2 (A2a) — the desktop RIGHT-RAIL host owned by HomePageLayout. When present (≥xl, thread
   *  mode) the audience room re-parents OUT of the bottom dock and is PORTALED here (state stays
   *  in the composer; only the DOM owner changes). Null/absent ⇒ the dock keeps the room (the
   *  <xl header path lands in A2b). Exactly one AmbientRoom mounts either way. */
  railHost?: HTMLElement | null;
}

export function Composer({ className, onThreadChange, onEngagedChange, onConversationChange, onRehydratingChange, railHost = null }: ComposerProps) {
  const router = useRouter();
  // The editor (plan 2026-11-24-editor-screens-a): whether it is open to this account (asked under the new look only), the
  // field's video picker, which Home's Edit card clicks inside its own tap, and a send to the editor in flight. Its own flag,
  // not `submitting`: that one is the video test's upload, and shows its running card in a chat whose last run was a Simulate.
  const editOpen = useEditOpen();
  const videoPickerRef = useRef<HTMLInputElement | null>(null);
  const [openingEdit, setOpeningEdit] = useState(false);
  const { toast } = useToast();
  const reducedMotion = usePrefersReducedMotion();
  // P2 (A2a): ≥xl the room lives in HomePageLayout's rail, not the dock. useMediaQuery is SSR-safe
  // (false until mounted) + railHost is null until the aside mounts, so the portal only engages
  // post-mount on a wide thread view; every other state keeps the dock room byte-identical.
  const isXl = useMediaQuery("(min-width: 1280px)");
  const useRail = isXl && railHost != null;
  // The audience presence docks above the composer as a peek→bloom card — EXCEPT ≥xl in thread
  // mode, where P2 (A2a) re-parents it into HomePageLayout's persistent right rail (portaled; see
  // `useRail`). The dock room and the rail room are mutually exclusive on the same `useRail` flag,
  // so exactly ONE AmbientRoom ever mounts — never a hidden second one running its timers.
  // (The <xl header path lands in A2b; until then <xl keeps the dock peek unchanged.)

  // Layout signal: does a Simulation exist? Mirrors ContentForm L158.
  const params = useParams();
  const hasSimulation =
    !!params && typeof (params as { id?: unknown }).id === "string";
  const layout = hasSimulation ? "pinned" : "centered";

  const stream = useAnalysisStream();

  // ── The armed skill, and the skill that RAN ────────────────────────────────
  //
  // TWO pieces of state, because they answer two different questions and one variable
  // answering both is what made the one-shot dangerous to build.
  //
  //   activeTool  — what the NEXT send will do. The submit router, the placeholder, the
  //                 model tier, the Start tile highlight, the armed indicator.
  //   runningTool — what the LAST send actually did. Everything keyed on the run that is
  //                 on screen: the Test progress spine + failure turn, the Room Rewrite
  //                 CTA and its reseed. Survives the revert; restored on reload from the
  //                 thread's own last card.
  //
  // ⚠️ THE ONE-SHOT (Lane 2 step 5). A skill is armed for exactly ONE send: `armFired()`
  // inside handleSubmit puts activeTool back to chat the moment a run is actually
  // dispatched. With the skill pill gone there is no chip to un-arm yourself with, so an
  // arm that outlived its run would be a trap — reload into a thread of hook cards and
  // every plain sentence you typed would silently buy another hooks pack.
  //
  // Reverting on SUBMIT, not on completion, is deliberate: a run that FAILS leaves nothing
  // armed either, and its retry re-arms explicitly (`handleSubmit("test")`), so a retry can
  // never fire the wrong skill. And a branch that BAILS before dispatching (the General-verb
  // audience gate, an expired session, a failed upload) never calls armFired at all, so the
  // creator keeps their arm and can just press send again.
  //
  // NOTE: arming is NOT a submit; it MUST NEVER arm pendingSealRef (Pitfall #5).
  const [activeTool, setActiveTool] = useState<ToolId>(DEFAULT_TOOL);
  const [runningTool, setRunningTool] = useState<ToolId | null>(null);
  // Has a run been DISPATCHED in this thread since mount/switch? The rehydration below seeds
  // `runningTool` from the thread's last persisted card, and that fetch is a round-trip — so
  // without this it lands AFTER a run the creator started in the meantime and overwrites it
  // with whatever the thread used to hold (null, on a fresh thread). Caught by the Test
  // failure-turn suite the moment the seed was added: a funnel visitor's dead run rendered
  // NOTHING, because the reload had just wiped the `runningTool === "test"` the run had set.
  const hasDispatchedRunRef = useRef(false);
  // Every real dispatch goes through here, so the guard can never be set in one place and
  // forgotten in another. `armFired` (handleSubmit) and the card-chain handoffs all call it.
  const noteRun = useCallback((tool: ToolId) => {
    hasDispatchedRunRef.current = true;
    setRunningTool(tool);
  }, []);
  // SIM-1 tier picker — defaults from the armed skill; creator override persists until
  // the skill changes. UI-only for now (routing still skill-driven).
  const [selectedModel, setSelectedModel] = useState<SkillModel>("Flash");
  // Tracks whether the creator has manually picked a tool this mount. Guards the
  // open-thread rehydration's activeTool RESTORE (below) so it never overrides a
  // deliberate pick made while the GET /api/threads/open fetch was in flight.
  const hasUserSelectedToolRef = useRef(false);
  // Tracks whether the creator has picked an audience this mount. Guards the mount-time
  // seed of selectedAudienceId from the user-level last-used audience (the audiences fetch
  // below) so a deliberate pick made while that fetch was in flight always wins.
  const hasUserSelectedAudienceRef = useRef(false);
  // Seam 4 — one-shot guard for the launch-seed inlet (below): a surface handoff
  // (/home?v=…&seed=…&run=1) is consumed exactly once per mount.
  const seedConsumedRef = useRef(false);
  // Armed by the seed inlet when the launched verb is runnable + run=1; a separate effect
  // fires the skill once the seeded field + tool have committed (so handleSubmit reads them).
  const [pendingAutoRun, setPendingAutoRun] = useState(false);
  // Evidence-drop file input (D-07) — declared here (ahead of the rest of the
  // evidence state) so handleUserSelectTool can open the Profile evidence picker
  // within the user-gesture call stack (a file input .click() must ride a real
  // user gesture; an effect can't open it). The input itself is rendered below.
  const evidenceInputRef = useRef<HTMLInputElement | null>(null);
  // Whether the Test upload drop zone is revealed. Test ABSORBS upload (v6 — §3.5): the
  // zone shows when the creator INTENTIONALLY enters Test (picks the verb, or a hook /
  // script "Test full →" handoff) — NOT on the bare default, so the empty home stays a
  // clean topic composer (the prototype's default). A staged file also forces it visible.
  const [showUpload, setShowUpload] = useState(false);
  // Wrap every USER-initiated tool pick (slash menu + chip picker) so the restore
  // guard above flips. Programmatic switches (handoffs, refine) intentionally do NOT
  // flip it — they are not the creator choosing where to land on reload.
  const handleUserSelectTool = useCallback((id: ToolId) => {
    hasUserSelectedToolRef.current = true;
    setActiveTool(id);
    // Test absorbs upload (v6): reveal the drop zone when Test is explicitly chosen;
    // hide it for any other verb so the clean field-only composer returns.
    setShowUpload(id === "test");
    // ── Profile (07-04 / D-07): General "Profile" is NOT a topic submit ─────────
    // Selecting Profile opens the existing evidence-drop affordance (drop a chat /
    // screenshot / clip → POST /api/tools/profile) instead of arming the topic field.
    // This runs inside the menu/slash click gesture, so the file picker is allowed.
    if (id === "profile") {
      evidenceInputRef.current?.click();
    }
  }, []);

  // Ambient v2 Start (④) home: its own composer row seeds the field + arms the one-shot auto-run,
  // so a Start submit fires the armed skill through the SAME handleSubmit path as the legacy field.
  const seedAndRun = useCallback((text: string) => {
    const t = text.trim();
    if (t.length === 0) return;
    setUrl(t);
    setPendingAutoRun(true);
  }, []);

  // Ambient v2 Start (④, option B): picking a skill from the default grid ARMS the tool AND drops the
  // creator into the thread composer to write the topic — `startEngaged` swaps the grid → the field.
  const [startEngaged, setStartEngaged] = useState(false);
  // Ambient v2 Phase D/C: sealed-sim results for the open thread (trimmed concept text → the full
  // seal: measured would-stop % + the Phase-C population/personas depth), rehydrated from
  // `threads.sim_seals` so BOTH the v2 Overview seal AND the audience-depth drill survive a reload.
  // WireSimSealMap, not SimSealMap: this branch seals the sim verdict SERVER-side, so what the
  // client holds is the WIRE shape with the verdict withheld until it is paid for.
  const [persistedSimSeals, setPersistedSimSeals] = useState<WireSimSealMap>({});
  // The Start grid hands back a tile id as a plain string. It used to be CAST — `id as ToolId` —
  // which is how a one-character typo (`ideas` for `idea`) armed a tool no branch matched and
  // dropped the creator into handleSubmit's final else: the paid SIM-1 Max video Test (F-017).
  // A cast cannot fail, so tsc never saw it and the pill happily read "Ideas" the whole time.
  // Validate against the SKILLS registry instead: an unknown id now arms NOTHING, so the worst a
  // future tile typo can do is make its tile inert — never spend a creator's money on the wrong skill.
  const pickStartSkill = useCallback(
    (id: string) => {
      const skill = SKILLS.find((s) => s.id === id);
      if (!skill) return;
      handleUserSelectTool(skill.id);
      setStartEngaged(true);
    },
    [handleUserSelectTool],
  );

  // Reset model tier when the armed skill changes (skill is SSOT for default).
  useEffect(() => {
    setSelectedModel(getSkill(activeTool).model);
  }, [activeTool]);

  // ── Audience + intent state (UX-01) ────────────────────────────────────────
  // Audience is the shared substrate across skills (the moat). Platform is no
  // longer a separate control — it is DERIVED from the selected audience
  // (each audience carries its platform); General → tiktok default (D-07).
  // Intent (grow ⇄ sell) is the per-run reaction LENS (GAP-C2 / §P.10): defaulted from the
  // active audience's goal_intent (4→2) and sent to the skill routes, where it re-frames the
  // SIM verdict (sell → buying lens) for a calibrated audience. General → no-op.
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [selectedAudienceId, setSelectedAudienceId] = useState<string | null>(null); // null = General
  // The current audience (2026-12-11): an open chat shows its OWN pinned audience; Home, a new chat and
  // a chat with no pin show the creator's last-used one. `lastUsedAudienceIdRef`: that last-used id (the
  // audiences fetch seeds it, a pick sets it). `threadPinRef`: the pin the open-thread read applied
  // (undefined until a read applies one, null for no pin / no chat). `audiencePicksRef` counts picks, so
  // a read that started before a pick never overrides it (and every later chat switch still applies).
  const lastUsedAudienceIdRef = useRef<string | null>(null);
  const threadPinRef = useRef<string | null | undefined>(undefined);
  const audiencePicksRef = useRef(0);
  // ── Build-an-audience chooser (UX-04 / D-03 / D-08) ─────────────────────────
  // The picker's `+ Build an audience` row (07-02 onBuildAudience) opens this S3 chooser.
  const [buildOpen, setBuildOpen] = useState(false);

  // ── Audience PRESENCE panel state (P13, redesigned 2026-06-21; mode killed 2026-07-18) ─────
  // `roomExpanded` is PURELY VISUAL: it blooms the dock peek (empty/permalink) and expands the
  // <xl header sheet — nothing more. It used to be `audienceOpen`, a fused flag that ALSO put
  // the composer field into a hidden "ask the room" input MODE. That mode died in 07-18, when
  // it became the explicit `ask` VERB; the verb itself died on 2026-07-28 (owner call, Lane 2
  // step 4 — see the deleted SKILLS entry in composer-controls.tsx for why). Nothing routes
  // the composer field at the room any more: the room's own armed sim is the one door, and
  // `/api/tools/react` keeps its price through that door. The rail (≥xl) ignores this flag
  // entirely (persistent, in-flow), so it's only the dock + header that read it.
  const [roomExpanded, setRoomExpanded] = useState(false);
  // True while the presence was opened by a card's "See the room →" (a targeted single-card
  // entry) → the Room drills straight into that card instead of the ranked overview. Reset on
  // close so the next plain tab-tap opens the overview (the default bloom).
  const [roomDrill, setRoomDrill] = useState(false);
  // Wrap the expand/collapse setter so collapsing always clears the drill intent.
  const handleRoomExpandedChange = useCallback((next: boolean) => {
    setRoomExpanded(next);
    if (!next) setRoomDrill(false);
  }, []);

  const selectedAudience = audiences.find((a) => a.id === selectedAudienceId) ?? null;
  // ── v8 composer state (CONCEPT_V8_ENABLED) ─────────────────────────────────
  const [skillsPanelOpen, setSkillsPanelOpen] = useState(false);
  const [audienceSheetOpen, setAudienceSheetOpen] = useState(false);
  // New look: the field's More sheet (it replaces the skill pill + skills panel). Unused flag-off.
  const [moreOpen, setMoreOpen] = useState(false);
  // The example chips' "More ▸": the skills panel. Under the new look Home's cards are the skills and
  // the field's own More (and Home's "More skills") opens the More sheet. The chips' other mounts are
  // Branch B's, which renders whenever the composer is not in thread mode: with a route id (never:
  // the composer is mounted on /home alone) or, with AMBIENT_V2 off, for the empty /home itself (not
  // run under the new look; HomePageLayout does not lay out Home then either).
  const openChipsMore = () => setSkillsPanelOpen(true);
  const skillPillRef = useRef<HTMLButtonElement | null>(null);
  // Anchors the v8 slash-menu portal to the field block (see the slash-menu mount).
  const slashAnchorRef = useRef<HTMLDivElement | null>(null);
  const {
    lens: platformLens,
    setLens: setPlatformLens,
    note: lensNote,
  } = usePlatformLens(selectedAudience);
  // The RESOLVED audience: `selectedAudienceId === null` means the General default (a virtual
  // constant absent from the `audiences` rows), so `selectedAudience` is null there. Fall back to
  // GENERAL_AUDIENCE so surfaces that need a concrete audience (the Ambient v2 Start/Overview) always
  // have one — mirrors how AudiencePresence treats a null audience as General internally.
  const effectiveAudience = selectedAudience ?? GENERAL_AUDIENCE;
  // Sent as the first-class platform param to the skill routes.
  // v8: platform is a RUN LENS (next-run-only — read at submit time), decoupled from the
  // audience (audiences.platform = provenance). Legacy: derived from the audience (D-07).
  // The platform the creator picked at /start (`target_platforms`), from the guide's own read: the
  // shell keeps that query loaded under the new look, and this only listens to it (no request of its
  // own). It stands in where the audience names no platform (General, a described audience), which
  // used to mean TikTok for everyone. See run-platform.ts.
  const profilePlatforms = useQuery({ queryKey: GUIDE_KEY, queryFn: readGuideApi, enabled: false }).data?.platforms;
  const platform: Platform = CONCEPT_V8_ENABLED
    ? platformLens
    : runPlatform(selectedAudience?.platform, profilePlatforms);

  // The v8 report state is GONE (owner ruling 2026-08-11): with the rail restored, `roomExpanded`
  // is once again the ROOM's one open flag on both flags, and the room renders its own verdicts —
  // there is no second subject to track and no pending id to promote into a separate surface.
  const { watching: simWatching, snapshots: simSnapshots, fireSim: fireCardSim } = useFireSim();

  // (The drop-card meter→room door died with the 2026-08-10 ruling — drops arrive unscored.
  //  The in-thread card doors below are the only remaining callers of `openRoomForCard`.)

  // Task C (v6): intent is a PROPERTY OF THE AUDIENCE's goal (goal_intent → grow/sell lens),
  // never a per-run composer toggle (the Grow/Sell control retired — THE-ROOM-HANDOFF §3.5).
  // Switching audience swaps the lens automatically. Still sent to the skill routes (a calibrated
  // audience re-frames the SIM verdict; General → no-op).
  const intent: Intent = goalIntentToLens(selectedAudience?.goal_intent ?? null);

  // ── Open thread id (07-05 — D-04 per-thread pin for AudienceChip) ───────────
  // Captured on mount from GET /api/threads/open (returns threadId).
  // Null before first thread is created (first Ideas/Hooks send creates it).
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  // New look: the open thread, for the async seal reloads below (a callback that awaits a read sees
  // the thread that is open when the read returns, not the one it closed over).
  const openThreadIdRef = useRef<string | null>(null);
  useEffect(() => {
    openThreadIdRef.current = openThreadId;
  }, [openThreadId]);

  // Keep the newest turn in view. Keyed on the open thread so switching threads always lands on
  // the latest turn rather than inheriting a pin the creator released in the previous one.
  //
  // Declared HERE, immediately after `openThreadId` (its only input), rather than beside the
  // thread render — the in-thread card handoffs below (`handleWriteScript`, `handleDevelopRemix`)
  // FIRE runs and must re-pin, and a `const` read from a callback defined above its declaration
  // is a TDZ throw, not a stale closure.
  const {
    registerScrollRegion,
    scrollThreadToBottom,
    anchorNextTurn,
    settle,
    scrollToLatest,
    hiddenBelow,
    isPinned,
    // New look (thread feel, step 1): a turn sent in this visit of this chat takes the room under it
    // (`PersistedThreadStream` `anchored`). Kept by the hook, which knows whether the send's turn
    // ever came: a send that bailed leaves nothing, a thread switch clears it.
    anchored,
    // A new chat's first send gives it its id (`ensureThreadForSend`): announced, so the hook keeps
    // that send's arm and room rather than taking the id for a switch.
    expectNewThread,
    // A video send whose turn goes away before its run starts (a refused upload) leaves no room.
    releaseSend,
  } = useThreadAutoscroll(openThreadId);
  // New look: the number of the last send whose turn is the live turn, and of the last whose turn
  // is the composer's tail (the video run). The stream stamps each slot with its own number, so a
  // send marks only the element its turn is in: a video sent with an answer still in the live slot
  // leaves that answer as it was (not re-mounted, and never taken for the video's turn).
  const [sendSeqs, setSendSeqs] = useState({ live: 0, tail: 0 });
  // New look: a run is starting now, its turn in `slot`. Called in the same synchronous block as the
  // run's start (after every await), so the send's number, its question and the run's own reset and
  // start land in ONE render: the slot's element with the new number already holds the new run. A
  // send that bails before its start never arms: nothing is stamped, re-mounted or anchored, and
  // the re-pin at the top of `handleSubmit` leaves the view at the end, as before. Flag off: nothing.
  const armSentTurn = useCallback(
    (slot: "live" | "tail") => {
      if (!NEW_LOOK_ENABLED) return;
      const seq = anchorNextTurn();
      setSendSeqs((s) => ({ ...s, [slot]: seq }));
    },
    [anchorNextTurn],
  );
  // A send shows its result, for the senders that start their run at once (a card's script, a
  // chip). Flag off: re-pin and follow the end, as before. New look: the turn it sends goes to the
  // top of the window and stays there while its answer grows under it (spec 2026-11-25 §4.1).
  const showSentTurn = useCallback(() => {
    if (NEW_LOOK_ENABLED) armSentTurn("live");
    else scrollThreadToBottom();
  }, [scrollThreadToBottom, armSentTurn]);

  // New look (thread depth, Task 2): a follow-up fired from inside the thread (a card's or a sheet's
  // script, a chip) while the last answer's stream is still open with its answer in (the field's
  // `finishing`, `finishingNow` below). Sent then, its `chat.start` aborts that stream, and the chat
  // route stores a run's cards only once its loop has returned, so they land after the new question:
  // the pack left the screen, then came back under the script's ask, after a reload too. So it is
  // held: nothing sent, nothing reset, the open stream left alone; the field shows Stop. It goes
  // once that stream has closed and its run has folded into the thread (the release effect, after the
  // folds), as it would have at the tap: its turn shown and armed then, with its run's start. At the
  // latest `HELD_FOLLOWUP_MAX_MS` after the tap (a stream that hangs), as before, unless one of the
  // look's sheets is open then (`onHeldFollowupDue`). The last one tapped wins; Stop and leaving the
  // chat drop it. Flag off: never held, sent at once as before.
  const heldFollowupRef = useRef<(() => void) | null>(null);
  const heldFollowupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [followupHeld, setFollowupHeld] = useState(false);
  // The field is finishing, and a finished run's fold is still reading the thread, for the handlers
  // declared above `finishingNow` and `foldPending` (kept by a layout effect there).
  const finishingRef = useRef(false);
  const foldPendingRef = useRef(false);
  const dropHeldFollowup = useCallback(() => {
    heldFollowupRef.current = null;
    if (heldFollowupTimerRef.current !== null) clearTimeout(heldFollowupTimerRef.current);
    heldFollowupTimerRef.current = null;
    setFollowupHeld(false);
  }, []);
  const fireHeldFollowup = useCallback(() => {
    const send = heldFollowupRef.current;
    dropHeldFollowup();
    send?.();
  }, [dropHeldFollowup]);
  // The limit came due. Not under one of the look's sheets (thread depth, Task 3): the fold waits for
  // the sheet, and the follow-up's run would take the live slot from under it, the sheet vanishing.
  // Then the limit is set again: the sheet's close lets the fold run and the release effect send it
  // (clearing this timer), or, should that fold not come, the limit sends it after the sheet.
  const onHeldFollowupDue = useCallback(
    function due() {
      if (NEW_LOOK_ENABLED && anySheetOpen()) {
        heldFollowupTimerRef.current = setTimeout(due, HELD_FOLLOWUP_MAX_MS);
        return;
      }
      fireHeldFollowup();
    },
    [fireHeldFollowup],
  );
  const sendOrHold = useCallback(
    (send: () => void) => {
      // Held while the answer is in and its stream still open, and after it closes while its fold
      // still reads the thread (sent then, `chat.start` would cancel the fold, and `chat.reset` would
      // empty the live slot before the run is in history: its pack would be gone until the new run's
      // own fold), or while another is held (this one takes its place).
      if (
        !NEW_LOOK_ENABLED ||
        (!finishingRef.current && !foldPendingRef.current && heldFollowupRef.current === null)
      ) {
        send();
        return;
      }
      heldFollowupRef.current = send;
      if (heldFollowupTimerRef.current !== null) clearTimeout(heldFollowupTimerRef.current);
      heldFollowupTimerRef.current = setTimeout(onHeldFollowupDue, HELD_FOLLOWUP_MAX_MS);
      setFollowupHeld(true);
    },
    [onHeldFollowupDue],
  );
  useEffect(
    () => () => {
      if (heldFollowupTimerRef.current !== null) clearTimeout(heldFollowupTimerRef.current);
    },
    [],
  );

  // ── Active-thread switch signal (multi-thread chat history) ─────────────────
  // Bumped by the sidebar when the user opens a new thread or re-opens a past
  // one. The rehydration effect below watches it to clear the current thread's
  // rendered content (live + persisted) and reload the now-active open thread —
  // the in-memory equivalent of a remount when navigating /home → /home.
  const activeThreadSignal = useBoardStore((s) => s.activeThreadSignal);
  const setActiveThreadId = useBoardStore((s) => s.setActiveThreadId);
  // v8 Phase 2: the drop-Remix handoff switches to the freshly-seeded thread the
  // same way the sidebar does (cookie → id → pulse).
  const switchThread = useBoardStore((s) => s.switchThread);
  const queryClient = useQueryClient();
  const isFirstThreadLoadRef = useRef(true);

  // New look (thread feel, spec §5.1): the first message of a chat names it in the header at once,
  // so it does not say "New chat" until the list is read again. The server titles a chat once, from
  // its first message, by `cleanThreadTitle` (a bare link or a file name names nothing), so the hint
  // is what it is about to store, shown as the header shows a stored title (`shownThreadTitle`: a
  // cap-long one cut back to its last whole word). Called by a send from the field only when the
  // chat had no turn on screen as it was sent (a chip or a card's button always sits under one),
  // once the send has made sure its chat exists. Once per chat (`namedThreadRef`): after a Stop or a
  // failed run nothing is folded and the list still holds the chat untitled, but the server already
  // has its first message. A chat with history whose listed title is still empty (a chat beyond the
  // list's rows, a send in the moment before the list's answer) is not named by a later send: its
  // stored title comes with the list at the fold, late but never wrong. A chat the list already
  // holds a title for is left alone. Flag off: nothing.
  // Returns the hint's undo when it named the chat, for a first message the server refused before storing it (the
  // weekly meter's 402): the name it had before comes back, unless another has been set since, and the chat's next
  // first message names it.
  const namedThreadRef = useRef<string | null>(null);
  const hintThreadTitle = useCallback(
    (ask: string): (() => void) | undefined => {
      if (!NEW_LOOK_ENABLED) return;
      const id = useBoardStore.getState().activeThreadId;
      if (!id || namedThreadRef.current === id) return;
      const listed = queryClient.getQueryData<ThreadSummary[]>(queryKeys.threads.list());
      if (listed?.find((t) => t.id === id)?.title?.trim()) return;
      const title = cleanThreadTitle(ask);
      if (!title) return;
      const namedBefore = namedThreadRef.current;
      const hintBefore = useShellStore.getState().threadTitleHint;
      const hint = { id, title: shownThreadTitle(title) };
      namedThreadRef.current = id;
      useShellStore.getState().setThreadTitleHint(hint);
      return () => {
        if (namedThreadRef.current === id) namedThreadRef.current = namedBefore;
        if (useShellStore.getState().threadTitleHint === hint) useShellStore.getState().setThreadTitleHint(hintBefore);
      };
    },
    [queryClient],
  );

  // ── Persisted open-thread blocks (Task 3 — D-14/THREAD-07 rehydration) ─────
  // Loaded on mount from GET /api/threads/open. Declared before the view gates
  // below so the thread-presence signal can include them (no TDZ reference).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [persistedIdeaBlocks, setPersistedIdeaBlocks] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [persistedHookBlocks, setPersistedHookBlocks] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [persistedChatBlocks, setPersistedChatBlocks] = useState<any[]>([]);
  // Chat-as-agent unified reload (CHAT_AGENT_DISPATCH): the thread's ordered TURNS (each question + the
  // cards/co-pilot line it produced), from rehydrate-thread.ts. Non-empty ONLY for chat-agent threads →
  // the chat view renders each question above only its own answer (multi-turn reload fidelity) instead
  // of segregating cards into per-tool views.
  const [persistedChatTurns, setPersistedChatTurns] = useState<RehydrateTurn[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [persistedScriptBlocks, setPersistedScriptBlocks] = useState<any[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [persistedRemixBlocks, setPersistedRemixBlocks] = useState<any[]>([]);
  // Explore persisted grids (Plan 11-07 — filter b.type === 'outlier-grid' on mount).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [persistedExploreBlocks, setPersistedExploreBlocks] = useState<any[]>([]);
  // Profile-read + reaction-distribution blocks (05-06 — D-07). Rendered in-thread by
  // MessageBlocks regardless of activeTool; declared here (before hasThread) so the
  // thread-presence signal can include them without a TDZ reference.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [persistedProfileBlocks, setPersistedProfileBlocks] = useState<any[]>([]);

  // ── Thread-switch rehydration flag (A1 — premium-thread Chunk 1) ───────────
  // True for the window between a thread SWITCH and the persisted blocks landing.
  // Set synchronously at the top of the [activeThreadSignal] effect (before the
  // wipes) and cleared when loadPersistedBlocks settles. Keeps the thread shell
  // mounted + suppresses the welcome hero across the gap so the layout never snaps
  // to the centered serif hero between threads (the worst pre-fix flash).
  // New look (Home plan 2026-11-23): the first load counts too, unless the pointer is a blank
  // new chat (`opensIntoThread`, the same first value HomePageLayout takes). A reload into a chat (or
  // with no pointer, where the server opens the newest chat) shows the loading outline until the load
  // settles, never Home for a moment. The first load's `finally` clears it. Flag off: false, as before.
  const [rehydrating, setRehydrating] = useState(opensIntoThread);

  // A run the creator leaves mid-way (a thread switch, or leaving /home) keeps writing its steps into
  // this tab's left runs (`left-runs`), so its chat shows them again on return (spec 2026-12-07 §4,
  // fix A). The stream hooks ask this as they let a run go; it names the chat the run was sent in, read
  // when it is asked (set below). New look only: flag off, a run let go drops its frames as before.
  const leaveRunRef = useRef<(handoff: LeftRunHandoff) => LeftRunSink | null>(() => null);
  const onLeaveRun = useCallback((handoff: LeftRunHandoff) => leaveRunRef.current(handoff), []);
  const streamOpts = useMemo(() => (NEW_LOOK_ENABLED ? { onLeave: onLeaveRun } : {}), [onLeaveRun]);

  // ── Ideas stream (Plan 04, Task 2) ────────────────────────────────────────
  // Provides SSE cards rendered above the composer in IdeasThreadView.
  // CRITICAL: ideas.start() NEVER arms pendingSealRef/stream.start (T-03-13).
  const ideas = useIdeasStream(streamOpts);
  const ideasBlocks = ideas.toBlocks();

  // ── Hooks stream (Plan 04-03, Task 1 — D-09) ──────────────────────────────
  // Provides SSE hook-card blocks rendered above the composer in HooksThreadView.
  // CRITICAL: hooks.start() NEVER arms pendingSealRef/stream.start (T-03-13/T-04-13).
  const hooks = useHooksStream(streamOpts);
  const hooksBlocks = hooks.toBlocks();

  // ── Chat stream (Plan 05-03, Task 2 — D-05/D-08) ─────────────────────────
  // Provides SSE markdown turns rendered above the composer in ChatThreadView.
  // CRITICAL: chat.start() NEVER arms pendingSealRef/stream.start — chat send
  // NEVER navigates to /analyze (D-05, no silent auto-fire).
  const chat = useChatStream(streamOpts);
  const chatBlocks = chat.toBlocks();

  // ── Remix refresh channel (phase 5, Task 2) ───────────────────────────────
  // Folds chat.revisedSheets (each `revised` frame, in arrival order) into RemixRefreshContext's
  // `counters` map: blueprintId → its latest nonce. revisedSheets is append-only and nonce is
  // monotonic per blueprintId, so "latest entry wins" is always the highest count seen so far —
  // exactly the bump RemixBeats needs to know a sheet already on screen must refetch.
  const remixRefreshCounters = useMemo(() => {
    const counters: Record<string, number> = {};
    for (const sheet of chat.revisedSheets) counters[sheet.blueprintId] = sheet.nonce;
    return counters;
  }, [chat.revisedSheets]);
  const remixRefreshValue = useMemo(() => ({ counters: remixRefreshCounters }), [remixRefreshCounters]);

  // ── Script stream (Plan 06-05 — D-09) ─────────────────────────────────────
  // Provides SSE script-card blocks rendered above the composer in ScriptThreadView.
  // CRITICAL: script.start() NEVER arms pendingSealRef/stream.start (T-03-13/T-06-20).
  const script = useScriptStream(streamOpts);
  const scriptBlocks = script.toBlocks();

  // ── Remix stream (Plan 06-05 — REMIX-01) ──────────────────────────────────
  // Provides SSE remix-card blocks rendered above the composer in RemixThreadView.
  // CRITICAL: remix.start() NEVER arms pendingSealRef/stream.start (T-03-13/T-06-20).
  const remix = useRemixStream(streamOpts);
  const remixBlocks = remix.toBlocks();

  // ── Explore stream (Plan 11-07 — EXPLORE-01/02/04) ─────────────────────────
  // Provides the SSE outlier-grid block rendered above the composer in
  // ExploreThreadView. CRITICAL: explore.start() NEVER arms pendingSealRef/stream.start
  // (Pitfall 1 — Explore renders in-thread in /home, NEVER navigates to /analyze/[id]).
  const explore = useExploreStream(streamOpts);
  const exploreBlocks = explore.toBlocks();
  // Account Read (A5) — one-tap self-Read.
  const account = useAccountReadStream(streamOpts);
  // Account content = streaming or a result block (does NOT flip on tool selection alone).
  const hasAccountContent = account.isStreaming || account.block !== null;

  // ── THE ACTIVE RUN — one at a time, normalized (thread unification) ─────────
  // Every stream above is a candidate; exactly one owns the thread's tail turn. This replaced the
  // seven `activeTool ===` view gates, and with them the whole per-skill viewport: a finished run
  // used to sit OUTSIDE the thread in its own private view until the creator switched skills, and
  // the hand-off between the two surfaces is what lost work (`account`/`test` were never folded at
  // all; a mid-stream switch never folded; a failed reload folded nothing and unmounted anyway).
  //
  // Gates the send disc (not Stop — see the `disabled` prop). Never used to CLAIM a connection:
  // `true` only means the device reports a network, which a captive portal also does.
  const online = useOnline();

  // ⚠️ `skill` here is the DISPLAY namespace (ChatTurnKind — "ideas" PLURAL), never ToolId
  // ("idea" singular). The two differ in exactly this one id and a cast cannot fail (F-017).
  const accountStart = account.start;
  const retryAccountRead = useCallback(() => void accountStart({ persist: true }), [accountStart]);
  // New look: the question the last remix or explore send stored, naming its run (`captureUserTurn`);
  // null after any other send, and after an Explore run from its own Search (which stores none). Its
  // Retry stores no new question: it starts that question's run again on its row, before the request
  // goes out again, so the Retry's steps are kept there and a reload waits on the Retry (spec 2026-12-07
  // §3.3b, plan decision 8). Flag off: never set, and Retry is the stream's own, as before.
  const runQuestionRef = useRef<{ skill: "remix" | "explore"; text: string } | null>(null);
  const remixRetry = remix.retry;
  const exploreRetry = explore.retry;
  const retryRemix = useCallback(async () => {
    const q = runQuestionRef.current;
    if (q?.skill === "remix") storeUserTurn(q.text, "remix", true);
    await remixRetry();
  }, [remixRetry]);
  const retryExplore = useCallback(async () => {
    const q = runQuestionRef.current;
    if (q?.skill === "explore") storeUserTurn(q.text, "explore", true);
    await exploreRetry();
  }, [exploreRetry]);
  // The reopened chat's wait (`ReopenedWait`). A ref holds the same, for the handlers that end it
  // (`endReopenedWait`, the poll).
  const [reopenedWait, setReopenedWaitState] = useState<ReopenedWait | null>(null);
  const reopenedWaitRef = useRef<ReopenedWait | null>(null);
  const setReopenedWait = useCallback((wait: ReopenedWait | null) => {
    reopenedWaitRef.current = wait;
    setReopenedWaitState(wait);
  }, []);
  // The limit, or a send: the question goes back into history, with what was stored after it so far.
  // Read from the ref and set apart, so no state update runs another (StrictMode runs an updater twice).
  const endReopenedWait = useCallback(() => {
    const wait = reopenedWaitRef.current;
    if (!wait) return;
    setReopenedWait(null);
    setPersistedChatTurns((turns) => [...turns, wait.turn]);
  }, [setReopenedWait]);
  // Stop on a reopened chat turn (live sample D2): the server is told by the turn's id (it stops the turn
  // whether or not this tab holds its request), and the wait stops at once, as a live Stop does: the
  // thread crosses the working steps, the run is noted as ended here (so coming back shows no wait for
  // it), and the chat is read on until the server has stored the turn's end (`REOPENED_STOP_READS`).
  const stopReopenedRun = useCallback(() => {
    const wait = reopenedWaitRef.current;
    const turnId = wait?.run?.turnId;
    if (!wait || !turnId || wait.stopped !== null) return;
    setReopenedWait({ ...wait, stopped: 0 });
    if (wait.turn.userTurn?.trim()) noteRunEndedHere(wait.threadId, wait.turn.userTurn);
    void tellChatStop(turnId);
  }, [setReopenedWait]);
  // The reopened chat's run, while this tab still holds it (let go here, fix A): its steps are fresher
  // than the question row's (fix B, read every few seconds), so they win.
  const liveLeftRun = useSyncExternalStore(subscribeLeftRuns, () => leftRunFor(reopenedWait?.threadId), () => null);
  // Its request ends before the read it forces brings the answer in: the left run goes at once, and the
  // wait would fall back to the question row's older steps (or "Thinking"). So the wait keeps the last
  // left run it drew, for its own wait (by its id: each read refreshes the wait's turn), until it ends
  // (state, adjusted as it is drawn).
  const [heldLeftRun, setHeldLeftRun] = useState<{ waitId: number; run: LeftRun } | null>(null);
  if (liveLeftRun && reopenedWait && (heldLeftRun?.run !== liveLeftRun || heldLeftRun.waitId !== reopenedWait.id)) {
    setHeldLeftRun({ waitId: reopenedWait.id, run: liveLeftRun });
  } else if (!reopenedWait && heldLeftRun) {
    setHeldLeftRun(null);
  }
  const leftRun = liveLeftRun ?? (heldLeftRun && heldLeftRun.waitId === reopenedWait?.id ? heldLeftRun.run : null);
  const reopenedRun = reopenedWait?.run ?? null;
  const reopenedVideo =
    reopenedWait && reopenedRun?.skill === "test" && reopenedRun.analysisId
      ? { analysisId: reopenedRun.analysisId, startedAt: reopenedWait.startedAt }
      : null;
  // A chat turn reopened mid-run (its `turnId` kept on the question; new look) can be stopped from here, so
  // its wait holds the field as a live run does (live sample D2): Stop shows and a send waits. Any other
  // run's (a skill called directly, a video test) cannot be stopped on the server: its wait never holds it.
  const reopenedStopped = reopenedWait !== null && reopenedWait.stopped !== null;
  const reopenedHoldsField = NEW_LOOK_ENABLED && reopenedWait !== null && !reopenedStopped && !!reopenedRun?.turnId;
  // The rows its turn stored so far (a chat turn stores one per run it dispatched, then its words; live
  // sample D1), drawn under its open list; their cards in once stored.
  const reopenedBlocks = reopenedWait?.turn.blocks;
  const reopenedStages = reopenedBlocks && hasResultCard(reopenedBlocks) ? REOPENED_CARDS_IN : undefined;
  const { activeRun, isAnyStreaming, stopActive } = useActiveRun([
    { skill: "ideas", isStreaming: ideas.isStreaming, isDone: ideas.isDone, isClosed: ideas.isClosed, blocks: ideasBlocks,
      stages: ideas.stages, evidence: ideas.evidence, steps: ideas.steps, followupText: ideas.followupText, warnings: ideas.warnings,
      error: ideas.error, outliersAvailable: ideas.outliersAvailable, isStopped: ideas.isStopped, runs: ideas.runs,
      stop: ideas.stop, reset: ideas.reset, retry: ideas.retry },
    { skill: "hooks", isStreaming: hooks.isStreaming, isDone: hooks.isDone, isClosed: hooks.isClosed, blocks: hooksBlocks,
      stages: hooks.stages, evidence: hooks.evidence, steps: hooks.steps, followupText: hooks.followupText, warnings: hooks.warnings,
      error: hooks.error, outliersAvailable: hooks.outliersAvailable, isStopped: hooks.isStopped, runs: hooks.runs,
      stop: hooks.stop, reset: hooks.reset, retry: hooks.retry },
    { skill: "script", isStreaming: script.isStreaming, isDone: script.isDone, isClosed: script.isClosed, blocks: scriptBlocks,
      stages: script.stages, evidence: script.evidence, steps: script.steps, followupText: script.followupText, warnings: script.warnings,
      error: script.error, outliersAvailable: script.outliersAvailable, isStopped: script.isStopped, runs: script.runs,
      stop: script.stop, reset: script.reset, retry: script.retry },
    { skill: "remix", isStreaming: remix.isStreaming, isDone: remix.isDone, isClosed: remix.isClosed, blocks: remixBlocks,
      stages: remix.stages, evidence: remix.evidence, steps: remix.steps, followupText: remix.followupText, error: remix.error,
      isStopped: remix.isStopped, runs: remix.runs, stop: remix.stop, reset: remix.reset, retry: retryRemix },
    { skill: "explore", isStreaming: explore.isStreaming, isDone: explore.isDone, blocks: exploreBlocks,
      stages: explore.stages, steps: explore.steps, error: explore.error, isStopped: explore.isStopped, runs: explore.runs,
      stop: explore.stop, reset: explore.reset, retry: retryExplore },
    // The chat agent announces which skill it dispatched (the `dispatch` SSE frame) BEFORE the
    // first stage event. Naming it here is what gives an agent-routed run the SAME capsule label,
    // seeded plan, intro and outro as running that skill directly — the 1:1 the whole unification
    // is for. No dispatch ⇒ a plain conversational turn.
    // Named by the skill it dispatched, so it says which stream it is: the skill's own stream is
    // another run under the same name.
    { skill: (chat.dispatchedSkill as ChatTurnKind | null) ?? "chat", stream: "chat",
      isStreaming: chat.isStreaming,
      // Cards ABOVE the co-pilot line: a dispatched skill's real cards, then the closing prose.
      blocks: [...chat.streamingBlocks, ...chatBlocks],
      // The dispatched runners' REAL warnings (Stage A) — the chat door used to be the one
      // stream that swallowed them.
      stages: chat.stages, evidence: chat.evidence, steps: chat.steps, warnings: chat.warnings,
      error: chat.error, isStopped: chat.isStopped, runs: chat.runs, stop: chat.stop, reset: chat.reset, retry: chat.retry },
    // Account emits no stages and no card stream — one block, delivered on done. Its route stores
    // that block in the chat (`persist`), so it is done once the block is in and the stream has
    // ended: the run-completion fold reads the thread and resets it, as for every other run. Without
    // that it was never folded: a chip under it took the live slot and the read came back after the
    // chip's run, under the chip's ask, and a reload lost it. Retry stores it too.
    { skill: "account", isStreaming: account.isStreaming,
      isDone: account.block !== null && !account.isStreaming,
      blocks: account.block ? [account.block] : [], error: account.error,
      // The new look's wait says the read's two real phases and draws the profile and covers as they
      // land (loading audit 2026-12-05, L5). The legacy run box keeps its one row: flag off renders
      // as before.
      ...(NEW_LOOK_ENABLED ? { stages: account.stages, evidence: account.evidence, steps: account.steps } : {}),
      // It has a message of its own, so a read stopped before it landed keeps its turn, as a stopped
      // run of any other skill does.
      isStopped: account.isStopped, runs: account.runs,
      stop: account.stop, reset: account.reset, retry: retryAccountRead },
    // A chat reopened while its run goes on, on the server: no stream of ours, its wait only. Named by
    // the run kept on its question (new look), else a chat turn not yet named ("Thinking"); its steps
    // from the left run in this tab, else from the question row; the rows its turn stored so far. Streaming
    // until the run is over (the wait ends) or stopped here. It holds the field only when its turn can be
    // stopped (`reopenedHoldsField`); else (`waitOnly`) a send ends it and goes on.
    { skill: turnKindOf(leftRun?.skill ?? reopenedRun?.skill), stream: "reopened",
      isStreaming: reopenedWait !== null && !reopenedStopped, waitOnly: !reopenedHoldsField, isStopped: reopenedStopped,
      blocks: reopenedBlocks, stages: reopenedStages,
      steps: leftRun?.steps ?? reopenedRun?.steps ?? NO_STEPS,
      startedAt: leftRun?.startedAt ?? reopenedWait?.startedAt ?? null,
      videoRun: reopenedVideo,
      stop: reopenedHoldsField ? stopReopenedRun : endReopenedWait, reset: () => setReopenedWait(null) },
  ]);



  // ── Thread-presence signal (UX-pin fix, post-UAT) ─────────────────────────
  // True when any idea/hook thread content exists to show (streaming or persisted).
  // Used by page-level layout (HomePageLayout) to switch to the full-height
  // chat-app layout (thread scrolls above, form pinned at bottom).
  // Declared AFTER all stream/block/persisted state is live (no TDZ).
  const hasThread =
    ideas.isStreaming ||
    hooks.isStreaming ||
    chat.isStreaming ||
    script.isStreaming ||
    remix.isStreaming ||
    explore.isStreaming ||
    ideasBlocks.length > 0 ||
    hooksBlocks.length > 0 ||
    chatBlocks.length > 0 ||
    chat.streamingBlocks.length > 0 || // chat-as-agent dispatched skill cards (CHAT_AGENT_DISPATCH)
    scriptBlocks.length > 0 ||
    remixBlocks.length > 0 ||
    exploreBlocks.length > 0 ||
    persistedIdeaBlocks.length > 0 ||
    persistedHookBlocks.length > 0 ||
    persistedChatBlocks.length > 0 ||
    persistedScriptBlocks.length > 0 ||
    persistedRemixBlocks.length > 0 ||
    persistedExploreBlocks.length > 0 ||
    persistedProfileBlocks.length > 0 || // profile-read / reaction-distribution (05-06)
    persistedChatTurns.length > 0 || // the unified persisted stream (thread-unification) — the SSOT for
    // "this thread has history"; the per-type persisted buckets above are retired in Phase 5, this term stays.
    hasAccountContent ||
    // A run holding the tail is drawn as the thread's last turn, so it is the thread: one stopped
    // before a word arrived, or one that failed with no cards, has no blocks and is not streaming.
    // Without this a new chat's first such run drew its turn inside Home's layout, whose room under
    // the sent turn grows the container it is sized from (the page grew without end).
    activeRun !== null;
  // ⚠️ hasThread must never key off the ARMED SKILL. Arming a skill is not a thread. Three
  // per-skill view gates used to flip hasThread on TOOL SELECTION ALONE (they were the only
  // skills owning an idle view), which tore the empty
  // home in half: HomePageLayout reads hasThread and hasConversation SEPARATELY, so
  // threadMode dropped the `justify-center` and stretched the composer to the bottom while
  // emptyHome kept rendering the greeting — greeting pinned top, composer pinned bottom, a
  // dead gap between, and Ask/Explore/Account each looked like a different app from Make.
  // hasThread now means what it says: real content exists (streaming or persisted).
  // The idle offer for those three skills is the starter (THE STARTER CONTRACT), which the
  // composer renders in BOTH branches — so nothing is lost by not lying here.

  // Notify parent whenever thread presence changes (HomePageLayout uses this): the effect sits below,
  // after the video run's own state (`threadShown`).

  // The RAIL gate. Separate from `hasThread` on purpose: the rail should open the moment a skill is
  // armed (owner call 2026-07-24) — you've committed to a run, so the room belongs on screen — but
  // `hasThread` must keep meaning "real content exists" (see the regression note above).
  useEffect(() => {
    onEngagedChange?.(startEngaged);
  }, [startEngaged, onEngagedChange]);

  // ── Test brief state (Task 2 — D-05/D-06 handoff) ─────────────────────────
  // When "Test full →" is clicked on a hook card, we switch to the Test tool
  // and store the chosen hook as a visible brief above the upload affordance.
  const [testBrief, setTestBrief] = useState<{ hookLine: string; audienceArchetype: string } | null>(null);

  // ── Script anchor hook (PR-2 — conversational intro) ───────────────────────
  // The hook carried into a script run via the hooks→script handoff. Surfaced to the
  // ScriptThreadView so the intro can honestly cite the input hook ("Writing a script
  // from \"…\""). Null for a direct topic send (no anchor hook) → thinner intro.
  const [scriptAnchorHook, setScriptAnchorHook] = useState<string | null>(null);

  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Test seal-in-thread (D-05 rework): after the Max analysis completes, the composer POSTs the
  // analysisId to /api/tools/test/card, which drops the video-test-card in the open thread — the
  // Test lands 1:1 in-thread like every other skill, NO navigate-out. `carding` is that POST in
  // flight (the sub-second card-adapter tail on the run spine). A degrade / build failure falls
  // back to the honest full-breakdown page (setTestDegradeId → router.push), mirroring the
  // in-thread UploadField. See test-vs-simulation-split.
  const [carding, setCarding] = useState(false);
  // New look (thread answers step 1, Task 7): the video run's card clock and its hand-off to the card.
  // `testSentAt` = when the creator sent the run (the clock counts from it, so no remount restarts it);
  // `cardedId` = the last run whose card request finished, so the moment between the read completing
  // and `carding` turning on (one render, before the seal effect runs) still counts as running.
  const [testSentAt, setTestSentAt] = useState<number | null>(null);
  const [cardedId, setCardedId] = useState<string | null>(null);

  // WR-04 — Test upload pre-flight error (session-expired / storage-upload failure).
  // The URL path uses showUrlError; the analysis stream owns post-start errors. This
  // covers the gap where the upload path returns before stream.start (was a silent no-op).
  const [submitError, setSubmitError] = useState<string | null>(null);

  // ── Evidence-drop affordance state (D-07 — additive Profile inbox) ──────────
  // evidenceFile = the staged chat/screenshot/clip; evidenceError = the inline
  // muted reject (D-09 unsupported type); dragOver = the drag overlay; profiling =
  // the /api/tools/profile POST in flight. persistedProfileBlocks = the profile-read
  // + reaction-distribution blocks rendered in the thread (loaded from the open thread).
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [profiling, setProfiling] = useState(false);
  // New look (review, fix round 3): the field always says what the send does. `onSubmitForm` runs
  // a staged evidence file before anything else, so a skill selected while one is staged (a pill,
  // More, `/`, the Home chips, a card's handoff) would light its pill while send ran the profile
  // read. Under the flag, the moment the selected tool becomes anything but chat, staged evidence
  // is cleared (both evidence states, as the chip's remove does). Adjusted during render, React's
  // pattern for state that follows other state, so the stale chip never paints. Returning to chat
  // (staging evidence does that itself) keeps it. Flag-off this never runs.
  //
  // Final review (4): a message under the field belongs to the moment it was said. Any change of
  // the selected tool clears the composer's two (the upload's and the evidence's), as the field
  // clears its own; the text's onChange clears them too (`buildNextField`). A send that bails
  // (an expired session, a failed upload) keeps the arm, so its message stays until then.
  const [nextToolSeen, setNextToolSeen] = useState<ToolId>(activeTool);
  if (NEW_LOOK_ENABLED && nextToolSeen !== activeTool) {
    setNextToolSeen(activeTool);
    if (submitError !== null) setSubmitError(null);
    if (evidenceError !== null) setEvidenceError(null);
    if (activeTool !== DEFAULT_TOOL && evidenceFile !== null) setEvidenceFile(null);
  }

  // Final review (2): ONE RUN PER SEND. `handleSubmit` awaits the new thread's POST before any
  // run sets `submitting` or starts streaming, and for that round trip send stayed enabled: a
  // second tap in a new chat started a second run. Under the flag the field's submit (the send
  // button and Enter, which is the same form submit) holds a latch from its first line: the ref
  // refuses a second submit at once, the state disables send. It is released when the run it
  // started has come and gone (`submitting`, `profiling` or a stream went true, then false), and
  // whenever the submit call itself returns, early returns included (`holdNextSend`). The token
  // keeps an older call's release from freeing a newer send. Flag-off none of this runs.
  //
  // Residual fix, round 2: the state carries its send's token. Hooks, ideas and script turn
  // `isStreaming` off on `done`, before their stream closes, so the run can be over (state `off`,
  // send enabled) while the submit call is still pending and has not released. The `running → off`
  // step keeps the token, and the effect below then frees the ref only if it still holds that
  // token, so a newer send's token is never cleared.
  const nextSendRef = useRef<number | null>(null);
  const nextSendSeqRef = useRef(0);
  const [nextSendLatch, setNextSendLatch] = useState<{
    phase: "off" | "held" | "running";
    token: number | null;
  }>({ phase: "off", token: null });
  const nextRunActive = submitting || profiling || isAnyStreaming;
  if (NEW_LOOK_ENABLED && nextSendLatch.phase === "held" && nextRunActive)
    setNextSendLatch({ phase: "running", token: nextSendLatch.token });
  if (NEW_LOOK_ENABLED && nextSendLatch.phase === "running" && !nextRunActive)
    setNextSendLatch({ phase: "off", token: nextSendLatch.token });
  useEffect(() => {
    if (nextSendLatch.phase === "off" && nextSendLatch.token !== null && nextSendRef.current === nextSendLatch.token) {
      nextSendRef.current = null;
    }
  }, [nextSendLatch]);
  // (evidenceInputRef is declared above, near activeTool, so handleUserSelectTool
  //  can open the Profile evidence picker within the user-gesture call stack.)
  /** Optimistic echo of the last submitted composer draft (presentation-only). */
  const [lastUserTurn, setLastUserTurnState] = useState<string | null>(null);
  // Every write of the live turn's ask goes through here and is counted, so the open-thread load can
  // tell that a send was made while it was out (`loadPersistedBlocks`). Without the count, a load
  // that answered after a send put the chat's last SAVED question on the send's bubble until the run
  // folded (measured live on a cold server, 2026-12-07). Only the load's own restore writes past it.
  const userTurnWritesRef = useRef(0);
  const setLastUserTurn = useCallback((next: SetStateAction<string | null>) => {
    userTurnWritesRef.current += 1;
    setLastUserTurnState(next);
  }, []);
  // New look (Home plan 2026-11-23): `lastUserTurn` as last committed, for the upload path of
  // `handleSubmit`, which puts it back when its run never starts. A ref rather than a dependency:
  // `handleSubmit`'s identity is bound into effects, flag off included.
  const lastUserTurnRef = useRef<string | null>(null);
  useEffect(() => {
    lastUserTurnRef.current = lastUserTurn;
  }, [lastUserTurn]);
  // What a run let go belongs to, read as it is let go: the open chat (a thread switch runs `detach`
  // before the chat is cleared; an unmount reads the last chat it had) and the active run's kind.
  const leavingSkill = activeRun?.skill ?? "chat";
  useLayoutEffect(() => {
    leaveRunRef.current = ({ steps, startedAt }) => {
      const threadId = openThreadIdRef.current;
      if (!threadId) return null;
      return leaveRun({ threadId, skill: leavingSkill, startedAt, steps });
    };
  });

  // Final review (1): under the flag the staged video and the hook brief are a run's inputs, and
  // a run that sealed its card has used them: selecting Simulate again must not bring the clip
  // back (and send would upload it again, 10 credits, ahead of a pasted link). So the seal's
  // success clears them (the seal effect below), as long as they are still the ones the run
  // sent. Residual fix: the record is taken where a run is armed, next to `pendingSealRef`, in
  // each path that arms it: `handleSubmit`'s upload branch (`{ file, brief }`), its link branch
  // (`{ file: null, brief }`) and `runBroughtVideo` (`{ file: null, brief: null }`: the field's
  // clip and brief are not its inputs). It used to be read off `lastUserTurn` changing, which a
  // clip named like the last turn never changes, and which a brought video or a chat send also
  // set. A clip or brief staged during the run is the next run's and stays. A failed run clears
  // nothing: its Retry re-arms and re-reads both. Flag-off this is never written.
  // A link run's link is spent the same way: once carded it leaves the field (the guided hand-off from a
  // video's page left it there with send live, a press from a second paid Test); a failed run keeps it,
  // as its Retry re-reads the field.
  const nextRunInputsRef = useRef<{ file: File | null; brief: typeof testBrief; url?: string } | null>(null);

  // New look: the clip a video run was started with is handed to the run's own page, which plays it
  // while the run simulates (a link run has no file). Once per run, when the run has its id: the
  // record above is written before the run starts.
  useEffect(() => {
    const id = stream.analysisId;
    const file = nextRunInputsRef.current?.file ?? null;
    if (!NEW_LOOK_ENABLED || !id || !file) return;
    rememberRunVideo(id, URL.createObjectURL(file));
  }, [stream.analysisId]);

  // True when the user has sent or the model has generated thread content.
  // Unlike hasThread, does NOT flip on tool selection alone (Explore/Chat idle views).
  const hasConversationContent =
    ideas.isStreaming ||
    hooks.isStreaming ||
    chat.isStreaming ||
    script.isStreaming ||
    remix.isStreaming ||
    explore.isStreaming ||
    ideasBlocks.length > 0 ||
    hooksBlocks.length > 0 ||
    chatBlocks.length > 0 ||
    chat.streamingBlocks.length > 0 || // chat-as-agent dispatched skill cards (CHAT_AGENT_DISPATCH)
    scriptBlocks.length > 0 ||
    remixBlocks.length > 0 ||
    exploreBlocks.length > 0 ||
    persistedIdeaBlocks.length > 0 ||
    persistedHookBlocks.length > 0 ||
    persistedChatBlocks.length > 0 ||
    persistedScriptBlocks.length > 0 ||
    persistedRemixBlocks.length > 0 ||
    persistedExploreBlocks.length > 0 ||
    persistedProfileBlocks.length > 0 || // profile-read / reaction-distribution (05-06)
    persistedChatTurns.length > 0 || // the unified persisted stream — mirrors hasThread (:639).
    // Without this term a thread whose only block sits outside every per-skill bucket
    // (`video-test-card` is the one such type) reads as EMPTY, so :3090 rendered the Start
    // grid OVER a correctly-loaded paid card — F-019 layer 2.
    hasAccountContent ||
    !!lastUserTurn;

  // Notify parent whenever conversation content changes (welcome hero visibility).
  useEffect(() => {
    onConversationChange?.(hasConversationContent);
  }, [hasConversationContent, onConversationChange]);

  // ── v8 Phase 2 — the shelf: today's drops over the daily-surface cache ──────
  // First visit of the day warms via POST /api/surfaces/drops (skeletons); a warm
  // cache returns instantly. The platform lens deliberately does NOT key this
  // cache (spec: the lens changes generation prompts only). The warm key advances
  // only AFTER an audience switch's persist settles (use-lazy-warm contract) —
  // see handleSelectAudience. Flag-off: enabled=false → the hook is inert.
  // The new look never warms them: its carousel reads the free daily picks below.
  const [warmAudienceKey, setWarmAudienceKey] = useState<string>("general");
  const dropsEnabled =
    !NEW_LOOK_ENABLED &&
    CONCEPT_V8_ENABLED &&
    AMBIENT_V2_ENABLED &&
    !hasConversationContent &&
    !startEngaged &&
    !rehydrating;

  // ── New-look Home's remix carousel: today's six from the collection ─────────
  // Owner 2026-11-26: "just use videos from the … cache that we have from the collection". One read of
  // the curated outliers, the same six for everyone, no model call (`/api/surfaces/outlier-picks`).
  // Remix on a card arms the Remix skill with its link; the run charges for itself on send.
  const picksEnabled = NEW_LOOK_ENABLED && !hasConversationContent && !startEngaged && !rehydrating;
  const picksQuery = useQuery({
    queryKey: ["surfaces", "outlier-picks", "card"],
    queryFn: async (): Promise<OutlierPick[]> => {
      // `?shape=card`: the picks carry Discover's card since 2026-12-05, and a browser keeps the old
      // answer for an hour (`max-age=3600`); a new address is never answered from that copy. A pick
      // without its card is dropped all the same, so an old answer can never reach the carousel.
      const res = await fetch("/api/surfaces/outlier-picks?shape=card");
      if (!res.ok) return [];
      const body = (await res.json()) as { picks?: Partial<OutlierPick>[] };
      return Array.isArray(body.picks)
        ? body.picks.filter((pick): pick is OutlierPick => typeof pick?.contentId === "string" && typeof pick.videoUrl === "string" && typeof pick.card?.id === "string")
        : [];
    },
    enabled: picksEnabled,
    staleTime: 60 * 60 * 1000,
  });
  const { items: dropCards, status: dropsStatus } = useLazyWarm<LiveDropCard>(
    null,
    "/api/surfaces/drops",
    "drops",
    dropsEnabled,
    warmAudienceKey,
  );

  // Remix a drop: seed the persisted thread from the CACHED card (zero model
  // calls — fire-on-demand law intact) and switch to it; the normal open-thread
  // rehydration renders the 3-angle stack.
  const [remixingDropId, setRemixingDropId] = useState<string | null>(null);
  const handleRemixDrop = useCallback(
    async (card: LiveDropCard) => {
      if (remixingDropId) return; // one seed in flight
      setRemixingDropId(card.contentId);
      try {
        const res = await fetch("/api/surfaces/drops/remix", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contentId: card.contentId }),
        });
        if (!res.ok) return; // honest no-op — the card stays tappable, nothing fabricated
        const { threadId } = (await res.json()) as { threadId: string };
        setActiveThreadCookie(threadId);
        // Full parity with ensureThreadForSend (composer.tsx): openThreadId + the
        // sidebar-list invalidation were missing here, which could leave the view on
        // the arrival while the seeded thread existed only as a sidebar row.
        setOpenThreadId(threadId);
        setActiveThreadId(threadId);
        switchThread();
        void queryClient.invalidateQueries({ queryKey: queryKeys.threads.list() });
      } catch {
        // network failure → no-op (card stays tappable)
      } finally {
        setRemixingDropId(null);
      }
    },
    [remixingDropId, setActiveThreadId, switchThread, queryClient],
  );

  // A1: notify parent of the rehydrate window so HomePageLayout keeps the thread
  // shell mounted + suppresses the welcome hero during a thread switch (the gate is
  // `!hasConversation && !rehydrating` for the hero, `hasThread || rehydrating` for
  // the layout). Both this and the conversation flip batch into one parent render.
  useEffect(() => {
    onRehydratingChange?.(rehydrating);
  }, [rehydrating, onRehydratingChange]);

  // URL validity: empty is "neutral" (no error, just disabled); non-empty + not a TikTok or
  // Instagram video link shows the D-21 reject; a valid link enables submit.
  const trimmedUrl = url.trim();
  const hasUrl = trimmedUrl.length > 0;
  const isValidVideoLink = hasUrl && parseVideoLink(trimmedUrl) !== null;
  const showUrlError = hasUrl && !isValidVideoLink && activeTool === "test";

  // Submit is enabled:
  //  - Test tool: valid TikTok or Instagram video link OR staged upload, not mid-submit.
  //  - Idea tool: always (empty = Auto; typed = seeded). Not mid-submit/streaming.
  //  - Hooks tool: always (empty = Auto/anchored; typed = seeded — D-09).
  //    VALIDATION: server independently caps ask length (WARNING-5, T-03-15).
  const canSubmit = activeTool === "idea"
    ? !submitting && !ideas.isStreaming
    : activeTool === "hooks"
      ? !submitting && !hooks.isStreaming
      : activeTool === "chat"
        ? !submitting && !chat.isStreaming && trimmedUrl.length > 0
        // Script: empty ask allowed when an anchor is carried (hooks→script card-POST seam)
        : activeTool === "script"
          ? !submitting && !script.isStreaming
          // Remix: URL required (canSubmit gates on trimmedUrl.length > 0 per plan spec)
          : activeTool === "remix"
            ? !submitting && !remix.isStreaming && trimmedUrl.length > 0
            // Explore: field-send optional (empty = un-niched pull); gate only on stream state.
            : activeTool === "explore"
              ? !submitting && !explore.isStreaming
              // Simulate / Predict (07-04): a non-empty draft is required to enable the
              // button; the SELECTED-GENERAL-AUDIENCE requirement is the handleSubmit gate
              // (fire vs route-to-Build) so the button can still redirect to Build rather
              // than dead-ending. The server is the real trust boundary (T-07-04-01).
              : activeTool === "simulate" || activeTool === "predict"
                ? !submitting && trimmedUrl.length > 0
                // Account: takes NO input — the read resolves your own handle server-side.
                // It used to be unsubmittable (`false`), which made an in-view CTA its only
                // door; that CTA was the thing forcing the starter to carry a bespoke
                // per-skill card. Send now RUNS it, so the skill has a door in every state
                // (fresh home, live thread, keyboard) and the starter needs no exception.
                // The empty field is not a missing input — there is no input.
                : activeTool === "account"
                  ? !submitting && !account.isStreaming
                  // Profile (07-04): never depends on the topic field — the evidence-drop
                  // affordance is the entry (handled in onSubmitForm via evidenceFile). The
                  // bare topic submit is inert for Profile.
                  : activeTool === "profile"
                    ? false
                    // Edit (the editor's door): a video and nothing else; a link is not a take.
                    : activeTool === "edit"
                      ? file !== null && !submitting
                      : (isValidVideoLink || file !== null) && !submitting;

  // ── Open-thread rehydration (Task 3 — D-14/THREAD-07) ─────────────────────
  // On mount, fetch the user's open-thread messages from GET /api/threads/open
  // and split into idea-card + hook-card blocks for their respective thread views.
  // Guard: unauthenticated → 401 → silent (no crash; views render nothing extra).
  // Does NOT block the composer render (views already no-op when idle).
  useEffect(() => {
    let cancelled = false;
    // New look: the thread open before this (re)load, so its seals can be told from another's.
    const threadBefore = openThreadIdRef.current;

    // New look: the chat id seeded for a first load (below), if any.
    let seededId: string | null = null;

    // On a thread SWITCH (not the initial mount), wipe the current thread's
    // rendered content first so the previous conversation never bleeds into the
    // new/re-opened one. The fetch below repopulates persisted blocks for a
    // re-opened thread, or leaves everything blank for a brand-new thread.
    if (!isFirstThreadLoadRef.current) {
      // A1: flag the rehydrate FIRST — in the SAME render batch as the wipes — so the
      // thread shell stays mounted and the hero is suppressed before any block array
      // empties. Without this, hasThread/hasConversationContent flip false for the
      // fetch duration and the layout collapses to the centered serif welcome-hero.
      setRehydrating(true);
      // New look: a follow-up held for the last chat's stream belongs to that chat (thread depth,
      // Task 2). Dropped first, so the resets below cannot let it go into this one.
      if (NEW_LOOK_ENABLED) dropHeldFollowup();
      // A run still out belongs to the chat it was sent in: its route stores it there. It is let go,
      // not ended (`detach`): its request stays open to its end, which is what keeps the route alive
      // to store the result (ending it lost the chat's run), while its later frames (cards, words,
      // the closing line) are dropped instead of landing in this chat's live turn. Not in `reset()`,
      // because the folds reset a stream whose closing line may still be coming. (The account read's
      // `reset()` lets its read go itself.) Stop, the creator's own, still ends a run.
      chat.detach();
      ideas.detach();
      hooks.detach();
      script.detach();
      remix.detach();
      explore.detach();
      // The chat being left may hold a run nothing on screen will fold (it goes on unseen), and only
      // a fold read the chat list again: a chat left mid-run was missing from Recent, or kept its old
      // line. So the list is read again as it is left, and again when such a run's request has ended
      // (`let-go-runs`: every mounted list follows it, `useThreadList`).
      void queryClient.invalidateQueries({ queryKey: queryKeys.threads.list() });
      chat.reset();
      ideas.reset();
      hooks.reset();
      script.reset();
      remix.reset();
      explore.reset();
      account.reset();
      setReopenedWait(null);
      setLastUserTurn(null);
      setPersistedIdeaBlocks([]);
      setPersistedHookBlocks([]);
      setPersistedChatBlocks([]);
      // Clear the chat-agent turns too — without this, "New Thread" kept the prior chat-agent thread's
      // turns rendering under the fresh thread until the reload fetch resolved.
      setPersistedChatTurns([]);
      setPersistedScriptBlocks([]);
      setPersistedRemixBlocks([]);
      setPersistedExploreBlocks([]);
      setScriptAnchorHook(null);
      setOpenThreadId(null);
      // New look (final review 1): a staged video and a hook brief belong to the thread they were
      // staged in; on another thread, Simulate starts empty.
      if (NEW_LOOK_ENABLED) {
        setFile(null);
        setTestBrief(null);
      }
      // The ambient room's typed-thought focus, ask ledger, and drill flag are PER-THREAD
      // state — without this wipe the previous thread's read (thought + score) stays in
      // focus over the fresh/re-opened thread, and the idle "meet your room" cast never
      // shows on a new thread. Card focuses need no wipe (descriptors empty themselves).
      focusByThought(null);
      setRoomDrill(false);
      // Ambient v2 (AMBIENT_V2_ENABLED): a thread switch to a brand-new/empty thread must land
      // back on the Start grid, not the post-pick fresh-chat home. `startEngaged` is per-session
      // UI state, so clear it here alongside the other per-thread wipes — the rehydration below
      // repopulates content for a re-opened thread (which then renders thread mode, not Start).
      setStartEngaged(false);
      // Ambient v2 Phase D: clear the prior thread's sealed verdicts; the rehydration below
      // repopulates them from the re-opened thread's `sim_seals` (or leaves them empty for a new one).
      setPersistedSimSeals({});
      // Let the rehydration below restore the right state for the loaded thread: the ARM
      // resets to the front door, and `runningTool` is re-seeded from the new thread's own
      // last card (so the previous thread's run never gates a CTA over this one's cards).
      hasUserSelectedToolRef.current = false;
      hasDispatchedRunRef.current = false;
      setRunningTool(null);
    } else if (NEW_LOOK_ENABLED) {
      // New look, a first load into a chat (the pointer is its id): the thread header shows from
      // the first paint, so the board points at that chat now, not when the load lands. A chat
      // list that answers first then names it in the phone header and marks it in the sidebar.
      // The load's answer still sets the real id (below).
      const pointer = getActiveThreadCookie();
      if (pointer !== null && pointer !== NEW_THREAD_SENTINEL) {
        seededId = pointer;
        setActiveThreadId(pointer);
      }
    }
    isFirstThreadLoadRef.current = false;

    // New look: the chat this load asks for, when the pointer names one as it begins (on a first
    // load, the seeded id). The server answers a pointer it cannot open (a deleted chat: a saved
    // piece's, a stale row's) with the creator's newest OTHER chat; that one is never shown in its
    // place (below). Null: the server picks (no pointer, or a new chat). Flag off: always null.
    let askedId: string | null = seededId;
    if (NEW_LOOK_ENABLED && askedId === null) {
      const pointer = getActiveThreadCookie();
      if (pointer !== null && pointer !== NEW_THREAD_SENTINEL) askedId = pointer;
    }

    async function loadPersistedBlocks() {
      // New look: a first load that fails (a non-OK answer, a throw before its answer is applied)
      // leaves Home on screen, so the id seeded for it goes too, while the store still holds it.
      // Flag off nothing is seeded and this does nothing.
      let applied = false;
      const unseed = () => {
        if (cancelled || applied || seededId === null) return;
        if (useBoardStore.getState().activeThreadId === seededId) setActiveThreadId(null);
      };
      // How often the live turn's ask has been written as this load begins (`setLastUserTurn` counts).
      // A send made while the load is out owns the live turn: then the restores below leave it alone.
      const userTurnWrites = userTurnWritesRef.current;
      // The pill follows the chat this read opens: its own pin, else the last-used audience (Home, a
      // new chat, a chat with no pin). A pick made while the read was out wins.
      const audiencePicks = audiencePicksRef.current;
      const showAudienceOf = (pin: string | null) => {
        threadPinRef.current = pin;
        if (audiencePicksRef.current === audiencePicks) setSelectedAudienceId(pin ?? lastUsedAudienceIdRef.current);
      };
      try {
        const res = await fetch('/api/threads/open');
        if (!res.ok) {
          unseed();
          return; // 401 or other error — silent (user not logged in yet)
        }
        const data = await res.json() as {
          threadId?: string;
          messages?: Array<{ role?: string; blocks?: Array<{ type?: string; props?: unknown }> }>;
          // Ambient v2 Phase D/C: server-validated sealed sims (trimmed concept text → the full seal,
          // incl. the population/personas depth). `readSimSeals` already dropped malformed entries.
          // An anonymous session receives the SEALED wire form instead (verdict-seal.ts §0b②).
          simSeals?: WireSimSealMap;
          // The chat's own pinned audience (null: no pin).
          activeAudienceId?: string | null;
        };
        if (cancelled) return;
        // New look: the chat asked for is gone (the answer names another chat, or none). Nothing of
        // the answer is applied: the creator tapped one chat and must not get another. A new chat
        // (Home) instead, with the pointer, the board and the way back to Library pointing at no
        // chat, and the creator told once. `openThreadId` stays null; `finally` lets Home show.
        if (NEW_LOOK_ENABLED && askedId !== null && (data.threadId ?? null) !== askedId) {
          applied = true;
          setActiveThreadCookie(NEW_THREAD_SENTINEL);
          setActiveThreadId(null);
          useShellStore.getState().setThreadBack(null);
          toast({ variant: "default", title: "That chat was deleted." });
          showAudienceOf(null);
          return;
        }
        // Ambient v2: re-seal the v2 Overview rows AND repopulate the depth drill from the persisted
        // seals — trimmed concept text → the sealed sim, so both survive reload (AMBIENT_V2 only).
        // New look: a reload of the thread that was already open merges (a read that predates a
        // seal's write must not wipe the seal a gauge just merged); another thread replaces.
        if (NEW_LOOK_ENABLED) {
          const fromServer = data.simSeals ?? {};
          const same = threadBefore !== null && threadBefore === (data.threadId ?? null);
          setPersistedSimSeals((prev) => reloadedSeals(prev, fromServer, same));
        } else {
          setPersistedSimSeals(data.simSeals ?? {});
        }
        // Capture thread id for AudienceChip per-thread pin (07-05 / D-04) and sync
        // the sidebar active-row highlight (survives refresh: the pointer cookie
        // drives the server, this drives the client highlight). null → blank/new.
        if (data.threadId) {
          setOpenThreadId(data.threadId);
          setActiveThreadId(data.threadId);
        } else {
          setActiveThreadId(null);
        }
        showAudienceOf(data.threadId && typeof data.activeAudienceId === 'string' ? data.activeAudienceId : null);
        applied = true;
        const messages = data.messages ?? [];
        // ── Restore the user's turn (issue 3 — "the user's message is missing") ──
        // User turns persist as role:"user" markdown. Restore the LAST one as
        // lastUserTurn so the top "you asked" bubble reappears (matches the live
        // single-turn presentation). Role-aware: user markdown must NOT fall into
        // the assistant markdown bucket (that rendered the question as a chat reply).
        const userTurns = messages
          .filter((m) => m.role === 'user')
          .map((m) => (m.blocks ?? []).find((b) => b.type === 'markdown'))
          .map((b) => (b?.props as { text?: string } | undefined)?.text)
          .filter((t): t is string => typeof t === 'string' && t.length > 0);
        // A send made while this load was out: its ask is the live turn's, and stays.
        const sentMeanwhile = userTurnWritesRef.current !== userTurnWrites;
        if (!sentMeanwhile && userTurns.length > 0) setLastUserTurnState(userTurns[userTurns.length - 1] ?? null);
        // Flatten ASSISTANT/tool blocks across messages, split by type (user turns
        // are surfaced via lastUserTurn above, never as assistant cards/bubbles).
        const allBlocks = orderedAssistantBlocks(messages);
        // Chat-as-agent unified reload (CHAT_AGENT_DISPATCH): a thread stamped chat-agent renders as ONE
        // ordered stream in the chat view rather than split by tool. Reads the server-set marker
        // (rehydrate-thread.ts); absent (every existing/flag-off thread) → false → reload is unchanged.
        const chatAgentThread = isChatAgentThread(messages);
        const ideaBlocks = allBlocks.filter((b) => b.type === 'idea-card');
        const hookBlocks = allBlocks.filter((b) => b.type === 'hook-card');
        const markdownBlocks = allBlocks.filter((b) => b.type === 'markdown');
        const scriptBlocks = allBlocks.filter((b) => b.type === 'script-card');
        const remixBlocks = allBlocks.filter((b) => b.type === 'remix-card');
        const outlierGridBlocks = allBlocks.filter((b) => b.type === 'outlier-grid');
        // Profile-read + reaction-distribution (05-06) — rendered in-thread regardless
        // of activeTool (there is no "profile" tool; the evidence-drop affordance is the entry).
        const profileBlocks = allBlocks.filter(
          (b) =>
            b.type === 'profile-read' ||
            b.type === 'reaction-distribution' ||
            b.type === 'prediction-gauge' || // 07-04: the Predict (analyst-panel) result block
            // The Read (P3 follow-up): also tool-agnostic — no composer tool owns it, and
            // before this line a persisted Read NEVER re-rendered on the thread surface.
            b.type === 'multi-audience-read',
        );
        setPersistedIdeaBlocks(ideaBlocks);
        setPersistedHookBlocks(hookBlocks);
        setPersistedChatBlocks(markdownBlocks);
        setPersistedScriptBlocks(scriptBlocks);
        setPersistedRemixBlocks(remixBlocks);
        setPersistedExploreBlocks(outlierGridBlocks);
        setPersistedProfileBlocks(profileBlocks);
        // The ordered TURNS power the unified chat-view render — each question above only its own
        // answer (multi-turn fidelity). Populated for EVERY thread (cheap; only rendered when the chat
        // view is active — selector threads restore to their own tool view and never read this), so a
        // pure plain-chat thread also rehydrates per-turn, not flattened. `chatAgentThread` still only
        // gates the restore-to-chat decision below (regression-safe for selector threads).
        // A question stored a moment ago with no answer after it: its run is likely still going on
        // the server (the creator left mid-run and came back). Its turn is the live one meanwhile,
        // with the run's wait under it, until the answer is stored (`REOPENED_WAIT_MS`). Not for a
        // run this tab already saw end with no answer (stopped, or failed: `runs-ended-here`). A
        // stored time ahead of this clock counts as now.
        // New look, a question whose run is kept on it (live sample D1): until that run says it is over
        // (`ended`), however many answer rows it has stored (a chat turn stores one per run it
        // dispatched, then its words), from the run's own start (`REOPENED_SIM_WAIT_MS`). Its turn then
        // carries the rows stored so far. The legacy rule (flag off, or no run kept): only while the
        // question is the chat's last message.
        const turns = orderedTurns(messages);
        const question = lastQuestionOf(messages as RehydrateMessage[]);
        const questionLast = question !== null && question.index === messages.length - 1;
        // New look: the run the question names, kept on it as it ran (spec 2026-12-07 §4, fix B): its
        // skill, its steps so far, when it began (a Retry re-stamps it), and whether it is over (an ended
        // run waits on nothing: `orderedTurns` gives a failed one's turn the steps it reached).
        const storedRun = NEW_LOOK_ENABLED && question ? parseStoredRun(question.message.run) : null;
        const pastAnswers = waitsPastAnswers(storedRun);
        const storedAt =
          question && (questionLast || pastAnswers)
            ? Date.parse(storedRun?.startedAt ?? question.message.created_at ?? "")
            : Number.NaN;
        const askedAt = Math.min(storedAt, Date.now());
        const lastTurn = turns[turns.length - 1];
        const chatId = data.threadId ?? null;
        const waitWindow =
          storedRun !== null || isSimulationTurn(lastTurn?.userTurn) ? REOPENED_SIM_WAIT_MS : REOPENED_WAIT_MS;
        if (sentMeanwhile) {
          // The send's run is the live turn, so no wait for a reopened chat (a send ends that wait, and
          // its question goes into history). Its route may have stored its ask before this read: then
          // the last turn is that ask with no answer yet, and it is left out, as the live turn's own
          // (a fold puts it in history once its answer is in).
          const liveAsk = lastUserTurnRef.current?.trim();
          const liveStored = !!liveAsk && lastTurn?.blocks.length === 0 && lastTurn.userTurn?.trim() === liveAsk;
          setPersistedChatTurns(liveStored ? turns.slice(0, -1) : turns);
          setReopenedWait(null);
        } else if (
          chatId &&
          question &&
          lastTurn?.userTurn &&
          (pastAnswers || lastTurn.blocks.length === 0) &&
          Number.isFinite(askedAt) &&
          Date.now() - askedAt < waitWindow &&
          !runEndedHere(chatId, lastTurn.userTurn) &&
          !storedRun?.ended
        ) {
          setPersistedChatTurns(turns.slice(0, -1));
          setLastUserTurnState(lastTurn.userTurn);
          setReopenedWait({
            id: (reopenedWaitIds += 1),
            threadId: chatId,
            questionId: question.message.id ?? null,
            turn: lastTurn,
            until: askedAt + waitWindow,
            startedAt: askedAt,
            run: storedRun,
            stopped: null,
          });
        } else {
          setPersistedChatTurns(turns);
          setReopenedWait(null);
        }

        // ── RESTORE on rehydration — but restore the RUN, never the ARM ─────────
        //
        // This used to restore `activeTool` from the last persisted card, because every
        // thread-view gate required `activeTool ===` its matching tool and a reload
        // otherwise rendered a blank home under a pinned composer. Lane 1 deleted those
        // gates, and the one-shot (Lane 2 step 5) makes restoring the ARM actively wrong:
        // reload into a thread of hook cards and the composer would sit silently armed on
        // Hooks with no pill left to disarm it, so the next plain sentence you typed would
        // buy another pack. THE ARM NEVER SURVIVES A RELOAD — it resets to the front door.
        //
        // What the last card DOES still tell us is which skill produced what is on screen,
        // and that is `runningTool`: it keeps the Room Rewrite CTA alive across a reload
        // (it gates on hooks/idea/script) without arming anything.
        const TYPE_TO_TOOL: Record<string, ToolId> = {
          'idea-card': 'idea',
          'hook-card': 'hooks',
          'script-card': 'script',
          'remix-card': 'remix',
          'outlier-grid': 'explore',
          'video-test-card': 'test',
        };
        let ranSkill: ToolId | null = null;
        for (let i = messages.length - 1; i >= 0 && !ranSkill; i--) {
          const blocks = messages[i]?.blocks ?? [];
          for (let j = blocks.length - 1; j >= 0; j--) {
            const t = blocks[j]?.type;
            if (t && TYPE_TO_TOOL[t]) { ranSkill = TYPE_TO_TOOL[t]; break; }
          }
        }
        // Only seed when nothing has run since this thread was opened — otherwise this
        // round-trip lands on top of a run the creator started while it was in flight.
        if (!hasDispatchedRunRef.current) setRunningTool(ranSkill);
        // `chatAgentThread` no longer changes anything here: every thread renders through the
        // one unified stream, so there is no per-tool view left for it to route to. It stays
        // read above only as the marker it is.
        void chatAgentThread;
        // Guarded by hasUserSelectedToolRef so an arm made while this fetch was in flight
        // (a Start tile tapped during the load) always wins over the reset.
        if (!hasUserSelectedToolRef.current) {
          setActiveTool(DEFAULT_TOOL);
        }
      } catch {
        // Network error or parse error — silent (no crash, views stay idle)
        unseed();
      } finally {
        // A1: clear the rehydrate flag once the load settles (success, 401, or error).
        // Guarded by `cancelled` so a stale fetch from a superseded switch never clears
        // the flag the newer switch just set (that newer fetch owns the clear).
        if (!cancelled) setRehydrating(false);
      }
    }
    void loadPersistedBlocks();
    return () => { cancelled = true; };
  // Re-runs on thread switch (activeThreadSignal); other refs are stable.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadSignal]);

  // ── Audience list fetch (UX-01 — lifted from AudienceChip) ─────────────────
  // Populates the audience popover. Silent on 401 (not logged in yet).
  useEffect(() => {
    let cancelled = false;
    async function fetchAudiences() {
      try {
        const res = await fetch("/api/audiences");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          audiences?: Audience[];
          lastAudienceId?: string | null;
        };
        if (cancelled) return;
        const list = data.audiences ?? [];
        setAudiences(list);
        // Seed the active audience from the user-level last-used pin (resolveUserAudience)
        // so a page reload restores the calibrated audience instead of resetting to General.
        // Guarded so a deliberate pick made while this fetch was in flight always wins; and
        // only seed an id that is actually in the loaded list (a stale/deleted id → General).
        // An open chat's own pin, applied by the open-thread read, wins over last-used (2026-12-11).
        if (
          !hasUserSelectedAudienceRef.current &&
          data.lastAudienceId &&
          list.some((a) => a.id === data.lastAudienceId)
        ) {
          lastUsedAudienceIdRef.current = data.lastAudienceId;
          if (typeof threadPinRef.current !== "string") setSelectedAudienceId(data.lastAudienceId);
        }
      } catch {
        // silent — popover renders the empty state
      }
    }
    void fetchAudiences();
    return () => { cancelled = true; };
  }, []);

  // ── Audience select (UX-01 — per-thread pin, D-04) ─────────────────────────
  // null = General (sentinel). Persists to the open thread when one exists.
  // Non-fatal: the pill reflects optimistic state even if the PATCH fails.
  const handleSelectAudience = useCallback(async (audience: Audience) => {
    const newId = audience.is_general ? null : audience.id;
    // Mark a deliberate pick so the mount-time last-used seed never clobbers it (race guard).
    hasUserSelectedAudienceRef.current = true;
    audiencePicksRef.current += 1;
    setSelectedAudienceId(newId);
    // Persist the USER-level last-used audience (resolveUserAudience) so the choice survives a
    // page reload + seeds new threads/surfaces. Only a real audience UUID (or null=General) is a
    // valid last-used pin — virtual preset ids stay session-local (like the thread pin, below).
    // Fire-and-forget: non-fatal if it fails (the in-memory selection still reflects the pick).
    if (newId === null || UUID_PATTERN.test(newId)) {
      lastUsedAudienceIdRef.current = newId;
      const put = fetch("/api/settings/last-audience", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audienceId: newId }),
      }).catch(() => {});
      // v8 Phase 2: advance the shelf's warm key only AFTER the persist settles —
      // the drops route server-resolves the audience, so a key that leads the PUT
      // would cache the OLD audience's cards under the NEW key (use-lazy-warm doc).
      if (CONCEPT_V8_ENABLED) void put.then(() => setWarmAudienceKey(newId ?? "general"));
      // The current account follows the last-picked audience (GET /api/profile): once the PUT has
      // settled, every face and the You page read it again.
      void put.then(() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.profile.current() });
        void queryClient.invalidateQueries({ queryKey: youKeys.all });
      });
    }
    // WR-02: reconcile the active skill with the new audience's mode. If the current
    // tool isn't valid in the new mode (e.g. "simulate" lingering after a General →
    // Socials switch, which would silently router.push away + discard the draft),
    // reset to the in-mode default — "test" for socials, the first General verb for
    // general — so the pill, slash menu, placeholder, and submit path stay coherent.
    const newMode = audience.mode ?? "socials";
    // An out-of-mode arm resets to the in-mode front door. The socials fallback used to be
    // "test" — the most expensive skill in the product, silently armed by switching audience.
    setActiveTool((current) =>
      getSkill(current).modes.includes(newMode)
        ? current
        : newMode === "general" ? "profile" : DEFAULT_TOOL,
    );
    if (!openThreadId) return;
    // Only persist a per-thread pin for null (General) or a REAL audience UUID. Virtual
    // preset ids ("preset-growth"/"preset-conversion") are not UUIDs and threads
    // .active_audience_id is a uuid column — PATCHing one used to 500. Presets stay
    // session-local (optimistic pill) until materialized into a real row. (Bug: P13.)
    if (newId !== null && !UUID_PATTERN.test(newId)) return;
    try {
      await fetch(`/api/threads/${openThreadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active_audience_id: newId }),
      });
    } catch {
      // non-fatal — chip reflects optimistic state
    }
  }, [openThreadId, queryClient]);

  // ── Built/cloned SIM → active audience (UX-04 / D-03) ───────────────────────
  // The chooser's template path returns a saved General SIM. Append it to the local
  // list (so the picker shows it immediately) and select it so the new General SIM
  // is active — driving the mode-scoped skill menu + reactor.
  const handleBuiltAudience = useCallback((saved: Audience) => {
    setAudiences((prev) =>
      prev.some((a) => a.id === saved.id) ? prev : [...prev, saved],
    );
    hasUserSelectedAudienceRef.current = true;
    audiencePicksRef.current += 1;
    setSelectedAudienceId(saved.id);
    // Persist the built SIM as the user-level last-used so it survives reload (mirrors
    // handleSelectAudience). Real UUID by construction (a saved row). Fire-and-forget.
    if (UUID_PATTERN.test(saved.id)) {
      lastUsedAudienceIdRef.current = saved.id;
      void fetch("/api/settings/last-audience", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audienceId: saved.id }),
      })
        .catch(() => {})
        .then(() => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.profile.current() });
          void queryClient.invalidateQueries({ queryKey: youKeys.all });
        });
    }
    setBuildOpen(false);
  }, [queryClient]);

  // ── "Test full →" handoff (Task 2 — D-05/D-06, HOOKS-03) ──────────────────
  // Invoked by HookCardRenderer via HookTestContext when the creator clicks
  // "Test full →". Switches to the Test tool + stores a visible brief above the
  // upload affordance ("shoot this hook → upload → Max scores the real thing").
  // CRITICAL: does NOT invoke any model on the hook text (D-05 honesty spine).
  const handleTestHook = useCallback((hookLine: string, audienceArchetype: string) => {
    setActiveTool("test");
    setShowUpload(true); // Test absorbs upload — reveal the drop zone for the real video
    setTestBrief({ hookLine, audienceArchetype });
  }, []);

  // ── "Write script →" handoff (Plan 06-05 gap-close — CHAIN_HANDOFFS hooks→script) ──
  // Invoked by HookCardRenderer via HookWriteScriptContext when the creator clicks
  // "Write script →". Switches to the Script tool and starts a script run anchored on
  // the chosen hookLine (streams into ScriptThreadView, mirroring the Script-chip path).
  // The hook is the anchor (PINNED: /api/tools/script accepts { ask?, anchor, platform }).
  // CRITICAL: NEVER sets pendingSealRef / calls stream.start — Script never navigates to /analyze.
  //
  // ── Stage B (B1): the SAME CTA, through the one brain ──────────────────────────────────────
  // With the flag on it stops POSTing the pinned one-shot and sends the click into the chat route
  // as a pinned skill (`script`) plus the clicked line as the `anchor` rider. Why bother, when the
  // one-shot works: the one-shot is a second front door with its own memory. It cannot see the
  // conversation, so the run it produces knows the hook and nothing else the creator has said this
  // session, and the turn it writes never enters the agent's transcript — the next question about
  // "that script" starts from nothing. Routing it through the loop gives the CTA the same context
  // and the same continuity a typed ask already has, while `forceSkill` + `forceAnchor` keep the
  // guarantee that made it a one-shot: this exact line, that exact skill, no re-litigation.
  const handleWriteScript = useCallback(
    (hookLine: string, _audienceArchetype: string, label?: string) =>
      sendOrHold(() => {
        // New look: held while the last answer's stream is still open with its answer in, and sent once
        // it has closed and folded (`sendOrHold`); every line below runs then, as it would at the tap.
        // The script appends at the BOTTOM, but the hook card that started it can be thousands of
        // pixels up — every completed turn keeps its cards, so pressing "Write the script →" on a
        // card from an earlier turn is normal. Measured signed-in 2026-08-05: the run streamed a
        // full script 8,478px below the viewport and the view never moved, so the tap read as the
        // app doing nothing for 90s. Same rule as a chip: an explicit tap is consent to be taken
        // to its result (see sendChatFollowup).
        showSentTurn();
        // This FIRES a script run (below) rather than arming one, so it names the RUN. Arming the
        // composer here would strand the creator on Script after a card CTA they never aimed at
        // the field — the one-shot's whole point.
        noteRun("script");
        setScriptAnchorHook(hookLine); // PR-2: cite this input hook in the script intro
        if (ONE_BRAIN_ENABLED) {
          // The ask is written out because the chat route persists it as the user turn — so the thread
          // reads as the creator asking for this, which is exactly what pressing the CTA was. The hook
          // itself rides as `anchor` (data), never folded into the sentence: the loop pins it onto the
          // round-1 call verbatim, and a paraphrase would be a different anchor.
          // A pack's row names itself ("hook 2", thread feel §4.7), so the thread says which one was
          // scripted; from anywhere with no row number (a sheet, a remix, a result page) it stays as before.
          const ask = label ? `Write the script for ${label}.` : "Write the script from this hook.";
          setLastUserTurn(ask);
          chat.reset();
          void chat.start(ask, platform, "script", { anchor: hookLine });
          return;
        }
        script.reset();
        // ask empty — the carried hookLine anchors the script generation.
        void script.start("", platform, hookLine, intent);
      }),
    [script, chat, platform, intent, showSentTurn, sendOrHold, setLastUserTurn],
  );

  // ── New look: "Script this one" from a text's result page (thread answers step 2) ──────────────
  // The page (/simulation/hook/…) left the text for its thread in sessionStorage (`leaveScriptFrom`),
  // pointed the active-thread cookie at that thread and came back to /home. Once a thread has loaded
  // (`openThreadId` is null on every mount and is set in the same batch as the thread's turns;
  // `!rehydrating` keeps a switch in progress from counting), take what was left for THAT thread and
  // run today's write-script turn with it, once. Nothing left, or left for another thread: nothing.
  // Never read from the address: a link must not be able to start a paid turn. Flag off: nothing.
  // Read once per mount: the entry is only ever written on the result page, where this composer is
  // not mounted, and coming back remounts it. (If /home were ever kept alive across routes, the ref
  // would already be set and the turn would silently not run: fails safe, but would need a re-read.)
  const scriptFromReadRef = useRef(false);
  useEffect(() => {
    if (!NEW_LOOK_ENABLED || scriptFromReadRef.current) return;
    if (openThreadId === null || rehydrating) return;
    scriptFromReadRef.current = true;
    const text = takeScriptFrom(openThreadId);
    if (text === null) return;
    handleWriteScript(text, "");
  }, [openThreadId, rehydrating, handleWriteScript]);

  // ── Script → Test handoff (Plan 06-05 — D-05/D-06, SCRIPT-01) ─────────────
  // Invoked by ScriptCardRenderer via ScriptTestContext when "Test full →" is clicked.
  // Carries the script opener line as the test brief (D-07 honesty spine).
  // CRITICAL: does NOT invoke any model on the script text (D-05 honesty spine).
  const handleTestScript = useCallback((openingBeatLine: string, _scriptBrief: string) => {
    setActiveTool("test");
    setShowUpload(true); // Test absorbs upload — reveal the drop zone for the real video
    // Surface the script opener as the hook brief (matches the visual brief posture)
    setTestBrief({ hookLine: openingBeatLine, audienceArchetype: "script opener" });
  }, []);

  // ── Remix → Hooks handoff (Plan 06-05 — REMIX-01) ─────────────────────────
  // Invoked by RemixCardRenderer via RemixDevelopContext when "Develop into hooks →" is clicked.
  // Card-POST model: POSTs adaptedHook as anchor to /api/tools/ideas/develop (PINNED endpoint).
  // After develop completes, reloads the open thread to surface the new hook cards.
  // CRITICAL: this fires ONLY on explicit tap (D-05 honesty spine).
  // CRITICAL: NEVER arms pendingSealRef / calls stream.start (T-03-13/T-06-20).
  const handleDevelopRemix = useCallback(async (adaptedHook: string, remixPlatform: string) => {
    // Re-pin for the same reason handleWriteScript does: the developed hook cards land at the
    // bottom of the thread, and the remix card that was tapped can be far above it.
    // New look too (thread feel): its cards come back with the thread's reload, as a persisted turn,
    // never in the live slot, so no turn of this send would carry its number; an arm would only hold
    // the view still for its whole wait. Following the end is what shows them.
    scrollThreadToBottom();
    // POSTs a develop run below — it fires, so it names the RUN, not the composer's arm.
    noteRun("hooks");
    hooks.reset();
    try {
      // POST the adapted hook as the anchor to the PINNED develop endpoint.
      // ideaId is absent — PINNED CONTRACT: { ideaId?, anchor, platform } → ideaId optional.
      const res = await fetch('/api/tools/ideas/develop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anchor: adaptedHook, platform: remixPlatform }),
      });
      if (!res.ok) {
        const err: unknown = await res.json().catch(() => null);
        reportSession401(res.status); // session dialog if the session died
        reportCredit402(res.status, err); // wall dialog if it's the credit 402
        return;
      }
      // After develop persists the hook cards, reload the open thread so they appear.
      const threadRes = await fetch('/api/threads/open');
      if (!threadRes.ok) return;
      const data = await threadRes.json() as {
        messages?: Array<{ blocks?: Array<{ type?: string; props?: unknown }> }>;
      };
      const messages = data.messages ?? [];
      const allBlocks = messages.flatMap((m: { blocks?: Array<{ type?: string; props?: unknown }> }) => m.blocks ?? []);
      const newHookBlocks = allBlocks.filter((b: { type?: string }) => b.type === 'hook-card');
      setPersistedHookBlocks(newHookBlocks);
      // Thread-unification: the developed hook cards render through PersistedThreadStream, which reads
      // persistedChatTurns — NOT persistedHookBlocks. Refresh the unified stream so the cards actually
      // appear (the develop endpoint has no SSE, so hooks.isStreaming never flips and the live view
      // never mounts). Without this the thread switches to hooks and shows a blank gap until reload.
      setPersistedChatTurns(orderedTurns(messages));
    } catch {
      // Network error — silent (user can retry)
    }
  }, [hooks, scrollThreadToBottom]);

  // ── Explore in-place thread reload (Plan 11-07 — RESEARCH Q2) ──────────────
  // After a tile "Remix → Read" tap, the remix-card persists to the SAME open
  // thread. Explore renders in-thread in /home, so we refetch GET /api/threads/open
  // and re-filter the persisted blocks IN PLACE (NEVER router.push — Pitfall 1 sibling).
  // Re-filtering remix-card is what surfaces the freshly-persisted Read; we also
  // refresh outlier-grid so the grid stays in sync. Mirrors handleDevelopRemix's shape.
  const reloadOpenThread = useCallback(async () => {
    try {
      const res = await fetch('/api/threads/open');
      if (!res.ok) return;
      const data = await res.json() as {
        messages?: Array<{ blocks?: Array<{ type?: string; props?: unknown }> }>;
      };
      const messages = data.messages ?? [];
      const allBlocks = messages.flatMap(
        (m: { blocks?: Array<{ type?: string; props?: unknown }> }) => m.blocks ?? [],
      );
      const outlierGridBlocks = allBlocks.filter((b: { type?: string }) => b.type === 'outlier-grid');
      const remixBlocks = allBlocks.filter((b: { type?: string }) => b.type === 'remix-card');
      setPersistedExploreBlocks(outlierGridBlocks);
      setPersistedRemixBlocks(remixBlocks);
    } catch {
      // Network error — silent (the grid stays; the user can retry the tap)
    }
  }, []);

  // Reload the CHAT thread into the ordered-turn buckets (persistedChatTurns/Blocks). Shared by the
  // post-turn swap effect (below) and the in-thread input affordance (a Remix from a pasted link
  // persists its card server-side, then calls this so the card surfaces in-place). no-store: this is
  // a live poll for a just-persisted block; a cached GET would serve the pre-run thread.
  // Its two halves, for the folds below (new look: a sheet opened while the read is out must stop
  // the fold between them): reading the thread (its messages, or null for a failed or empty read)
  // and putting what was read on screen.
  type ChatThreadMessages = Array<{ role?: string; blocks?: Array<{ type?: string; props?: unknown }> }>;
  // With the chat the read names: the pointer can move between reads (another tab, a switch), and a
  // caller that holds a chat (the reopened wait) applies only its own.
  const readOpenThread = useCallback(async (): Promise<{ threadId: string | null; messages: ChatThreadMessages } | null> => {
    try {
      const res = await fetch('/api/threads/open', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json()) as { threadId?: string; messages?: ChatThreadMessages };
      const messages = data.messages ?? [];
      return messages.length === 0 ? null : { threadId: data.threadId ?? null, messages };
    } catch {
      // Network error — leave current state; the next reload reconciles it.
      return null;
    }
  }, []);
  const readChatThread = useCallback(async (): Promise<ChatThreadMessages | null> => {
    return (await readOpenThread())?.messages ?? null;
  }, [readOpenThread]);
  const applyChatThread = useCallback((messages: ChatThreadMessages) => {
    setPersistedChatTurns(orderedTurns(messages));
    setPersistedChatBlocks(orderedAssistantBlocks(messages).filter((b) => b.type === 'markdown'));
  }, []);
  const reloadChatThread = useCallback(async (): Promise<boolean> => {
    const messages = await readChatThread();
    if (!messages) return false;
    applyChatThread(messages);
    return true;
  }, [readChatThread, applyChatThread]);

  // The reopened chat's wait (see `REOPENED_WAIT_MS`): the chat is read again every few seconds (not
  // while a read is out, nor while the page is hidden), and at once when a run let go here ends (it may
  // be this chat's). Each read of THIS chat (a read can name another, if the pointer moved) refreshes the
  // wait, or ends it (`reopenedWaitAfterRead`): a run kept on the question is over once it says so
  // (`ended`), else at the first message after the question. Over, the read goes on screen as a fold puts
  // a run in history. At the limit, the question and what was stored after it. A thread switch ends it
  // (reset).
  const reopenedUntil = reopenedWait?.until ?? null;
  useEffect(() => {
    if (reopenedUntil === null) return;
    let cancelled = false;
    let reading = false;
    const tick = () => {
      if (Date.now() >= reopenedUntil) {
        endReopenedWait();
        return;
      }
      if (reading || (typeof document !== "undefined" && document.hidden)) return;
      reading = true;
      void (async () => {
        try {
          const read = await readOpenThread();
          const wait = reopenedWaitRef.current;
          if (cancelled || !read || !wait || read.threadId !== wait.threadId) return;
          // Still going: its run and the rows stored so far (new look). A run kept as failed ends the wait as
          // an answer does: the chat goes on screen, its last turn the steps it reached (owner §0.5).
          const next = reopenedWaitAfterRead(wait, read.messages as RehydrateMessage[], Date.now());
          if (next) {
            if (next !== wait) setReopenedWait(next);
            return;
          }
          applyChatThread(read.messages);
          setReopenedWait(null);
          void queryClient.invalidateQueries({ queryKey: queryKeys.threads.list() });
        } finally {
          reading = false;
        }
      })();
    };
    const timer = setInterval(tick, REOPENED_POLL_MS);
    const stopHearing = subscribeLetGoRunsEnded(tick);
    return () => {
      cancelled = true;
      clearInterval(timer);
      stopHearing();
    };
  }, [reopenedUntil, readOpenThread, applyChatThread, endReopenedWait, setReopenedWait, queryClient]);

  // A send ends the wait and goes on: the question goes back into history before the new run's turn
  // takes the live slot. Before paint, so it is never missing. A run of ours, not the wait itself: a
  // reopened chat turn's wait holds the field (`reopenedHoldsField`), and a send from the field then
  // waits, but a run started another way (a card's own button) still ends it. Flag off the wait never
  // holds the field, so this is `isAnyStreaming`, as before.
  const ownRunStreaming =
    ideas.isStreaming || hooks.isStreaming || script.isStreaming || remix.isStreaming || explore.isStreaming || chat.isStreaming || account.isStreaming;
  useLayoutEffect(() => {
    if (ownRunStreaming && reopenedWaitRef.current) endReopenedWait();
  }, [ownRunStreaming, endReopenedWait]);

  // A run that ends here with no answer (stopped, or failed) is noted for its chat, so coming back to
  // that chat shows no wait for it (`runs-ended-here`).
  const endedWithoutAnswer = !!activeRun && !activeRun.isStreaming && (activeRun.isStopped || !!activeRun.error);
  useEffect(() => {
    if (endedWithoutAnswer && openThreadId && lastUserTurn?.trim()) noteRunEndedHere(openThreadId, lastUserTurn);
  }, [endedWithoutAnswer, openThreadId, lastUserTurn]);

  // The in-thread input affordance (input-request block) reloads the chat thread on completion so its
  // result card surfaces in-place. Memoised so the block's context consumers don't re-render each pass.
  const inThreadInputValue = useMemo(() => ({ onComplete: reloadChatThread }), [reloadChatThread]);

  // ── Evidence-drop affordance (D-07 — the additive Profile inbox) ────────────
  // reloadProfileThread re-reads the open thread and re-filters the profile-read +
  // reaction-distribution blocks IN PLACE. It surfaces (a) the profile-read just
  // persisted by /api/tools/profile and (b) the reaction-distribution the
  // profile-read card's own "Simulate a message →" CTA persists to the SAME thread
  // (SIMU-03 one-thread wow). Mirrors reloadOpenThread's shape. Never navigates.
  const reloadProfileThread = useCallback(async () => {
    try {
      // no-store: this is a live poll for the just-persisted reaction-distribution.
      // A default-cached repeated GET serves the pre-reaction thread, so the card
      // never auto-surfaces in-session (a full reload revalidated, masking it).
      const res = await fetch('/api/threads/open', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        messages?: Array<{ blocks?: Array<{ type?: string; props?: unknown }> }>;
      };
      const messages = data.messages ?? [];
      const allBlocks = messages.flatMap(
        (m: { blocks?: Array<{ type?: string; props?: unknown }> }) => m.blocks ?? [],
      );
      const profileBlocks = allBlocks.filter(
        (b: { type?: string }) =>
          b.type === 'profile-read' ||
          b.type === 'reaction-distribution' ||
          b.type === 'prediction-gauge' || // 07-04: the Predict (analyst-panel) result block
          b.type === 'multi-audience-read', // the Read — tool-agnostic (mirrors rehydration)
      );
      setPersistedProfileBlocks(profileBlocks);
      // Thread-unification: the profile-read / reaction-distribution / prediction-gauge / Read cards
      // render through PersistedThreadStream (persistedChatTurns), NOT the retired persistedProfileBlocks
      // bucket. Refresh the unified stream so an evidence-drop / Simulate / Predict result surfaces
      // in-session (dormant behind HORIZONTAL_ENABLED today, but the write path must stay honest).
      setPersistedChatTurns(orderedTurns(messages));
    } catch {
      // Network error — silent (the user can retry the drop)
    }
  }, []);

  // ── Chat-agent live-turn persistence (SCROLL/DISAPPEAR fix) ─────────────────
  // useChatStream holds only the CURRENT turn (reset on each send), and persistedChatTurns loads
  // only on mount — so a live chat with >1 turn dropped earlier turns from view (the user could no
  // longer scroll up; a reload brought them back). When a chat turn finishes (isDone), re-read the
  // open thread (every turn IS persisted server-side) into persistedChatTurns, THEN reset the live
  // turn — swapping the just-finished turn from "live" to "persisted" in ONE commit (React 18 batches
  // the sets after the awaited fetch), so no turn disappears and no duplicate flashes. Every turn now
  // renders from the same clean per-turn path (live === reloaded).
  const { isDone: chatIsDone, isStreaming: chatIsStreaming, reset: chatReset } = chat;
  const chatDoneHandledRef = useRef(false);
  // New look (thread depth, Task 3): both folds wait while one of the look's sheets is open
  // (`open-sheets.ts`). A sheet opened on an answer that has just landed lives in the live turn, and
  // the fold replaces that turn with its persisted copy: the sheet closed under the creator (measured
  // on a phone, 5.5 s after it opened, nobody touching it). A fold that finds a sheet open does not
  // start (its run stays live, `foldPending` stays true, so a follow-up tapped in the sheet is held)
  // and is tried again once the last sheet has closed: the store's own change bumps its retry, never
  // a render. Only a fold not yet started waits, so a retry never cancels one on its way. Flag off:
  // the store is never read, the retries stay 0.
  const [chatFoldRetry, setChatFoldRetry] = useState(0);
  const [runFoldRetry, setRunFoldRetry] = useState(0);
  const chatFoldWaitsRef = useRef(false);
  const runFoldWaitsRef = useRef(false);
  useEffect(() => {
    if (!NEW_LOOK_ENABLED) return;
    return subscribeOpenSheets(() => {
      if (anySheetOpen()) return;
      if (chatFoldWaitsRef.current) {
        chatFoldWaitsRef.current = false;
        setChatFoldRetry((n) => n + 1);
      }
      if (runFoldWaitsRef.current) {
        runFoldWaitsRef.current = false;
        setRunFoldRetry((n) => n + 1);
      }
    });
  }, []);
  useEffect(() => {
    if (!chatIsDone) {
      // A new turn started (or state cleared) — re-arm for the next completion.
      chatDoneHandledRef.current = false;
      chatFoldWaitsRef.current = false;
      return;
    }
    if (chatIsStreaming || chatDoneHandledRef.current) return;
    if (NEW_LOOK_ENABLED && anySheetOpen()) {
      chatFoldWaitsRef.current = true;
      return;
    }
    chatDoneHandledRef.current = true;
    let cancelled = false;
    void (async () => {
      // Persisted history gains the finished turn, THEN the live turn clears — swapping live→persisted
      // with no flash and no dup. chatReset() runs ONLY on a successful reload (and if not cancelled) —
      // a failed fetch must NOT clear an unpersisted turn.
      const messages = await readChatThread();
      if (!messages) return;
      // Cancelled while the read was out (a new send took the live slot): the read still goes on
      // screen, or the finished turn is neither live nor in history until the next fold. Nothing is reset.
      if (cancelled) {
        applyChatThread(messages);
        return;
      }
      // New look: a sheet opened while the read was out is in the live turn, and the swap would close
      // it under the creator. Nothing is applied: the fold waits as one that found a sheet before it
      // started, and reads afresh once the last sheet has closed.
      if (NEW_LOOK_ENABLED && anySheetOpen()) {
        chatDoneHandledRef.current = false;
        chatFoldWaitsRef.current = true;
        return;
      }
      applyChatThread(messages);
      chatReset();
      // New look (thread feel, spec §5.1): the turn is in history, and with it the chat's stored
      // title, so the list is read again (the sidebar, Home's Recent, the header). Flag off: as before.
      if (NEW_LOOK_ENABLED) void queryClient.invalidateQueries({ queryKey: queryKeys.threads.list() });
    })();
    return () => {
      cancelled = true;
    };
  }, [chatIsDone, chatIsStreaming, chatReset, readChatThread, applyChatThread, queryClient, chatFoldRetry]);

  // ── Run completion → the thread owns it (thread unification) ────────────────
  // THE fix for "I ask for hooks, then want something else, and sometimes it doesn't work."
  //
  // This used to be a SKILL-SWITCH fold: a finished run stayed in its own private view and was
  // folded into the thread only when the creator LEFT the skill. Four ways that lost work —
  // `account`/`test` were not in the fold list at all; a mid-stream switch bailed after the view
  // had already unmounted and never re-fired; a failed reload skipped the reset with the view gone;
  // and even the happy path blinked, because unmount is synchronous while the reload is a
  // round-trip.
  //
  // A run now enters the thread WHEN IT FINISHES, not when the user happens to navigate away —
  // generalizing the chat swap above to every skill. Reload persisted history first, THEN reset the
  // live stream, so the swap is one commit with no gap and no duplicate. Because each route now
  // persists a `run-header` block, the persisted turn carries the same intro + receipt the live one
  // showed: the swap is invisible.
  //
  // reset() runs ONLY on a successful reload — a failed fetch must never clear an unpersisted turn.
  //
  // ⚠️ IT FOLDS ON `isClosed`, NOT ON `isDone`, and the two are not the same moment. Every
  // generative route emits `done` BEFORE its closing line (S2: unblock the UI early), persists that
  // line as a trailing markdown message, and only THEN closes the stream. Folding on `done` reloaded
  // history a beat too early to ever see the outro, which is why this used to need a SECOND reload
  // per run to collect one sentence. Waiting for the close costs the creator nothing — the composer
  // is already unblocked, `isStreaming` still flips on `done` — and it makes the swap atomic: the
  // turn arrives with its closing line already on it instead of the line popping in ~2s later.
  //
  // Close is the only signal that works. A route whose follow-up model call returns empty sends NO
  // `followup` event at all (`if (followupText.trim())`), so waiting on that frame would stall those
  // runs forever; and every hook sets `isClosed` in a `finally`, so an abort or a throw folds too.
  // Streams that never report closure default to `isClosed: true` and fold on `done` as before.
  const runDoneHandledRef = useRef<string | null>(null);
  const activeRunSkill = activeRun?.skill ?? null;
  const activeRunIsDone = activeRun?.isDone ?? false;
  const activeRunIsClosed = activeRun?.isClosed ?? true;
  const activeRunIsStreaming = activeRun?.isStreaming ?? false;
  const activeRunReset = activeRun?.reset;
  const activeRunSettled = activeRunIsDone && activeRunIsClosed;
  useEffect(() => {
    if (!activeRunSkill || !activeRunSettled) {
      if (!activeRunIsDone) runDoneHandledRef.current = null; // re-arm for the next run
      runFoldWaitsRef.current = false;
      return;
    }
    if (activeRunIsStreaming || runDoneHandledRef.current === activeRunSkill) return;
    // New look: not while a sheet is open on it (see the chat's fold above).
    if (NEW_LOOK_ENABLED && anySheetOpen()) {
      runFoldWaitsRef.current = true;
      return;
    }
    runDoneHandledRef.current = activeRunSkill;
    let cancelled = false;
    void (async () => {
      const messages = await readChatThread();
      if (!messages) return;
      // Cancelled while the read was out: the read still goes on screen, nothing is reset (see the
      // chat's fold above).
      if (cancelled) {
        applyChatThread(messages);
        return;
      }
      // New look: a sheet opened while the read was out (see the chat's fold above).
      if (NEW_LOOK_ENABLED && anySheetOpen()) {
        runDoneHandledRef.current = null;
        runFoldWaitsRef.current = true;
        return;
      }
      applyChatThread(messages);
      activeRunReset?.();
      // New look: as the chat's fold above, the list is read again for the title the run stored.
      if (NEW_LOOK_ENABLED) void queryClient.invalidateQueries({ queryKey: queryKeys.threads.list() });
    })();
    return () => {
      cancelled = true;
    };
  }, [
    activeRunSkill,
    activeRunSettled,
    activeRunIsDone,
    activeRunIsStreaming,
    activeRunReset,
    readChatThread,
    applyChatThread,
    queryClient,
    runFoldRetry,
  ]);

  // ── A stopped run whose ask has come into history ───────────────────────────
  // A stopped run is never done, so neither fold above resets it, and it keeps the tail with the
  // creator's ask above it. The route stores that ask before it answers, so any later read of the
  // thread (a fold's, a profile read's, a video's seal) brings it into history, where it is drawn
  // again: once as the persisted turn and once as the live one. History holds it now, so the stopped
  // stream is reset, as a fold resets a finished run once its turn is in. Only a turn that came in
  // after the stop counts: an earlier ask in the same words is another turn, and a read that brings
  // nothing new leaves the stopped turn on screen. Before paint, so the ask is never drawn twice.
  // A stopped "Retry the rest" (turn durability §4.5) stores no ask: its words join the cut-off turn
  // already in history. It is in once a read brings the row the route saves for its Stop, named by
  // the resume's own turn id (`historyNamesTurn`); the ask is not looked for. A stopped Try again or Edit
  // goes by the same rule (below).
  const stoppedTailReset = activeRun?.isStopped ? activeRun.reset : null;
  // …and a stopped Try again or Edit (chat regenerate and edit §6.6): it adds no turn and its words can equal
  // the version it replaces, so it is in once a read brings the row its Stop saved, named by its turn id.
  const stoppedResumeTurn = activeRun?.stream === "chat" && (chat.resumeOf || chat.replaces) ? chat.turnId : null;
  const stoppedSinceRef = useRef<{ turns: number; ask: string | null; turnId: string | null } | null>(null);
  useLayoutEffect(() => {
    if (!stoppedTailReset) {
      stoppedSinceRef.current = null;
      return;
    }
    const since = (stoppedSinceRef.current ??= {
      turns: persistedChatTurns.length,
      ask: stoppedResumeTurn ? null : lastUserTurn?.trim() || null,
      turnId: stoppedResumeTurn,
    });
    const inHistory =
      since.turnId !== null
        ? historyNamesTurn(persistedChatTurns, since.turnId)
        : since.ask !== null && persistedChatTurns.slice(since.turns).some((t) => t.userTurn?.trim() === since.ask);
    if (!inHistory) return;
    stoppedSinceRef.current = null;
    stoppedTailReset();
  }, [stoppedTailReset, persistedChatTurns, lastUserTurn, stoppedResumeTurn]);

  // A chat answer the route cut off, by the same rule: the route saved the turn before it sent the
  // line, so a read of the thread while the failed tail is on screen brings the whole turn in (its
  // ask, its words, its line and Retry the rest). Once history names it, the tail is reset, or the
  // turn is drawn twice. Before paint.
  const cutOffTail =
    activeRun?.stream === "chat" && !activeRun.isStreaming && chat.cutOffTurnId !== null ? chat.cutOffTurnId : null;
  useLayoutEffect(() => {
    if (cutOffTail && historyNamesTurn(persistedChatTurns, cutOffTail)) chatReset();
  }, [cutOffTail, persistedChatTurns, chatReset]);

  // New look (final review 2026-12-08): a chat run that ended stopped or cut off is read into history. No
  // fold reads the thread for it, so its turn stayed live (no Try again, no Edit) until some later read. A
  // read goes on screen only once it names the turn (`historyNamesTurn`), and the two tails above then hand
  // the turn over. A Stop's rows are saved a moment after the abort, so a read that does not name it yet is
  // made again: `ENDED_EARLY_READS` in all, `ENDED_EARLY_READ_GAP_MS` apart. A thread switch or a new send
  // ends the reads (the run's state goes with it). Flag off: nothing.
  const endedEarlyTurn =
    NEW_LOOK_ENABLED && activeRun?.stream === "chat" && !activeRun.isStreaming && (chat.isStopped || chat.cutOffTurnId !== null)
      ? (chat.cutOffTurnId ?? chat.turnId)
      : null;
  useEffect(() => {
    if (!endedEarlyTurn) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const read = async (n: number) => {
      const messages = await readChatThread();
      if (cancelled) return;
      if (messages && historyNamesTurn(orderedTurns(messages), endedEarlyTurn)) {
        applyChatThread(messages);
        return;
      }
      if (n < ENDED_EARLY_READS) timer = setTimeout(() => void read(n + 1), ENDED_EARLY_READ_GAP_MS);
    };
    void read(1);
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [endedEarlyTurn, readChatThread, applyChatThread]);

  // NOTE (2026-07-29): the "late follow-up → one more reload" effect that lived here is GONE, and
  // deliberately so. It existed because the fold above fired on `done` and therefore always reloaded
  // BEFORE the closing line was written — a second GET /api/threads/open per run, to collect one
  // sentence. The fold now waits for `isClosed`, by which point that line is already persisted, so
  // the first reload carries it and there is no second one to schedule.
  //
  // ⚠️ `hasContent()` in use-active-run.ts must still EXCLUDE `followupText`. That exclusion is not
  // about this effect — it is what stops a late frame refilling an emptied stream and re-claiming
  // the tail (the duplicate-turn defect measured live on 2026-07-28). It stays load-bearing.

  // New look (thread feel, step 1, spec §4.1, §4.6): the answer is in, by the one rule the turn
  // draws it with (`answerIsIn`): a run's cards once every stage it reported is done (a dispatched
  // run's stream stays open after them, to bill and write its closing line), anything else when its
  // stream has ended. Two readers here:
  // - the settle: if the answer's end landed just under the field, `settle` brings it up so the last
  //   line and the chips are not half hidden. Once per answer, on the next frame, so what just
  //   landed is laid out first.
  // - the field: Stop only until the answer is in; then, while the stream is still open, its send
  //   arrow, off until the stream closes (Enter stays blocked on `isAnyStreaming`).
  // Flag off: never. Nor for a reopened run: the cards it stored are in, but the run goes on (a chat
  // turn's next run, its words), and only its end, read off its question, says its answer is; the wait
  // then ends and the turn is in history. Until then a turn that can be stopped keeps Stop.
  const answerIn = NEW_LOOK_ENABLED && activeRun !== null && activeRun.stream !== "reopened" && answerIsIn(activeRun);
  const answerInRef = useRef(false);
  useEffect(() => {
    const was = answerInRef.current;
    answerInRef.current = answerIn;
    if (!answerIn || was) return;
    const frame = requestAnimationFrame(() => settle());
    return () => cancelAnimationFrame(frame);
  }, [answerIn, settle]);
  // The field's third state (`finishing`) lasts the few seconds a stream takes to bill and close. If
  // the close stalls (a slow provider, a phone that lost its connection: the chat route sets no time
  // limit), Stop comes back after `FINISHING_STOP_MS`, so the field is never held with no way out.
  // One timer per answer; reset in render once the field is no longer finishing.
  const finishingNow = isAnyStreaming && answerIn;
  const [finishingStalled, setFinishingStalled] = useState(false);
  if (!finishingNow && finishingStalled) setFinishingStalled(false);
  useEffect(() => {
    if (!finishingNow) return;
    const timer = setTimeout(() => setFinishingStalled(true), FINISHING_STOP_MS);
    return () => clearTimeout(timer);
  }, [finishingNow]);
  const fieldFinishing = finishingNow && !finishingStalled;

  // New look (thread depth, Task 2): the release of a follow-up held while the field was finishing
  // (`sendOrHold`, above). It goes once no stream is open and the run that was finishing has folded
  // into the thread: the chat's fold (on `isDone`, once its stream has closed) or any other run's (on
  // `isDone` and `isClosed`) has read the thread again and reset the run. A stream that ended with
  // no answer to fold (an error) lets it go at once; a fold whose reload failed, at the timer.
  // A run whose answer is in and that has not folded into the thread yet: a fold on its way, or a
  // run that has reported `done` with its stream still open (a skill's own run writes its closing
  // line then; ruling 18 leaves the field at rest, but a follow-up sent from inside the thread there
  // takes the live slot from an answer not yet in history: its pack left the screen for the new
  // run's whole wait, and the route stores that line after the new question).
  const foldPending =
    (chat.isDone && !chat.isStreaming) ||
    (activeRunSettled && !activeRunIsStreaming) ||
    (activeRunIsDone && !activeRunIsClosed);
  // Before paint, so no tap can land between the frame that shows the answer in (or the stream
  // closed) and these.
  useLayoutEffect(() => {
    finishingRef.current = finishingNow;
    foldPendingRef.current = foldPending;
  }, [finishingNow, foldPending]);
  useEffect(() => {
    if (!followupHeld || isAnyStreaming || foldPending) return;
    fireHeldFollowup();
  }, [followupHeld, isAnyStreaming, foldPending, fireHeldFollowup]);

  // ── Chat follow-up chips (chat-followups.ts) ───────────────────────────────
  // A tapped follow-up continues the conversation in THIS chat thread: it echoes the prompt as the
  // optimistic user bubble (lastUserTurn) and re-enters the SSE loop (chat.start). No tool-switch,
  // no blank re-run — the retired chain-handoff CTA did both and lost the topic. The thread already
  // exists (a completed turn is on screen), and the route persists the user turn server-side, so no
  // ensureThreadForSend / user-turn POST is needed here. Fires ONLY on the user's tap (D-05).
  //
  // `skill` is the chip's DECLARED generator (chat-followups.ts). It is forwarded, not re-derived:
  // the chip's sentence reads as subject-less on its own ("Give me a few more hook options."), so
  // the agent used to answer it with a request for a sharper angle and run nothing — measured 0/3,
  // and not fixable by rewording. Carrying the intent as data lets the route pin the first tool
  // choice. Conversational chips ("Which is strongest?") declare none and are unaffected.
  //
  // `opts.cards` (Stage B, B2) is the PACK the chip's sentence points at — the card lines of the
  // turn it sits under, collected by the one component that can see them (ThreadTurn → cardLinesOf).
  // "Rewrite these hooks tighter" has the same problem the declared skill fixed, one level down: the
  // run started, but with no way to see "these" it generated five strangers. Gated on the one-brain
  // flag so a dark build sends the byte-identical body it always sent (the route drops the field
  // regardless — this is the client half of the same lever).
  //
  // `opts.anchor` is the ONE piece a button was pressed on that the run should develop: an idea's
  // "Write hooks" sends the idea here (as a card's script sends its hook, `handleWriteScript`). It is
  // not a pack: sent as `cards` the hooks run counted the pack (one) and rewrote that one line. A
  // follow-up carries one or the other; same flag.
  //
  // `opts.resumeOf` is "Retry the rest" on a cut-off turn (turn durability §4.5): `prompt` is that
  // turn's own ask. The route stores no ask for it and its answer joins the cut-off turn, so it sets
  // no bubble (`lastUserTurn` is left as it is): the live turn draws none while that turn is in
  // history (`liveTurn`, below). No skill and no rider: a resume carries no chip.
  //
  // `opts.answer` is an ask-back panel's answer (Part 2, `AskPanel`): `prompt` is its visible text, drawn as the
  // sent bubble, and the answer goes as the chat body's `answer` (no skill, no rider: the route reads what an
  // option runs from the stored panel). Held like a chip while the last answer's stream is still open. It resolves
  // to the start's outcome: on `"refused"` (the weekly meter, before anything was saved; the wall is up) the
  // question on screen goes back to what it was, as a typed send's does, and the panel is answerable again.
  const sendChatFollowup = useCallback(
    (prompt: string, skill?: string, opts?: Parameters<FollowupHandler>[2]) => {
      const t = prompt.trim();
      if (!t) return;
      const resumeOf = opts?.resumeOf;
      if (resumeOf) {
        sendOrHold(() => {
          showSentTurn();
          chat.reset();
          void chat.start(t, platform, undefined, { resumeOf });
        });
        return;
      }
      const answer = opts?.answer;
      if (answer) {
        return new Promise<ChatStartOutcome>((resolve) => {
          sendOrHold(() => {
            const turnBefore = lastUserTurnRef.current;
            showSentTurn();
            setLastUserTurn(t);
            chat.reset();
            void chat.start(t, platform, undefined, { answer }).then((outcome) => {
              if (outcome === "refused") {
                setLastUserTurn((cur) => (cur === t ? turnBefore : cur));
                releaseSend();
              }
              resolve(outcome);
            });
          });
        });
      }
      // New look: held while the last answer's stream is still open (`sendOrHold`, as a card's script).
      sendOrHold(() => {
        // The answer appends at the BOTTOM, but the chip that started it can be thousands of pixels
        // up — every completed turn keeps its row, so tapping one from an earlier turn is normal.
        // Measured signed-in: tapping a chip 7,000px up ran the skill and streamed cards the creator
        // never saw. An explicit tap is consent to be taken to its result.
        showSentTurn();
        setLastUserTurn(t);
        chat.reset();
        void chat.start(
          t,
          platform,
          skill,
          ONE_BRAIN_ENABLED && opts?.anchor
            ? { anchor: opts.anchor }
            : ONE_BRAIN_ENABLED && opts?.cards?.length
              ? { cards: opts.cards }
              : undefined,
        );
      });
    },
    [chat, platform, showSentTurn, sendOrHold, setLastUserTurn, releaseSend],
  );

  // ── Try again, Edit and the version arrows (spec 2026-12-07-chat-regenerate-edit §6.3–§6.6) ──
  // A replacement is a chat send naming the version it replaces (`replaces`): the turn re-runs in place,
  // held like a chip while the last stream closes. `versionCount` is the arrows' n while it runs (one more
  // than the turn has, or as many when it answers a failed version in place).
  // A flip of the last turn's arrows: drawn at once, saved once flips settle (`useTurnChoice`), and named by
  // every chat send meanwhile (`chat.chosenRef`, kept below). Every send from the field saves a flip still
  // settling first (`flushTurnChoice`), so a row it stores with no question of its own (a Read, a refine)
  // lands in the version on screen.
  const { save: saveTurnChoice, cancel: cancelTurnChoice, flush: flushTurnChoice } = useTurnChoice(openThreadId);
  const [replaceVersionCount, setReplaceVersionCount] = useState<number | null>(null);
  const { start: chatStart } = chat;
  const replaceLastTurn = useCallback(
    (replaces: string, ask: string, versionCount: number, skill?: string) => {
      const t = ask.trim();
      if (!t) return;
      sendOrHold(() => {
        // A flip still settling is dropped: the replacement makes its own version current, and a flip
        // saved after its new question would make the older version current on reload.
        cancelTurnChoice();
        showSentTurn();
        setLastUserTurn(t);
        setReplaceVersionCount(versionCount);
        chatReset();
        void chatStart(t, platform, skill, { replaces });
      });
    },
    [chatStart, chatReset, platform, showSentTurn, sendOrHold, setLastUserTurn, cancelTurnChoice],
  );
  // A flip names the newest version on screen: the route refuses it once a newer one is stored (a Try again
  // pressed while it was in flight, or one from another tab), so that version's late rows stay in it.
  const chooseLastVersion = useCallback(
    (userMessageId: string) => {
      const newest = newestVersionOf(persistedChatTurns);
      if (!newest) return;
      setPersistedChatTurns((turns) => chooseVersion(turns, userMessageId));
      saveTurnChoice(userMessageId, newest);
    },
    [saveTurnChoice, persistedChatTurns],
  );
  // A live Try again or Edit (§6.6) draws in place of the turn it replaces: that turn is not drawn while the
  // replacement owns the live slot (`persistedStreamTurns`, below). The fold (or a stopped replacement's
  // reset) brings it back, on its new version.
  const replacingId = activeRun?.stream === "chat" ? chat.replaces : null;
  const lastPersisted = persistedChatTurns[persistedChatTurns.length - 1];
  const replacingLast =
    !!replacingId && !!lastPersisted && (lastPersisted.versions ?? [lastPersisted]).some((v) => v.userMessageId === replacingId);
  // A stopped or cut-off replacement in the live slot: the route has stored its version, the newest and so
  // the current one, but no read has brought it yet, so the turns still show the version it replaced.
  const replacementStored = replacingLast && (!!activeRun?.isStopped || chat.cutOffTurnId !== null);
  // The version of the last turn on screen, for every chat send (`chosen`). Before paint, so no send reads
  // a stale one. None while a stored replacement holds the live slot: naming the version it replaced would
  // make that one current again under the next question. A replacement that never reached the route (a
  // failed request) leaves the shown version named, a flip it cancelled included.
  const chosenRef = chat.chosenRef;
  useLayoutEffect(() => {
    chosenRef.current = replacementStored ? null : shownChoiceOf(persistedChatTurns);
  }, [persistedChatTurns, chosenRef, replacementStored]);

  // Stage a dropped/selected evidence file. Unsupported types (.docx/.pdf — D-09)
  // set the inline muted reject; never a blocking modal. Server re-validates (T-05-18).
  const acceptEvidenceFile = useCallback((f: File) => {
    if (classifyEvidence(f) === null) {
      setEvidenceFile(null);
      setEvidenceError(EVIDENCE_UNSUPPORTED);
      return;
    }
    setEvidenceError(null);
    setEvidenceFile(f);
  }, []);

  // POST the staged evidence to /api/tools/profile (built in 05-04). file_text/image
  // ride a base64 JSON body; a short clip is staged to Supabase storage first (mirrors
  // the Test upload path) then posted as a storagePath. On success the profile-read
  // block is persisted to the open thread — reloadProfileThread surfaces it.
  const handleProfileSubmit = useCallback(async () => {
    if (!evidenceFile || profiling) return;
    flushTurnChoice();
    const kind = classifyEvidence(evidenceFile);
    if (kind === null) {
      setEvidenceError(EVIDENCE_UNSUPPORTED);
      return;
    }
    setProfiling(true);
    setEvidenceError(null);
    // WR-04 — track a staged clip so a downstream failure can clean it up (no orphaned
    // blob). Safe here because /api/tools/profile is synchronous: a non-ok response means
    // the server rejected the read, so the file is ours to remove.
    const supabase = createClient();
    let stagedPath: string | null = null;
    try {
      let res: Response;
      if (kind === 'video') {
        // Stage the clip to storage, then post the sanitized key (the route re-checks it).
        const { data: userData } = await supabase.auth.getUser();
        const userId = userData.user?.id;
        if (!userId) {
          // WR-04: was a silent no-op — surface the expired session via the evidence slot.
          setEvidenceError(EVIDENCE_RUN_FAILED);
          setProfiling(false);
          return;
        }
        const ext = (evidenceFile.name.split('.').pop() ?? 'mp4').toLowerCase();
        const path = `${userId}/${nanoid()}.${ext}`;
        const { error } = await supabase.storage
          .from('videos')
          .upload(path, evidenceFile, {
            contentType: evidenceFile.type || 'video/mp4',
            upsert: false,
          });
        if (error) {
          setEvidenceError(EVIDENCE_RUN_FAILED);
          setProfiling(false);
          return;
        }
        stagedPath = path;
        res = await fetch('/api/tools/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'video',
            storagePath: path,
            isProfiledSubject: true,
            filename: evidenceFile.name,
          }),
        });
      } else {
        const dataBase64 = await fileToBase64(evidenceFile);
        res = await fetch('/api/tools/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind,
            file: { name: evidenceFile.name, type: evidenceFile.type, dataBase64 },
          }),
        });
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: EVIDENCE_RUN_FAILED }));
        // 401 first. The staged-clip cleanup below still has to run, so this records the cause
        // rather than returning early — otherwise the error line reads the `Unauthorized` slug.
        const deadSession = reportSession401(res.status);
        reportCredit402(res.status, err); // wall dialog if it's the credit 402
        setEvidenceError(
          deadSession
            ? SESSION_EXPIRED_MESSAGE
            : ((err as { error?: string }).error ?? EVIDENCE_RUN_FAILED),
        );
        // WR-04: the server rejected the read — drop the staged clip so it doesn't orphan.
        if (stagedPath) void supabase.storage.from('videos').remove([stagedPath]).catch(() => {});
        return;
      }
      // Persisted to the open thread — clear the chip + surface the profile-read card.
      setEvidenceFile(null);
      await reloadProfileThread();
    } catch {
      setEvidenceError(EVIDENCE_RUN_FAILED);
      // WR-04: request threw after the clip was staged — best-effort cleanup.
      if (stagedPath) void supabase.storage.from('videos').remove([stagedPath]).catch(() => {});
    } finally {
      setProfiling(false);
    }
  }, [evidenceFile, profiling, reloadProfileThread, flushTurnChoice]);

  // The profile-read card owns its own "Simulate a message →" CTA, which POSTs to
  // /api/tools/simulate and persists the reaction-distribution to the SAME open thread
  // (then shows "check the thread below"). The card cannot call back into the composer,
  // so while a profile-read is shown without its reaction yet, poll the open thread so
  // the reaction-distribution surfaces live (bounded; self-clears once it lands).
  const awaitingReaction =
    persistedProfileBlocks.some((b) => b?.type === 'profile-read') &&
    !persistedProfileBlocks.some((b) => b?.type === 'reaction-distribution');
  useEffect(() => {
    if (!awaitingReaction) return;
    let tries = 0;
    const id = setInterval(() => {
      tries += 1;
      if (tries > 45) {
        clearInterval(id);
        return;
      }
      void reloadProfileThread();
    }, 4000);
    return () => clearInterval(id);
  }, [awaitingReaction, reloadProfileThread]);

  // ── Seal-on-complete (Test lands 1:1 in-thread — D-05 rework) ────────────
  // Test USED to navigate to /analyze/[id] the moment the `started` SSE flipped analysisId (1–3s).
  // It now stays in-thread for the whole run and, on COMPLETE, POSTs the analysisId to
  // /api/tools/test/card — the cheap adapter that turns the persisted row into the honest
  // video-test-card and drops it in the open thread (createOpenThreadLazy + insertMessage,
  // server-side). reloadChatThread() then surfaces that card through PersistedThreadStream. This
  // mirrors the in-thread UploadField (input-request-block.tsx) exactly — same seal, same degrade.
  //
  // Arming (pendingSealRef) is EXCLUSIVE to the Test path (set in handleSubmit's Test branch), so a
  // hydration-sourced complete (permalink) never seals — mirrors the old pendingSealRef guard. On
  // /home there is no urlAnalysisId, so the stream never auto-completes off a permalink anyway
  // (use-analysis-stream.ts), but the ref keeps the intent honest. sealHandledRef fires the seal
  // once per run (a fresh submit resets it). CRITICAL (T-03-13): the Idea path never arms this.
  //
  // Degrade honesty: a row with no craft material (route → { degraded }) or a build/network failure
  // falls back to the full frame-by-frame page — the only navigate-out that survives, and only when
  // there is genuinely nothing to card in-thread.
  const pendingSealRef = useRef(false);
  const sealHandledRef = useRef(false);
  /**
   * The chat this run was started in (2026-11-26, "Server adds the card"). Sent with the run, so
   * `/api/analyze` adds the card to THIS chat when it completes, and sent with the seal, which is
   * then idempotent (the server's card comes back). Before, the seal used the chat open at
   * completion: a creator who moved to another chat mid-run got this run's card there.
   */
  const sealThreadRef = useRef<string | null>(null);
  /** This run's own nonce, made when it is armed: sent with the run and its seal (one card per run). */
  const runNonceRef = useRef<string | null>(null);
  /** What a Test start carries besides its input: the run's chat and nonce. */
  const runTags = () => ({
    ...(sealThreadRef.current ? { thread_id: sealThreadRef.current } : {}),
    ...(runNonceRef.current ? { run_nonce: runNonceRef.current } : {}),
  });
  useEffect(() => {
    if (stream.phase !== "complete" || !stream.analysisId || !pendingSealRef.current || sealHandledRef.current) {
      return;
    }
    sealHandledRef.current = true;
    pendingSealRef.current = false;
    const id = stream.analysisId;
    const runChat = sealThreadRef.current;
    const runNonce = runNonceRef.current;
    /** Still looking at the chat the run belongs to (or it named none): only then navigate or reload. */
    const inRunChat = () => runChat === null || runChatIdFromCookie() === runChat;
    // New look (final review 1): this run's inputs, as recorded when it was armed. Read now, not
    // after the awaits below, so a run armed while this one cards cannot lend it its inputs.
    const sent = NEW_LOOK_ENABLED ? nextRunInputsRef.current : null;
    void (async () => {
      setCarding(true);
      try {
        const res = await fetch("/api/tools/test/card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            analysisId: id,
            ...(runChat ? { threadId: runChat } : {}),
            ...(runNonce ? { runNonce } : {}),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { degraded?: string };
        if (!res.ok || data.degraded) {
          // No honest craft card to drop → the full breakdown page is the honest fallback, but
          // only for a creator still in the run's chat: one who moved on is not pulled away.
          if (inRunChat()) router.push(resultHref(id));
          return;
        }
        // Surface the freshly-sealed card in the unified stream (no navigate-out).
        await reloadChatThread();
        // New look (final review 1): the run is carded, so its video and brief are spent. Only
        // those: whatever is staged now and is not the run's own stays.
        if (sent) {
          setFile((f) => (f !== null && f === sent.file ? null : f));
          setTestBrief((b) => (b !== null && b === sent.brief ? null : b));
          const spentUrl = sent.url;
          if (spentUrl) setUrl((u) => (u.trim() === spentUrl ? "" : u));
        }
      } catch {
        if (inRunChat()) router.push(resultHref(id));
      } finally {
        setCarding(false);
        if (NEW_LOOK_ENABLED) setCardedId(id);
      }
    })();
  }, [stream.phase, stream.analysisId, router, reloadChatThread]);

  // ── Lazy thread creation (issue 2 — no blank threads in history) ──────────
  // "New Thread" creates NO row; the pointer is the NEW_THREAD_SENTINEL and the composer renders
  // empty. The row is materialised on the first real send, so a thread only enters history once it
  // holds a message. Flips the pointer to the fresh id BEFORE the run, so every tool route appends
  // to THIS thread.
  //
  // Hoisted out of `handleSubmit` (2026-07-28) because the ＋ door has to call it too, and for the
  // same reason `test` was added to the set below: while the pointer sits on the sentinel, every
  // server-side `createOpenThreadLazy` mints its OWN fresh row, so the run's card lands in a thread
  // the client is not pointing at — a completed run finishing into a blank screen (F-019). A brought
  // stimulus fired as the first send of a new thread is that exact shape.
  const ensureThreadForSend = useCallback(async (): Promise<void> => {
    if (getActiveThreadCookie() !== NEW_THREAD_SENTINEL) return; // resuming an existing thread
    try {
      const res = await fetch("/api/threads/new", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!res.ok) return;
      const { threadId } = (await res.json()) as { threadId: string };
      setActiveThreadCookie(threadId);
      // New look: this id is the send's own chat, not a chat being opened (the autoscroll hook keeps
      // the send's arm and room through it). Flag off: never armed, so nothing to keep.
      expectNewThread();
      setOpenThreadId(threadId);
      setActiveThreadId(threadId);
      // Surface the new thread (and, once titled, its label) in the sidebar.
      void queryClient.invalidateQueries({ queryKey: queryKeys.threads.list() });
    } catch {
      // Network error — the tool route's createOpenThreadLazy still resolves a target thread
      // server-side, so the send is not lost.
    }
  }, [queryClient, setActiveThreadId, expectNewThread]);

  // The Account starter card ARMS the skill and RUNS it in one tap. The other five cards arm
  // and stop, because the other five skills need the field; Account takes no input, so arming
  // alone would leave the creator in front of a composer with nothing to type. Declared here
  // (after `account` and `ensureThreadForSend`, not up beside handleUserSelectTool) so it closes
  // over live bindings rather than TDZ ones. It spends a Reading — so it fires from the creator's
  // tap, never a render (D-05).
  // One read per tap: the card stays on screen while the new chat is made, and a second tap there
  // would make a second chat and start a second paid read (the first one's request aborted, the
  // route still finishing and billing it). Held until the read has ended.
  const starterAccountRunRef = useRef(false);
  const handleStarterAccountRun = useCallback(async () => {
    if (starterAccountRunRef.current) return;
    starterAccountRunRef.current = true;
    try {
      // Arms AND runs in one tap, so it never passes through handleSubmit's armFired(). It has
      // to do both halves itself: name the run, and leave the composer on chat.
      noteRun("account");
      setActiveTool(DEFAULT_TOOL);
      setShowUpload(false);
      // The read is stored in the chat (see the field's account send), so a new chat is made first.
      await ensureThreadForSend();
      setLastUserTurn(ACCOUNT_READ_ASK);
      hintThreadTitle(ACCOUNT_READ_ASK);
      await account.start({ persist: true });
    } finally {
      starterAccountRunRef.current = false;
    }
  }, [account, ensureThreadForSend, hintThreadTitle, setLastUserTurn]);

  // ── Submit -> create (lifted/adapted from Board.tsx handleContentSubmit) ──
  // Slim: only the video-link and video-upload paths for Test; Ideas pipeline for Idea.
  // CRITICAL: Idea path NEVER sets pendingSealRef or calls stream.start (T-03-13).
  //
  // `toolOverride` exists for ONE reason: the one-shot. A retry fires long after `activeTool`
  // has reverted to chat, so an error card's "Retry" would otherwise send a plain chat turn
  // instead of re-running the skill that failed. Passing the tool explicitly makes the retry
  // say what it means — it cannot silently become a different, cheaper, wrong run.
  // The brief of a remix left by Discover (`remix-from`), for the one Remix send its inlet makes below: read
  // and cleared by the next Remix send. It is kept with its link: a send that stopped before the run (a
  // session that ended, a chat that could not be made) must not hand the brief to another link's remix.
  // Null for every other send, which then goes exactly as before.
  const remixBriefRef = useRef<{ url: string; brief: string } | null>(null);
  const handleSubmit = useCallback(async (toolOverride?: ToolId) => {
    flushTurnChoice();
    const tool = toolOverride ?? activeTool;

    // The editor (plan 2026-11-24-editor-screens-a, Task 16): a staged video sent with Edit goes to its own page. No run and no
    // chat of this thread's: the take, its upload and the edit with its chat are the editor's (`start-edit.ts`). A door that
    // does not open leaves the video staged and Edit armed, with its one sentence by the field.
    if (tool === "edit") {
      setSubmitError(null);
      setOpeningEdit(true);
      let opened = false;
      try {
        const sent = await sendToEditor(file, (href) => {
          router.push(href);
          // The field lets the video go as a transition asked for with the navigation's own (the router's `push` is one), so
          // React commits the two together: until the editor's page takes the screen this one stays as it was sent (the
          // video, Edit, the send busy), and a page that never comes leaves the field free, at rest, not busy for good.
          startTransition(() => {
            setFile(null);
            setActiveTool(DEFAULT_TOOL);
            setOpeningEdit(false);
          });
        });
        opened = sent.ok;
        if (!sent.ok) setSubmitError(sent.problem);
      } finally {
        if (!opened) setOpeningEdit(false);
      }
      return;
    }

    // With the editor open the field stages what either skill takes (`stageableVideo`), so a video sent with Simulate is held
    // to Simulate's own limits here: its sentence by the field, the video still staged, nothing uploaded and no chat made.
    if (tool === "test" && editOpen && file) {
      const problem = validateVideoFile(file);
      if (problem) return setSubmitError(problem);
    }

    // Funnel v3's first run (spec 2026-12-10 part 2, "The first Test"): while the buyer's audience builds, a Test from
    // the field is held for it (the first-run card says "Runs when your audience is ready"), never sent to General.
    // Nothing else of a send happens: no turn, no chat, no run. Here, ahead of the send's own steps, because the first
    // of them makes the chat (`ensureThreadForSend`, a POST to /api/threads/new from a new chat's Home).
    if (tool === "test" && firstRunHoldOn() && (file !== null || isValidVideoLink)) {
      setSubmitError(null);
      const held = file !== null ? await holdUploadForFirstRun(file, platform) : holdLinkForFirstRun(trimmedUrl);
      if (!held) {
        setSubmitError(ERROR_UPLOAD_FAILED);
        return;
      }
      if (file !== null) setFile(null);
      else setUrl("");
      // The field clears: say where the Test went.
      toast({ variant: "default", title: FIRST_RUN_WORDS.toast.held });
      return;
    }

    // Sending is consent to be shown the result. Re-pin BEFORE any branch runs — including the
    // ones that bail (the audience gate, an expired session, a bad URL), because those render
    // their notice at the bottom of the thread too, and a creator who had scrolled up to re-read
    // a card would otherwise get silence back from a send.
    // New look: the same re-pin, and nothing more here. The send's turn is taken to the top only
    // where its run starts (`armSentTurn`, in each branch), so a send that bails leaves no trace.
    scrollThreadToBottom();
    // New look: whether this is the chat's first message, read as the send was made (before its own
    // turn is on screen), for the header's name (`hintThreadTitle`).
    const firstInChat = !hasThread;

    // THE ONE-SHOT (Lane 2 step 5). Called at the exact point a branch DISPATCHES a run —
    // never at the top, because a branch that bails (the General-verb audience gate, an
    // expired session, a failed upload, a text that is not a video link) must leave the arm intact so the
    // creator can just press send again rather than re-arming from the grid.
    //
    // Two writes, and they are not the same fact: `runningTool` remembers what is on screen
    // (the Test spine, the failure turn, the Rewrite CTA read it); `activeTool` goes back to
    // chat so the NEXT sentence is a conversation, not another billed pack.
    const armFired = () => {
      noteRun(tool);
      setActiveTool(DEFAULT_TOOL);
      setShowUpload(false);
    };

    // Skills that persist into the open chat thread AND whose user turn must be
    // persisted client-side. Not here: the skills whose route persists the turn itself —
    // chat (its refine anchor), and idea / hooks / script since Stage A (N-8: "the action
    // is now a real user row"). Posting theirs too stored every such send twice, and a
    // reloaded thread showed the question twice. Every tool here also creates its thread
    // lazily on first send (the ensureThreadForSend set below).
    // `test` belongs here since the D-05 seal-in-thread rework: the run ends as a
    // video-test-card IN the thread, so a reload without this shows a card with no
    // question above it (upload path persists the file name, URL path the URL).
    // Not `account`: its route stores its message (new look: at the start of the read, taken back out on
    // every exit that delivers no read; flag off: together with the read), so no message is left with no answer.
    const USER_TURN_TOOLS: ToolId[] = ["remix", "explore", "simulate", "predict", "test"];
    // Returns the name's undo (`hintThreadTitle`) when this send named the chat.
    const captureUserTurn = (raw: string) => {
      const t = raw.trim();
      setLastUserTurn(t || null);
      // New look: the chat's name in the header (`hintThreadTitle`), from its first message only.
      // Every branch calls this after `ensureThreadForSend`, so the open chat is the send's own.
      const unname = firstInChat ? hintThreadTitle(t) : undefined;
      // Persist the question so re-opening the thread restores the top "you asked"
      // bubble (issue 3). Fire-and-forget: the turn renders at the top via
      // lastUserTurn independent of persisted order, so it never needs awaiting.
      // Must run AFTER the thread exists (ensureThreadForSend) so it targets the
      // right thread — guaranteed by call ordering in every branch below.
      // New look: the question names the run it starts (spec 2026-12-07 §3.3b). Flag off: `{ text }`, as before.
      const run = NEW_LOOK_ENABLED ? RUN_OF_TOOL[tool] : undefined;
      if (t && USER_TURN_TOOLS.includes(tool)) storeUserTurn(t, run);
      // The question a remix or explore Retry starts again (`runQuestionRef`); any other send clears it.
      runQuestionRef.current = t && (run === "remix" || run === "explore") ? { skill: run, text: t } : null;
      return unname;
    };

    // Skills that persist into the open chat thread create it lazily on first send.
    // `test` is in this set since the D-05 rework made it seal in-thread. While it was
    // excluded, a Test sent as the FIRST send of a new thread left the pointer on the
    // NEW_THREAD_SENTINEL for the whole run, so every server-side createOpenThreadLazy
    // minted a FRESH row (three per run) and the sealed card landed in a thread the
    // client was never pointing at — a paid Max run completing into a blank screen (F-019).
    if (
      tool === "idea" ||
      tool === "hooks" ||
      tool === "chat" ||
      tool === "script" ||
      tool === "remix" ||
      tool === "explore" ||
      tool === "test" ||
      tool === "account"
    ) {
      await ensureThreadForSend();
    }

    // ── Account Read path (SELF-01/02/03) ───────────────────────────────────
    // Bodyless: the read resolves the creator's OWN handle server-side, so the field is
    // ignored entirely. This fires from an explicit send (a real user gesture), which is
    // what D-05 requires — it is not an auto-fire on render.
    if (tool === "account") {
      setUrl(""); // the field was never an input here; don't leave a stale draft behind
      // The read's own message on the live turn (it used to set none, so the live turn drew the
      // thread's last ask a second time over the read). The route stores it with the read.
      captureUserTurn(ACCOUNT_READ_ASK);
      armFired();
      armSentTurn("live"); // new look: the run starts here (see `armSentTurn`)
      // `persist`: the route stores the read in the chat (one assistant row), so it folds into the
      // thread like any run and is there after a reload. It used to live only in the live stream.
      await account.start({ persist: true });
      return;
    }

    // ── Idea tool path (D-12) ───────────────────────────────────────────────
    // CRITICAL: this block must never set pendingSealRef.current or call stream.start.
    // Empty ask = Auto mode; typed ask = seeded mode (D-12).
    if (tool === "idea") {
      const ask = trimmedUrl; // empty string → Auto; non-empty → seeded
      captureUserTurn(ask);
      setUrl(""); // clear input after send
      armFired();
      armSentTurn("live");
      // ideas.start() does the full fetch+getReader SSE loop (BLOCKER-1 compliant)
      await ideas.start(ask, platform, intent);
      return;
    }

    // ── Hooks tool path (D-09, Plan 04-03 Task 1) ───────────────────────────
    // CRITICAL: this block must never set pendingSealRef.current or call stream.start.
    // Empty ask = Auto/anchored mode; typed ask = seeded mode (D-09).
    // T-03-13/T-04-13: Hook send NEVER navigates to /analyze.
    if (tool === "hooks") {
      const ask = trimmedUrl; // empty string → Auto; non-empty → seeded
      captureUserTurn(ask);
      setUrl(""); // clear input after send
      armFired();
      armSentTurn("live");
      // hooks.start() does the full fetch+getReader SSE loop (BLOCKER-1 compliant)
      await hooks.start(ask, platform, intent);
      return;
    }

    // ── Chat tool path (Plan 05-03, D-05) ────────────────────────────────────
    // CRITICAL: this block MUST NOT set pendingSealRef.current or call stream.start.
    // Chat send NEVER navigates to /analyze (D-05 — no silent auto-fire).
    // ask must be non-empty (canSubmit already gates on trimmedUrl.length > 0).
    if (tool === "chat") {
      const ask = trimmedUrl;
      // The question on screen before this send, put back if the meter refuses the plain turn (below).
      const turnBefore = lastUserTurnRef.current;
      const unname = captureUserTurn(ask);
      setUrl(""); // clear input after send
      armFired();

      // ── Plan 05-05: Refine-intent detection (D-04 / D-05) ──────────────────
      // Before routing to a plain chat turn, check whether the message is a
      // bounded refine request ("make hook 1 punchier", "tighten idea 2").
      // detectRefineIntent requires: refine verb + card noun + ordinal — a plain
      // question ("what should I post?") returns isRefine: false (D-05 no false positive).
      // CRITICAL: refine fires because the user EXPLICITLY sent a refine message —
      // this is an explicit send, not an auto-fire (D-05).
      // On a refine, routes to /api/tools/refine via hooks.startRefine / ideas.startRefine
      // (see use-hooks-stream.ts / use-ideas-stream.ts for the SSE consumer).
      const refineIntent = detectRefineIntent(ask);
      if (refineIntent.isRefine && refineIntent.skill && refineIntent.cardRef !== undefined) {
        const { skill, cardRef, instruction } = refineIntent;

        // Look up the original card to build the anchor.
        // Hooks: merge persisted + streaming (hooks carry a stable rank field).
        // Ideas: single pool (CR-02) — see idea branch below.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const allHookBlocks: any[] = [...persistedHookBlocks, ...hooksBlocks];

        if (skill === "hooks") {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const foundCard = allHookBlocks.find((b: any) => b?.props?.rank === cardRef);
          // WR-02: only fire refine when the card was actually resolved.
          // If not found, surface a chat note instead of refining a fallback.
          if (!foundCard?.props) {
            armSentTurn("live");
            await chat.start(
              `I couldn't find hook ${cardRef}. Use the number shown on the card, for example "make hook 1 punchier".`,
              platform,
            );
            return;
          }
          const { buildRefineAnchor } = await import("@/lib/tools/refine");
          const anchor = buildRefineAnchor(foundCard.props, instruction ?? ask);
          // New look: after the import's await, in the block of the refine's own reset and start.
          armSentTurn("live");
          // Route to hooks stream refine path — error surfaces via hooks.error → SkillRunError
          hooks.reset();
          // The refine RUNS as hooks, so the thread's live tail is a hooks run — but the
          // composer must not stay armed on it (one-shot). `setActiveTool("hooks")` here used
          // to switch a per-skill VIEW that Lane 1 deleted; naming the run is all it ever meant.
          noteRun("hooks");
          await hooks.startRefine({ skill: "hooks", instruction: instruction ?? ask, anchor, cardRef, platform });
        } else {
          // skill === "idea"
          // CR-02: resolve from a SINGLE non-merged pool — prefer the in-session
          // streaming cards (ideasBlocks); fall back to persisted when none streaming.
          // Concatenating both arrays double-counts cards and shifts ordinals, so
          // the user's "idea 2" would silently refine the wrong card.
          const ideaPool = ideasBlocks.length > 0 ? ideasBlocks : persistedIdeaBlocks;
          const foundCard = ideaPool[cardRef - 1]; // 1-based within a single pool
          // WR-02: only fire refine when the card was actually resolved.
          if (!foundCard?.props) {
            armSentTurn("live");
            await chat.start(
              `I couldn't find idea ${cardRef}. Use the number shown on the card, for example "tighten idea 1".`,
              platform,
            );
            return;
          }
          const { buildRefineAnchor } = await import("@/lib/tools/refine");
          const anchor = buildRefineAnchor(foundCard.props, instruction ?? ask);
          armSentTurn("live"); // after the import's await, as the hooks refine above
          // Route to ideas stream refine path — error surfaces via ideas.error → SkillRunError
          ideas.reset();
          // Same as the hooks branch above — name the run, never re-arm the composer.
          noteRun("idea");
          await ideas.startRefine({ skill: "idea", instruction: instruction ?? ask, anchor, cardRef, platform });
        }
        return;
      }

      // ── Plain chat turn (no refine intent detected) ────────────────────────
      armSentTurn("live");
      chat.reset(); // clear prior error/coldStart for the new turn
      // chat.start() does the full fetch+getReader SSE loop (BLOCKER-1 compliant)
      const outcome = await chat.start(ask, platform);
      if (outcome === "refused") {
        // The weekly meter refused the turn before anything was saved (402; the wall dialog is up), so the send
        // leaves no trace: the question goes back into the field (unless something was typed there since), the
        // turn on screen goes back to what it was (from Home that is none, so the screen is Home again), the chat
        // is not named by it, and the send leaves no room (new look; the last two are no-ops flag off). The chat
        // a send from Home made stays, as a refused video upload's does.
        setUrl((cur) => (cur.trim() ? cur : ask));
        setLastUserTurn((cur) => (cur === ask ? turnBefore : cur));
        unname?.();
        releaseSend();
      }
      return;
    }

    // ── Script tool path (Plan 06-05, D-09) ──────────────────────────────────
    // CRITICAL: NEVER sets pendingSealRef.current or calls stream.start (T-03-13/T-06-20).
    // Script send NEVER navigates to /analyze.
    // ask = typed topic or empty; anchor = carried hookLine from hooks→script seam.
    if (tool === "script") {
      const ask = trimmedUrl; // topic seed or empty (anchor drives the script when carried)
      captureUserTurn(ask);
      setUrl(""); // clear input after send
      setScriptAnchorHook(null); // direct topic send — no anchor hook → thinner intro
      armFired();
      armSentTurn("live");
      script.reset();
      // script.start(ask, platform, anchor?) — anchor omitted from direct composer sends
      await script.start(ask, platform, undefined, intent);
      return;
    }

    // ── Remix tool path (Plan 06-05, REMIX-01) ────────────────────────────────
    // CRITICAL: NEVER sets pendingSealRef.current or calls stream.start (T-03-13/T-06-20).
    // Remix send NEVER navigates to /analyze.
    // URL is required (canSubmit gates on trimmedUrl.length > 0 for remix).
    if (tool === "remix") {
      const url = trimmedUrl; // a TikTok or Instagram video link (required)
      captureUserTurn(url);
      setUrl(""); // clear input after send
      armFired();
      armSentTurn("live");
      remix.reset();
      const left = remixBriefRef.current;
      remixBriefRef.current = null;
      const brief = left !== null && left.url === url ? left.brief : null;
      // Without a brief, the call is exactly what it always was.
      if (brief) await remix.start(url, platform, intent, brief);
      else await remix.start(url, platform, intent);
      return;
    }

    // ── Explore tool path (Plan 11-07, EXPLORE-01 — Pitfall 1 CRITICAL) ───────
    // CRITICAL: this block MUST NOT set pendingSealRef.current and MUST NOT call
    // stream.start — Explore renders in-thread in /home and NEVER navigates to
    // /analyze/[id] (Pitfall 1; pendingSealRef/stream.start are Test-exclusive).
    // A typed field-send maps to the niche param (empty → un-niched pull). The
    // params popover + quick-actions are the richer entry points (onRunExplore /
    // onQuickAction → explore.start), but a bare field-send still works.
    if (tool === "explore") {
      const ask = trimmedUrl; // typed niche/keywords or empty
      captureUserTurn(ask);
      setUrl(""); // clear input after send
      armFired();
      armSentTurn("live");
      // explore.start() does the full fetch+getReader SSE loop (BLOCKER-1 compliant).
      await explore.start({ niche: ask || undefined });
      return;
    }

    // ── Simulate / Predict tool paths (07-04 / D-07, UX-02) ──────────────────
    // The two General verbs reuse the P5/P6 routes reached today via card-chain
    // CTAs. CRITICAL (T-07-04-01 gate): both REQUIRE a selected General audience —
    // when absent, route the user to Build and return WITHOUT firing an ungated
    // stimulus (the client gate is UX; the server independently enforces auth +
    // the D-08 honesty guards). CRITICAL: NEVER set pendingSealRef / call stream.start
    // — a General verb never navigates to /analyze (Pitfall 2 / sibling of Chat).
    // The draft/scenario is passed RAW (T-07-04-02) — never pre-concatenated into a
    // prompt; the routes data-fence it downstream.
    if (tool === "simulate" || tool === "predict") {
      // Gate: a General audience must be selected (asymmetry §16.4). A General verb
      // can be active while no General audience is selected (e.g. picked via the `/`
      // slash menu, or after switching audience away) — route to Build, never fire.
      if (!selectedAudience || selectedAudience.mode !== "general") {
        router.push("/audience/new");
        return;
      }
      const draft = trimmedUrl;
      if (draft.length === 0) return; // nothing to run (canSubmit already gates this)
      // Materialise the thread FIRST (after the audience gate) so a General verb never
      // orphans a blank thread when it bails to /audience/new above — and so the user
      // turn captureUserTurn persists targets this thread, not a stray one.
      await ensureThreadForSend();
      captureUserTurn(draft);
      setUrl(""); // clear input after send
      armFired();
      const endpoint =
        tool === "simulate" ? "/api/tools/simulate" : "/api/tools/predict";
      const body =
        tool === "simulate"
          ? { audienceId: selectedAudience.id, message: draft }
          : { audienceId: selectedAudience.id, scenario: draft };
      setSubmitting(true);
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const err: unknown = await res.json().catch(() => null);
          reportSession401(res.status); // session dialog if the session died
          reportCredit402(res.status, err); // wall dialog if it's the credit 402
          return;
        }
        // The reaction-distribution (Simulate) / prediction-gauge (Predict) persisted
        // to the SAME open thread — surface it via the one-thread reload (05-06 path).
        await reloadProfileThread();
      } catch {
        // Network error — silent (the user can retry the draft)
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // ── Test tool path (pendingSealRef/stream.start exclusive here) ─
    // A3: echo the submitted input so the ~2-min run reads as work, not a dead button. The Test
    // now stays IN-THREAD for the whole run and seals the video-test-card on complete (the
    // seal-on-complete effect above) — no navigate-out. captureUserTurn(...) drives the optimistic
    // echo + the run-capsule spine (testSubmitTurn) until the card lands.
    if (file !== null) {
      // Upload path — stage the file to Supabase storage, then start with the path.
      // New look (Home plan 2026-11-23): the question on screen before this send, put back if
      // the run never starts (below).
      const turnBefore = lastUserTurnRef.current;
      captureUserTurn(file.name);
      setSubmitError(null);
      setSubmitting(true);
      if (NEW_LOOK_ENABLED) setTestSentAt(Date.now());
      // New look: the video's turn (the tail) appears in this render ("uploading"), and stays one
      // element to its card, so it is armed here, with it, and not again when the run starts.
      armSentTurn("tail");
      // New look: an exit before the run starts (an expired session, a refused upload, a throw) shows
      // no turn of its own, so the captured question goes back to what was on screen: from Home that
      // is none, so the screen is Home again; in a thread its last turn keeps its question. The error
      // shows by the field and the clip stays staged for another try. Once the run has started, its
      // failure is the failed turn with a retry, as before.
      let runStarted = false;
      try {
        const supabase = createClient();
        const { data: userData } = await supabase.auth.getUser();
        const userId = userData.user?.id;
        if (!userId) {
          // WR-04: was a silent no-op — the spinner reset with zero feedback.
          setSubmitError(ERROR_SESSION_EXPIRED);
          setSubmitting(false);
          return;
        }
        const ext = (file.name.split(".").pop() ?? "mp4").toLowerCase();
        const path = `${userId}/${nanoid()}.${ext}`;
        const { error } = await supabase.storage
          .from("videos")
          .upload(path, file, {
            contentType: file.type || "video/mp4",
            upsert: false,
          });
        if (error) {
          // WR-04: surface the storage failure instead of silently resetting.
          setSubmitError(ERROR_UPLOAD_FAILED);
          setSubmitting(false);
          return;
        }
        // Arm the in-thread seal — this run's completion is a real submission, so its complete
        // SHOULD card in-thread (unlike a hydration-sourced complete, which never arms this).
        // sealHandledRef reset so this fresh run's complete fires the seal once.
        pendingSealRef.current = true;
        sealHandledRef.current = false;
        sealThreadRef.current = runChatIdFromCookie();
        runNonceRef.current = newRunNonce();
        // New look (final review 1): what this run sent, cleared at its seal (`nextRunInputsRef`).
        if (NEW_LOOK_ENABLED) nextRunInputsRef.current = { file, brief: testBrief };
        armFired();
        // WR-04: no client-side storage cleanup on failure here (unlike the profile path).
        // /api/analyze consumes video_storage_path in a background job, so deleting the blob
        // on a stream error would race the server that may still read it. Orphans on the Test
        // path are left to a server-side sweep.
        runStarted = true;
        await stream
          .start({
            input_mode: "video_upload",
            content_type: "video",
            video_storage_path: path,
            // The run platform (spec 2026-12-07 §2-D): only Instagram is sent; otherwise the server
            // keeps the tested audience's platform (TikTok for anything but Instagram).
            ...(platform === "instagram" ? { platform: "instagram" as const } : {}),
            ...runTags(),
          })
          .catch(() => {
            /* stream.phase -> error transition owns the UI */
          });
      } catch (err) {
        // Flag off: the throw goes on as before. New look: the storage client threw before the run
        // started (`stream.start`'s own failures are caught above), which is the upload failing.
        if (!NEW_LOOK_ENABLED || runStarted) throw err;
        setSubmitError(ERROR_UPLOAD_FAILED);
      } finally {
        if (NEW_LOOK_ENABLED && !runStarted) {
          setLastUserTurn((cur) => (cur === file.name.trim() ? turnBefore : cur));
          // Its turn (the tail) goes with this exit, no failed turn in its place: the send leaves
          // no room under the turn before it, and the view goes where the pin rule puts it.
          releaseSend();
        }
        setSubmitting(false);
      }
      return;
    }

    if (!isValidVideoLink) return;
    captureUserTurn(trimmedUrl); // A3 optimistic echo (drives testSubmitTurn)
    setSubmitError(null);
    setSubmitting(true);
    if (NEW_LOOK_ENABLED) setTestSentAt(Date.now());
    armSentTurn("tail"); // new look: the link run's turn (the tail) appears in this render
    try {
      // Arm the in-thread seal for this real submission (see upload path above).
      pendingSealRef.current = true;
      sealHandledRef.current = false;
      sealThreadRef.current = runChatIdFromCookie();
      runNonceRef.current = newRunNonce();
      // New look (final review 1): a link run sends no file; the brief is its own.
      if (NEW_LOOK_ENABLED) nextRunInputsRef.current = { file: null, brief: testBrief, url: trimmedUrl };
      armFired();
      await stream
        .start({
          input_mode: "video_url",
          content_type: "video",
          video_url: trimmedUrl,
          ...runTags(),
        })
        .catch(() => {
          /* stream.phase -> error transition owns the UI */
        });
    } finally {
      setSubmitting(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTool, file, editOpen, testBrief, isValidVideoLink, trimmedUrl, stream, ideas, hooks, chat, script, remix, explore, platform, intent, persistedHookBlocks, persistedIdeaBlocks, hooksBlocks, ideasBlocks, selectedAudience, router, reloadProfileThread, queryClient, setActiveThreadId, scrollThreadToBottom, armSentTurn, releaseSend, hintThreadTitle, hasThread, flushTurnChoice, toast]);

  // ── Seam 4 — the launch-seed inlet (THE-CONTRACT.md §3) ────────────────────────
  // A surface (the start page's embedded composer) hands a composed intent off as a
  // `/home?v=…&seed=…&run=1` URL (buildThreadLaunchHref). Consume it ONCE on mount: map the
  // verb → its default skill, pre-fill the field, and — when run=1 and the verb is runnable
  // from a text seed — arm a one-shot auto-run. The explicit surface send IS the fire, so this
  // is honesty-spine-safe (never a silent auto-fire). Reads window.location.search directly
  // (not useSearchParams) so /home needs no Suspense boundary and never de-opts to client-only
  // static render. The launched audience (`aud`) is intentionally NOT consumed yet — /home uses
  // its own user-level last-used audience until the Seam-3 real-audience graft lands surfaces-side.
  useEffect(() => {
    if (seedConsumedRef.current || typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const verbParam = sp.get(LAUNCH_PARAM.verb) as Verb | null;
    const seedParam = sp.get(LAUNCH_PARAM.seed);
    const runParam = sp.get(LAUNCH_PARAM.run) === "1";
    if (!verbParam && !seedParam) return; // no launch to consume
    seedConsumedRef.current = true;

    const tool: ToolId = (verbParam && LAUNCH_VERB_TOOL[verbParam]) || "test";
    // Mark a deliberate pick so the open-thread rehydration never overrides the launched verb.
    hasUserSelectedToolRef.current = true;
    // One-shot handoff consumption on mount — setState here is intentional (a client-only
    // window.location read can't seed lazy initial state); seedConsumedRef makes it fire once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveTool(tool);
    if (tool === "test") setShowUpload(true); // Test absorbs upload — reveal its drop zone (v6)
    if (seedParam) setUrl(seedParam);

    // The hero's file handoff (ONBOARDING-FUNNEL-DESIGN.md §0b④). A File can't ride a query
    // string, so the /go hero stages it in module scope and it is consumed HERE, on the other
    // side of the client-side push. Consume-once, so a re-render can never replay the same
    // upload into a second billed run. Nothing staged (a hard reload, a pasted URL) simply
    // leaves the revealed drop zone empty — the pre-existing fallback, unchanged.
    const stagedUpload = consumePendingUpload();
    if (stagedUpload) {
      setFile(stagedUpload);
      setShowUpload(true);
    }

    // Runnable from a text seed? Make (hooks/idea/script) runs even empty (Auto mode). Ask
    // (chat) needs a thought. Test runs headless from a valid TikTok or Instagram link — OR from a file the
    // surface staged for us (above). Without a staged file an upload still degrades to
    // pre-fill, which stays the safe fallback for every surface that can't stage one.
    const runnable =
      tool === "hooks" || tool === "idea" || tool === "script"
        ? true
        : tool === "chat"
          ? !!seedParam?.trim()
          : tool === "test"
            ? (!!seedParam && parseVideoLink(seedParam.trim()) !== null) || !!stagedUpload
            : false;
    if (runParam && runnable) setPendingAutoRun(true);

    // Strip the launch params so a refresh / re-render never re-seeds or re-fires.
    router.replace("/home", { scroll: false });
  }, [router]);

  // Fire the armed auto-run once — in a LATER commit than the seed inlet, so setActiveTool +
  // setUrl have landed and handleSubmit's closure reads the seeded verb + field. One-shot
  // (pendingAutoRun self-clears; seedConsumedRef already tripped), so a normal render never
  // re-fires. Test's path navigates to /analyze/[id]; Make/Ask stream into the /home thread.
  useEffect(() => {
    if (!pendingAutoRun) return;
    // One-shot: clear the arm before firing so the run never repeats.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPendingAutoRun(false);
    void handleSubmit();
  }, [pendingAutoRun, handleSubmit]);

  // New look: "Remix this" from Discover (`leaveRemixFrom`, then a new chat). On a blank new chat, take what
  // was left and run Home's own Remix on the link, as a creator who picked Remix, gave the link and pressed
  // send, with the brief they wrote in Discover's sheet: the chat is made, the link is their turn, one
  // billed run, and the walls are this composer's.
  // Taken on the first run and kept in the ref: React's development double effect (whose second run of the
  // open-chat load resets `activeTool`) must neither lose it nor run it twice, so the tool goes to the send
  // explicitly. The field gets the link first; the send goes in a later commit, once the field holds it (as
  // the launch's auto-run above) and the open-chat load is not in the way. A video of a platform Remix does not
  // read (`REMIX_PLATFORMS`: TikTok and Instagram) runs nothing. Never from an address. Flag off: nothing.
  const remixFromRef = useRef<{ read: boolean; request: RemixFrom | null; sent: boolean }>({ read: false, request: null, sent: false });
  useEffect(() => {
    if (!NEW_LOOK_ENABLED) return;
    const slot = remixFromRef.current;
    if (!slot.read) {
      slot.read = true;
      if (getActiveThreadCookie() !== NEW_THREAD_SENTINEL) return;
      const request = takeRemixFrom();
      slot.request = request && REMIX_PLATFORMS.has(request.platform) ? request : null;
    }
    const request = slot.request;
    if (request === null || slot.sent || rehydrating) return;
    if (trimmedUrl !== request.url) {
      setUrl(request.url);
      return;
    }
    slot.sent = true;
    remixBriefRef.current = request.brief ? { url: request.url, brief: request.brief } : null;
    void handleSubmit("remix");
  }, [rehydrating, trimmedUrl, handleSubmit]);

  // New look: "Test on my viewers" from a video's page (`leaveTestFrom`, then a new chat). Taken on the first
  // read either way, so a chat that is not blank drops it (a new chat opened later must not run a paid Test
  // nobody asked for). On a blank new chat, run Home's own Test on the link, as a creator who pasted it and
  // pressed send: one billed run, the walls are this composer's. Same two-commit shape as the remix above
  // (the field gets the link first, the send goes once it holds it), StrictMode-safe through the ref. Never
  // from an address.
  const testFromRef = useRef<{ read: boolean; request: TestFrom | null; sent: boolean }>({ read: false, request: null, sent: false });
  useEffect(() => {
    if (!NEW_LOOK_ENABLED) return;
    const slot = testFromRef.current;
    if (!slot.read) {
      slot.read = true;
      const taken = takeTestFrom();
      if (getActiveThreadCookie() !== NEW_THREAD_SENTINEL) return;
      slot.request = taken;
    }
    const request = slot.request;
    if (request === null || slot.sent || rehydrating) return;
    if (trimmedUrl !== request.url) {
      setUrl(request.url);
      return;
    }
    slot.sent = true;
    void handleSubmit("test");
  }, [rehydrating, trimmedUrl, handleSubmit]);

  const onSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    // Evidence-drop mode (D-07): a staged chat/screenshot/clip POSTs to /api/tools/profile.
    // Sibling to the creator path — the creator tool/submit flow below is byte-identical.
    if (evidenceFile) {
      void handleProfileSubmit();
      return;
    }
    if (!canSubmit) return;
    void handleSubmit();
  };

  // New look (final review 2): the field's submit — `onSubmitForm`'s routing, behind the latch
  // (see `nextSendRef`). Evidence first, as the send button says; then the composer's own gate.
  const holdNextSend = (run: () => Promise<unknown>) => {
    const token = ++nextSendSeqRef.current;
    nextSendRef.current = token;
    setNextSendLatch({ phase: "held", token });
    const release = () => {
      if (nextSendRef.current !== token) return;
      nextSendRef.current = null;
      setNextSendLatch({ phase: "off", token: null });
    };
    void run().finally(release);
  };
  // New look: Explore's own "Run Explore" (its Search popover over the docked field)
  // goes the way the field's send does: one at a time behind the send latch, and into a chat that
  // exists before the run, so the result lands in the chat the client points at.
  const runExploreFromControl = (params: ExploreParams) => {
    // Explore's own search is streaming (its request is out, so its chat exists): a Run with new
    // settings restarts it, as it always did (`explore.start` aborts the one in flight).
    // The latch is held for that stream, so without this the press did nothing.
    if (explore.isStreaming) {
      runQuestionRef.current = null; // a run of its own: it stored no question (its Retry restarts none)
      void explore.start(params);
      return;
    }
    // Every other send still starting, a second Run before the first request has gone out
    // included: dropped, so two quick presses never pay twice.
    if (nextSendRef.current !== null) return;
    runQuestionRef.current = null; // a run of its own: it stored no question (its Retry restarts none)
    holdNextSend(async () => {
      await ensureThreadForSend();
      // A send like the field's: its turn goes to the top (spec 2026-11-25 §4.1), armed where the
      // run starts, after every await. Flag off: nothing.
      armSentTurn("live");
      await explore.start(params);
    });
  };
  // Home → thread remounts the field block (it moves from the page into the dock). A send made
  // from the keyboard keeps typing where it was.
  const sentFromTextRef = useRef(false);
  const onSubmitNextField = (e: React.FormEvent) => {
    e.preventDefault();
    // The send button's own checks (`ThreadField`: online, not busy, Stop while a stream runs),
    // repeated because Enter submits this form whatever the button shows (residual fix).
    if (!online || submitting || profiling || isAnyStreaming || openingEdit || followupHeld) return;
    if (nextSendRef.current !== null) return; // the first send is still starting
    if (!evidenceFile && !canSubmit) return;
    // Read only for a send that goes: an Enter that sends nothing must not move the cursor when the
    // screen later leaves Home for another reason (a chat opened from Recent).
    if (nextHomeShown) sentFromTextRef.current = document.activeElement instanceof HTMLTextAreaElement;
    if (evidenceFile) {
      holdNextSend(handleProfileSubmit);
      return;
    }
    holdNextSend(() => handleSubmit());
  };

  // ── `/` slash entry (UX-01) — THE skill picker now ─────────────────────────
  // Typing `/` in the field opens the skill list as a command menu, filterable; selecting
  // ARMS the skill (for one send) and clears the `/`. A URL never starts with `/`, so this
  // never collides with the Test/Remix URL paths, and only a LEADING `/` triggers, so it
  // never eats a mid-sentence slash.
  //
  // ⚠️ Owner call 2026-07-28: this door STAYS while the skill pill goes. The two were a
  // deliberate pair — same SkillRows, same isSkillVisible gate — and deleting both would
  // have left the chat agent as the only router, i.e. no deterministic way to reach a
  // skill's own gated, billed, 300s route. This one carries no persistent chrome: it does
  // not exist until you type `/`, which is why it survives "no skill pill in the composer".
  const slashActive = url.startsWith("/");
  const slashQuery = slashActive ? url.slice(1) : "";
  const firstSlashSkill = () => {
    const q = slashQuery.trim().toLowerCase();
    // Gate identically to the rendered slash menu via the shared isSkillVisible (WR-01) so
    // Enter can never select a skill the menu never displayed — and the always-visible
    // General verbs ARE selectable here too. (This used to say "the skill pill / slash
    // menu"; the pill is gone, and the two-door lock-step it describes is now one door.)
    const slashMode = selectedAudience?.mode ?? "socials";
    return (
      SKILLS.find(
        (s) =>
          s.enabled &&
          isSkillVisible(s, slashMode) &&
          (!q || s.label.toLowerCase().includes(q) || s.command.includes(q)),
      ) ?? null
    );
  };
  const selectSkill = (id: ToolId) => {
    handleUserSelectTool(id);
    setUrl(""); // clear the `/query` after selection
  };

  const onFieldKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashActive) {
      if (e.key === "Enter") {
        e.preventDefault();
        // New look (Home plan 2026-11-23): Enter takes exactly the row the new "/" menu marks.
        const id = NEW_LOOK_ENABLED ? slashMatches(slashQuery)[0]?.id : firstSlashSkill()?.id;
        if (id) selectSkill(id);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setUrl("");
        return;
      }
      // While the slash menu is open, Enter/Escape are handled above; other keys
      // keep filtering. Don't fall through to submit-on-Enter.
      return;
    }
    // Enter submits (Shift+Enter = newline) — textarea needs this explicitly.
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      // New look (final review 7): Enter is the send button — the form's submit, so a staged
      // evidence file runs first, as the button says, and the send latch applies.
      if (NEW_LOOK_ENABLED) {
        const form = e.currentTarget.form;
        // Safari 15 and older have no `requestSubmit`: a cancelable, bubbling submit event reaches
        // the same React `onSubmit`.
        if (typeof form?.requestSubmit === "function") form.requestSubmit();
        else form?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
        return;
      }
      if (canSubmit) void handleSubmit();
    }
  };

  // Placeholder follows the ARMED skill; in the pinned state the follow-up copy takes
  // precedence so it's contextually accurate (D-07 / D-24).
  //
  // ⚠️ Load-bearing since the skill pill was deleted: with the armed indicator, this is
  // half of what tells a creator what their next send will do (and therefore spend).
  const activePlaceholder = hasSimulation
    ? PLACEHOLDER_ACTIVE
    : CONCEPT_V8_ENABLED && activeTool === DEFAULT_TOOL
      ? // v8 rest state — the spec §3 field line, short enough to hold ONE line on a phone
        // (the armed-skill placeholders below stay PLACEHOLDER_BY_TOOL, load-bearing).
        "Paste a video, or tell me your idea…"
      : PLACEHOLDER_BY_TOOL[activeTool];

  // Thread mode on /home (no route id): full-height column — thread region
  // scrolls above the pinned form. Active when hasThread is true OR while a switch
  // is rehydrating (A1) — so the shell stays mounted across the load gap instead of
  // collapsing to the centered hero. Empty home (no thread, not rehydrating) keeps
  // the existing centered hero layout (no regression).
  // Under Ambient v2 the empty home uses the THREAD layout too (owner call 2026-07-24): the Start
  // panel rides the scroll region and the composer sits in the floating bottom dock, so the field
  // is where a chat's field always is instead of floating mid-page. Post-pick the panel simply
  // drops out and the starter takes its place above the dock — same shell, no remount, no jump.
  //
  // NOTE the 2026-07-xx regression recorded above `onThreadChange`: flipping *hasThread* on skill
  // SELECTION tore the empty home in half (greeting pinned top, composer bottom, dead gap). This is
  // not that. `hasThread` still means "real content exists" — only the LAYOUT branch moves, and the
  // greeting that made the old break visible is suppressed under v2 (home-page-layout.tsx:79).
  const homeThreadMode = (hasThread || rehydrating || AMBIENT_V2_ENABLED) && !hasSimulation;
  // P2 (A2b): <xl thread mode, the room is a 68px HEADER above the thread (variant='header'),
  // not the bottom-dock peek — it survives the keyboard (top-anchored). ≥xl the rail (A2a) owns it,
  // so `!isXl` keeps them exclusive. Empty/permalink keep the dock peek (no thread to head).
  //
  // v8 (owner ruling 2026-08-11): the plate is BACK on both flags. v8 briefly took the room
  // away from here — first "nothing above the field" (sub-bar below the foot), then the
  // in-composer ComposerRoom card. The owner reviewed both live and ruled the shipped shape
  // back: the sim room is the RAIL beside the thread ≥xl, and the dock fused to the composer
  // <xl — "same ui design as it was before" for both. So the flag no longer gates this.
  // New look (thread answers step 1): the room is gone, so no phone room sheet and no slot for it.
  const useHeader = !NEW_LOOK_ENABLED && homeThreadMode && !isXl;

  // New look: the thread's bottom reserve follows the real height of the block under it — Explore's
  // Search control (while Explore is selected) and the field's outer element, which grows with the
  // text, a video tile, the brief, an error. No example chips ride in it (Home's cards are the
  // skills, and Home has no thread to reserve under). Watched
  // through a callback ref: it observes when the block attaches and disconnects when it goes
  // (React 19 ref cleanup). Flag-off the block is never rendered, so none of this runs.
  //
  // A pinned thread stays pinned: the reserve grows with the field, but the scroll position does
  // not (the autoscroll hook watches the thread's content, not its padding), so the newest line
  // would end up under the taller field. Whether the thread follows its end is read BEFORE the
  // reserve changes, and the scroll follows after. It is the hook's own pin (`isPinned`), not the
  // distance to the end (thread feel, step 1): a sent turn with a short answer is taken to the top
  // and its room fills the window, so that view sits at the end without following it, and reading
  // the distance re-pinned it (the answer's growth then followed the end and the question scrolled
  // away). Every other view reads the same either way: the pin is the hook's PIN_THRESHOLD_PX rule.
  const nextThreadRegionRef = useRef<HTMLElement | null>(null);
  const nextFollowOnResizeRef = useRef(false);
  const [nextFieldHeight, setNextFieldHeight] = useState(NEXT_FIELD_REST_HEIGHT);
  // While the phone's field closes into its pill (ThreadField's `onCloseMotion`, field-close-motion.ts),
  // the reserve is written on each frame from the block as drawn in that frame, on the region and the
  // dock directly: through the state it landed a frame behind the field, and on every frame of the
  // motion the composer would render again. Measured before (iOS 26.2 Safari, a chat at its end): the
  // field closed in one frame, and in the next the chat dropped 44 to follow it. The observer stands
  // aside meanwhile; the motion's last frame hands the height back to the state (and its follow).
  const nextFieldBlockRef = useRef<HTMLDivElement | null>(null);
  const nextDockRef = useRef<HTMLDivElement | null>(null);
  const fieldMotionEndRef = useRef(0);
  const fieldMotionFrameRef = useRef<number | null>(null);
  const followFieldMotion = useCallback((ms: number) => {
    fieldMotionEndRef.current = performance.now() + ms;
    if (fieldMotionFrameRef.current !== null) return;
    const frame = () => {
      const block = nextFieldBlockRef.current;
      if (!block) {
        fieldMotionFrameRef.current = null;
        return;
      }
      const height = Math.ceil(block.getBoundingClientRect().height);
      const reserve = `${height}px`;
      for (const target of [nextThreadRegionRef.current, nextDockRef.current]) {
        if (target && target.style.getPropertyValue("--field-reserve") !== reserve) target.style.setProperty("--field-reserve", reserve);
      }
      // A thread that follows its end keeps it on this frame, through the hook: the smaller room would
      // otherwise have the browser clamp the view, and that scroll, not the hook's own write, read as the
      // creator's and could let go of the pin. Asked on each frame, as the state's follow asks again.
      if (nextThreadRegionRef.current && isPinned()) scrollThreadToBottom();
      // One frame past the motion's end, so its last value is drawn before the state takes over.
      if (performance.now() <= fieldMotionEndRef.current + 20) {
        fieldMotionFrameRef.current = requestAnimationFrame(frame);
        return;
      }
      fieldMotionFrameRef.current = null;
      if (height > 0) setNextFieldHeight(height); // followed above already, so no follow is asked of it
    };
    fieldMotionFrameRef.current = requestAnimationFrame(frame);
  }, [isPinned, scrollThreadToBottom]);
  useEffect(
    () => () => {
      if (fieldMotionFrameRef.current !== null) cancelAnimationFrame(fieldMotionFrameRef.current);
      fieldMotionFrameRef.current = null;
    },
    [],
  );
  const observeNextFieldBlock = useCallback((el: HTMLDivElement | null) => {
    if (!el || typeof ResizeObserver === "undefined") return;
    nextFieldBlockRef.current = el;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      if (fieldMotionFrameRef.current !== null) return; // the field's close writes the reserve itself (above)
      const height = Math.ceil(entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height);
      if (height <= 0) return;
      nextFollowOnResizeRef.current = !!nextThreadRegionRef.current && isPinned();
      setNextFieldHeight(height);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (nextFieldBlockRef.current === el) nextFieldBlockRef.current = null;
    };
  }, [isPinned]);
  useLayoutEffect(() => {
    if (!NEW_LOOK_ENABLED || !nextFollowOnResizeRef.current) return;
    nextFollowOnResizeRef.current = false;
    // Asked again, not trusted from the observer's read: a send clears the field and mounts its
    // turn in one frame, so the turn can be taken to the top (the pin released) between that read
    // and this commit. Following then would cancel the move and pin the view to the end.
    if (!isPinned()) return;
    scrollThreadToBottom();
  }, [nextFieldHeight, scrollThreadToBottom, isPinned]);

  // ── Ambient presence focus (Plan 13-04 — AMBIENT-01, D-01/D-02/D-03/D-04) ──
  // The room's card ledger + the batch's kind label for the anchored-focus stepper
  // (‹ Hook N of M ›), built from the blocks the MOUNTED thread view already rendered
  // (persisted + streaming, in DOM order). Each card already emits its real
  // { fraction, scrollQuote } + a concept line — the spotlight READS that data, never re-runs
  // a model (D-03 determinism-gate-safe; zero new model calls).
  //
  // THE UNIFIED AMBIENT LEDGER (thread-unification Phase 4). The room reacts to what is ON SCREEN,
  // and the whole thread now renders as ONE flat stream — the persisted history (PersistedThreadStream)
  // then the active skill's live cards — so the ledger is that same flat array, in DOM order. This
  // replaces the per-tool pick, which undercounted a mixed thread (a hooks + ideas thread showed both
  // sets of cards but the rail only knew one tool's). The ledger is keyed on the BLOCKS, never the chip.
  // `outlier-grid` used to be filtered OUT of this stream (and the ledger) because its Remix/Track
  // handlers rode PROPS, which MessageBlocks cannot forward — so a rehydrated grid would have been
  // inert tiles. Those handlers now come from OutlierGridActionsContext (provided at the thread
  // root), so Explore renders in the one stream like every other skill and NOTHING is filtered:
  // the flat indices the stream anchors and the ledger scores are the same array, by construction.
  // A live Try again or Edit leaves out the turn it replaces (`replacingLast`, §6.6).
  const persistedStreamTurns = replacingLast ? persistedChatTurns.slice(0, -1) : persistedChatTurns;
  const persistedFlatBlocks = persistedStreamTurns.flatMap((t) => t.blocks);
  // The live tail's cards — whichever run owns the thread's last turn. Keyed on the RUN, never on a
  // chip: the room reacts to what is on screen, and what is on screen is now always the active run.
  const activeStreamCards: unknown[] = activeRun?.blocks ?? [];
  const ambientLedgerBlocks = [...persistedFlatBlocks, ...activeStreamCards];
  const { descriptors: ambientDescriptors, kindLabel: ambientKindLabel } =
    buildAmbientDescriptors(ambientLedgerBlocks);

  const {
    focus: ambientFocus,
    focusByTap,
    focusByThought,
    registerThreadRegion,
  } = useAmbientFocus(ambientDescriptors);

  // The thread region carries TWO independent concerns: the ambient scroll-spy (which card is in
  // focus) and the autoscroll (does the view follow the stream). One element, one ref slot, so
  // they compose here rather than either hook knowing about the other.
  const registerThreadRegionRef = useCallback(
    (el: HTMLDivElement | null) => {
      registerThreadRegion(el);
      registerScrollRegion(el);
      // New look: the field's reserve reads whether the creator is at the thread's end.
      if (NEW_LOOK_ENABLED) nextThreadRegionRef.current = el;
    },
    [registerThreadRegion, registerScrollRegion],
  );

  // A card's "See the room →" opens the docked CURRENT-audience Room anchored on that card
  // (via OpenRoomContext → ProofUnit), NOT the standalone per-card Lens (placeholder viewers).
  // Resolve the card by its concept text to the matching descriptor, make it the sticky focus,
  // and bloom the presence open. Returns false when no descriptor matches → ProofUnit keeps its
  // standalone Lens fallback.
  const openRoomForCard = useCallback(
    (conceptText: string, cardId?: string | null): boolean => {
      // Resolve by the card's LEDGER id first (dup-concept safe), falling back to concept text —
      // matching text alone opened the FIRST of two identical concepts (family of #306).
      const d = resolveFocusDescriptor(ambientDescriptors, conceptText, cardId);
      if (!d) return false;

      // A card's door opens THE ROOM, drilled to that card — the same act on both flags again
      // (owner ruling 2026-08-11). v8 briefly routed this into `VerdictReport` instead; that
      // surface is deleted, and the room renders the seal itself, so all this owes it is the
      // focus and — under v8 — the run.
      //
      // FIRE-ON-DEMAND (v8): a card nobody has measured yet spends ONE deliberate run and the
      // verdict lands in the room under the sealed-verdict law. useFireSim drops re-taps while
      // a run is in flight, which is the debounce that protects credits. A card already
      // simulated this session, or carrying a revealed seal from a previous one, spends nothing.
      if (CONCEPT_V8_ENABLED) {
        const seal = persistedSimSeals?.[d.conceptText.trim()];
        const measured = simSnapshots[d.id] != null || (seal != null && !isSealedSimSeal(seal));
        if (!measured) void fireCardSim(d.id, d.conceptText, d.kind);
      }

      setRoomDrill(true);
      focusByTap(d.id);
      // Visual expand only (rail/dock) — drilling into a card's read never arms the ask verb.
      setRoomExpanded(true);
      return true;
    },
    [ambientDescriptors, focusByTap, simSnapshots, persistedSimSeals, fireCardSim],
  );

  // ── The tested-video door (Test card → the room's audience read) ────────────
  // A video Test's RECEPTION was already measured — the analyze run repainted the fold with this
  // thread's active audience and `/api/tools/test/card` sealed it. So "Simulate with your audience →"
  // does not spend: it opens the room on that seal. The nonce makes a repeat tap on the SAME video a
  // fresh request, so backing out of the drill and tapping again re-opens it.
  const [focusVideo, setFocusVideo] = useState<{ id: string; nonce: number } | null>(null);
  const simulateVideoInRoom = useCallback(
    (analysisId: string): boolean => {
      // Only claim the tap when there is a real sealed video to open. No seal (the ambient room is
      // off, or the run degraded before producing an attention curve) ⇒ return false and the card
      // keeps its /analyze link instead of dead-ending on an inert button.
      if (!persistedSimSeals?.[analysisId]?.video) return false;
      setFocusVideo((prev) => ({ id: analysisId, nonce: (prev?.nonce ?? 0) + 1 }));
      // Desktop shows the rail already; a phone needs the sheet opened onto the same drill.
      setRoomExpanded(true);
      return true;
    },
    [persistedSimSeals],
  );

  // ── The ＋ door: bring your own stimulus (Phases 3+4, 2026-07-28) ───────────
  // ONE host, opened from the board's ＋ (in-thread) and from the Start card's SIMULATE DOOR
  // (pre-thread). It has to live here rather than inside the rail because on the empty home
  // `railHost` is NULL — HomePageLayout only mounts the rail <aside> in thread mode — so the rail,
  // and anything inside it, does not exist yet on the surface that needs the door most.
  const [simDoorOpen, setSimDoorOpen] = useState(false);

  // A brought TEXT landed: its `brought-card` is in the thread and its seal is written. Re-read
  // BOTH — reloadChatThread alone leaves `persistedSimSeals` stale, so the new row would appear
  // honestly QUEUED until the next full reload even though a measured verdict already exists for it.
  const reloadThreadAndSeals = useCallback(async () => {
    await reloadChatThread();
    try {
      const res = await fetch("/api/threads/open", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { threadId?: string; simSeals?: WireSimSealMap };
      if (NEW_LOOK_ENABLED) {
        // The same open thread: merge, so a seal merged while this read was in flight survives.
        const fromServer = data.simSeals ?? {};
        const same = openThreadIdRef.current !== null && openThreadIdRef.current === (data.threadId ?? null);
        setPersistedSimSeals((prev) => reloadedSeals(prev, fromServer, same));
      } else {
        setPersistedSimSeals(data.simSeals ?? {});
      }
    } catch {
      // The card is already in the thread; the row just stays queued until the next load.
    }
  }, [reloadChatThread]);

  // A brought VIDEO — the ~2-minute /api/analyze Max pipeline. Deliberately NOT re-implemented in
  // the door: this arms the SAME seams the Test skill uses (`pendingSealRef` → the seal-on-complete
  // effect above → /api/tools/test/card → the video seal the board reads by analysisId), so the
  // brought video lands exactly like a Test and nothing about the money path forks.
  const runBroughtVideo = useCallback(
    async (brought: BroughtStimulus) => {
      const file = brought.file ?? null;
      const url = (brought.url ?? "").trim();
      if (!file && url.length === 0) return;

      // Funnel v3's first run: a brought video waits for the buyer's audience as the field's does.
      if (firstRunHoldOn()) {
        const held = file ? await holdUploadForFirstRun(file, platform) : holdLinkForFirstRun(url);
        if (!held) setSubmitError(ERROR_UPLOAD_FAILED);
        // In a chat thread the video would otherwise just go: say it waits.
        else toast({ variant: "default", title: FIRST_RUN_WORDS.toast.held });
        return;
      }

      // The thread must exist BEFORE the run, or every server-side createOpenThreadLazy mints its
      // own row and the sealed card lands where the client is not looking (F-019).
      await ensureThreadForSend();
      // The echo that makes a 2-minute wait read as work, and restores the question on reload.
      const turn = file ? file.name : url;
      setLastUserTurn(turn);
      void fetch("/api/threads/user-turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: turn }),
      }).catch(() => {});

      setSubmitError(null);
      setSubmitting(true);
      if (NEW_LOOK_ENABLED) setTestSentAt(Date.now());
      try {
        let storagePath: string | null = null;
        if (file) {
          const supabase = createClient();
          const { data: userData } = await supabase.auth.getUser();
          const userId = userData.user?.id;
          if (!userId) {
            setSubmitError(ERROR_SESSION_EXPIRED);
            return;
          }
          const ext = (file.name.split(".").pop() ?? "mp4").toLowerCase();
          const path = `${userId}/${nanoid()}.${ext}`;
          const { error } = await supabase.storage
            .from("videos")
            .upload(path, file, { contentType: file.type || "video/mp4", upsert: false });
          if (error) {
            setSubmitError(ERROR_UPLOAD_FAILED);
            return;
          }
          storagePath = path;
        }
        // Arm the in-thread seal for THIS run (a hydration-sourced complete never arms it).
        pendingSealRef.current = true;
        sealHandledRef.current = false;
        sealThreadRef.current = runChatIdFromCookie();
        runNonceRef.current = newRunNonce();
        // New look (final review 1): the brought video is not the field's clip, and carries no
        // brief, so its seal clears nothing staged in the field.
        if (NEW_LOOK_ENABLED) nextRunInputsRef.current = { file: null, brief: null };
        await stream
          .start(
            {
              ...(storagePath
                ? {
                    input_mode: "video_upload" as const,
                    content_type: "video",
                    video_storage_path: storagePath,
                    ...(platform === "instagram" ? { platform: "instagram" as const } : {}),
                  }
                : { input_mode: "video_url" as const, content_type: "video", video_url: url }),
              ...runTags(),
            },
          )
          .catch(() => {
            /* stream.phase -> error transition owns the UI */
          });
      } finally {
        setSubmitting(false);
      }
    },
    [ensureThreadForSend, stream, setLastUserTurn, platform, toast],
  );

  // ── The funnel-return inlet (ONBOARDING-FUNNEL-DESIGN.md §0b②) ─────────────
  // Two markers land a funnel visitor back on /home:
  //   ?claimed=1        — the OAuth link round-trip (claim-account.ts). The identity has
  //                       landed on the SAME anon user, so every seal is already open —
  //                       what's missing is the moment: nothing re-opened the verdict
  //                       they paid for. Auto-open the tested video's drill and say so.
  //   ?checkout=success — Whop's funnel redirect_url (whop/checkout/route.ts). Payment
  //                       landed but this return path bypassed the in-page claim step, so
  //                       the visitor is paid-but-unlinked: the drill re-opens on the
  //                       sealed wall, whose CTA is already "Finish unlocking — link your
  //                       account" (sealed-wall-cta.tsx). One behavior serves both — open
  //                       the drill; the drill's own sealed/unsealed state says the rest.
  // Armed once from location.search and stripped immediately (a refresh must never
  // re-celebrate); fired only once the rehydration above has landed the thread's seals.
  // A thread with no video seal leaves the arm to expire silently — never a dead drill.
  const funnelReturnRef = useRef<"claimed" | "checkout" | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const marker =
      sp.get("claimed") === "1"
        ? ("claimed" as const)
        : sp.get("checkout") === "success"
          ? ("checkout" as const)
          : null;
    if (!marker) return;
    funnelReturnRef.current = marker;
    sp.delete("claimed");
    sp.delete("checkout");
    const rest = sp.toString();
    router.replace(rest ? `/home?${rest}` : "/home", { scroll: false });
  }, [router]);

  useEffect(() => {
    const marker = funnelReturnRef.current;
    if (!marker) return;
    const videoEntries = Object.entries(persistedSimSeals).filter(([, s]) => s?.video);
    if (videoEntries.length === 0) return; // seals not hydrated yet — stay armed
    funnelReturnRef.current = null;
    const entry = videoEntries[videoEntries.length - 1];
    if (!entry) return;
    // New look: there is no room to open (spec 2026-11-21 §6); the toast still says what happened.
    if (!NEW_LOOK_ENABLED) simulateVideoInRoom(entry[0]);
    if (marker === "claimed") {
      toast({
        variant: "success",
        title: "Account linked",
        description: "Your thread is yours — the verdict is unlocked.",
      });
    }
  }, [persistedSimSeals, simulateVideoInRoom, toast]);

  // ── The Room Rewrite loop (PR-3, LIVE-07) ──────────────────────────────────
  // The Population weak-spot's "Rewrite to win back the N% who bounced →" CTA re-runs the
  // ORIGINATING skill steered by the bouncers' real words (the `lever`), via the composer's OWN
  // stream hook. That's the honest re-POST-to-runner: the SSE is read to completion (unlike a
  // fire-and-forget fetch that resolves at headers, before persistence), so the regenerated batch
  // streams into the SAME thread + Read, and on completion we land focus on the winning (highest-
  // stop) card so the Room shows the real delta (prior → new). Only the text-seedable skills
  // rewrite; remix (URL-seeded) has no lever-reseed path → the CTA is gated off there.
  // ⚠️ runningTool, NOT activeTool. This gates the Population weak-spot's "Rewrite to win back
  // the N% who bounced →" CTA, which by definition appears AFTER a run has produced cards — by
  // which time the one-shot has already put activeTool back to chat. Reading the arm here would
  // have made the CTA vanish at the exact moment it becomes meaningful.
  const canRoomRewrite =
    runningTool === "hooks" || runningTool === "idea" || runningTool === "script";
  // Bumped once a reseed lands + the Room re-focuses; the Room reveals the delta only after this
  // advances past the value it captured at tap-time (so its "current" read is the post-rewrite one).
  const [rewriteNonce, setRewriteNonce] = useState(0);
  // Set the moment a rewrite fires; the completion effect below consumes it once the reseed's SSE
  // closes. A ref (not state) so setting it never renders + it reads fresh inside the effect.
  const roomRewriteExpectingRef = useRef(false);

  const onRoomRewrite = useCallback(
    async (lever: string) => {
      const seed = lever.trim();
      if (seed.length === 0) return;
      // reset() clears the prior batch (isDone → false) BEFORE we arm the flag, so the completion
      // effect can't misfire on the previous run; the reseed then streams a fresh steered batch.
      // The reseed re-runs the ORIGINATING skill — the one whose cards are on screen — so it
      // reads runningTool. It also leaves runningTool alone: a rewrite of a hooks batch is
      // still a hooks run, so the CTA survives its own use.
      if (runningTool === "hooks") {
        hooks.reset();
        roomRewriteExpectingRef.current = true;
        await hooks.start(seed, platform, intent);
      } else if (runningTool === "idea") {
        ideas.reset();
        roomRewriteExpectingRef.current = true;
        await ideas.start(seed, platform, intent);
      } else if (runningTool === "script") {
        script.reset();
        roomRewriteExpectingRef.current = true;
        await script.start(seed, platform, undefined, intent);
      }
    },
    [runningTool, hooks, ideas, script, platform, intent],
  );

  // Reseed completion: once the active skill's stream closes, land the Room's focus on the winning
  // (highest-stop) card of the fresh batch, then bump the nonce so the Room reveals the delta. The
  // fresh batch is the TAIL of the descriptor list (persisted history unchanged) — picking the best
  // of that tail is robust to the positional descriptor ids. Early-returns unless a rewrite is
  // pending, so normal generation (expecting = false) is never touched.
  useEffect(() => {
    if (!roomRewriteExpectingRef.current) return;
    const stream =
      runningTool === "hooks"
        ? hooks
        : runningTool === "idea"
          ? ideas
          : runningTool === "script"
            ? script
            : null;
    if (!stream || stream.isStreaming || !stream.isDone) return;
    const streamingCount =
      runningTool === "hooks"
        ? hooksBlocks.length
        : runningTool === "idea"
          ? ideasBlocks.length
          : scriptBlocks.length;
    if (streamingCount === 0) return;
    roomRewriteExpectingRef.current = false;
    const batch = ambientDescriptors.slice(-streamingCount);
    if (batch.length === 0) return;
    const stopOf = (d: AmbientCardDescriptor): number => {
      const m = d.fraction.match(/(\d+)\s*\/\s*(\d+)/);
      return m ? Number(m[1]) : -1;
    };
    let best = batch[0]!;
    for (const d of batch) if (stopOf(d) > stopOf(best)) best = d;
    focusByTap(best.id);
    setRewriteNonce((n) => n + 1);
  }, [
    runningTool,
    hooks.isDone,
    hooks.isStreaming,
    ideas.isDone,
    ideas.isStreaming,
    script.isDone,
    script.isStreaming,
    hooksBlocks.length,
    ideasBlocks.length,
    scriptBlocks.length,
    ambientDescriptors,
    focusByTap,
  ]);

  // ── The ask-the-room handler is GONE (2026-07-28 — owner call, Lane 2 step 4) ────────────
  //
  // `askAudience` POSTed the composer field to /api/tools/react and pushed the result into the
  // legacy <AudiencePresence> ask trail + the thought focus. It was deleted because it billed
  // for silence. Probed against the real component, both flag ways, before touching anything:
  //
  //   flag OFF, fresh /home      → 1 billed call, NOTHING on screen
  //   flag OFF, existing thread  → the thought appears in the collapsed pulse bar; no verdict
  //   flag ON  (either state)    → 1 billed call, NOTHING on screen — AmbientOverviewRail and
  //                                AmbientOverviewSheet never consumed `asks` or the focus
  //
  // and on 2026-07-28 the route became a PAID action (1 credit). Its only doors were the skill
  // pill (deleted the same day) and `/ask`.
  //
  // WHAT SURVIVES: the route, its price, the ＋ door, and `AmbientOverviewRail.fireSim` — the
  // room's own armed sim, which is a real surface with a real result. This deletion removed a
  // second, blind door to the same engine call; it did not remove the revenue line.
  //
  // `focusByThought` stays: the per-thread wipes and the audience switch still clear a stale
  // read through it. Nothing SETS a thought focus now, which is exactly the point.

  // The presence props for the ONE docked peek+Bloom presence (all breakpoints — the desktop
  // rail presentation was retired in #208 and its code deleted).
  // ── Reactions-arrive signal (Phase 2) ────────────────────────────────────────
  // True while a ROOM-REACTION generation is streaming. Only the skills that produce audience
  // reactions count (ideas/hooks/script/remix) — chat/explore/account are conversation/ideation,
  // so the presence must NOT claim "reading the room" for them. Drives the presence's reacting
  // pulse + constellation blink, and — on its true→false edge — the "N new" arrival badge.
  const audienceReacting =
    ideas.isStreaming || hooks.isStreaming || script.isStreaming || remix.isStreaming;

  // Arrival edge (reactions-arrive dopamine, Phase 2): the composer owns the reactions
  // true→false edge and bumps `arrivalNonce` when a generation finishes. The presence reads the
  // nonce to fire its "N new" count-up. This lives HERE (a stable instance) — not inside
  // AudiencePresence — because the presence remounts across the empty→thread layout switch that
  // lands mid-generation, which reset its mount-seeded ref and swallowed the edge (the badge
  // never fired). The composer never remounts through the flow, so the edge is caught reliably.
  const [arrivalNonce, setArrivalNonce] = useState(0);
  const prevAudienceReactingRef = useRef(audienceReacting);
  useEffect(() => {
    const was = prevAudienceReactingRef.current;
    prevAudienceReactingRef.current = audienceReacting;
    if (was && !audienceReacting) setArrivalNonce((n) => n + 1); // reactions just landed
  }, [audienceReacting]);

  const presenceCommonProps: Omit<AudiencePresenceProps, "docked"> = {
    audience: selectedAudience,
    audiences,
    selectedAudienceId,
    onSelectAudience: (a: Audience) => {
      // A typed-thought read was produced against the PREVIOUS audience — leaving it in focus
      // would show the old room's reaction under the new audience's name. Clear it; the focus
      // falls back to the thread's own cards (each card carries its own read, anchored to the
      // thread history, so those stay).
      focusByThought(null);
      void handleSelectAudience(a);
    },
    focus: ambientFocus,
    reducedMotion,
    // Visual expand only (dock bloom + <xl header sheet). The rail ignores it; tapping the band
    // arms nothing — the composer field has no route to the room at all now (step 4).
    open: roomExpanded,
    onOpenChange: handleRoomExpandedChange,
    drillIntoFocus: roomDrill,
    // `asks` / `asking` / `onReask` are NOT passed any more: the composer's ask verb was the only
    // producer, and it is gone. They stay optional on <AudiencePresence> (which is itself on the
    // v2 cutover's list) so nothing there had to change — but with no producer, the trail is
    // permanently empty and `earlierAsks` renders null by construction.
    onBuildAudience: () => setBuildOpen(true),
    focusList: ambientDescriptors,
    onStep: focusByTap,
    kindLabel: ambientKindLabel,
    canRewrite: canRoomRewrite,
    onRewrite: onRoomRewrite,
    rewriteNonce,
    reacting: audienceReacting,
    arrivalNonce,
  };
  const audiencePresence = <AudiencePresence {...presenceCommonProps} docked />;
  // P2 (A2a) — the SAME presence, persistent + in-flow, for the desktop rail (variant='rail', A1).
  // Same props (same focus/asks/reacting state), so the rail reacts to scroll-spy exactly as the
  // dock peek did; only the container + DOM owner change. Rendered ONLY via the portal below.
  const audienceRail = <AudiencePresence {...presenceCommonProps} variant="rail" />;
  // Ambient Audience v2 (parallel-run, AMBIENT_V2_ENABLED) — the SAME rail slot, fed the SAME real
  // inputs (active audience + the live projection ledger), rendering the v2 Overview⇄Simulate flow.
  // Legacy rail is the default; this only swaps the ≥xl thread-rail portal content when the flag is on.
  const audienceRailV2 = (
    <AmbientOverviewRail
      audience={effectiveAudience}
      descriptors={ambientDescriptors}
      reducedMotion={reducedMotion}
      persistedSeals={persistedSimSeals}
      focusVideo={focusVideo}
      // The ＋ door. The rail hands the tap up here because what comes through it has to be routed
      // to a real run — the rail can reach neither the analyze stream nor the thread reload.
      onTestVariant={() => setSimDoorOpen(true)}
    />
  );
  // P2 (A2b) — the <xl header: a 68px bar that expands DOWNWARD. Same props again; rendered at the
  // TOP of the thread branch (below), not the dock.
  //
  // Ambient v2 (2026-07-24 fix): the flag used to swap ONLY the ≥xl rail, so a phone kept the retired
  // room (constellation crown · "N people ready" · the "say hi →" cast) while desktop got the ranked
  // v2 board — one product, two rooms. The header now swaps on the SAME flag, to the SAME surfaces
  // fed the SAME live inputs as `audienceRailV2`, presented as a sheet instead of a column.
  const audienceHeader = AMBIENT_V2_ENABLED ? (
    <AmbientOverviewSheet
      audience={effectiveAudience}
      descriptors={ambientDescriptors}
      reducedMotion={reducedMotion}
      persistedSeals={persistedSimSeals}
      focusVideo={focusVideo}
      onTestVariant={() => setSimDoorOpen(true)}
      open={roomExpanded}
      onOpenChange={handleRoomExpandedChange}
      // It hangs off the composer now, not the top row — the plate in the dock owns the surface.
      attached
      // New look: no plate and no strip above the field — the sheet stays mounted for its room
      // only, so a card's door still opens it.
      barless={NEW_LOOK_ENABLED}
    />
  ) : (
    <AudiencePresence {...presenceCommonProps} variant="header" />
  );

  // ── Build-an-audience chooser host (UX-04 / D-03 / D-08) ────────────────────
  // onBuilt → the cloned General SIM becomes the active audience; onEvidence reuses
  // the existing evidence-drop file picker (the Profile/From-evidence door, do not
  // rebuild). The From-a-description path navigates to /audience/new?mode=general and
  // returns via the normal audience load on mount.
  // Not mounted while the horizontal is off — all three of its paths mint a mode:'general'
  // SIM, so the whole chooser is horizontal. Its trigger in AudiencePresence is gated on the
  // same flag; this keeps the dialog itself unreachable even if a trigger is ever re-added.
  const buildChooser = !HORIZONTAL_ENABLED ? null : (
    <BuildChooser
      open={buildOpen}
      onOpenChange={setBuildOpen}
      onBuilt={(saved) => {
        // A built SIM becoming active is an audience switch — same re-ground as
        // onSelectAudience above (a stale thought read must not carry the new name).
        focusByThought(null);
          handleBuiltAudience(saved);
      }}
      onEvidence={() => evidenceInputRef.current?.click()}
    />
  );

  // DELETED (2026-07-17): the sr-only `[data-ambient-card]` focus markers — a shadow copy of the
  // ledger stacked at the top of the scroll region, which is why the scroll-spy never worked.
  //
  // They claimed to let the IntersectionObserver "track the ledger ... WITHOUT forking the shipped
  // card renderers", but all N markers measured 1x1 at y=-1 in one sr-only box ABOVE the focus line
  // while the real cards sat at y=1147..2529. The observer watched five zero-height boxes; the cards
  // scrolled past unobserved and the band stayed pinned to the last descriptor forever.
  //
  // The anchors now ride the REAL cards (message-blocks.tsx `ambientBaseIndex`) — one shared choke
  // point, so no renderer was forked after all. Their other job, a keyboard tap seam, was a second
  // invisible copy of every card's own "See the room →" (which calls the same focusByTap via
  // openRoomForCard). Their data-concept/-fraction/-scroll-quote payload was read by nothing —
  // not one test. Guard: thread/__tests__/ambient-card-anchors.test.tsx.

  // Shared thread content block (rendered in both mode branches below).
  const threadAudienceLabel = selectedAudience?.name ?? "General";

  // ── THE LIVE TAIL ───────────────────────────────────────────────────────────
  // The in-flight run, shaped as the thread's last turn. Everything a per-skill view used to own —
  // the intro's inputs, the stage spine, the outro text, the degrade notices, retry, the outliers
  // offer — rides here, so <ThreadTurn> renders it with the SAME grammar it renders a reloaded turn
  // with. Retry is the run's own stream replaying its last call as it was made: the same ask,
  // intent, anchor hook, link or params. It used to be `start("", platform)` per skill, which ran a
  // different (Auto) run, sent a remix with no link, and for a run the chat dispatched (named by the
  // skill it ran) started that skill's own route instead of the chat.
  //
  // A chat answer the route cut off (turn durability §4.5) is continued, not asked again: the chat's
  // Retry names the cut-off turn (`chat.retry`). The route stored that turn as it ended, so the thread
  // is read first: the turn goes into history with its words and its line, and the continuation draws
  // under it with no second bubble, as "Retry the rest" on a saved turn does. A failed read retries
  // all the same (the live turn then keeps the ask above the continuation).
  // One resume per cut-off: a second tap while the read is out (it can outlast the turn's 1.5 s
  // double-tap guard) is dropped until the first resume has started.
  const activeRunRetry = activeRun?.retry;
  const liveCutOff = activeRun?.stream === "chat" && chat.cutOffTurnId !== null;
  const resumeReadingRef = useRef(false);
  const retryActiveRun = useCallback(() => {
    if (!liveCutOff) {
      void activeRunRetry?.();
      return;
    }
    if (resumeReadingRef.current) return;
    resumeReadingRef.current = true;
    void (async () => {
      const messages = await readChatThread();
      if (messages) applyChatThread(messages);
      void activeRunRetry?.();
      resumeReadingRef.current = false;
    })();
  }, [activeRunRetry, liveCutOff, readChatThread, applyChatThread]);

  const findOutliersActiveRun = useCallback(() => {
    switch (activeRun?.skill) {
      case "ideas": return void ideas.findOutliers();
      case "hooks": return void hooks.findOutliers();
      case "script": return void script.findOutliers();
      default: return undefined;
    }
  }, [activeRun?.skill, ideas, hooks, script]);

  // "Retry the rest" continues a cut-off turn: while that turn is in history (it holds the ask), the
  // continuation draws no bubble of its own.
  const liveResumesHistory =
    activeRun?.stream === "chat" && chat.resumeOf !== null && historyNamesTurn(persistedChatTurns, chat.resumeOf);
  const liveTurn: LiveTurn | null = activeRun
    ? {
        userTurn: liveResumesHistory ? null : lastUserTurn,
        blocks: activeRun.blocks,
        live: {
          skill: activeRun.skill,
          isStreaming: activeRun.isStreaming,
          stages: activeRun.stages,
          evidence: activeRun.evidence,
          steps: activeRun.steps,
          startedAt: activeRun.startedAt,
          videoRun: activeRun.videoRun,
          followupText: activeRun.followupText,
          warnings: activeRun.warnings,
          error: activeRun.error,
          outliersAvailable: activeRun.outliersAvailable,
          audienceLabel: threadAudienceLabel,
          platform,
          // The input hook a script run was built from — the intro cites it honestly ("Writing a
          // script from …"), and only the script chain sets it.
          hookLine: activeRun.skill === "script" ? scriptAnchorHook : null,
          // Stage B (B3): the pre-router's guess, which only ever labels the THINKING row — so it
          // is read only while the chat run still owns the tail with no skill named. Once the
          // `dispatch` frame lands, `activeRun.skill` is that skill and this is null again.
          preGuess: activeRun.skill === "chat" ? chat.preGuess : null,
          // The chat's step while it works (step progress §4.6), only while the chat run owns the tail.
          step: activeRun.stream === "chat" ? chat.step : null,
          // The chat route cut it off (turn durability §4.5): the cut-off line and Retry the rest.
          cutOff: liveCutOff,
          // A live Try again or Edit: its arrows at n / n, disabled (§6.6).
          versionCount: replacingId ? replaceVersionCount : null,
          onRetry: retryActiveRun,
          onFindOutliers: activeRun.outliersAvailable ? findOutliersActiveRun : undefined,
        },
      }
    : null;

  // Explore's tile actions, provided once at the thread root so a grid stays live whether it just
  // streamed in or came back from the database (see use-outlier-grid-actions.ts).
  const outlierGridActions = useOutlierGridActions(platform, () => void reloadOpenThread());

  // Test in-flight feedback. The Test now runs the full Max pipeline (~2 min) IN-THREAD, then seals
  // the card (no navigate-out) — so the wait needs the SAME run-capsule spine the in-thread Upload
  // field + the flagship /analyze skeleton show, not a lone spinner. `analyzing` spans the whole
  // stream-connected stretch (analyzing → any reconnect/poll dropback); `carding` is the card-adapter
  // POST tail. useTestRunStages is called unconditionally (React rules) and idle until a Test runs.
  const testAnalyzing =
    stream.phase === "analyzing" ||
    stream.phase === "reconnecting" ||
    stream.phase === "polling";
  const testRunStages = useTestRunStages({ analyzing: testAnalyzing, carding });
  // …and the run's live evidence: the post the scrape resolved, then the real keyframes the
  // extractor cuts. Same signals the flagship /analyze skeleton uses (use-test-run-evidence.ts),
  // so the composer's Test wait and the full-page one now show the same proof-of-work.
  const testRunEvidence = useTestRunEvidence(
    stream.analysisId,
    testAnalyzing || carding,
  );
  // ⚠️ runningTool, NOT activeTool. armFired() reverts the arm to chat the instant the Test is
  // dispatched — a ~2-minute run — so keying the progress spine on the arm would have blanked
  // the whole wait the moment it started. This is the read that made the one-shot safe.
  //
  // New look: the run is dispatched (`armFired`) only once the file is in storage, so a first video's
  // upload is not yet `runningTool === "test"`. While Simulate is still the arm and a file is
  // sending, that IS the video run, so its card shows from the send: one card from the upload on.
  const testUploading = NEW_LOOK_ENABLED && submitting && file !== null && activeTool === "test";
  // New look: the read is complete but its card request has not started yet (the seal effect sets
  // `carding` one render later). Without this the running card unmounted for that render.
  const testCardDue =
    NEW_LOOK_ENABLED &&
    runningTool === "test" &&
    stream.phase === "complete" &&
    stream.analysisId !== null &&
    stream.analysisId !== cardedId;
  const testSubmitPending =
    (runningTool === "test" || testUploading) && (submitting || testAnalyzing || carding || testCardDue);
  // The thread's Try again, Edit and version choice (§6.3–§6.5), for the turn renderer. Busy (every arrow
  // disabled) while any run is live: the video's, and the field's own sends (an evidence read) included.
  // Flag off: none.
  const turnOps = useMemo<TurnOps | null>(
    () =>
      NEW_LOOK_ENABLED
        ? {
            tryAgain: ({ userMessageId, ask, skill, versionCount }) => replaceLastTurn(userMessageId, ask, versionCount, skill),
            edit: ({ userMessageId, text, versionCount }) => replaceLastTurn(userMessageId, text, versionCount),
            choose: chooseLastVersion,
            busy: isAnyStreaming || testSubmitPending || submitting || profiling,
          }
        : null,
    [replaceLastTurn, chooseLastVersion, isAnyStreaming, testSubmitPending, submitting, profiling],
  );
  // New look: the video this turn sent, as a tile above the bubble (plan 2026-11-20, Task 4). Only
  // while `file` is still that video: the upload path echoes `file.name` as the turn
  // (captureUserTurn), so the names match. A clip staged after the send (or a link run) never
  // shows on this turn; a removed or replaced one leaves it without a tile.
  const testTurnVideo = NEW_LOOK_ENABLED && file && file.name.trim() === lastUserTurn ? file : undefined;
  // The video run's turn: its question, then the answer. New look (thread answers step 1): the two
  // parts go into the thread's own column, after the history (`PersistedThreadStream`'s `tail`,
  // below), so they sit where the thread ends and are spaced like every other turn. Flag off: its
  // own column, above the history, as before.
  const videoTurn = (answer: React.ReactNode) =>
    NEW_LOOK_ENABLED ? (
      <>
        {lastUserTurn?.trim() ? <ThreadUserTurn text={lastUserTurn.trim()} videoFile={testTurnVideo} /> : null}
        <ThreadAssistantTurn>{answer}</ThreadAssistantTurn>
      </>
    ) : (
      <ThreadShell userTurn={lastUserTurn} userVideoFile={testTurnVideo}>
        <ThreadAssistantTurn>{answer}</ThreadAssistantTurn>
      </ThreadShell>
    );
  const testSubmitTurn = testSubmitPending
    ? videoTurn(
        NEW_LOOK_ENABLED ? (
          // New look: the running video card (spec §4.5, P8), ONE element from the upload to the
          // run, so its clock (counted from its mount) never restarts. "uploading" until the run has
          // an id, then "running" and "Watch it run" (the run's result page).
          <VideoRunning
            // A new send is a new card (its own clock), even when the last run is still carding.
            key={testSentAt ?? undefined}
            file={testTurnVideo ?? null}
            analysisId={stream.analysisId ?? null}
            startedAt={testSentAt ?? undefined}
            // A link run: the post the run fetched, else its first frame (loading audit L8).
            cover={
              testRunEvidence?.items.find((item) => item.kind === "video" && item.image)?.image ??
              testRunEvidence?.items.find((item) => item.kind === "frame" && item.image)?.image ??
              null
            }
          />
        ) : submitting && file && !testAnalyzing && !carding ? (
          /* Staging (a file is uploading, before the stream connects) has no clock yet — a lone
             spinner reads honestly there. Once analyzing/carding, the 3-step spine carries the wait. */
          <div className="flex items-center gap-2 text-sm text-foreground-muted" aria-live="polite">
            <Spinner size="sm" />
            <span>Uploading your video…</span>
          </div>
        ) : (
          <div aria-live="polite" aria-atomic="false">
            <p className="mb-2 text-body font-medium text-foreground-secondary">
              {SKILL_RUN_META.test!.running}
            </p>
            <ProgressChecklist
              stages={testRunStages}
              plan={SKILL_RUN_META.test!.plan}
              evidence={testRunEvidence}
            />
          </div>
        ),
      )
    : null;

  // Test's FAILURE turn — the sibling of testSubmitTurn above.
  //
  // Every other skill renders <SkillRunError> off its stream's `error` (hooks, ideas, script,
  // remix, explore all do). Test was the one that never did: the composer reads `stream.phase`,
  // `analysisId`, `isStreaming`, `quotaError` — and dropped `stream.error` on the floor. So when
  // a run died, `testSubmitPending` simply went false and testSubmitTurn unmounted: the progress
  // spine, the echoed link, all of it vanished and left an empty composer with no word of what
  // happened. Measured against a production build on 2026-07-27 by refusing /api/analyze with a
  // 500 — the whole screen wiped, silently. That is the /go funnel's own failure path (a private,
  // deleted or region-locked post is an ordinary TikTok outcome), so the silence landed on exactly
  // the visitor the page exists to convert.
  //
  // NOT the quota 402: that sets `quotaError` too, and the wall dialog below owns it — rendering
  // both would put an inline "retry" under a modal that just said the allowance is spent.
  const testRunFailed =
    runningTool === "test" &&
    stream.phase === "error" &&
    !stream.quotaError &&
    !testSubmitPending;
  // The polling ceiling is the one error where the pipeline may still be ALIVE server-side, so a
  // "retry" there would start a second billed run on top of it. Offer the truth instead of a button.
  const testRunStillAlive = stream.error === STREAM_TIMEOUT_ERROR;
  // Thread presence for the page layout (HomePageLayout). New look: a video run in flight, or its
  // failure, is this thread's content too, so the first video of a new chat gets the thread layout
  // (field docked at the bottom, header, no tab bar) from the send, not when its card lands.
  // A send that fails before its stream starts (an expired session, a storage error) shows no turn,
  // only the error by the field with the clip still staged; the upload path takes back the captured
  // question too, so a send from Home goes back to Home (`nextHomeShown`).
  const threadShown = hasThread || (NEW_LOOK_ENABLED && (testSubmitPending || testRunFailed));
  useEffect(() => {
    onThreadChange?.(threadShown);
  }, [threadShown, onThreadChange]);
  // New look (Home, spec 2026-11-23): `/home` with no chat open. The arrival's own condition
  // (no content, nothing loading, no engaged start), and never while a send has claimed the thread.
  const nextHomeShown =
    NEW_LOOK_ENABLED && homeThreadMode && !rehydrating && !hasConversationContent && !startEngaged && !threadShown;
  // "New chat" (owner 2026-11-26) draws the same blank `/home` as an empty chat, not Home.
  const newChatShown = useShellStore((s) => s.newChat);
  // The send from Home's text (`sentFromTextRef`): the cursor follows the field block, which remounts
  // each time it moves. While the send is out (the latch is held or running), the thread showing
  // puts it in the docked field's text. Once the send has settled (the latch is off), it goes back
  // into Home's text if Home is there again (a video send that never started its run), and the
  // flag is cleared either way, so a later exit from Home for another reason leaves the focus alone.
  useEffect(() => {
    if (!sentFromTextRef.current) return;
    const settled = nextSendLatch.phase === "off";
    if (settled) sentFromTextRef.current = false;
    // Only a focus the remount dropped on the page is put back: one the creator has since moved
    // (to a card, the sidebar, a sheet) stays where they put it.
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (lost && (settled ? nextHomeShown : !nextHomeShown)) slashAnchorRef.current?.querySelector("textarea")?.focus({ preventScroll: true });
  }, [nextHomeShown, nextSendLatch.phase]);
  // New look: two other exits from Home drop a keyboard user's focus on the page: a
  // send activated on the send button (the field block remounts in the dock, and only the text's
  // focus is carried over, above) and a Recent row opened with Enter (the row unmounts). So: was
  // the last input the keyboard (a keydown since the last pointerdown)? Then, when Home gives way
  // to the thread and the focus is on the page, it goes to the docked field's text. A pointer user
  // is left alone. Capture listeners, so a handler that stops an event cannot hide it.
  const lastInputKeyboardRef = useRef(false);
  useEffect(() => {
    if (!NEW_LOOK_ENABLED) return;
    const onKeyDown = () => {
      lastInputKeyboardRef.current = true;
    };
    const onPointerDown = () => {
      lastInputKeyboardRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, []);
  // New look: "Go to the latest" goes away once the end is in view, so a keyboard user's focus would
  // fall on the page: from the keyboard, the focus then goes to the field's text (the next thing they
  // do there is type). A tap leaves it alone: on a phone that focus would open the keyboard over the
  // very end the button just brought into view.
  const goToLatest = () => {
    scrollToLatest();
    if (lastInputKeyboardRef.current) slashAnchorRef.current?.querySelector("textarea")?.focus({ preventScroll: true });
  };
  const wasHomeShownRef = useRef(nextHomeShown);
  useEffect(() => {
    const leftHome = wasHomeShownRef.current && !nextHomeShown;
    wasHomeShownRef.current = nextHomeShown;
    if (!leftHome || !lastInputKeyboardRef.current) return;
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (lost) slashAnchorRef.current?.querySelector("textarea")?.focus({ preventScroll: true });
  }, [nextHomeShown]);
  // "New chat" on a Home that is already blank (`useThreadActions` → `focusField`): this screen is
  // the new chat, so it starts over without the reload, as the thread switch did here: the staged
  // clip, the hook brief, the evidence file and the errors by the field go, and the skill is plain
  // chat again (as after a switch, not a pick: `hasUserSelectedToolRef` is reset). The typed text
  // stays, as it did. Then the cursor goes to the field. A store subscription rather than an effect
  // on the counter: only a bump made while this composer is mounted counts (one left from an earlier
  // visit does not take the focus when Home mounts again), and the reset lands with the tap.
  const nextHomeShownRef = useRef(nextHomeShown);
  useEffect(() => {
    nextHomeShownRef.current = nextHomeShown;
  }, [nextHomeShown]);
  useEffect(() => {
    if (!NEW_LOOK_ENABLED) return;
    return useShellStore.subscribe((state, prev) => {
      if (state.fieldFocusSignal === prev.fieldFocusSignal) return;
      // Not while a send from Home is still starting (making its chat): the clip and the skill on
      // screen are that run's, and a send that fails before its run starts keeps them for a retry.
      if (nextHomeShownRef.current && nextSendRef.current === null) {
        setFile(null);
        setTestBrief(null);
        setEvidenceFile(null);
        setEvidenceError(null);
        setSubmitError(null);
        hasUserSelectedToolRef.current = false;
        setActiveTool(DEFAULT_TOOL);
      }
      slashAnchorRef.current?.querySelector("textarea")?.focus({ preventScroll: true });
    });
  }, []);
  // CAUSE BEATS SKILL (lib/net/run-failure.ts rule 1). This is a bespoke error surface — it writes
  // its own sentences instead of resolving them through `thread-turn.tsx` — so it did not inherit
  // that rule, and the skill copy below is an ACCUSATION: it blames a private, deleted or
  // region-locked post. That is the likeliest truth for a /go visitor and worth keeping, but it is
  // a lie about a file that is fine when the run actually died on a dead session or a dropped
  // connection, and it is the sentence the creator acts on — by deleting and re-uploading a video
  // that was never the problem. So a named cause overrules it; an unnamed failure keeps it.
  const testRunCause = runFailureCauseOf(stream.error);
  const testRunCauseCopy = runErrorCopy(stream.error, "test");
  // A photo stays a photo: a retry would start another paid reel run and fail the same way. The copy says what to do
  // instead (paste a reel or video link), so that turn offers no retry.
  const testRunCannotSucceed = testRunCause === "reelIsPhoto" || testRunCause === "postIsPhoto";
  const testFailedTurn = testRunFailed
    ? // The sent video only, as on testSubmitTurn above (`testTurnVideo`).
      videoTurn(
        <SkillRunError
          headline={
            testRunCause
              ? testRunCauseCopy.headline
              : testRunStillAlive
                ? "This read is taking longer than usual."
                : "Couldn’t finish that read."
          }
          body={
            testRunCause
              ? testRunCauseCopy.body
              : testRunStillAlive
                ? "Your video is still being read. Reload in a minute to see the result in this thread."
                : "The read stopped before it finished. A private, deleted or region-locked post can cause this. Nothing was charged."
          }
          // Billing happens only in /api/analyze's success branch ("BILL THE READING — inside the
          // success branch, on purpose"), so a dead run really did cost them nothing, and a retry
          // really is free. Both halves of that sentence are load-bearing; don't soften either.
          // handleSubmit("test") — explicitly, not handleSubmit(). By the time this button
          // exists the one-shot has reverted the arm to chat, so a bare retry would have sent
          // the failed video URL as a CHAT MESSAGE and called it a retry.
          //
          // The retry SURVIVES a named cause — the run is still free to repeat, and removing the
          // button would strand a user whose session or connection comes back a second later. Only
          // its label changes, to name the precondition ("Retry after signing in") rather than
          // inviting a tap that earns the same 401 forever. The one exception is a photo
          // (`testRunCannotSucceed`): no retry can ever read it.
          onRetry={testRunStillAlive || testRunCannotSucceed ? undefined : () => void handleSubmit("test")}
          retryLabel={testRunCause ? testRunCauseCopy.retryLabel : "Retry the video test"}
        />,
      )
    : null;

  // ── The thread's audience (thread answers step 1, spec §5) ───────────────────
  // "For {audience}" beside the desktop header's title and under the phone header's. While a run is
  // in flight (a skill's live turn, or the video run) it is that run's audience, the one its header
  // will record; otherwise the last run header's in the thread. None for General (`threadAudienceOf`).
  // The phone's header is the shell's, so the value is published to the shell store and withdrawn
  // when the composer goes.
  const runInFlight = liveTurn !== null || testSubmitPending;
  const threadAudience = NEW_LOOK_ENABLED
    ? runInFlight
      ? threadAudienceOf([], threadAudienceLabel)
      : threadAudienceOf(persistedStreamTurns)
    : null;
  useEffect(() => {
    if (!NEW_LOOK_ENABLED) return;
    useShellStore.getState().setThreadAudience(threadAudience ?? "");
    return () => useShellStore.getState().setThreadAudience("");
  }, [threadAudience]);

  const threadTree = (
    <RemixRefreshContext.Provider value={remixRefreshValue}>
    {/* New look: the room is gone, so no card can open it (or spend a run on the way in). */}
    <OpenRoomContext.Provider value={NEW_LOOK_ENABLED ? null : openRoomForCard}>
     <SimulateVideoContext.Provider value={simulateVideoInRoom}>
     <InThreadInputContext.Provider value={inThreadInputValue}>
      <FollowupContext.Provider value={sendChatFollowup}>
      <TurnOpsContext.Provider value={turnOps}>
       {/* Card-CTA contexts lifted to the thread root (thread-unification Phase 1): any card rendered
           through MessageBlocks — persisted stream OR live view — keeps its "Test full →" / "Write the
           script →" / "Develop into hooks →" / "Develop this →" action. The callbacks already exist in
           the composer; the per-skill views' own (nested, identical) providers stay for now (idempotent). */}
       <PlatformContext.Provider value={platform}>
        <HookTestContext.Provider value={handleTestHook}>
         <HookWriteScriptContext.Provider value={handleWriteScript}>
          <ScriptTestContext.Provider value={handleTestScript}>
           <RemixDevelopContext.Provider value={handleDevelopRemix}>
            <OutlierGridActionsContext.Provider value={outlierGridActions}>
      {/* Flag off: the video run's turns sit above the history. New look: the stream's `tail`. */}
      {!NEW_LOOK_ENABLED && testSubmitTurn}
      {!NEW_LOOK_ENABLED && testFailedTurn}
      {/* THE THREAD — history AND the live tail, through ONE renderer.
          Every turn (persisted or in-flight) renders via <ThreadTurn>: user bubble → intro →
          loading spine → cards → outro. This replaced seven per-skill views mounted behind
          `activeTool ===` gates, which is what made a finished run live OUTSIDE the thread until
          the creator switched skills. Nothing here reads activeTool; there is no second surface to
          race with. */}
      {/* Which thread these blocks belong to. Read by <SaveAffordance> so a save records its own
          origin — `saved_items.thread_id` has existed since P10 but only one of eleven renderers
          ever passed it, leaving every saved row orphaned from the thread that produced it. */}
      <ThreadIdContext.Provider value={openThreadId}>
        <PersistedThreadStream
          persistedTurns={persistedStreamTurns}
          liveTurn={liveTurn}
          ambientBaseIndex={0}
          tail={
            NEW_LOOK_ENABLED && (testSubmitTurn || testFailedTurn) ? (
              <>
                {testSubmitTurn}
                {testFailedTurn}
              </>
            ) : undefined
          }
          // The running video is the thread's answer on its way: no turn above it offers chips.
          tailRunning={NEW_LOOK_ENABLED && testSubmitPending}
          // New look: a turn sent in this visit takes the room under it (`showSentTurn`), and the sent
          // turn is marked with its send's number.
          anchored={anchored}
          liveSendSeq={sendSeqs.live}
          tailSendSeq={sendSeqs.tail}
        />
      </ThreadIdContext.Provider>
            </OutlierGridActionsContext.Provider>
           </RemixDevelopContext.Provider>
          </ScriptTestContext.Provider>
         </HookWriteScriptContext.Provider>
        </HookTestContext.Provider>
       </PlatformContext.Provider>
      </TurnOpsContext.Provider>
      </FollowupContext.Provider>
     </InThreadInputContext.Provider>
    </SimulateVideoContext.Provider>
    </OpenRoomContext.Provider>
    </RemixRefreshContext.Provider>
  );
  // New look: the cards' gauges run their text simulations through ONE queue that lives here,
  // above the thread, so a turn's live → persisted remount keeps a run in flight. Each result is
  // merged into the seal map the thread reloads with (`persistedSimSeals`).
  const threadContent = NEW_LOOK_ENABLED ? (
    <TextSimProvider
      seals={persistedSimSeals}
      onSealed={(key, seal) => setPersistedSimSeals((m) => ({ ...m, [key]: seal }))}
    >
      {threadTree}
    </TextSimProvider>
  ) : (
    threadTree
  );

  // ── THE ARMED INDICATOR — what replaced the skill pill, and why it is not one ────────────
  //
  // The pill was a PICKER: a chip that opened a nine-row popover and set `activeTool`. It is
  // deleted (owner call). But deleting it alone would have left a real hole: with the pill
  // gone, and a Start tile able to arm a SIM-1 Max video Test, the only thing on screen saying
  // what the next send costs would have been the placeholder — which vanishes the moment you
  // type a character. "Press send and find out" is not a thing to ship on a metered product.
  //
  // So this states the armed skill and offers exactly ONE control: `×`, back to chat. No menu,
  // no popover, no list — the `/` slash menu is where you PICK a skill. It renders only while
  // something other than chat is armed, so the default composer is a clean field, and it
  // disappears by itself the moment the one-shot fires.
  const armedSkill = activeTool === DEFAULT_TOOL ? null : getSkill(activeTool);
  const armedIndicator = armedSkill ? (
    <span
      data-testid="composer-armed-skill"
      data-skill={activeTool}
      className="inline-flex h-[34px] min-w-0 shrink items-center gap-1.5 rounded-lg bg-white/[0.05] pl-2.5 pr-1.5 text-reading font-medium text-foreground pointer-coarse:h-11"
    >
      <Ico name={SKILL_ICON[activeTool]} size={15} className="shrink-0 text-foreground-secondary" />
      <span className="truncate">{armedSkill.label}</span>
      <button
        type="button"
        aria-label={`Disarm ${armedSkill.label} — back to chat`}
        title="Back to chat"
        onClick={() => handleUserSelectTool(DEFAULT_TOOL)}
        className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-[6px] text-foreground-muted transition-colors hover:bg-white/[0.08] hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)]"
      >
        <XIcon className="h-[13px] w-[13px]" />
      </button>
    </span>
  ) : null;

  // Shared form element (identical markup; referenced by both layout branches).
  const composerForm = (
    <form
      data-testid="composer"
      data-layout={homeThreadMode ? "thread" : layout}
      onSubmit={onSubmitForm}
      onDragOver={(e) => {
        // Evidence-drop overlay (D-07). Additive: VideoUpload stops propagation on its
        // own drop zone, so the creator upload path is unaffected. (The `isAsk` bail that
        // used to guard this went with the ask verb — no skill hijacks the field now.)
        e.preventDefault();
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) acceptEvidenceFile(f);
      }}
      className="relative w-full"
    >
        {/* Drag-over overlay (05-UI-SPEC Surface 3) — matte surface + float shadow,
            appears only while dragging; dismisses on drop/leave. Respects reduced motion. */}
        {dragOver && (
          <div
            className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center rounded-2xl border border-dashed border-white/[0.10] bg-surface shadow-float"
            data-testid="evidence-drop-overlay"
          >
            <p className="text-sm text-foreground-secondary">{EVIDENCE_DROP_HINT}</p>
          </div>
        )}
        <div
          ref={slashAnchorRef}
          className={cn(
            "relative",
            // v8 rhythm (mock §composer): 18px gutters, 15px over the field, 12px under the
            // foot — the field owns the top of the box, the foot hugs the bottom, no void.
            CONCEPT_V8_ENABLED ? "px-[18px] pb-3 pt-[15px]" : "p-4",
          )}
        >
          {/* `/` slash command menu (UX-01) — opens UPWARD above the composer when
              the field value starts with `/`. Filterable; selecting sets the skill
              and clears the `/`. SkillRows is the same list the pill used to show — this is
              the only place it renders now. */}
          {/* v8: PORTALED (UpwardPopover) — the composer box's overflow-hidden clips the
              in-place absolutely-positioned menu COMPLETELY (measured 2026-08-08: the menu
              rect ends 9px above the clip box, so the live menu is invisible). The legacy
              branch below keeps its markup byte-identical. */}
          {slashActive && CONCEPT_V8_ENABLED && (
            <UpwardPopover open anchorRef={slashAnchorRef} ariaLabel="Skills" className="w-[320px]">
              <SkillRows
                active={activeTool}
                filter={slashQuery}
                onSelect={selectSkill}
                activeMode={selectedAudience?.mode ?? "socials"}
                // `/` is a SKILL picker, and chat is not a skill — it is DEFAULT_TOOL, the
                // lane you are already in (owner 2026-08-11). The skills panel shows it as
                // AUTO; here it would just be a row that un-picks. Legacy passes nothing.
                hideIds={V8_SLASH_HIDDEN}
              />
            </UpwardPopover>
          )}
          {slashActive && !CONCEPT_V8_ENABLED && (
            <div
              role="menu"
              aria-label="Skills"
              className={cn(
                "absolute bottom-[calc(100%+10px)] left-3 z-50",
                "w-[320px] max-w-[calc(100%-1.5rem)] max-h-[60vh] overflow-y-auto",
                "rounded-xl border border-white/[0.06] bg-surface-elevated p-1.5",
                "shadow-[0_12px_40px_rgba(0,0,0,0.45)]",
                "origin-bottom-left animate-[composer-pop_.14s_ease-out]",
              )}
            >
              <SkillRows
                active={activeTool}
                filter={slashQuery}
                onSelect={selectSkill}
                activeMode={selectedAudience?.mode ?? "socials"}
              />
            </div>
          )}

          {/* v8: the skills panel — the pill's target (and More ▸'s). Discovery only;
              Use arms via handleUserSelectTool, the same door every picker uses. */}
          {CONCEPT_V8_ENABLED && (
            <SkillsPanel
              open={skillsPanelOpen}
              onClose={() => setSkillsPanelOpen(false)}
              active={activeTool}
              activeMode={selectedAudience?.mode ?? "socials"}
              onUse={(id) => {
                handleUserSelectTool(id);
                setSkillsPanelOpen(false);
              }}
              anchorRef={skillPillRef}
              placeAboveRef={slashAnchorRef}
            />
          )}

          {/* Test brief banner (Task 2 — D-05/D-06 handoff).
              Shown when "Test full →" was clicked on a hook card; surfaces the
              chosen hook as the anchored brief. Reminds the creator to shoot + upload
              the REAL video — SIM-1 Max scores the real thing, not this text (D-05). */}
          {activeTool === "test" && testBrief && (
            <div
              className="mb-2.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 flex items-start justify-between gap-2"
              data-testid="test-brief-banner"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs text-foreground-muted/60 mb-0.5">
                  Shoot this hook → upload → SIM-1 Max scores the real thing
                </p>
                <p
                  className="text-sm font-medium text-foreground leading-snug"
                >
                  &ldquo;{testBrief.hookLine}&rdquo;
                </p>
                {testBrief.audienceArchetype && (
                  <p className="text-xs text-foreground-muted/50 mt-0.5">{testBrief.audienceArchetype}</p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss hook brief"
                onClick={() => setTestBrief(null)}
                className="shrink-0 text-foreground-muted/40 hover:text-foreground-muted transition-colors text-xs"
              >
                ✕
              </button>
            </div>
          )}

          {/* Evidence chip (05-UI-SPEC Surface 3) — the staged chat/screenshot/clip.
              Removable (filename + ×), neutral elevated surface, cream text, no accent. */}
          {evidenceFile && (
            <div
              className="mb-2.5 flex items-center gap-2 rounded-lg bg-surface-elevated px-3 py-2"
              data-testid="evidence-chip"
            >
              <Paperclip className="h-4 w-4 shrink-0 text-foreground-muted" />
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{evidenceFile.name}</span>
              <button
                type="button"
                aria-label="Remove attachment"
                onClick={() => {
                  setEvidenceFile(null);
                  setEvidenceError(null);
                }}
                className="shrink-0 rounded p-0.5 text-foreground-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)]"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Upload drop zone — Test ABSORBS the upload (v6 — THE-ROOM-HANDOFF §3.5): the
              zone reveals when the creator INTENTIONALLY enters Test (showUpload, set on an
              explicit Test pick or a hook/script "Test full →" handoff) or a file is staged,
              so "Test = upload a video" needs no separate `+` control — and the empty-home
              default stays a clean topic composer. VideoUpload (bare) is always mounted so
              its file input is part of the composer; a staged file keeps it visible. */}
          <div
            className={cn(
              "overflow-hidden",
              showUpload || file
                ? "mb-2 border-b border-white/[0.06] pb-2"
                : "hidden",
            )}
          >
            <VideoUpload bare file={file} onFileSelect={setFile} />
          </div>

          {/* Two-row composer (Claude / Perplexity pattern): the field owns the FULL-WIDTH
              top row so it has real height + breathing room; the controls sit on a bottom
              row — [✦ Verb ▾] on the left, evidence attach + cream send on the right. This
              replaces the old single cramped bar. Banners + the Test upload zone stack ABOVE.
              Tool selection is NEVER a submit (Pitfall #5 / WR-05). */}
          <div className={cn("flex flex-col", CONCEPT_V8_ENABLED ? "gap-2" : "gap-3.5")}>
            {/* v8: the armed skill is a dismissible tag IN the field (spec §3) — the foot
                slot empties (the pill lives there instead). */}
            {CONCEPT_V8_ENABLED && armedIndicator ? (
              <div className="flex">{armedIndicator}</div>
            ) : null}
            {/* Row 1 — the field. textarea (auto-multiline); Enter submits, Shift+Enter
                newlines (onFieldKeyDown). Test/Remix carry a URL; `/` opens the skill menu. */}
            <textarea
              rows={1}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={onFieldKeyDown}
              placeholder={activePlaceholder}
              aria-label={
                activeTool === "idea"
                  ? "Idea topic or angle (leave empty for Auto)"
                  : activeTool === "hooks"
                    ? "Hook topic (leave empty for Auto)"
                    : activeTool === "chat"
                      ? "Ask anything about your content"
                      : activeTool === "script"
                        ? "Script topic or leave empty to carry in a hook"
                        : activeTool === "remix"
                          ? "Paste a TikTok or Instagram URL to decode and remix"
                          : hasSimulation
                            ? "Ask about this simulation"
                            : "Paste a TikTok or Instagram link"
              }
              aria-invalid={showUrlError || undefined}
              className={cn(
                "w-full min-w-0 resize-none bg-transparent px-1 pt-0.5 text-reading text-foreground",
                "placeholder:text-foreground-muted focus:outline-none",
                // The empty box breathes — but 72px of void above the controls read as an
                // empty panel rather than an input, and it pushed the whole dock to 180px.
                // 48px still gives the placeholder room to sit high with air beneath it,
                // and the dock lands nearer 150px. It grows to 200 as you type, as before.
                // v8: 44px (mock §composer `.cfield`) — one quiet line of air under the
                // placeholder, and the rest box lands near Claude's ~115px.
                CONCEPT_V8_ENABLED ? "min-h-[44px] max-h-[200px] leading-[1.55]" : "min-h-[48px] max-h-[200px] leading-[1.55]",
              )}
            />

            {/* Row 2 — controls, split the way Claude/Perplexity split theirs: the LEFT
                cluster is what you're about to do (attach · armed skill), the RIGHT cluster is
                what you're talking to (the SIM-1 tier) plus the send. Every control is a bare or
                quietly-filled glyph — the cream send disc is the surface's ONE bright element. */}
            <div className="flex items-center justify-between gap-2">
              {/* LEFT cluster — attach · armed indicator · (Explore params, when armed).
                  The skill PILL used to sit here; it is gone (owner call — Lane 2 step 3). The
                  `+` attach is now unconditional: it was hidden under the ask verb because that
                  verb hijacked submit and would have discarded a staged file, and the verb is
                  gone too. The file <input> stays mounted regardless — handleUserSelectTool
                  ("profile") clicks it from inside the click gesture. */}
              <div className="flex min-w-0 items-center gap-1.5">
                {/* In-input evidence attach (05-06 / D-07) — a chat / screenshot (the Profile
                    evidence door). Opens a file picker; drag-drop is the form overlay. */}
                <input
                  ref={evidenceInputRef}
                  type="file"
                  accept={EVIDENCE_ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) acceptEvidenceFile(f);
                    e.target.value = ""; // allow re-selecting the same file
                  }}
                />
                <button
                  type="button"
                  aria-label={EVIDENCE_ATTACH_LABEL}
                  title={EVIDENCE_ATTACH_LABEL}
                  onClick={() => evidenceInputRef.current?.click()}
                  className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full text-foreground-muted transition-colors hover:bg-white/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)] pointer-coarse:h-11 pointer-coarse:w-11"
                >
                  <Plus className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </button>

                {CONCEPT_V8_ENABLED ? (
                  <SkillPill
                    open={skillsPanelOpen}
                    onClick={() => setSkillsPanelOpen((v) => !v)}
                    anchorRef={skillPillRef}
                  />
                ) : (
                  armedIndicator
                )}

                <ComposerControls
                  activeTool={activeTool}
                  onRunExplore={(params) => void explore.start(params)}
                  className="shrink-0"
                />

                {/* The audience + lens door (owner ruling 2026-08-11). The v8 top bar used to
                    carry these; the rail took identity back, so what's left is the setting —
                    and a chip in the foot beats a full-width strip for two short words. */}
                {CONCEPT_V8_ENABLED && (
                  <AudienceLensChip
                    audience={effectiveAudience}
                    lensLabel={LENS_LABEL[platform]}
                    watching={audienceReacting || simWatching}
                    // Print the name only when no room surface is already showing it: the
                    // dock bar sits directly above this chip <xl, and the rail heads its own
                    // column ≥xl. That leaves the desktop arrival — no bar, no rail — as the
                    // one place the foot has to say who this is for.
                    showName={!useHeader && !useRail}
                    onClick={() => setAudienceSheetOpen(true)}
                  />
                )}
              </div>

              <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
                <SimModelSelector
                  value={selectedModel}
                  onChange={setSelectedModel}
                  // v8: always visible (owner decision 11). QUIET variant —
                  // bare muted text; the cream send disc is the foot's one bright element.
                  variant={CONCEPT_V8_ENABLED ? "quiet" : "boxed"}
                  className={CONCEPT_V8_ENABLED ? undefined : "hidden sm:inline-flex"}
                />

                {/* Submit — the cream disc — which becomes STOP while a run streams.
                    ONE RUN AT A TIME (the ChatGPT/Claude model): the field stays editable, but the
                    submit action swaps for an abort, so a slow run is never a trap. Every stream
                    hook backs `stop()` with a real AbortController, so this cancels for real; an
                    aborted run keeps whatever blocks already persisted server-side.
                    boxShadow is forced off inline so the primary variant's dark 2px ring
                    (--shadow-button) can never re-add a border. */}
                <Button
                  type={isAnyStreaming ? "button" : "submit"}
                  // ⚠️ preventDefault is LOAD-BEARING, not defensive tidiness. `type` alone does
                  // not close the race: form submission is the CLICK's default action, and the
                  // default action runs AFTER React has flushed this discrete event — so
                  // `stopActive()` sets isStreaming false, React re-renders the very same DOM node
                  // to type="submit", and the browser then submits the form it is now looking at.
                  // Measured live 2026-07-28: one click on Stop aborted the run and fired a SECOND
                  // billed /api/tools/hooks in the same 100ms, and the two runs' cards merged into
                  // one 10-card turn. Cancelling the default action kills it whatever `type` says
                  // by the time the default action is dispatched.
                  onClick={
                    isAnyStreaming
                      ? (e) => {
                          e.preventDefault();
                          stopActive();
                        }
                      : undefined
                  }
                  variant="primary"
                  size="sm"
                  // Account fell through to "Simulate" here — it was never submittable, so the
                  // chain never needed a case for it. Now that send RUNS the read, the button
                  // has to say so: a screen-reader user pressing "Simulate" and being charged
                  // for an account scrape is the same bug as a sighted one, just louder.
                  aria-label={isAnyStreaming ? "Stop the run" : evidenceFile ? "Read this evidence" : activeTool === "idea" ? "Generate ideas" : activeTool === "hooks" ? "Generate hooks" : activeTool === "chat" ? "Send message" : activeTool === "script" ? "Generate script" : activeTool === "remix" ? "Remix video" : activeTool === "explore" ? "Run Explore" : activeTool === "account" ? "Read my account" : "Simulate"}
                  // Offline folds into the NON-streaming arm only. While a run streams this disc
                  // is Stop, and taking Stop away at the moment the connection drops removes the
                  // control the user most wants — and the one that prevents a second billed run
                  // (composer-stop-disc.test.tsx).
                  disabled={isAnyStreaming ? false : !online || (evidenceFile ? profiling : !canSubmit)}
                  // A spinner would HIDE the stop affordance, so the streaming state wears the
                  // square instead. `loading` is left for the pre-stream waits only.
                  loading={isAnyStreaming ? false : profiling || submitting}
                  style={{ boxShadow: "none" }}
                  // `tap-44` (F-19): the disc is drawn at 36px — the size the composer's geometry
                  // is built around — and this is the app's single most-pressed control, so it
                  // gets the 44px floor as a halo rather than by growing the disc and re-spacing
                  // the field. It is the last child of its row, so the halo also wins its overlaps.
                  className="tap-44 shrink-0 h-[36px] w-[36px] min-w-0 p-0 rounded-full"
                >
                  {isAnyStreaming ? (
                    <Square className="h-[13px] w-[13px]" strokeWidth={2.25} fill="currentColor" />
                  ) : (
                    <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2.25} />
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Errors — not a TikTok or Instagram video link (D-21), Test tool only. Upload-type errors are surfaced by VideoUpload. */}
        {showUrlError && (
          <p className="mt-2 px-1 text-sm text-error" role="alert">
            {ERROR_NOT_A_VIDEO_LINK}
          </p>
        )}

        {/* WR-04 — Test upload pre-flight failure (session-expired / storage-upload). Was a
            silent no-op: the button reset with no feedback. Cleared on the next submit. */}
        {submitError && (
          <p className="mt-2 px-1 text-sm text-error" role="alert">
            {submitError}
          </p>
        )}

        {/* Evidence reject / run error (05-UI-SPEC) — inline muted, never a blocking modal (D-09). */}
        {evidenceError && (
          <p className="mt-2 px-1 text-sm text-foreground-muted" role="alert">
            {evidenceError}
          </p>
        )}
      </form>
  );

  // ── THE NEW LOOK'S FIELD (NEW_LOOK_ENABLED — plan 2026-11-20, the thread field) ─────────────
  //
  // Takes THE BOX's place under the flag (the plate, the veil and the legacy box chrome go with
  // it). Presentational: every value below is the composer's existing state, and every handler is
  // the one the legacy box calls — no request path moves. The send button is the field's own
  // `type="submit"` inside a form whose submit is `onSubmitForm` (evidence first, as today); Enter
  // is `onFieldKeyDown` (the slash menu, then `handleSubmit`), as today; Stop cancels the click's
  // default action inside the field before `stopActive` (composer-stop-disc.test.tsx).
  //
  // Copy (spec 2026-11-20 §4.1, §4.3, review rulings A and B): the placeholders are the new
  // look's short ones (NEXT_PLACEHOLDER_BY_TOOL); the field's name and the send button's are
  // TODAY's strings, verbatim (the legacy textarea's aria-label and the send disc's, in
  // `composerForm` above), except "Send to simulate" while Simulate is selected.
  //
  // ONE ATTACHMENT AT A TIME (review, fix round 1). `onSubmitForm` runs a staged evidence file
  // before anything else, so a screenshot staged before a video would have sent the profile read
  // under "Simulate · 10". Under the flag, staging a video clears the evidence (as the evidence
  // chip's remove does) and staging evidence (More's "Read a file", a dropped file) clears the
  // video. The legacy box keeps today's behaviour.
  //
  // Flag-off nothing here is built: `nextField` is null and the builder never runs.
  const buildNextField = () => {
    const placeholder =
      activeTool === "test" || activeTool === "edit"
        ? videoPlaceholder(activeTool, file !== null)
        : NEXT_PLACEHOLDER_BY_TOOL[activeTool] ?? PLACEHOLDER_BY_TOOL[activeTool];
    // Home (spec 2026-11-23) has its own words at rest and for the skills that take a topic;
    // Simulate and Edit keep their pair, and a skill without Home words keeps the thread's.
    const shownPlaceholder =
      nextHomeShown && activeTool !== "test" && activeTool !== "edit" ? HOME_PLACEHOLDER_BY_TOOL[activeTool] ?? placeholder : placeholder;
    const ariaLabel =
      activeTool === "idea"
        ? "Idea topic or angle (leave empty for Auto)"
        : activeTool === "hooks"
          ? "Hook topic (leave empty for Auto)"
          : activeTool === "chat"
            ? "Ask anything about your content"
            : activeTool === "script"
              ? "Script topic or leave empty to carry in a hook"
              : activeTool === "remix"
                ? "Paste a TikTok or Instagram URL to decode and remix"
                // Explore and Your account had no name of their own and read the Test's link label.
                : activeTool === "explore"
                  ? "A niche to explore"
                  : activeTool === "account"
                    ? "Read your account (send to start)"
                    : activeTool === "edit"
                      ? "Add a video to edit"
                    : hasSimulation
                  ? "Ask about this simulation"
                  : "Paste a TikTok or Instagram link";
    // "Stop the run" is the field's own name for the disc while a run streams.
    const sendLabel = evidenceFile ? "Read this evidence" : activeTool === "test" ? "Send to simulate" : activeTool === "edit" ? "Send to edit" : activeTool === "idea" ? "Generate ideas" : activeTool === "hooks" ? "Generate hooks" : activeTool === "chat" ? "Send message" : activeTool === "script" ? "Generate script" : activeTool === "remix" ? "Remix video" : activeTool === "explore" ? "Run Explore" : activeTool === "account" ? "Read my account" : "Simulate";
    // The field's toolbar (rebuild 2026-11-26): the audience the next run reads for, and the picked
    // skill with its price, so the field always says what the next send spends. The same in a
    // thread and on Home. The audience control opens the same audience sheet; the tag's cross puts
    // back chat. The account read is "Account" on the tag (its full name crowds a 393 phone).
    const fieldBar = {
      audience: { label: effectiveAudience.name, open: audienceSheetOpen, onOpen: () => setAudienceSheetOpen(true) },
      picked:
        activeTool === DEFAULT_TOOL
          ? null
          : { label: activeTool === "account" ? "Account" : fieldSkillLabel(activeTool), price: NO_PRICE() },
      onClearPicked: () => handleUserSelectTool(DEFAULT_TOOL),
      // A staged video with the editor open: Simulate or Edit, switched in the field.
      videoSkill:
        editOpen && file && (activeTool === "test" || activeTool === "edit")
          ? { picked: activeTool, simulate: simulates(file), onPick: handleUserSelectTool }
          : null,
    };
    // With a video staged the text is not the link to read (the file wins, `handleSubmit`), so a
    // text that is not a video link is no error there.
    const urlError = showUrlError && !file;
    // A video send that never started (a refused upload, an expired session) spent nothing: say so,
    // by the field only. The shared sentences stay as they are (the legacy box shows them too).
    const submitErrorShown =
      submitError === ERROR_UPLOAD_FAILED || submitError === ERROR_SESSION_EXPIRED
        ? `${submitError} Nothing was charged.`
        : submitError;
    // Evidence staged (More's input, a drop): today's `acceptEvidenceFile`, then the video goes and
    // the field returns to chat (review ruling, fix round 2), so no pill is lit while send reads
    // "Read this evidence" and runs the profile read. An unsupported file stages nothing, so it
    // leaves the video and the selected skill where they are.
    const stageEvidence = (f: File) => {
      acceptEvidenceFile(f);
      if (classifyEvidence(f) === null) return;
      setFile(null);
      handleUserSelectTool(DEFAULT_TOOL);
    };
    return (
      <div className="relative w-full">
        {/* The phone's room (<xl thread): the barless sheet (see `audienceHeader`), mounted for its
            full-screen room only — a card's door sets `roomExpanded` and it opens. No plate.
            With AMBIENT_V2 off (not run under the new look) `audienceHeader` is the legacy
            `AudiencePresence variant="header"`, whose own bar then shows above the field. */}
        {useHeader ? <div data-testid="audience-header-slot">{audienceHeader}</div> : null}
        {/* Measured for the thread's bottom reserve (`observeNextFieldBlock`). `flow-root` keeps
            a child's margin inside the block, so the measurement includes it. The example chips
            are gone under the new look (Home, spec 2026-11-23: its cards are the skills). */}
        <div ref={observeNextFieldBlock} className="flow-root">
          {/* Explore's params popover (Search) stays reachable while Explore is selected in a
              thread; it renders nothing under every other skill. Not on Home: there the field's
              own send runs Explore. */}
          {activeTool === "explore" && !nextHomeShown ? (
            <div className="mb-1.5 flex px-2">
              <ComposerControls activeTool={activeTool} onRunExplore={runExploreFromControl} />
            </div>
          ) : null}
          <ThreadField
            value={url}
            onChange={(next) => {
              setUrl(next);
              // Final review (4): typing moves on from the last message under the field.
              if (submitError !== null) setSubmitError(null);
              if (evidenceError !== null) setEvidenceError(null);
            }}
            onKeyDown={onFieldKeyDown}
            // `onSubmitForm`'s routing behind the send latch (final review 2); Enter submits this
            // same form (final review 7).
            onSubmit={onSubmitNextField}
            tool={activeTool}
            onSelectTool={handleUserSelectTool}
            priceOf={NO_PRICE}
            // While the "/" skills are open the text is a search, not a message: Enter picks a skill,
            // and a tap on send must not send the slash.
            canSend={(evidenceFile ? !profiling : canSubmit) && nextSendLatch.phase === "off" && !slashActive}
            busy={submitting || profiling || openingEdit}
            online={online}
            // A held follow-up (thread depth, Task 2) shows Stop until it goes; Stop drops it.
            streaming={(isAnyStreaming && !fieldFinishing) || followupHeld}
            finishing={fieldFinishing && !followupHeld}
            onStop={() => {
              dropHeldFollowup();
              stopActive();
            }}
            // The staged video shows only while Simulate (or Edit) is selected. A failed run keeps it (the
            // failure turn's retry re-reads it); a sealed run and a thread switch clear it
            // (final review 1, `nextRunInputsRef`).
            video={activeTool === "test" || activeTool === "edit" ? file : null}
            onVideoChange={(f) => {
              setFile(f);
              // What the editor's door said about the video that was there (its own sentence, or Simulate's limit held at the
              // send) goes with that video. Only where the editor is open, and never the video test's own two sentences,
              // which stay until the text or the skill changes, as before.
              if (editOpen && submitError !== null && submitError !== ERROR_UPLOAD_FAILED && submitError !== ERROR_SESSION_EXPIRED) setSubmitError(null);
              if (f) {
                // One attachment at a time: the video replaces a staged evidence file.
                setEvidenceFile(null);
                setEvidenceError(null);
                // A video in the field is simulated (spec §4.2), or edited where the editor is open: when Edit was
                // picked, or only the editor takes the file (plan 2026-11-24-editor-screens-a).
                handleUserSelectTool(videoSkillOf(f, activeTool, editOpen));
              }
            }}
            // The editor's door: Home's Edit card opens this picker; with the editor open the field stages what either
            // skill takes (a take past Simulate's 200 MB), and a thread's row has the Edit pill.
            pickerRef={videoPickerRef}
            validateVideo={editOpen ? stageableVideo : undefined}
            onCloseMotion={followFieldMotion}
            editOpen={editOpen}
            evidence={evidenceFile}
            onRemoveEvidence={() => {
              setEvidenceFile(null);
              setEvidenceError(null);
            }}
            onDropFile={stageEvidence}
            errors={[urlError ? ERROR_NOT_A_VIDEO_LINK : null, submitErrorShown]}
            // The evidence's reject and run error stay quiet, as the legacy box shows them (D-09).
            notes={[evidenceError]}
            invalid={urlError}
            placeholder={shownPlaceholder}
            ariaLabel={ariaLabel}
            sendLabel={sendLabel}
            brief={testBrief ? { hookLine: testBrief.hookLine } : null}
            onDismissBrief={() => setTestBrief(null)}
            // The `/` menu in the new look (Home plan 2026-11-23): the seven skills with their lines and
            // prices, above the docked field in a thread; on Home, where the field sits near the top
            // of the page, below it. The legacy box keeps its own menu.
            slashMenu={
              slashActive ? (
                <SlashMenu
                  query={slashQuery}
                  onSelect={selectSkill}
                  priceOf={NO_PRICE}
                  anchorRef={slashAnchorRef}
                  // Above the field everywhere: on Home it is docked at the bottom too (owner 2026-12-04).
                  side="top"
                />
              ) : null
            }
            // The field's outer element: the slash menu, More (desktop popover) and the audience
            // sheet stand on it.
            anchorRef={slashAnchorRef}
            moreOpen={moreOpen}
            bar={fieldBar}
            onOpenMore={() => setMoreOpen(true)}
            // Home's field is the thread's (owner 2026-12-04: docked on every screen, one field), so the
            // field's Home variant (two lines of text) is not used any more.
          />
        </div>
        {/* The evidence input stays mounted: More's "Read a file", `handleUserSelectTool("profile")`
            and the build chooser all click it inside the user's tap. Same input as the legacy box. */}
        <input
          ref={evidenceInputRef}
          type="file"
          accept={EVIDENCE_ACCEPT}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) stageEvidence(f);
            e.target.value = ""; // allow re-selecting the same file
          }}
        />
        <MoreSheet
          open={moreOpen}
          onOpenChange={setMoreOpen}
          skills={SKILL_MENU.filter((s) => s.id !== "edit" || editOpen).map((s) => ({ ...s, price: NO_PRICE(s.id) }))}
          selected={activeTool}
          onSelectSkill={handleUserSelectTool}
          // The profile read: the evidence picker, clicked synchronously in the tap — never
          // `handleUserSelectTool("profile")` (the General verb).
          onReadFile={() => evidenceInputRef.current?.click()}
          readFilePrice={null}
          anchorRef={slashAnchorRef}
        />
        {buildChooser}
      </div>
    );
  };
  const nextField = NEW_LOOK_ENABLED ? buildNextField() : null;

  // Bottom dock — the composer is ONE clean surface. On empty / permalink home the audience
  // room stays closed (no composer-row chip); thread mode hosts presence in the rail (≥xl) or
  // header (<xl). `roomExpanded` still blooms the dock panel when triggered programmatically.
  const composerDock = (
    <div data-testid="composer-dock" className="pointer-events-auto relative flex w-full flex-col">
      {/* The audience room, ONE mount routed by breakpoint/mode:
          ≥xl thread → PORTALED to HomePageLayout's right rail (A2a);
          <xl thread → the HEADER above the thread (A2b, rendered in the thread branch — not here);
          empty / permalink → bloom panel only while roomExpanded (no chip affordance on home). */}
      {/* The RAIL is back on both flags (owner ruling 2026-08-11). v8 retired it twice — first
          for the "report as an event" ruling (2026-08-09), then for the in-composer room card
          (2026-08-10) — and the owner rejected both on live review: "change back that the
          audience sim is in a rail next to the thread". This is the pre-v8 chain, restored
          verbatim; the flag no longer appears in it. */}
      {/* New look: `!useHeader && roomExpanded` (≥xl without a rail host, or Branch B with AMBIENT_V2
          off — neither is run under the new look) still blooms the legacy docked presence here,
          directly above the field; the field's measured block does not include it, so the thread's
          reserve does not grow with it. */}
      {/* New look (thread answers step 1): no room anywhere: no rail portal (HomePageLayout mounts no
          rail either) and no docked presence above the field. */}
      {NEW_LOOK_ENABLED
        ? null
        : useRail && railHost
          ? createPortal(AMBIENT_V2_ENABLED ? audienceRailV2 : audienceRail, railHost)
          : useHeader || !roomExpanded
            ? null
            : audiencePresence}
      {/* New look: the field (`nextField`) in place of the veil, the plate and THE BOX. */}
      {NEW_LOOK_ENABLED ? nextField : (
      <div className="relative w-full">
        {/* Opaque page-bg backdrop — thread mode ONLY, where the dock floats over the scroll.
            The card is opaque, but its rounded corners and the 16px strip below it are not, so
            scrolled messages used to stay visible in a band under the composer. This paints the
            page colour behind exactly the card's own footprint (+16px down), so the thread
            vanishes UNDER the card while the audience tab above keeps its see-through rounded
            corners. Column-width, so it never over-paints. Omitted on the centered home: nothing
            scrolls behind there, and being positioned it would paint over the starter chips. */}
        {/* F-13 — THE HARD CUT IS THE TOP EDGE (audit 2026-08-09, re-measured 2026-08-13 and
            2026-08-14: `background-image: none`, a flat `rgb(31,31,30)` fill).

            A solid rectangle butted against live scrolling text does not read as "the composer is
            in front"; it reads as text SLICED, and because the cut lands wherever the scroll
            happens to be, it lands mid-letter — the ascenders of one line survive and the rest of
            the word is gone. That is the "guillotine".

            The fix is 40px of fade above the card. It is a MASK, not a gradient fill, on purpose:
            the fill stays `bg-background`, so the page colour is still stated exactly once and the
            token cannot drift out of a hand-written `linear-gradient(#1f1f1e …)` here. A mask also
            avoids the transparent-black interpolation haze that `to transparent` produces.

            `-top-10` (40px) is the reach. In thread mode the slot above this wrapper is always
            empty — the rail is portaled out ≥xl and `useHeader` nulls the presence panel <xl — so
            the band only ever falls over thread content, which is what it is for. */}
        {homeThreadMode && (
          <div
            aria-hidden
            data-testid="composer-backdrop"
            className="composer-veil pointer-events-none absolute inset-x-0 -bottom-4 -top-10 bg-background"
          />
        )}
        {/* THE PLATE (2026-07-31, owner call). <xl the audience bar used to sit in the mobile TOP
            row, a full screen away from the field it describes — you read "18 ranked" at the top and
            typed at the bottom. It is now the STRIP fused to the composer's top edge, built on the
            same geometry Claude hangs its usage banner off the BOTTOM of theirs: one outer plate, a
            quiet full-width row, and the field inset inside it.

            Three surfaces, so the stack reads as depth and not as three cards. The plate is the
            SKILL-CARD fill (`surface-sunken` #1a1a19 — skill-result-card.tsx calls it "the one
            in-thread card fill", and every hook/idea/script card carries it), so the banner reads
            as the same family of surface as the cards it describes rather than a third tone:
            page #1f1f1e → plate #1a1a19 (`surface-sunken`) → field #2c2c2b (`surface-elevated`).
            Radii nest (plate 24 = field 20 + the 4px inset) or the corners fight.

            ≥xl the rail still owns the room, so the plate collapses to a passthrough and the
            composer box below is byte-identical to what it always was. */}
        <div
          className={cn(
            "relative w-full",
            useHeader &&
              "rounded-[24px] border border-white/[0.06] bg-surface-sunken p-[4px] pt-0",
          )}
        >
          {useHeader ? (
            <div data-testid="audience-header-slot">{audienceHeader}</div>
          ) : null}
          {/* THE BOX — ONE derivation on both flags (owner ruling 2026-08-11: "turn back the
              old color for the composer background"). v8 had re-derived this as a chrome-tone
              slab (#1a1a19 `surface-sunken`, 10% border, inverted shadow) — DARKER than the
              page. The owner rejected it on live review; the box returns to the shipped fill,
              `surface-elevated` #2c2c2b, which is also what the restored plate requires: the
              stack reads page #1f1f1e → plate #1a1a19 → field #2c2c2b, radii nesting 24 = 20 + 4.
              The v8 branch is gone rather than reverted — with the plate back there is nothing
              left for it to say that this doesn't. */}
          <div
            className={cn(
              "relative w-full border border-white/[0.06] bg-surface-elevated",
              useHeader ? "rounded-[20px]" : "rounded-[24px]",
              // The dock panel blooms flush with the composer top → flatten the box's top
              // edge so the two read as one surface. Driven by the VISUAL expand, never the
              // ask verb.
              !roomExpanded && "overflow-hidden",
              roomExpanded && "rounded-t-none border-t-0",
              // Was --shadow-float (0 10px 30px rgba(0,0,0,.35)) — a 30px blur that pooled
              // visibly on the surface behind the dock. Halved the blur and the alpha so the
              // composer still reads as floating without casting a smudge under it.
              layout === "centered" && "shadow-[0_6px_16px_rgba(0,0,0,0.18)]",
              !reducedMotion && "transition-shadow duration-200",
            )}
          >
            {composerForm}
            {buildChooser}
          </div>
        </div>
      </div>
      )}

      {/* The quota wall (402). A modal, unlike every other error here, on purpose: the run did
          not fail — it was refused, and the only way forward is a decision (upgrade, or wait
          for the reset). An inline muted line would leave the user re-pressing a button that
          can never work. */}
      {stream.quotaError && (
        <ReadingLimitDialog
          open
          quota={stream.quotaError}
          onClose={stream.clearQuotaError}
        />
      )}

      {/* THE ＋ DOOR (Phases 3+4) — bring your own hook, script, video or link.
          Mounted in the DOCK because the dock is the one thing both layout branches render, so a
          single host serves the board's ＋ (thread mode) and Start's SIMULATE DOOR (empty home).
          Only under the v2 flag: both doors that open it are v2 surfaces. */}
      {AMBIENT_V2_ENABLED && (
        <SimulateDoorHost
          audience={effectiveAudience}
          open={simDoorOpen}
          onClose={() => setSimDoorOpen(false)}
          onLanded={reloadThreadAndSeals}
          onVideo={(brought) => void runBroughtVideo(brought)}
          ensureThread={ensureThreadForSend}
        />
      )}

      {/* v8: the audience sheet — who you're creating for + the platform lens. Opened from
          the composer foot's audience chip.

          THE REPORT IS GONE (owner ruling 2026-08-11). `VerdictReport` was the three-tab
          surface the owner rejected on sight — "the report page is exactly what we didn't
          want. we already had the exact simulation room in the rail before" — and with the
          rail restored it had no job left: it read `roomExpanded`, which is now the ROOM's
          own open flag, so leaving it mounted opened both surfaces on one tap. The room is
          the sim's one home again, on every viewport.
          New look: its own audience sheet (spec 2026-11-23 §4), mounted with or without v8 —
          it is what More's audience row opens. */}
      {NEW_LOOK_ENABLED ? (
        <AudienceSheet
          open={audienceSheetOpen}
          onOpenChange={setAudienceSheetOpen}
          audiences={audiences}
          selectedId={selectedAudienceId}
          onSelect={(a) => {
            // Same reground as every other switcher: a typed-thought read was against the previous audience.
            focusByThought(null);
            void handleSelectAudience(a);
            setAudienceSheetOpen(false);
          }}
          onNewAudience={() => router.push("/audience/new")}
          lens={platformLens}
          onLensChange={setPlatformLens}
          // The legacy note's facts in plain words (it reads "calibrated on X, extrapolating").
          note={estimateNote(audienceProvenance(effectiveAudience), platformLens)}
          anchorRef={slashAnchorRef}
          // Above the field everywhere: Home docks it at the bottom too (owner 2026-12-04).
          side="top"
        />
      ) : CONCEPT_V8_ENABLED ? (
        <>
          <AudienceSheetV8
            open={audienceSheetOpen}
            onClose={() => setAudienceSheetOpen(false)}
            audiences={audiences}
            selectedAudienceId={selectedAudienceId}
            onSelect={(a) => {
              // Same reground as every other switcher: a typed-thought read was
              // produced against the PREVIOUS audience — clear the focus.
              focusByThought(null);
              void handleSelectAudience(a);
              setAudienceSheetOpen(false);
            }}
            lens={platformLens}
            onLensChange={setPlatformLens}
            note={lensNote}
            onNewAudience={() => router.push("/audience/new")}
            placeAboveRef={slashAnchorRef}
          />
        </>
      ) : null}
    </div>
  );

  // ── The starter (THE STARTER CONTRACT — home-starter.tsx) ────────────────────
  // The SAME SIX cards under every skill — the map of what the app does, which must not
  // redraw itself when the creator turns. It shows on the fresh home only, and retires the
  // moment real content lands. What is ARMED is told by the skill chip + the placeholder,
  // not by this grid.
  //
  // It no longer needs to follow the creator into thread mode: that was only ever to keep
  // Account reachable, and Account now rides the send button like every other skill.
  // v8 retires the starter grid outright — the drops (Phase 2) replace it as arrival
  // content; skill discovery is the pill + panel + chips (spec §6, "what dies").
  const homeStarter = !hasConversationContent && !CONCEPT_V8_ENABLED ? (
    <HomeStarter
      onSelectTool={handleUserSelectTool}
      onAccountRun={handleStarterAccountRun}
      className="mt-6"
    />
  ) : null;
  // The first-run demo POSTs a canned chat fixture straight to /api/tools/profile — the ONE
  // horizontal entry point that bypasses the skill menu entirely, so disabling the Profile
  // verb is not enough to close it. Gated on the same flag (owner call 2026-07-13); the
  // component and its fixture stay put for the day the horizontal comes back.
  const homeFirstRunDemo =
    HORIZONTAL_ENABLED && !hasConversationContent ? (
      <HomeFirstRunDemo
        onDemoComplete={() => void reloadProfileThread()}
        className="mt-5"
      />
    ) : null;


  // The v8 example chips are the ONLY thing that makes the dock taller than the scroll
  // region's reserve, so the two have to be decided by the same boolean — see the
  // `pb-[240px]` note on the thread region below. Hoisted rather than repeated: a copy
  // that drifts re-opens the overlap silently, because nothing about a padding value
  // announces which element it was measured against.
  const showV8Chips =
    CONCEPT_V8_ENABLED && !hasConversationContent && !roomExpanded;

  // ── Layout branches ────────────────────────────────────────────────────────
  //
  // Branch A — Home thread mode (hasThread && !hasSimulation):
  //   Full-height flex column. Thread region scrolls; form row is shrink-0
  //   (pinned at the bottom of the column). The parent HomePageLayout provides
  //   the height context (h-full) so this column fills the main area.
  //
  // Branch B — All other states (empty home / permalink):
  //   Original centered layout. Thread views + form inside one flex-col column,
  //   grows with content. Permalink pinning is handled by the Reading wrapper.
  //
  // New look — Home (spec 2026-11-23), ahead of both: `/home` with no chat open.
  //
  if (nextHomeShown) {
    // The field block is the thread's own (`composerDock`): same field, sheets and dialogs, placed
    // in the page. It remounts when the first send turns the screen into a thread.
    return (
      <div data-testid="composer-shell" data-layout="home" className={cn("relative flex w-full flex-col", className)}>
        <HomeNext
          field={composerDock}
          mode={newChatShown ? "chat" : "home"}
          // The old Home's shelf, as a row above the field (owner 2026-11-26), from the collection.
          // Remix arms the Remix skill with the video's link: nothing runs until the creator sends.
          remixes={
            picksEnabled ? (
              <RemixCarousel
                drops={picksQuery.data ?? []}
                status={picksQuery.isPending ? "warming" : "ready"}
                onRemix={(pick) => {
                  handleUserSelectTool("remix");
                  setUrl(pick.videoUrl);
                }}
              />
            ) : null
          }
          // The armed skill's chip shows pressed and its starters show (owner 2026-12-04); the chips
          // step aside while the "/" list is open over the field.
          activeSkill={homeSkillOf(activeTool)}
          slashOpen={slashActive}
          onPickSkill={(id) => {
            handleUserSelectTool(id);
            // Edit's chip opens the video picker inside the tap: iOS drops a picker opened any later.
            if (id === "edit") videoPickerRef.current?.click();
          }}
          onClearSkill={() => handleUserSelectTool(DEFAULT_TOOL)}
          onFill={(text) => {
            // Focus inside the tap (iOS opens the keyboard only then), the caret after the text once
            // it is in.
            const textarea = slashAnchorRef.current?.querySelector("textarea");
            textarea?.focus({ preventScroll: true });
            setUrl(text);
            requestAnimationFrame(() => textarea?.setSelectionRange(text.length, text.length));
          }}
          // Simulate's upload starter: the picker, inside the tap (the skill is already armed).
          onUpload={() => videoPickerRef.current?.click()}
          editOpen={editOpen}
        />
      </div>
    );
  }
  if (homeThreadMode) {
    return (
      <div
        data-testid="composer-shell"
        data-layout="thread"
        className={cn(
          // Full-width shell so the scroll region spans the whole surface (the
          // conversation scrolls page-wide, not inside a narrow 760px column) —
          // content is re-centered at 760px INSIDE the scroll + dock so it reads
          // like a real chat surface. Scrollbar itself is hidden app-wide (globals.css).
          // `relative` roots the floating dock's absolute positioning (below).
          "relative flex h-full w-full flex-col",
          className,
        )}
      >
        {/* New look (thread answers step 1): the desktop thread header, a row above the scroll
            region (md and up; the phone's is the shell's pushed header). Its title is the page's
            <h1>. Only while a conversation is on screen, or loading into one. */}
        {NEW_LOOK_ENABLED && (hasConversationContent || rehydrating) ? (
          <ThreadHeader audience={threadAudience} />
        ) : null}
        {/* The <xl audience bar USED to live here — a row in the mobile top nav, laid out against
            `MOBILE_NAV` so it sat flush beside the sidebar opener tab. It moved into the dock on
            2026-07-31 (owner call): a room you consult while composing belongs against the field,
            not a full phone screen above it. */}
        {/* Scrollable thread region — full width, fills the FULL shell height and scrolls
            UNDER the floating dock (the dock is absolutely positioned below, not in flow).
            The bottom padding clears the collapsed dock so the last message can rest just
            above the composer instead of hiding behind it.
            registerThreadRegion roots the scroll-spy IntersectionObserver on this element
            (Pattern 5). It observes the `[data-ambient-card]` anchors that the REAL cards carry
            (message-blocks.tsx), so the spotlight tracks the ledger as it actually scrolls (D-01). */}
        <div
          ref={registerThreadRegionRef}
          data-testid="composer-thread-region"
          // THE BAND IS TRANSPARENT ON THE THREAD (2026-07-31, owner call). AppShell pads `main`
          // down by MOBILE_NAV_BAND so no page renders under the fixed burger — rent the audience
          // bar used to pay, when it lived in that band. Once the bar moved into the composer dock
          // the band became a dead shelf that CLIPPED the conversation: the scroll box began below
          // it, so a message scrolling up vanished at that edge instead of passing behind the
          // burger the way it already passes behind the dock.
          //
          // The negative margin lifts THE SCROLL BOX over the band and the matching padding puts
          // the clearance back INSIDE it — so at rest the first message still clears the burger,
          // but the pad scrolls away and the thread runs full-bleed underneath.
          //
          // ⚠️ On the scroll region, NOT the shell. The shell is `h-full` and roots the dock's
          // `absolute inset-x-0 bottom-0`; pulling the shell up would have carried the dock 46px
          // off the bottom of the viewport with it. Here the flex column absorbs the margin and
          // the dock never moves.
          //
          // Same 768px boundary as AppShell's `md:pt-0` and the burger's `md:hidden`; custom
          // properties rather than inline values so the `md:` resets can outrank them.
          //
          // ⚠️ THE RESERVE IS PER-SURFACE, because the dock's height is (2026-08-13, MEASURED
          // in-browser at both native viewports, at true max scroll):
          //
          //   chat thread  393×852 → band 184px   ← reserve is exact
          //   chat thread 1440×900 → band 133px   ← reserve is already 51px generous
          //   v8 arrival   393×852 → band 238px   ← reserve was 54px SHORT
          //   v8 arrival  1440×900 → band 187px   ← moot, that surface never scrolls
          //
          // The 54px is entirely the chips row (mt-2.5 + 34px + mb-2.5), which renders only
          // where `showV8Chips` does — never in a chat thread. So the reserve moves with it
          // and every thread keeps the 184 it was measured against. Bumping 184 statically
          // would have paid for the chips on surfaces that do not have them: the desktop
          // thread would rest its last message 107px above the composer.
          //
          // Symptom it fixes: at max scroll on the mobile arrival the sixth drop card ran 30px
          // under the band and the chips row bisected its Remix button. The band is transparent
          // above the composer box (the opaque backdrop is on the box, not the wrapper), so the
          // card showed THROUGH the chips rather than behind them — and the chips wrapper is
          // `pointer-events-auto`, so it ate the tap as well.
          // New look: the shell reads this scroller for the header's scroll edge (shown only once scrolled).
          data-page-scroller={NEW_LOOK_ENABLED ? "" : undefined}
          className={cn(
            "flex-1 min-h-0 overflow-y-auto mt-[var(--nav-mt)] pt-[var(--nav-pt)] md:mt-0 md:pt-0",
            // New look: the measured block under the thread (the field, and Explore's Search while
            // Explore is selected) plus the space under it — see NEXT_THREAD_RESERVE and
            // `observeNextFieldBlock`. The legacy reserve is unchanged.
            NEW_LOOK_ENABLED ? NEXT_THREAD_RESERVE : showV8Chips ? "pb-[240px]" : "pb-[184px]",
            NEW_LOOK_ENABLED && NEXT_THREAD_SCROLL_PAD,
            NEW_LOOK_ENABLED && NEXT_THREAD_ROOM_TRIM,
            // New look: the region is the box of the absolutely placed parts inside it (the
            // `sr-only` labels). Unpositioned, they took an ancestor outside it as their box, hung
            // below the window and made <main> scroll past the thread's end, the thread and the
            // field going off screen with it (walkthrough 2026-12-04, 757px on a 1280×800 window).
            NEW_LOOK_ENABLED && "relative",
          )}
          style={
            {
              // The band <main> keeps: the new look's has room above its bar's buttons (`PHONE_BAND`).
              "--nav-mt": `-${NEW_LOOK_ENABLED ? PHONE_BAND : MOBILE_NAV_BAND}px`,
              "--nav-pt": `${NEW_LOOK_ENABLED ? PHONE_BAND : MOBILE_NAV_BAND}px`,
              ...(NEW_LOOK_ENABLED
                ? { "--field-reserve": `${nextFieldHeight}px` }
                : null),
            } as React.CSSProperties
          }
        >
          <div className="w-full max-w-[760px] mx-auto px-2.5 sm:px-4">
            {/* F-14 — the document root of the heading tree (`h2` per turn, `h3` per card).
                In thread mode the serif greeting that carries the page's `h1` (home-greeting.tsx)
                has been replaced by the conversation, so without this the thread's `h2`s hang off
                nothing and every outline checker flags the jump. Generic on purpose: the thread's
                title is not in scope here, and a fabricated one would be worse than a true one.

                Gated on `hasConversationContent` for TWO reasons, and either alone is sufficient:
                the empty home renders the serif greeting, which already owns the page's `h1`
                (a second one is the defect this is meant to fix, inverted) — and on a surface
                with no messages "Conversation" would simply be false. */}
            {/* New look: the desktop thread header's title is the page heading (see the shell row). */}
            {hasConversationContent && !NEW_LOOK_ENABLED && <h1 className="sr-only">Conversation</h1>}
            {/* A1: while a switch is rehydrating and no content has landed yet, fill the
                scroll with the branded skeleton — never the prior thread's emptied views
                or the centered serif hero. When the persisted blocks arrive (or it's a
                brand-new empty thread) hasConversationContent / rehydrating settle and
                threadContent takes over. */}
            {/* No starter here. It used to follow the creator into thread mode purely to keep
                Account reachable (its in-view CTA was its only door); Account now rides the
                send button, so the grid stays what it should be — a fresh-home affordance. */}
            {/* New look: never the arm below. Home (`nextHomeShown`) takes its place, and the one
                way here without a conversation is a run on screen (a video read that started after a
                thread switch wiped its question), which is the thread's content. */}
            {rehydrating && !hasConversationContent ? (
              <ThreadLoadingSkeleton variant="chat" caption="Opening thread…" />
            ) : !NEW_LOOK_ENABLED && AMBIENT_V2_ENABLED && !hasConversationContent && !startEngaged ? (
              // v2 Start (④) rides the SCROLL region — the artifact grid sits where the first
              // message would, with the composer docked below it. Picking a skill sets
              // startEngaged, this drops out, and you land on an empty chat.
              // pb-40 clears the floating dock. The dock is `absolute bottom-0` over this same
              // scroll region, so with `justify-end` the grid's last row sat directly under it
              // and "Test something of your own" rendered half-hidden behind the composer at
              // 1512×982 — the last starter card, sliced, on the first screen a new account sees.
              //
              // ⚠️ v8 takes pb-8, not pb-40 (owner ruling 2026-08-11 r4: "too much empty space
              // between the 6 videos and the composer"). MEASURED at 1440×900: this box is
              // `min-h-full` inside a scroll region that ALREADY reserves `pb-[184px]` for the
              // dock, so its own bottom edge clears the dock by ~60px with no padding at all —
              // pb-40's 160px was reserving the same space twice and read as a hole. The
              // flag-off AmbientStartHome branch KEEPS pb-40: it is a taller grid whose last row
              // is the sliced-card bug above, and this ruling was not about that surface.
              // v8 headroom (owner ruling 2026-08-11 r5: "good morning headline is way too close to
              // the top"). pt-6 was the flag-off grid's clearance, and a grid does not need what a
              // centered serif hero does. 40 → 64 at sm: on a phone the region already carries
              // MOBILE_NAV_BAND above this for the burger, so the full 64 would double-space it.
              // It also pays for itself at the bottom — this box is content-sized (see the pb note),
              // so every px of top pad pushes the whole block down INTO the slack that §5d left.
              <div
                className={cn(
                  "flex min-h-full flex-col justify-end",
                  CONCEPT_V8_ENABLED ? "pt-10 pb-2 sm:pt-16" : "pt-6 pb-40",
                )}
              >
                {CONCEPT_V8_ENABLED ? (
                  // v8 arrival (Phase 2): greeting + the shelf — spec §0b restraint:
                  // greeting · drops · composer, nothing else.
                  <>
                    {/* The room line is <xl only and opens the SAME sheet the dock's plate does —
                        `handleRoomExpandedChange`, not a second surface. Under xl the rail already
                        states these facts, and the line hides itself there. */}
                    <ArrivalV8
                      audience={effectiveAudience}
                      // Flag-off only: under the new look Home (`nextHomeShown`) takes this place.
                      onOpenRoom={() => handleRoomExpandedChange(true)}
                    />
                    <DropShelf
                      cards={dropCards}
                      status={dropsStatus}
                      onRemix={(c) => void handleRemixDrop(c)}
                      remixingId={remixingDropId}
                    />
                  </>
                ) : (
                  <AmbientStartHome
                    audience={effectiveAudience}
                    onSkill={pickStartSkill}
                    onSubmit={seedAndRun}
                    // The SIMULATE DOOR — a creator holding a script should not have to run a skill
                    // first to get it in front of the room. Same host as the board's ＋.
                    onSimDoor={() => setSimDoorOpen(true)}
                    activeSkillId={activeTool}
                    audiences={audiences}
                    selectedAudienceId={selectedAudienceId}
                    onSelectAudience={(a) => {
                      focusByThought(null);
                      void handleSelectAudience(a);
                    }}
                  />
                )}
              </div>
            ) : (
              threadContent
            )}
            {/* New look, phone: room at the thread's end for the keyboard (owner 2026-12-10): the page goes
                on under the raised field and the keyboard, so the last line can still scroll up above the
                field. Its height is what the keyboard covers (`--kb-inset`, use-keyboard-viewport), none
                without it; it grows with the field's rise, and a thread at its end follows it there.
                Never on Home (`nextHomeShown`, Home and New chat): Home is one screen that does not scroll,
                and this room made it scroll by the keyboard's height, so a swipe with the keyboard up carried
                Home and its field away under the top bar (owner 2026-12-11, "the composer or the page bugs
                out / moves around"; measured in the iOS 26.2 simulator: 337 of scroll, the field at the top). */}
            {NEW_LOOK_ENABLED && !nextHomeShown ? (
              <div aria-hidden data-part="keyboard-room" className="md:hidden" style={{ height: "var(--kb-inset, 0px)" }} />
            ) : null}
          </div>
        </div>

        {/* Floating bottom dock — audience + composer fused as one surface, overlaid on the
            scroll so chat passes BEHIND it. The wrapper itself stays transparent + click-through
            (pointer-events-none) so the thread still shows around the audience tab's rounded top
            corners; the opaque page-bg backdrop that hides scrolled content lives on the composer
            BOX (see composerDock), which is where the card actually starts. Content is re-centered
            at 760px to align with the thread column above. */}
        {/* New look: the field's own place (NEXT_DOCK / NEXT_DOCK_COLUMN, as drawn). */}
        <div
          className={NEW_LOOK_ENABLED ? NEXT_DOCK : "pointer-events-none absolute inset-x-0 bottom-0 pb-4"}
          data-testid={NEW_LOOK_ENABLED ? "next-field-dock" : undefined}
          // New look: a tap on the field brings the phone's keyboard up without Safari panning the page
          // (use-keyboard-viewport, owner 2026-12-10).
          data-keyboard-dock={NEW_LOOK_ENABLED ? "" : undefined}
          ref={nextDockRef}
          // New look: the dock reads the measured block too (the scroll region is a sibling).
          style={NEW_LOOK_ENABLED ? ({ "--field-reserve": `${nextFieldHeight}px` } as React.CSSProperties) : undefined}
        >
          <div className={NEW_LOOK_ENABLED ? NEXT_DOCK_COLUMN : "w-full max-w-[760px] mx-auto px-2.5 sm:px-4"}>
            {/* New look (thread feel, step 1): "Go to the latest", centred 12 above the field's block
                while more than 150 of the answer is under it. Placed against the column's top (the
                block's top: nothing sits above the field in a thread), out of the flow, so the field's
                measured height (`observeNextFieldBlock`) never includes it. */}
            {NEW_LOOK_ENABLED ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-full mb-3 flex justify-center">
                <JumpButton shown={hiddenBelow} onClick={goToLatest} />
              </div>
            ) : null}
            {/* New look, phone: around the field, as the Claude app's (owner 2026-12-10, measured): the thread
                a little dim and soft from 20 above the field, faded out under it to the page's foot, no line
                anywhere. The column's width, from EDGE_LEAD above the field to the dock's foot (its 8). */}
            {NEW_LOOK_ENABLED ? (
              <ScrollEdge side="bottom" foot="8px" className="absolute inset-x-0 -top-5 -bottom-2 -z-10 md:hidden" />
            ) : null}
            {/* The six quick actions live ABOVE the field, never below it (owner call 2026-07-24):
                below, they read as results of a chat that hasn't happened. Only on the post-pick
                empty chat — once real content lands, the thread is the offer. */}
            {AMBIENT_V2_ENABLED && startEngaged && !hasConversationContent ? (
              <div className="pointer-events-auto mb-3">{homeStarter}</div>
            ) : null}
            {/* v8: example chips + More ▸ — ABOVE the composer (owner call 2026-08-10:
                below the field they read as results of a chat that hasn't happened).
                Hidden while the room is open: this dock is bottom-anchored, so anything
                blooming off the composer's top edge would shove the chips over the shelf.
                ⚠️ `showV8Chips`, not the expression inline — the scroll region above reserves
                its bottom pad off the same boolean, and the two must never disagree.
                New look: no chips at all (Home's cards are the skills); the reserve measures the
                field's block (`observeNextFieldBlock`) rather than reading this boolean. */}
            {showV8Chips && !NEW_LOOK_ENABLED ? (
              <div className="pointer-events-auto mb-2.5">
                <ChipsRow
                  onArm={handleUserSelectTool}
                  onMore={openChipsMore}
                />
              </div>
            ) : null}
            {composerDock}
          </div>
        </div>
      </div>
    );
  }

  // Branch B: centered / permalink layout. The presence NEVER hides (D-01) — at rest it
  // is the composer's room chip (identity + liveness, control row); opening it blooms the
  // panel above the box. `ambientFocus` is null here (no thread cards to focus), so an
  // opened room reads readiness, never a stale reaction.
  return (
    <div className={cn("w-full max-w-[760px] mx-auto flex flex-col pb-4", className)}>
      {threadContent}
      {/* The FIELD is the hero (2026-07-20, owner call — the reference pattern): the empty
          home reads greeting → composer → starter. The cards are suggestions UNDER the
          field, not a wall in front of it. The show-once demo stays a quiet footer below. */}
      {AMBIENT_V2_ENABLED && !hasConversationContent && !startEngaged ? (
        // Ambient v2 Start (④) as the empty-home hero (parallel-run): the categorized artifact grid
        // ABOVE the live composer (owner call 2026-07-24). The grid used to REPLACE the field until
        // you picked something, which read as a menu you had to get past; showing both makes the
        // empty home read as the start of a chat that happens to offer shortcuts. Picking a skill
        // still arms the tool and drops into the normal fresh-chat home.
        <>
        {CONCEPT_V8_ENABLED ? (
          // v8 arrival (see the branch-A mount): greeting + the shelf (Phase 2).
          <>
            <ArrivalV8
              audience={effectiveAudience}
              onOpenRoom={() => handleRoomExpandedChange(true)}
            />
            <DropShelf
              cards={dropCards}
              status={dropsStatus}
              onRemix={(c) => void handleRemixDrop(c)}
              remixingId={remixingDropId}
            />
          </>
        ) : (
          <AmbientStartHome
            audience={effectiveAudience}
            // The Start grid ids are ToolIds — NOT SKILL_RUN_META keys, which this comment used to
            // claim were "all valid ToolIds". They are not: SKILL_RUN_META spells Ideas `ideas`
            // (F-017). pickStartSkill validates against SKILLS, so an unknown id is now inert.
            onSkill={pickStartSkill}
            onSubmit={seedAndRun}
            // The SIMULATE DOOR (see the branch-A mount) — the second verb, its own act.
            onSimDoor={() => setSimDoorOpen(true)}
            activeSkillId={activeTool}
            // Pre-thread audience choice: the "Testing against" chip is a real picker here (no thread
            // to lock to yet). Same reground as the presence's onSelectAudience — a switched audience
            // must not carry a stale thought read / ask ledger.
            audiences={audiences}
            selectedAudienceId={selectedAudienceId}
            onSelectAudience={(a) => {
              focusByThought(null);
              void handleSelectAudience(a);
            }}
          />
        )}
        {CONCEPT_V8_ENABLED && !hasConversationContent ? (
          <div className="mb-2.5">
            <ChipsRow onArm={handleUserSelectTool} onMore={openChipsMore} />
          </div>
        ) : null}
        {composerDock}
        </>
      ) : (
        // Post-pick (option B, owner call 2026-07-23): drop straight into the fresh-chat start —
        // the same composer + starter + demo as the legacy home, with the chosen skill armed. No
        // bespoke bare-field state, no back-to-grid chrome; picking a skill just enters the chat.
        <>
          {CONCEPT_V8_ENABLED && !hasConversationContent ? (
            <div className="mb-2.5">
              <ChipsRow onArm={handleUserSelectTool} onMore={openChipsMore} />
            </div>
          ) : null}
          {composerDock}
          {homeStarter}
          {homeFirstRunDemo}
        </>
      )}
    </div>
  );
}
