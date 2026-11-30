"use client";

/**
 * The guided audience build (funnel spec 3.3, screen 6), owned by the new-look shell so it outlives the
 * page: the creator may "Look around" while it runs. The building screen (`NewAudienceNext` guided, part 1's
 * Task 9) hands it the first build `/start` held, or the one its form sends after a reload (`start`); a
 * second start while one runs sends nothing. After a read that made no audience it follows
 * `guide-build-plan.ts` (one retry, then their words, then general viewers, each fallback said in one
 * line); a made audience becomes the one new chats use. When it is ready: the building screen (which
 * registers with `watch`) opens the Audience page itself; anywhere else a toast does.
 *
 * `start` only holds the read; the provider's own effect sends it. The building screen starts from its
 * layout effect, which runs before this (ancestor's) read hook has marked itself mounted, on the first visit
 * where the shell and the page mount together; a read started then would never show. Until the hook shows
 * the read, the held one is shown as running, so the screen never draws its form in between.
 *
 * A read the building screen started is never sent again in this session (each is paid): a second start of
 * it sends nothing and leaves what shows. A read that went back to idle (the free build is spent: the credit
 * wall is up) ends the guided build too: nothing shows as building, and the same read may be started again.
 * The same read still on its way from a page the creator left (a reload) is not sent: a toast says Maven is
 * still reading it, as the unguided form says.
 */
import * as React from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { useToast } from "@/components/ui/toast";
import { announceAudienceChanged, useAudienceBuild, useSetDefaultAudience } from "@/hooks/queries/use-audience-next";
import { AUDIENCE_STRINGS, stillReading } from "@/lib/audience-next/audience-words";
import { GUIDE_KEY, useGuideDetails } from "@/hooks/queries/use-guide";
import type { BuildRequest } from "@/lib/audience-next/build-request";
import { startBuild, type BuildState } from "@/lib/audience-next/build-state";
import { nextMoveAfter, requestKey, type GuideOutcome } from "@/lib/guide/guide-build-plan";
import { AUDIENCE_HREF } from "@/lib/guide/guide-steps";
import { GUIDE_WORDS } from "@/lib/guide/guide-words";

export interface GuideBuild {
  state: BuildState | null;
  slow: boolean;
  startedAt: number | null;
  outcome: GuideOutcome;
  notice: string | null;
  request: BuildRequest | null;
  /** The building screen hands the first read here; null: nothing to build (general viewers). */
  start(request: BuildRequest | null): void;
  watch(on: boolean): void;
}

const noop = () => {};
const Ctx = createContext<GuideBuild>({ state: null, slow: false, startedAt: null, outcome: "idle", notice: null, request: null, start: noop, watch: noop });

export const useGuideBuild = (): GuideBuild => useContext(Ctx);

/** A read waiting for the provider's effect to send it (`request` null: nothing to build). A new object
 *  each time, so a retry of the same read is a new one. */
interface Held {
  request: BuildRequest | null;
}

export function GuideBuildProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const router = useRouter();
  const { toast, dismiss } = useToast();
  const qc = useQueryClient();
  const { read } = useGuideDetails();
  const { mutateAsync: makeDefault } = useSetDefaultAudience();

  const onMade = useCallback(
    (audienceId: string) => {
      void makeDefault(audienceId).then(announceAudienceChanged, () => {
        /* the audience is made; which one new chats use can be picked later */
      });
    },
    [makeDefault],
  );
  const { state: hookState, slow, start, reset } = useAudienceBuild(undefined, onMade);

  const [outcome, setOutcome] = useState<GuideOutcome>("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [request, setRequest] = useState<BuildRequest | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  // As of the last call, not the last render: two starts can land before one render.
  const running = useRef(false);
  // The reads the building screen started in this session (`requestKey`): each is a paid read, so the same
  // one started again (the screen mounted again, or a start after it is ready) sends nothing. Retries and the
  // words fallback are the provider's own. `started` is the one now on its way.
  const startedKeys = useRef(new Set<string>());
  const started = useRef<string | null>(null);
  // Tries of the read now running (`nextMoveAfter`'s `tried`): each new read counts from one.
  const tried = useRef(0);
  // The held read last sent: an effect run again (development) must not send it twice.
  const sent = useRef<Held | null>(null);
  const watching = useRef(false);
  const watch = useCallback((on: boolean) => {
    watching.current = on;
  }, []);

  const launch = useCallback((next: BuildRequest, tries: number) => {
    tried.current = tries;
    setHeld({ request: next });
    setRequest(next);
    setOutcome("running");
    setStartedAt((t) => t ?? Date.now());
  }, []);

  const finish = useCallback(
    (result: "ready" | "general", line?: string | null) => {
      running.current = false;
      setOutcome(result);
      if (line !== undefined) setNotice(line);
      void qc.invalidateQueries({ queryKey: GUIDE_KEY });
      if (watching.current) return;
      // The app's usual toast time (the default); Open closes it, so it never covers the pages after.
      const id = toast({
        variant: "default",
        title: GUIDE_WORDS.ready,
        action: {
          label: GUIDE_WORDS.open,
          onClick: () => {
            dismiss(id);
            router.push(AUDIENCE_HREF);
          },
        },
      });
    },
    [qc, router, toast, dismiss],
  );

  /** Nothing was built, with no outcome: as before the start. */
  const idle = useCallback(() => {
    running.current = false;
    // Not built (the credit wall, an ended session): the same read may be started again, after paying.
    if (started.current !== null) startedKeys.current.delete(started.current);
    started.current = null;
    setRequest(null);
    setOutcome("idle");
    setStartedAt(null);
  }, []);

  // The building screen's start: once at a time. Held here; the effect below sends it.
  const startGuide = useCallback(
    (first: BuildRequest | null) => {
      if (running.current) return;
      if (first !== null) {
        const key = requestKey(first);
        if (startedKeys.current.has(key)) return;
        startedKeys.current.add(key);
        started.current = key;
      }
      running.current = true;
      setNotice(null);
      if (first === null) setHeld({ request: null });
      else launch(first, 1);
    },
    [launch],
  );

  /** Sends a held read (or ends at general viewers when there is none); the hook shows it from here on. */
  const send = useCallback(
    (h: Held) => {
      setHeld(null);
      if (h.request === null) {
        finish("general", null);
        return;
      }
      reset();
      // False: the same read is already on its way from a page the creator left; this provider would not hear it.
      // The building screen shows its form again, and a toast says so, as the unguided form does.
      if (start(h.request)) return;
      idle();
      const r = h.request;
      toast({ variant: "default", title: "handle" in r ? stillReading(r.handle) : AUDIENCE_STRINGS.stillBuilding });
    },
    [reset, start, finish, idle, toast],
  );

  // After every layout effect of this commit (the read hook's mount marker among them).
  useEffect(() => {
    if (!held || sent.current === held) return;
    sent.current = held;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hands the read to the stream (an outside system) once the hook is mounted
    send(held);
  }, [held, send]);

  // What the end of a read means for the guide. Read from each state the hook shows, not from a change of
  // phase: a retry's read can fail before a render, so its phase reads "failed" twice in a row.
  const handled = useRef<BuildState | null>(null);
  useEffect(() => {
    if (outcome !== "running" || held) return;
    // Sent, and the hook shows nothing: it went back to idle (a 402: the credit wall is up; or the session ended).
    if (!hookState) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- follows what the stream hook shows
      idle();
      return;
    }
    if (handled.current === hookState) return;
    handled.current = hookState;
    const phase = hookState.phase;
    if (phase === "done") {
      finish("ready");
      return;
    }
    if (phase !== "failed" && phase !== "thin") return;
    const move = nextMoveAfter(phase, hookState.request, tried.current, { niche: read?.niche ?? null });
    if (move.kind === "general") {
      finish("general", move.line);
      return;
    }
    if (move.line) setNotice(move.line);
    launch(move.request, move.kind === "retry" ? tried.current + 1 : 1);
  }, [hookState, held, outcome, read, idle, finish, launch]);

  // Held but not yet sent: the read as it starts, so the screen shows it building at once (not the form, and
  // not the read before it).
  const heldRequest = held?.request ?? null;
  const shownHeld = useMemo(() => (heldRequest ? startBuild(heldRequest) : null), [heldRequest]);
  const state = shownHeld ?? hookState;

  const value = useMemo<GuideBuild>(
    () => ({ state, slow, startedAt, outcome, notice, request, start: startGuide, watch }),
    [state, slow, startedAt, outcome, notice, request, startGuide, watch],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
