import { notFound } from "next/navigation";

import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

import { DevAnswers, type DevAnswersSkin, type DevAnswersState } from "./dev-answers";

/**
 * /dev/answers — the thread's answer cards in each state of the approved drawing
 * (`.scratch/next-look/part3/answers/answer-system.png`; single renders `answers/renders/ax-*.png`),
 * drawn from the shared fixtures inside the real "Attila" turn, in a column of the drawing's width
 * (the phone's 361, the desktop's 720), so a full-window screenshot lines up with the drawing. For
 * looking at it; nothing here sends anything. Dev-only: the /dev layout opens it in production too (signed in; owner 2026-12-07),
 * and with the flag off it does not exist.
 *
 *   /dev/answers?state=<state>[&skin=light|dark][&frames=<base>][&remixPage=1]
 *
 * - p3: three hooks, not tested · p4: "Test all" at 2 of 3 · p5: all tested, Best on
 *   hook 3 (at 1440 wide this is the desktop drawing d2) · p12: four ideas, not tested
 * - p8: a video simulating ("running", the clock from 0:41, "Watch it run"); its thumbnail is the
 *   plain tile (the dev page has no staged file)
 * - p9 / d3: the video's result, the recorded run `middle` (46, "Half leave by 0:17.") read by the
 *   real `videoStateOf`; the layout follows the window by CSS (d3 is p9 at 1440 wide)
 * - p10: the script, the opening not tested · p11: the remix · p13: the fallback card (in the
 *   drawing an account read, which has its own card since thread depth's second part: here a
 *   composed answer; the chat answer above it in the drawing is not a card)
 * - p7: the hook's result page, from `HOOK_1_POPULATION` · p7l: loading · p7n: not found
 * - p6: hook 1 opened, tested (P6) · p6b: the same, not tested · p6i: an idea opened
 * - One proven video per run (spec 2026-12-07 §2): s3 a hooks pack built on one video, not tested (the
 *   header "3 hooks", the strip, a Test pill per row) · s4 "Testing 2 of 3" · s5 every number, Best ·
 *   s5f a row that couldn't test · s12 four ideas on its format · s6 / p6r / p6f hook 1's sheet on the
 *   run's video: not tested (their opening), running (the ring, "Testing"), failed · s10 / s10r the
 *   script's compact strip and "Test the opening", then testing. p3 stays the old per-row pack; p6 / p6b
 *   the old pack's sheet, tested (number, ring by group, Full breakdown) and not; p7 says "Built on".
 * - The remix hook's test, the script's slot (owner 2026-12-08), past p11's pill: s11w waiting · s11r
 *   testing · s11d its number, a link to its page · s11n its number, no link (a test elsewhere in the
 *   thread still waits) · s11f couldn't test, the pill again
 * - Attila's pick (spec 2026-11-25-maven-pick-design.md): p3 (and p4) the line under the pack,
 *   "Attila would post hook 1." and its reason · p5 the same pack fully tested, the measured line in
 *   its place · p3n the pack with no reasons, no line · p6 / p6b the reason whole in hook 1's sheet
 * - Not drawn, for looking at: p9b the video's row still loading · p10b the script's opening
 *   tested · p11b three remixes on the pager
 * - Depth (thread depth §3): every script shows its beats' names (p10 has neither cues nor a plan,
 *   so no "How to film it") · p10c a script with cues on three beats and a plan with its edit, and
 *   p10p one with a plan and no edit: "How to film it" opens its sheet · a hook row shows the video
 *   it is built on wherever its fixture has one (hook 1 in p3, p4, p5) · p3v the three kinds: a
 *   cover and views, views alone, a cover alone (the fixture covers are not served here, so a cover
 *   shows its no-picture state)
 * - p10c also carries a format, a topic and the video it is built on (the header's line, "Built on …").
 * - A remix's "How to film it" (thread depth, second part §4): p11c a remix with a decode, beats and a
 *   plan (the beats come from a fixed answer after 900 ms, so the two ghost rows show first) · p11d a
 *   remix with a decode only (the sheet is "Why the original worked" alone)
 * - The account read's own card (thread depth, second part §3): p14 with everything (a picture,
 *   counts, two videos with covers, two fixes, both habits) · p15 with no fix, no covers and no
 *   picture, most of its videos long (the fixture's picture and covers are not served here, so p14
 *   shows their no-picture state too)
 * - The chat's composed card (owner 2026-12-06): p16 a real comparison (receipts, reason, two columns,
 *   a note) with its closing line under it · p16b a brief with figures, beats, rows, a quote, tags and
 *   a drawer behind "Show all" · p16c one video, one reading (D4, owner 2026-12-08): a remix card and a
 *   comparison on the same 2.4× video both say "154K views"; a receipt past 100× says "100×+", one with
 *   0 views no count
 * - The wait (spec 2026-12-07 §3): w1 the line "Thinking" before any step · w2 hooks, the first step ·
 *   w3 hooks found, picked (its cover) and writing on its shape · w4 the script on its beats · w5 the
 *   remix's post as its chip, its decode's frames filling in · w5p the same playing (chip while the video is
 *   fetched, then the six slots, then the frames) · w5f / w5o the answered remix, folded / opened · w6 explore's first step · w7 a chat that searched the web · wa / wap the
 *   account read's phases, then its picture · wl w3, then after 2,500 ms the p3 pack lands with its steps
 *   folded to one line (a reload plays it again) · wc an answered chat, its steps folded above it
 * - The ask-back panel (Part 2): ask1 the chat model's one question, open · ask3 three questions (the second
 *   multi), open · askr the router's confirm panel, open · askd ask1 answered: its one line, then the answer's
 *   bubble and the reply
 * - skin: paints that theme on <html> for this page without storing it
 * - frames: the recorded run's scenes get the frames `<base>/<index>.jpg` (its stored ones have
 *   expired), so the video's thumbnail is the first scene frame, as in a thread
 * - remixPage=1: the remix page's switch on for this page only (remix page plan, Task 7): p11, p11b (each
 *   version its own page) and p11c draw the chat's pointer to the remix's page, as does any other state's remix
 *   with a blueprint (w5f / w5o). Without it every remix is today's card, whatever the build's switch.
 */

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || undefined;

// Kept here, not imported from the client module: a server file gets a client module's values as
// references, not as the array.
const STATES: readonly DevAnswersState[] = ["p3", "p3v", "p3n", "p4", "p5", "p12", "p8", "p9", "p9b", "p10", "p10b", "p10c", "p10p", "p11", "p11b", "p11c", "p11d", "p13", "p14", "p15", "p16", "p16b", "p16c", "d3", "p7", "p7l", "p7n", "p6", "p6b", "p6i", "s3", "s4", "s5", "s5f", "s12", "s6", "p6r", "p6f", "s10", "s10r", "w1", "w2", "w3", "w4", "w5", "w5p", "w5f", "w5o", "w6", "wa", "wap", "wl", "w7", "wc", "wo", "wf", "wt"];
const SKINS: readonly DevAnswersSkin[] = ["light", "dark"];
/** The remix hook's test (owner 2026-12-08). */
const REMIX_HOOK_STATES: readonly DevAnswersState[] = ["s11w", "s11r", "s11d", "s11n", "s11f"];
/** The ask-back panel (Part 2). */
const ASK_STATES: readonly DevAnswersState[] = ["ask1", "ask3", "askr", "askd"];
const isState = (value: string): value is DevAnswersState =>
  ([...STATES, ...REMIX_HOOK_STATES, ...ASK_STATES] as readonly string[]).includes(value);
const isSkin = (value: string): value is DevAnswersSkin => (SKINS as readonly string[]).includes(value);

export default async function DevAnswersPage({ searchParams }: { searchParams: Promise<Params> }) {
  // The answer cards exist in the new look only; with the flag off this page does not exist either.
  if (!NEW_LOOK_ENABLED) notFound();
  const params = await searchParams;
  const state = one(params.state) ?? "p3";
  const skin = one(params.skin) ?? "light";
  if (!isState(state) || !isSkin(skin)) notFound();
  const frames = one(params.frames) ?? null;
  const remixPage = one(params.remixPage) === "1";
  return <DevAnswers key={`${state}-${skin}-${frames ?? ""}-${remixPage}`} state={state} skin={skin} frames={frames} remixPage={remixPage} />;
}
