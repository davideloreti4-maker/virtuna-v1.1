"use client";

/**
 * The first run after paying (spec 2026-12-10 part 2), owned by the new-look shell so it outlives a page (the
 * sidebar's building note, the sheet and the toasts are not Home's alone). The rules themselves are pure
 * (`first-run-state.ts`); the server's are in the read.
 *
 * What it does, with v3 on for this browser (off: nothing is read and every field is inert):
 * - reads GET /api/funnel/first-run (`useFirstRunRead`); before the plan lands the plan wait asks (`usePlanLanded`)
 *   and the read follows when it lands;
 * - turns the composer's hold on from the first read until the first Test is sent (a Test from the field waits for
 *   the buyer's audience), and keeps the held Test tied to this session's user;
 * - D4: runs the first Test here, the moment the read says the audience is ready and no first Test started, and, if
 *   the tab was closed, the next time the shell opens: today's `runFirstTest` (a thread pinned to the audience, then
 *   `/api/analyze`) on the latest post, or on the held video when the card is the upload. The lead is stamped first
 *   (`test_started`); the run's result is named by the id it answers (`test_done`); `test_failed` when it ends without
 *   one (never for `unknown`: the run may still finish);
 * - a held Test goes after the first, in a chat of its own;
 * - asks for the confirm code once; says one toast at a time; counts the part's events.
 */
import * as React from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ui/toast";
import { FirstTestError, latestPostUrl, runFirstTest, type FirstTestInput } from "@/lib/funnel-next/first-test";
import { useFunnelV3On } from "@/lib/funnel-next/use-funnel-on";
import { sendCodeOnce } from "@/lib/funnel-v3/claim-once";
import { trackStep } from "@/lib/funnel-v3/events";
import { firstTestSent, isReady, NO_LOCAL, testsUpload, type FirstRunLocal } from "@/lib/funnel-v3/first-run-state";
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
import { validateVideoFile } from "@/lib/video-file";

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

export function FirstRunProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const v3 = useFunnelV3On() === true;
  const [paidReturn] = useState(notePaidReturn);
  const query = useFirstRunRead(v3, paidReturn);
  const { refetch } = query;
  const fr = (v3 && query.data?.firstRun) || null;
  const userId = (v3 && query.data?.userId) || null;
  const confirm = (v3 && query.data?.confirm) || null;
  const router = useRouter();
  const { toast, dismissAll } = useToast();
  const [local, setLocal] = useState<FirstRunLocal>(NO_LOCAL);
  const [sheetOpen, setSheetOpen] = useState(false);
  /** This tab's first Test is on its way (one at a time). */
  const running = useRef(false);
  const claimAsked = useRef(false);
  /** An upload first Test that went out and got no answer (`unknown`): Try again plays it again (a cache hit). */
  const unanswered = useRef<FirstTestInput | null>(null);
  /** The latest read, for a decision taken after an await. */
  const frRef = useRef(fr);
  useEffect(() => {
    frRef.current = fr;
  }, [fr]);
  const refresh = useCallback(() => void refetch(), [refetch]);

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

  // The field holds a Test from the first read until the first Test is sent.
  const holdOn = fr !== null && !(isReady(fr) && firstTestSent(fr));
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

  // Events and the trial toast, once per tab.
  useEffect(() => {
    if (!fr) return;
    const tab = browserStorage("session");
    if (once(tab, "attila.firstRun.seen")) trackStep("home_first_run", { goal: fr.goal, noAccount: fr.noAccount });
    if (fr.plan && paidReturn && once(tab, "attila.firstRun.trial")) {
      trackStep("trial_ready");
      say({ variant: "success", title: W.toast.trial });
    }
  }, [fr, paidReturn, say]);

  // "Your simulated audience is ready · View", once per build in this browser.
  const readyBuild = fr && isReady(fr) ? fr.build!.id : null;
  useEffect(() => {
    if (!readyBuild || !once(browserStorage("local"), `attila.firstRun.ready.${readyBuild}`)) return;
    say({ variant: "default", title: W.toast.ready, action: { label: W.toast.view, onClick: () => setSheetOpen(true) } });
  }, [readyBuild, say]);

  // "Your first result is in", once per result.
  const resultId = fr?.test.status === "done" ? fr.test.resultId : null;
  useEffect(() => {
    if (!resultId || !once(browserStorage("local"), `attila.firstRun.result.${resultId}`)) return;
    say({ variant: "success", title: W.toast.result });
  }, [resultId, say]);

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
        await runFirstTest(audienceId, held);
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
        await act({ action: "test_started" });
        trackStep("first_test_sent");
        refresh();
        try {
          const named = await runFirstTest(audienceId, input);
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
            if (!latest && kind === "failed") writeHeld(input);
            const refusedLatest = latest && kind === "untestable";
            setLocal((l) => (refusedLatest ? { ...l, testFailure: "untestable", uploadFirst: true } : { ...l, testFailure: "failed" }));
          }
        }
        refresh();
      } finally {
        running.current = false;
      }
      if (out) void sendHeld(audienceId);
    },
    [refresh, sendHeld],
  );

  // The audience is ready and no first Test started: run it (on the latest post, or on the held video).
  useEffect(() => {
    if (!fr || !isReady(fr) || fr.test.status !== "ready" || local.testFailure === "failed") return;
    if (!testsUpload(fr, local) || local.held) void startFirstTest(fr, local);
  }, [fr, local, startFirstTest]);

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
    setLocal((l) => ({ ...l, testFailure: null }));
    // The server may hold a start that never finished: cleared, the read says "ready" and the effect runs it.
    void act({ action: "test_failed" }).then(refresh);
  }, [refresh]);

  const openResult = useCallback(() => {
    const id = fr?.test.resultId;
    if (!id) return;
    void act({ action: "result_seen" });
    trackStep("first_result_seen");
    setSheetOpen(false);
    router.push(resultHref(id));
  }, [fr, router]);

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
