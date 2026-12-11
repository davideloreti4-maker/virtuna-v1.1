"use client";

/**
 * The first run after paying (spec 2026-12-10 part 2), owned by the new-look shell so it outlives a page (the
 * sidebar's building note, the sheet and the toasts are not Home's alone). The rules themselves are pure
 * (`first-run-state.ts`); the server's are in the read.
 *
 * What it does, with v3 on for this browser (off: nothing is read and every field is inert):
 * - reads GET /api/funnel/first-run (`useFirstRunRead`); before the plan lands the plan wait asks (`usePlanLanded`)
 *   and the read follows when it lands;
 * - turns the composer's hold on while an audience is on its way and no first Test is out (a Test from the field
 *   waits for the buyer's audience), never for a build that stopped; keeps the held Test tied to this session's user;
 * - D4: runs the first Test here, the moment the read says the audience is ready and no first Test started, and, if
 *   the tab was closed, the next time the shell opens: today's `runFirstTest` (a thread pinned to the audience, then
 *   `/api/analyze`) on the latest post, or on the held video when the card is the upload. The lead is claimed first
 *   (`test_started`: refused, nothing runs, another tab or device has it); the run's result is named by the id it
 *   answers (`test_done`); `test_failed` when it ends without one (never for `unknown`: the run may still finish);
 * - keeps in this browser, per user and build, what a reload must not forget (the latest post could not be the first
 *   Test; a video of theirs failed and waits for Try again);
 * - a held Test goes after the first, in a chat of its own, whenever the first is out (this page or an earlier one);
 * - leaves the buyer's open chat (the active-thread cookie) as it was after each of its runs;
 * - says "Your first result is in" (View opens it) only for a result this tab saw arrive, and only when the buyer is
 *   not on Home as it lands (design pass 2026-12-11, F5: on Home the card turns into the result, which says it), once
 *   per result; no trial toast and no ready toast (the status line and the ring say both);
 * - asks for the confirm code once; says one toast at a time; counts the part's events.
 */
import * as React from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { useToast } from "@/components/ui/toast";
import { FirstTestError, latestPostUrl, runFirstTest, type FirstTestInput } from "@/lib/funnel-next/first-test";
import { useFunnelV3On } from "@/lib/funnel-next/use-funnel-on";
import { sendCodeOnce } from "@/lib/funnel-v3/claim-once";
import { trackStep } from "@/lib/funnel-v3/events";
import { firstTestSent, isBuilding, isReady, NO_LOCAL, testsUpload, type FirstRunLocal } from "@/lib/funnel-v3/first-run-state";
import type { FirstRunAction, FirstRunData } from "@/lib/funnel-v3/first-run-types";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
import {
  clearHeld,
  readHeld,
  setFirstRunHold,
  setHeldUser,
  subscribeHeld,
  uploadTestVideo,
  writeHeld,
} from "@/lib/funnel-v3/held-test";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { usePlanLanded } from "@/lib/paywall/use-plan-landed";
import { resultHref } from "@/lib/result/href";
import { clearActiveThreadCookie, getActiveThreadCookie, setActiveThreadCookie } from "@/lib/threads/active-thread-cookie";
import { validateVideoFile } from "@/lib/video-file";
import { useShellStore } from "@/stores/shell-store";

import { notePaidReturn, useFirstRunRead } from "./use-first-run-read";

const W = FIRST_RUN_WORDS;

export interface FirstRun {
  read: FirstRunData | null;
  userId: string | null;
  confirm: { email: string } | null;
  local: FirstRunLocal;
  sheetOpen: boolean;
  openSheet(): void;
  closeSheet(): void;
  refresh(): void;
  giveNiche(description: string): Promise<boolean>;
  addAccount(a: { platform: "tiktok" | "instagram"; handle: string }): Promise<boolean>;
  retryBuild(): Promise<void>;
  retryTest(): void;
  pickVideo(file: File): Promise<void>;
  openResult(): void;
}

const noop = () => {};
const INERT: FirstRun = {
  read: null,
  userId: null,
  confirm: null,
  local: NO_LOCAL,
  sheetOpen: false,
  openSheet: noop,
  closeSheet: noop,
  refresh: noop,
  giveNiche: async () => false,
  addAccount: async () => false,
  retryBuild: async () => {},
  retryTest: noop,
  pickVideo: async () => {},
  openResult: noop,
};

const Ctx = createContext<FirstRun>(INERT);

/** For tests of a component that reads the first run: give it one without the network. */
export const FirstRunContext = Ctx;
export const INERT_FIRST_RUN: FirstRun = INERT;

export const useFirstRun = (): FirstRun => useContext(Ctx);

/** True the first time `key` is seen in `store` (a toast or an event said once). */
function once(store: Storage | null, key: string): boolean {
  try {
    if (!store || store.getItem(key) === "1") return false;
    store.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}

/** POST /api/funnel/first-run; `keepalive`, so a stamp sent as the page navigates still arrives. Never throws. */
async function act(body: FirstRunAction): Promise<Response | null> {
  try {
    return await fetch("/api/funnel/first-run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    });
  } catch {
    return null;
  }
}

/**
 * `runFirstTest` from the shell, leaving the buyer's open chat as it was. The run points the active-thread cookie at
 * its own thread (analyze takes its audience from the open thread), so the cookie is put back after analyze answered
 * or failed: the first moment the browser guarantees the request, cookie and all, reached the server (a fetch attaches
 * cookies in parallel with the page, so a write right after `fetch()` could race it). Not when the buyer has opened
 * another chat meanwhile (the cookie no longer names the run's thread).
 */
async function runFromShell(audienceId: string, input: FirstTestInput): Promise<string | null> {
  const before = getActiveThreadCookie();
  const made = { id: null as string | null };
  try {
    return await runFirstTest(audienceId, input, fetch, { made: (id) => (made.id = id) });
  } finally {
    if (made.id !== null && getActiveThreadCookie() === made.id) {
      if (before === null) clearActiveThreadCookie();
      else setActiveThreadCookie(before);
    }
  }
}

/** What a reload must not forget, kept per user and build in this browser (one entry; another user's or build's is
 *  nothing). `uploadFirst`: the latest post could not be the first Test. `failedHeld`: a video of theirs failed and is
 *  held for Try again (never run again on its own). */
interface Kept {
  uploadFirst: boolean;
  failedHeld: boolean;
}
const KEPT_KEY = "attila.firstRun.local";
const NOTHING_KEPT: Kept = { uploadFirst: false, failedHeld: false };

function readKept(userId: string, buildId: string): Kept {
  try {
    const raw = JSON.parse(browserStorage("local")?.getItem(KEPT_KEY) ?? "null") as Record<string, unknown> | null;
    if (!raw || raw.userId !== userId || raw.buildId !== buildId) return NOTHING_KEPT;
    return { uploadFirst: raw.uploadFirst === true, failedHeld: raw.failedHeld === true };
  } catch {
    return NOTHING_KEPT;
  }
}

function keep(userId: string, buildId: string, patch: Partial<Kept>): void {
  try {
    browserStorage("local")?.setItem(KEPT_KEY, JSON.stringify({ ...readKept(userId, buildId), ...patch, userId, buildId }));
  } catch {
    // Not kept: this page still knows.
  }
}

export function FirstRunProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const v3 = useFunnelV3On() === true;
  const [paidReturn] = useState(notePaidReturn);
  const query = useFirstRunRead(v3, paidReturn);
  const { refetch } = query;
  const fr = (v3 && query.data?.firstRun) || null;
  const userId = (v3 && query.data?.userId) || null;
  const confirm = (v3 && query.data?.confirm) || null;
  const router = useRouter();
  // Home with its first run in view: /home with no chat open in it (the shell's own reading, `next-shell.tsx`).
  const pathname = usePathname();
  const threadOpen = useShellStore((s) => s.threadOpen);
  const onHome = pathname === "/home" && !threadOpen;
  const { toast, dismissAll } = useToast();
  const [local, setLocal] = useState<FirstRunLocal>(NO_LOCAL);
  const [sheetOpen, setSheetOpen] = useState(false);
  /** This tab's first Test is on its way (one at a time). */
  const running = useRef(false);
  const claimAsked = useRef(false);
  /** This tab read the first Test before its result was in (or started it): a result it reads now arrived here. */
  const sawPending = useRef(false);
  /** An upload first Test that went out and got no answer (`unknown`): Try again plays it again (a cache hit). */
  const unanswered = useRef<FirstTestInput | null>(null);
  /** The latest read and user, for a decision taken after an await. */
  const frRef = useRef(fr);
  const userRef = useRef(userId);
  useEffect(() => {
    frRef.current = fr;
    userRef.current = userId;
  }, [fr, userId]);
  const refresh = useCallback(() => void refetch(), [refetch]);
  /** Kept for this user and `buildId` (see `Kept`). */
  const keepFor = useCallback((buildId: string, patch: Partial<Kept>) => {
    if (userRef.current) keep(userRef.current, buildId, patch);
  }, []);

  // What this browser kept for this user's build, read into this tab's knowledge before anything runs on it.
  const buildId = fr?.build?.id ?? null;
  const keptKey = userId && buildId ? `${userId}:${buildId}` : null;
  const [readKey, setReadKey] = useState<string | null>(null);
  useEffect(() => {
    if (!userId || !buildId) return;
    const k = readKept(userId, buildId);
    setLocal((l) => ({ ...l, uploadFirst: l.uploadFirst || k.uploadFirst, testFailure: l.testFailure ?? (k.failedHeld ? "failed" : null) }));
    setReadKey(`${userId}:${buildId}`);
  }, [userId, buildId]);
  const knows = keptKey !== null && readKey === keptKey;

  // Whose held Test this is (the session's user, from the read), so another account's never runs here; before the
  // hold goes on, so a Test held from the field carries it.
  useEffect(() => setHeldUser(userId), [userId]);
  useEffect(() => () => setHeldUser(null), []);

  // The held Test as this browser keeps it for this user.
  useEffect(() => {
    const read = () => setLocal((l) => ({ ...l, held: readHeld() }));
    read();
    return subscribeHeld(read);
  }, []);

  // The field holds a Test while an audience is on its way (building, or about to: an account buyer before the build
  // row) and while it is ready with no first Test out and none failed; never for a build that stopped (thin, failed
  // and not retried) or a failed first Test (Try again first). A latest post that could not be tested keeps it on:
  // a Test from the field is then the first Test, at once.
  const holdOn =
    fr !== null &&
    (isBuilding(fr) || (!fr.build && !fr.noAccount) || (isReady(fr) && fr.test.status === "ready" && local.testFailure !== "failed"));
  useEffect(() => setFirstRunHold(holdOn), [holdOn]);
  useEffect(() => () => setFirstRunHold(false), []);

  // Before the plan lands: UnlockingCard's wait, without its card; the read follows when it lands.
  usePlanLanded(fr !== null && !fr.plan, refresh);

  /** One toast at a time: a new one replaces what is up. */
  const say = useCallback(
    (t: Parameters<typeof toast>[0]) => {
      dismissAll();
      toast(t);
    },
    [toast, dismissAll],
  );

  // The part's events, once per tab. No toast for the trial (design pass 2026-12-11, F5): the status line says it
  // starts, then builds; Whop sends the receipt.
  useEffect(() => {
    if (!fr) return;
    const tab = browserStorage("session");
    if (once(tab, "attila.firstRun.seen")) trackStep("home_first_run", { goal: fr.goal, noAccount: fr.noAccount });
    if (fr.plan && paidReturn && once(tab, "attila.firstRun.trial")) trackStep("trial_ready");
  }, [fr, paidReturn]);

  // The confirm code, asked once (spec "Confirming the email", 1).
  useEffect(() => {
    if (!fr || !userId || claimAsked.current) return;
    const { address, confirmed, pending } = fr.email;
    if (!fr.plan || !address || confirmed || pending) return;
    claimAsked.current = true;
    void sendCodeOnce(userId, address);
  }, [fr, userId]);

  /** A Test held in this browser, sent once the first Test is out (a chat of its own, pinned to the audience). */
  const sendHeld = useCallback(
    async (audienceId: string) => {
      const held = readHeld();
      if (!held) return;
      clearHeld();
      setLocal((l) => ({ ...l, extraRunning: true }));
      try {
        await runFromShell(audienceId, held);
        say({ variant: "success", title: W.toast.heldDone, action: { label: W.toast.library, onClick: () => router.push("/library") } });
      } catch (e) {
        if (!(e instanceof FirstTestError && e.failure === "unknown")) say({ variant: "error", title: W.card.failed });
      } finally {
        setLocal((l) => ({ ...l, extraRunning: false }));
      }
    },
    [router, say],
  );

  /**
   * The first Test, on what the tab's whole knowledge says (`testsUpload(current, now)`): the latest post, or the
   * held video. The latest post refused or not found: the first Test becomes a video of theirs for good (`uploadFirst`).
   * A video of theirs whose Test failed is held again for Try again; one refused for its own cause is not.
   */
  const startFirstTest = useCallback(
    async (current: FirstRunData, now: FirstRunLocal) => {
      const audienceId = current.build?.audienceId;
      if (!audienceId || running.current) return;
      running.current = true;
      let out = false;
      /** The latest post, not a video of theirs (held: an upload, or a link from the field). */
      const latest = !testsUpload(current, now);
      try {
        let input: FirstTestInput;
        if (latest) {
          if (!current.platform) return;
          let url: string | null;
          try {
            url = await latestPostUrl(current.platform);
          } catch {
            setLocal((l) => ({ ...l, testFailure: "failed" }));
            return;
          }
          if (!url) {
            // No post to test: the card becomes the upload; a held video starts the first Test from the effect.
            keepFor(current.build!.id, { uploadFirst: true });
            setLocal((l) => ({ ...l, testFailure: "no_latest", uploadFirst: true }));
            return;
          }
          input = { kind: "link", url };
        } else {
          const held = readHeld();
          if (!held) return;
          clearHeld();
          input = held;
        }
        unanswered.current = null;
        const claimed = await act({ action: "test_started" });
        if (!claimed?.ok) {
          // Not this tab's to run (another tab or device has it, or the claim did not go): nothing runs; the read
          // says what is. A video of theirs is put back for Try again.
          if (!latest) writeHeld(input);
          setLocal((l) => ({ ...l, testFailure: "failed" }));
          refresh();
          return;
        }
        sawPending.current = true;
        trackStep("first_test_sent");
        refresh();
        try {
          const named = await runFromShell(audienceId, input);
          out = true;
          // Named by its id; none named is no failure: the read says "running" until its give-up.
          if (named) await act({ action: "test_done", resultId: named });
        } catch (e) {
          const kind = e instanceof FirstTestError ? e.failure : "failed";
          if (kind === "unknown") {
            // The run may still finish: the read says "running" until its give-up, then Try again.
            out = true;
            if (!latest) unanswered.current = input;
          } else {
            await act({ action: "test_failed" });
            // A video of theirs that failed is held again for Try again; one refused for its own cause is not (it
            // would fail the same way), and it is "failed", never "untestable": that line names the latest post.
            if (!latest && kind === "failed") {
              writeHeld(input);
              keepFor(current.build!.id, { failedHeld: true });
            }
            const refusedLatest = latest && kind === "untestable";
            if (refusedLatest) keepFor(current.build!.id, { uploadFirst: true });
            setLocal((l) => (refusedLatest ? { ...l, testFailure: "untestable", uploadFirst: true } : { ...l, testFailure: "failed" }));
          }
        }
        refresh();
      } finally {
        running.current = false;
      }
      if (out) void sendHeld(audienceId);
    },
    [refresh, sendHeld, keepFor],
  );

  // The audience is ready and no first Test started: run it (on the latest post, or on the held video).
  useEffect(() => {
    if (!fr || !knows || !isReady(fr) || fr.test.status !== "ready" || local.testFailure === "failed") return;
    if (!testsUpload(fr, local) || local.held) void startFirstTest(fr, local);
  }, [fr, knows, local, startFirstTest]);

  // The first Test is out (this page or an earlier one, this tab or another): a Test held for after it goes now.
  useEffect(() => {
    if (!fr || !knows || !isReady(fr) || !firstTestSent(fr) || !local.held || testsUpload(fr, local)) return;
    if (running.current || local.extraRunning || !fr.build?.audienceId) return;
    void sendHeld(fr.build.audienceId);
  }, [fr, knows, local, sendHeld]);

  const pickVideo = useCallback(
    async (file: File) => {
      const problem = validateVideoFile(file);
      if (problem) {
        say({ variant: "error", title: problem });
        return;
      }
      const path = await uploadTestVideo(file);
      if (!path) {
        say({ variant: "error", title: W.upload.failed });
        return;
      }
      const at = frRef.current;
      writeHeld({ kind: "upload", storagePath: path, platform: at?.platform ?? "tiktok" });
      const audienceId = at?.build?.audienceId;
      if (at && audienceId && isReady(at) && firstTestSent(at) && !running.current) void sendHeld(audienceId);
      else if (!at || !isReady(at)) say({ variant: "default", title: W.toast.held });
    },
    [sendHeld, say],
  );

  const giveNiche = useCallback(
    async (description: string) => {
      const res = await act({ action: "niche", description });
      const ok = res?.ok === true;
      if (ok) trackStep("niche_given");
      refresh();
      return ok;
    },
    [refresh],
  );

  const addAccount = useCallback(
    async (a: { platform: "tiktok" | "instagram"; handle: string }) => {
      const res = await act({ action: "account", platform: a.platform, handle: a.handle });
      refresh();
      return res?.ok === true;
    },
    [refresh],
  );

  const retryBuild = useCallback(async () => {
    await act({ action: "retry" });
    refresh();
  }, [refresh]);

  const retryTest = useCallback(() => {
    // An upload that went out unanswered is played again (the same video: a cache hit that names its result).
    if (unanswered.current && !readHeld()) writeHeld(unanswered.current);
    unanswered.current = null;
    const b = frRef.current?.build?.id;
    if (b) keepFor(b, { failedHeld: false });
    // The server may hold a start that never finished: cleared, the read says "ready" and the effect runs it. The
    // failure is cleared only once the server answered, so the next start is never sent before (and wiped by) it.
    void act({ action: "test_failed" }).then(() => {
      setLocal((l) => ({ ...l, testFailure: null }));
      refresh();
    });
  }, [refresh, keepFor]);

  const openResult = useCallback(() => {
    const id = fr?.test.resultId;
    if (!id) return;
    void act({ action: "result_seen" });
    trackStep("first_result_seen");
    setSheetOpen(false);
    router.push(resultHref(id));
  }, [fr, router]);

  // "Your first result is in · View", once per result in this browser, and only for a result this tab saw arrive, off
  // Home: on Home the card turns into the result, which says it. One already in at this tab's first read did not
  // arrive here: Home's card (or the result) says it, and the read can come while the shell still takes /home for a
  // chat (`threadOpen` while the composer rehydrates). Either way it is spent: a later page does not say it either.
  const resultId = fr?.test.status === "done" ? fr.test.resultId : null;
  useEffect(() => {
    if (fr && !resultId) sawPending.current = true;
  }, [fr, resultId]);
  useEffect(() => {
    if (!resultId || !once(browserStorage("local"), `attila.firstRun.result.${resultId}`)) return;
    if (!sawPending.current || onHome) return;
    say({ variant: "success", title: W.toast.result, action: { label: W.toast.view, onClick: openResult } });
  }, [resultId, onHome, openResult, say]);

  const value = useMemo<FirstRun>(
    () => ({
      read: fr,
      userId,
      confirm,
      local,
      sheetOpen,
      openSheet: () => setSheetOpen(true),
      closeSheet: () => setSheetOpen(false),
      refresh,
      giveNiche,
      addAccount,
      retryBuild,
      retryTest,
      pickVideo,
      openResult,
    }),
    [fr, userId, confirm, local, sheetOpen, refresh, giveNiche, addAccount, retryBuild, retryTest, pickVideo, openResult],
  );

  return <Ctx.Provider value={v3 ? value : INERT}>{children}</Ctx.Provider>;
}
