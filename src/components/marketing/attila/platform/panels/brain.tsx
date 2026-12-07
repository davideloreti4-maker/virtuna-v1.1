"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { Component, type CSSProperties, memo, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

import { SAMPLE } from "../../sample";
import { WORDS } from "../../words";
import app from "../app.module.css";
import { countWord, FIRST_GONE, NAME, tc } from "../panel-kit";
import { type PanelProps, usePanelEngine } from "../use-panel-engine";
import { BRAIN_AT, cornerAt, createBrain, curveOf, heatOf, levelsAt, momentLine, restWord, SIG, sigAt, SIGNALS, Y } from "./brain-engine";
import { Compact, Tabs } from "./result";

type CanvasProps = { t: number; moving: boolean; onReady: () => void; onFail: () => void };
const giveUp = (why: string, error: unknown) => console.warn(`[landing] The 3D brain ${why}; the still brain stays.`, error);

/** What stands in for the 3D brain when its chunk cannot be fetched (offline, or a deploy changed it under the page). */
function Unavailable({ onFail }: CanvasProps) {
  useEffect(onFail, [onFail]);
  return null;
}

/* The app's 3D brain (three.js and the 1.8 MB mesh): its own chunk, fetched once the panel is near, never rendered on
   the server. A chunk that cannot be fetched leaves the still brain, not a broken page. */
const BrainCanvas = dynamic<CanvasProps>(
  () =>
    import("./brain-canvas").catch((error: unknown) => {
      giveUp("could not be fetched", error);
      return { default: Unavailable };
    }),
  { ssr: false },
);

/** Keeps a failure while the 3D brain draws (the mesh does not load, the GPU refuses a context) inside the brain. */
class Fallible extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    giveUp("failed while drawing", error);
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/* focus at its lowest (0:23) */
const FOCUS_LOW = SAMPLE.attention.focus.reduce((m, k) => (k[1] < m[1] ? k : m))[0];
const LABEL = `The Brain panel of the result of ${NAME}’s video in the app: a model of her viewers’ attention as four signals over the clip. In the first ${countWord(FIRST_GONE)} seconds their minds drift and a third of them leave; at ${tc(BRAIN_AT)} focus is at its highest; at ${tc(FOCUS_LOW)} at its lowest.`;
/* the moment the markup stands at (0:07), and the still picture's warmth there */
const AT = levelsAt(BRAIN_AT);
const HEAT = { "--heat": heatOf(AT).toFixed(3) } as CSSProperties;
const PICTURE_SIZES = "330px";

/** What the 3D brain is shown: the second the panel stands at, whether it may move, and the story's word on how near it
    is (PanelProps.near). A small store, so the player (plain DOM) hands the second over without re-rendering the
    panel's markup. */
type Feed = { t: number; moving: boolean; near: boolean | undefined };
function makeFeed() {
  let v: Feed = { t: BRAIN_AT, moving: false, near: undefined };
  const subs = new Set<() => void>();
  return {
    get: () => v,
    set(p: Partial<Feed>) {
      const n = { ...v, ...p };
      if (n.t === v.t && n.moving === v.moving && n.near === v.near) return;
      v = n;
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
  };
}
type FeedStore = ReturnType<typeof makeFeed>;

/** Whether the browser can draw the 3D brain (three.js needs WebGL 2). The probe's context is let go at once. */
const hasWebGL2 = () => {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
  gl?.getExtension?.("WEBGL_lose_context")?.loseContext();
  return !!gl;
};

/**
 * The brain: the app's still renders (rest, and lit by `--heat`) until the 3D brain draws, and for good without WebGL
 * or when the 3D brain fails. The 3D brain mounts once the panel is within a screen and, on desktop, the story says its
 * chapter is near; once mounted it stays. A sheet over it keeps every touch and wheel for the page.
 */
function BrainStage({ feed }: { feed: FeedStore }) {
  const { t, moving, near } = useSyncExternalStore(feed.subscribe, feed.get, feed.get);
  const box = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<"far" | "gl" | "still">("far");
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  /* a failure after onReady must also take `.gl` off, or the still stays hidden behind a canvas that is gone */
  const onFail = useCallback(() => {
    setMode("still");
    setReady(false);
  }, []);
  /* mounted once, it stays (the story moving on does not throw away a drawn brain) */
  const [kept, setKept] = useState(false);
  const show = mode === "gl" && (kept || near !== false);
  if (show && !kept) setKept(true);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setMode(hasWebGL2() ? "gl" : "still");
      },
      { rootMargin: "100% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className={cn("br-gl", ready && "gl")}>
      <div className="br-fb" aria-hidden="true" style={HEAT}>
        <Image src="/landing/brain-m-light-rest.webp" alt="" fill sizes={PICTURE_SIZES} />
        <Image className="lit" src="/landing/brain-m-light.webp" alt="" fill sizes={PICTURE_SIZES} />
      </div>
      {show && (
        <>
          <div className="br-cv" aria-hidden="true">
            <Fallible onFail={onFail}>
              <BrainCanvas t={t} moving={moving} onReady={onReady} onFail={onFail} />
            </Fallible>
          </div>
          <i className="br-shield" aria-hidden="true" />
        </>
      )}
    </div>
  );
}

/* The markup stopped at 0:07 (also the final frame): the app's Brain panel under its small player and its switch. React
   renders it once; the player moves it. Every field the player writes is one text node, so what it writes back on
   destroy is exactly this. */
const Markup = memo(function Markup({ rootRef, feed }: { rootRef: RefObject<HTMLDivElement | null>; feed: FeedStore }) {
  return (
    <>
      <div ref={rootRef} className={cn(app.app, "ax-screen ax-res br")} role="img" aria-label={LABEL} data-moving="">
        <Compact clip="attila-brain-drop" t={BRAIN_AT} />
        <Tabs on="Brain" />
        <div className="ax-panel">
          <div className="ax-br">
            <div className="ax-bst">
              <span className="ax-bat" data-f="at">
                {cornerAt(BRAIN_AT)}
              </span>
              <span className="ax-leg">
                calm
                <i />
                active
              </span>
              <BrainStage feed={feed} />
            </div>
            <div className="ax-sgs">
              <p data-f="moment">{momentLine(BRAIN_AT)}</p>
              <div>
                {SIGNALS.map((s, k) => {
                  const at = sigAt(s.keys, BRAIN_AT);
                  const d = curveOf(s.keys);
                  const box = { width: SIG.w, height: SIG.h, viewBox: `0 0 ${SIG.w} ${SIG.h}` };
                  return (
                    <div key={s.name} className="ax-sr">
                      <p>
                        <b>{s.name}</b>
                        <span>{s.what}</span>
                      </p>
                      <span className="ax-sig" aria-hidden="true">
                        <svg {...box}>
                          <path className="rest" d={`M0 ${Y(0)}H${SIG.w}`} />
                          <path className="all" d={d} />
                        </svg>
                        <span data-f="win" style={{ transform: at.win }}>
                          <svg {...box} data-f="past" style={{ transform: at.past }}>
                            <path className="past" d={d} />
                          </svg>
                        </span>
                        <i data-f="mk" style={{ transform: at.mk }} />
                        <b data-f="dot" style={{ transform: at.dot }} />
                      </span>
                      <em>{restWord(AT[k]!)}</em>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <p className="ax-cap">{WORDS.platform.brainCaption}</p>
        </div>
      </div>
      {/* the caption again for a phone, where the frame ends above the app's own; from 1024 px only the credit shows */}
      <p className="br-note">
        <b>{WORDS.platform.brainCaption}</b> <span>Brain surface: “Brain” by dgallichan, CC BY 4.0.</span>
      </p>
    </>
  );
});

/** What holds attention: the Brain panel of her video's result, the app's 3D brain and its four signals, second by second. */
export function BrainPanel(props: PanelProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [feed] = useState(makeFeed);
  const create = useCallback((root: HTMLElement) => createBrain(root, (t) => feed.set({ t })), [feed]);
  usePanelEngine(ref, create, props);
  const { active, reduced, near } = props;
  useEffect(() => feed.set({ moving: active && !reduced, near }), [feed, active, reduced, near]);
  return <Markup rootRef={ref} feed={feed} />;
}
