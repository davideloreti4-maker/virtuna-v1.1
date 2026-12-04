/**
 * Panel 5, make it yours: the app's chat playing one exchange (a port of the prototype's s5.js panel 5). The thread
 * opens on the step before (she asked for proven meal prep videos and got three); she types the remix ask, Attila
 * gives the hook and its four beats, she taps "Script it" and gets the timed script, then she asks for hooks and gets
 * five openings, each scored on her viewers (the score counts up). The thread fades and the exchange starts again.
 *
 * One clock, on requestAnimationFrame, read as one state (`stateAt`): what is typed in the composer, which messages
 * and which parts of each answer are in, the scores. The DOM is written only when a piece of it changes. A part comes
 * in with its CSS transition (it takes its room, then fades in); a reset, and the final frame, land at once.
 */
import { SAMPLE } from "../../sample";
import { atOnce, changes, keep, rafClock } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";

/** What she types: the remix of the first proven video, then the hooks. */
export const ASK = `Remix this for me: “${SAMPLE.remix.source}”`;
export const ASK2 = "Give me 5 hooks for it";

/** The prototype's timeline, ms into the exchange. */
const AT = {
  ask: 300, // she starts typing, one character every `key1`
  key1: 28,
  send1: 2850, // the send button lights
  sent1: 3150, // her message is in, the composer clears
  m1: 3750, // Attila's answer: the source, then its parts one by one
  rx: 4150,
  rxStep: 330,
  press: 7300, // she taps "Script it"
  pressed: 7550,
  m2: 8150, // the script, line by line
  sc: 8500,
  scStep: 420,
  ask2: 11200, // she types the second ask
  key2: 34,
  send2: 12100,
  sent2: 12350,
  m3: 12950, // the five hooks, each with its score counting up
  hk: 13350,
  hkStep: 380,
  count: 900,
  fade: 21000, // the thread fades
} as const;
/** One exchange, then it starts again. */
export const LOOP = 21600;
/** Her three messages and Attila's three answers, and when each comes in. */
const PARTS = [
  ["u1", AT.sent1],
  ["m1", AT.m1],
  ["u2", AT.pressed],
  ["m2", AT.m2],
  ["u3", AT.sent2],
  ["m3", AT.m3],
] as const;

/** The score gauge: a 300-degree arc of a circle r = 16 (the app's). */
const GAUGE_C = 2 * Math.PI * 16;
const GAUGE_A = (GAUGE_C * 300) / 360;
export const dash = (score: number) => `${((GAUGE_A * score) / 100).toFixed(2)} ${GAUGE_C.toFixed(2)}`;
export const TRACK_DASH = `${GAUGE_A.toFixed(2)} ${GAUGE_C.toFixed(2)}`;

type State = {
  typed: string;
  send: boolean;
  /** How many of her messages and Attila's answers are in (u1, m1, u2, m2, u3, m3). */
  parts: number;
  /** How many parts of the remix answer, of the script, are in. */
  rx: number;
  sc: number;
  press: boolean;
  /** Each hook's score as shown; null = not in yet. */
  hk: (number | null)[];
  fade: boolean;
};

const steps = (f: number, from: number, step: number, n: number) => Math.max(0, Math.min(n, Math.floor((f - from) / step) + 1));
const typedAt = (f: number) => {
  if (f >= AT.ask && f < AT.sent1) return ASK.slice(0, Math.min(ASK.length, Math.floor((f - AT.ask) / AT.key1)));
  if (f >= AT.ask2 && f < AT.sent2) return ASK2.slice(0, Math.min(ASK2.length, Math.floor((f - AT.ask2) / AT.key2)));
  return "";
};

/** The exchange `f` ms in. */
function stateAt(f: number, rx: number, sc: number, scores: readonly number[]): State {
  return {
    typed: typedAt(f),
    send: (f >= AT.send1 && f < AT.sent1) || (f >= AT.send2 && f < AT.sent2),
    parts: PARTS.filter(([, at]) => f >= at).length,
    rx: steps(f, AT.rx, AT.rxStep, rx),
    sc: steps(f, AT.sc, AT.scStep, sc),
    press: f >= AT.press && f < AT.pressed,
    hk: scores.map((s, i) => {
      const from = AT.hk + i * AT.hkStep;
      if (f < from) return null;
      const k = Math.min(1, (f - from) / AT.count);
      return Math.round(s * (1 - Math.pow(1 - k, 3)));
    }),
    fade: f >= AT.fade,
  };
}

export function createRemix(root: HTMLElement): PanelEngine {
  const parts = PARTS.map(([k]) => root.querySelector<HTMLElement>(`.ch-in[data-k="${k}"]`));
  const rx = [...root.querySelectorAll<HTMLElement>(".ch-rx .ch-st")];
  const sc = [...root.querySelectorAll<HTMLElement>(".ch-sc .ch-st")];
  const hk = [...root.querySelectorAll<HTMLElement>(".ch-hk .ch-st")].map((row) => ({
    row,
    n: row.querySelector<HTMLElement>(".ch-g b"),
    arc: row.querySelector<SVGElement>(".ch-g .ar"),
  }));
  const col = root.querySelector<HTMLElement>(".ch-col");
  const tx = root.querySelector<HTMLElement>(".ch-tx");
  const txIn = tx?.firstElementChild as HTMLElement | null | undefined;
  const send = root.querySelector<HTMLElement>(".ch-send");
  const go = root.querySelector<HTMLElement>(".ch-go");
  if (parts.some((p) => !p) || !rx.length || !sc.length || !hk.length || hk.some((h) => !h.n || !h.arc) || !col || !tx || !txIn || !send || !go)
    return NOOP_ENGINE;
  /* the scores and the composer's placeholder, as the server wrote them */
  const scores = hk.map((h) => Number(h.n!.textContent));
  const placeholder = txIn.textContent ?? "";
  const moving = [...root.querySelectorAll<HTMLElement>(".ch-in, .ch-st"), ...hk.map((h) => h.arc!)];
  const restore = keep([...moving, col, tx, send, go], ["class", "style"], [txIn, ...hk.map((h) => h.n!)]);
  const FINAL: State = { typed: "", send: false, parts: PARTS.length, rx: rx.length, sc: sc.length, press: false, hk: scores, fade: false };

  const w = changes();
  const draw = (s: State) => {
    w.put("typed", s.typed, (v) => {
      tx.classList.toggle("ch-empty", !v);
      txIn.textContent = v || placeholder;
      /* left-set like any field; once the ask is longer than the field, its newest words stay in view */
      tx.classList.toggle("ch-over", !!v && txIn.offsetWidth > tx.clientWidth);
    });
    w.put("send", s.send, (v) => send.classList.toggle("on", v));
    parts.forEach((p, i) => w.put(`p${i}`, i < s.parts, (v) => p!.classList.toggle("on", v)));
    rx.forEach((n, i) => w.put(`rx${i}`, i < s.rx, (v) => n.classList.toggle("on", v)));
    sc.forEach((n, i) => w.put(`sc${i}`, i < s.sc, (v) => n.classList.toggle("on", v)));
    w.put("press", s.press, (v) => go.classList.toggle("on", v));
    hk.forEach((h, i) => {
      const shown = s.hk[i] ?? null;
      w.put(`hk${i}`, shown !== null, (v) => {
        h.row.classList.toggle("on", v);
        /* the arc sweeps to the score with its own transition; the number counts up beside it */
        h.arc!.style.strokeDasharray = dash(v ? scores[i]! : 0);
      });
      w.put(`hn${i}`, shown ?? 0, (v) => (h.n!.textContent = String(v)));
    });
    w.put("fade", s.fade, (v) => col.classList.toggle("fade", v));
  };
  const at = (f: number) => stateAt(f, rx.length, sc.length, scores);
  const jump = (s: State) => atOnce(root, moving, () => draw(s));

  let t = 0; /* ms since this play started */
  let pass = -1;
  let destroyed = false;
  const clock = rafClock((dt) => {
    t += dt;
    const p = Math.floor(t / LOOP);
    const f = t - p * LOOP;
    if (p !== pass) {
      /* a new exchange: back to the seed at once (the thread is faded, or the panel just came in) */
      pass = p;
      jump(at(0));
    }
    draw(at(f));
  });

  /* made, it waits at the start: only the seed */
  jump(at(0));

  return {
    play() {
      if (destroyed || clock.running) return;
      t = 0;
      pass = -1;
      clock.start();
    },
    pause() {
      clock.stop();
    },
    finalFrame() {
      if (destroyed) return;
      clock.stop();
      jump(FINAL);
    },
    destroy() {
      if (destroyed) return;
      clock.stop();
      destroyed = true;
      w.forget();
      restore();
    },
  };
}
