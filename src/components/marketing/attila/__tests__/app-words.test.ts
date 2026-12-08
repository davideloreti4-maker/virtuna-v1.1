/**
 * The rule (owner, 2026-12-06): the landing shows only what the app has, drawn the way the app draws it. The landing
 * draws the app with its own light copies (so the page does not ship the app's shell), and this file is what keeps the
 * copies honest: every label the panels write is held to the app's own constant, and the example account is run through
 * the app's own rules (its line, its sentence, its rows, its counts, its ring). When the app changes a word or a rule,
 * this file fails, and the landing changes with it. Nothing here is mocked: these are the app's real modules.
 */
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { proof, remix, script } from "@/components/thread-next/__tests__/fixtures/answers";
import type { GaugeState } from "@/components/thread-next/answer-gauge";
import { NEXT_PLACEHOLDER_BY_TOOL } from "@/components/thread-next/field-copy";
import { PackAnswer } from "@/components/thread-next/pack-answer";
import { RemixAnswer } from "@/components/thread-next/remix-answer";
import { ScriptAnswer } from "@/components/thread-next/script-answer";
import { sourceStatsOf } from "@/components/thread-next/source-strip";
import { AUDIENCE_RING as APP_AUDIENCE_RING, GROUPS_FIRST } from "@/lib/audience-next/audience-model";
import { allGroups, AUDIENCE_STRINGS, groupCount, seenIn, shareOf, sourceLine } from "@/lib/audience-next/audience-words";
import { DISCOVER_STRINGS } from "@/lib/discover-next/discover-words";
import { timesLabel as appTimes, viewsLabel as appViews } from "@/lib/multiple-words";
import { COUNT_WORDS as APP_COUNT_WORDS, countAt as appCountAt, OF_VIEWERS as APP_OF_VIEWERS } from "@/lib/result/count";
import { HEAVY_PCT, sceneEndShareAt as appSceneEnd, watchingAt as appWatchingAt } from "@/lib/result/curve";
import { timecode as appTimecode } from "@/lib/result/format";
import { GROUP_NAME } from "@/lib/result/group-names";
import { groupsAt, groupSections, groupWord } from "@/lib/result/group-state";
import { headlineOf } from "@/lib/result/headline";
import { ringDots, wedgesOf } from "@/lib/result/ring-layout";
import type { Audience } from "@/lib/result/types";
import { verdictOf } from "@/lib/result/verdict";
import { followupsForKind } from "@/lib/tools/chat-followups";
import { leadOf, leadSentence } from "@/lib/thread-next/pack-lead";
import { pickLine } from "@/lib/thread-next/pick-line";
import { statusWords } from "@/lib/thread-next/run-status";

import {
  AUDIENCE_RING,
  BY_SHARE,
  CLIP,
  COUNT_WORDS,
  countAt,
  END,
  HEADLINE,
  IN_APP_ORDER,
  NAMED,
  OF_VIEWERS,
  POINTS,
  RESULT_RING,
  ringCentreAt,
  ringOf,
  rowAt,
  ROWS_LEFT,
  ROWS_STAYED,
  sceneEndShareAt,
  SCENES,
  SENTENCE,
  timecode,
  timesLabel,
  viewsLabel,
  watchingAt,
} from "../platform/panel-kit";
import { OPEN, ROWS_FIRST, sheetOf, WORDS_APP } from "../platform/panels/audience-engine";
import { CHIPS, HOOKS_ASK, LABELS, packWords, REPLY, SCRIPT_ASK, SOURCE_STATS } from "../platform/panels/chat";
import { SAMPLE } from "../sample";
import { APP as STEAL_APP } from "../steal/steal-screens";

/* the example account as the app's own model of a run (lib/result/types.ts `Audience`): one viewer per group, as heavy
   as its share, leaving in the scene that ends at its `goneBy` */
const ARCHETYPE = Object.fromEntries(Object.entries(GROUP_NAME).map(([slug, name]) => [name, slug])) as Record<string, keyof typeof GROUP_NAME>;
const scenes = SCENES.map(([t0, t1], index) => ({ index, t0, t1, frame: null, description: null, spoken: null }));
const viewers = SAMPLE.groups.map((g) => {
  const leftScene = g.goneBy === null ? null : SCENES.findIndex(([, t1]) => t1 === g.goneBy);
  return {
    group: ARCHETYPE[g.name]!,
    weight: g.share,
    heavy: g.share >= HEAVY_PCT,
    leftScene,
    cohort: null,
    actions: null,
    line: [[0, 100], ...scenes.map((s) => [s.t1, leftScene == null || leftScene > s.index ? 100 : 0] as const)] as [number, number][],
  };
});
const points: [number, number][] = [[0, 100], ...scenes.map((s) => [s.t1, viewers.reduce((sum, v) => sum + (v.leftScene == null || v.leftScene > s.index ? v.weight : 0), 0)] as [number, number])];
const audience: Audience = { clipS: CLIP, scenes, viewers, points, line: points, grouped: false };
const verdict = verdictOf(audience);
const MOMENTS = [0, 1.2, 2, 2.5, 3, 5.75, 7, 11.9, 12, 17, 22.4, 28.9, CLIP];

describe("the example account, run through the app's own rules", () => {
  it("has the app's ten groups, each leaving at the end of a scene", () => {
    expect(SAMPLE.groups.map((g) => g.name).sort()).toEqual(Object.values(GROUP_NAME).sort());
    for (const v of viewers) expect(v.leftScene).not.toBe(-1);
    expect(viewers.reduce((sum, v) => sum + v.weight, 0)).toBe(100);
  });

  it("draws the app's stored line: 100% at 0:00, then one point at the end of each scene", () => {
    expect(POINTS).toEqual(audience.points);
    for (const t of MOMENTS) expect(watchingAt(t)).toBeCloseTo(appWatchingAt(audience.points, t), 9);
  });

  it("says the app's sentence for it, naming the scene two heavy groups leave in", () => {
    expect(verdict).toMatchObject({ sentence: "A third leave by 0:03.", scene: NAMED });
    expect(SENTENCE).toBe(verdict.sentence);
    expect(HEADLINE).toEqual(headlineOf(audience));
  });

  it("counts the 1,000 as the app does, at rest and at every moment", () => {
    expect(OF_VIEWERS).toBe(APP_OF_VIEWERS);
    expect(COUNT_WORDS).toEqual(APP_COUNT_WORDS);
    expect(END).toBe(appCountAt(audience, CLIP, true).n);
    for (const t of MOMENTS) expect(countAt(t, false)).toBe(appCountAt(audience, t, false).n);
  });

  it("reads out the stored share at the end of the scene under the playhead, as the app's line does", () => {
    for (const t of MOMENTS) {
      const app = appSceneEnd(audience, t);
      expect(sceneEndShareAt(t)).toMatchObject(app);
      expect(ringCentreAt(t, false)).toEqual({ pct: app.pct, label: `watching · ${appTimecode(app.at)}` });
    }
    expect(ringCentreAt(CLIP, true)).toEqual({ pct: headlineOf(audience).value, label: "stayed" });
  });

  it("gives every group the app's row at every moment: its word, its dot, coral only for the named scene's groups", () => {
    for (const t of MOMENTS) {
      for (const row of groupsAt(audience, verdict, t)) {
        const mine = rowAt(SAMPLE.groups.find((g) => g.name === row.name)!, t);
        expect(mine.word, `${row.name} at ${t}`).toBe(groupWord(row, t, CLIP));
        expect(mine.look, `${row.name} at ${t}`).toBe(row.status === "left" && row.named ? "coral" : row.status);
        expect(mine.heavy).toBe(row.heavy);
      }
    }
  });

  it("lists the rows under the app's headings, in the app's order", () => {
    const { left, stayed, absent } = groupSections(groupsAt(audience, verdict, CLIP));
    expect(ROWS_LEFT.map((g) => g.name)).toEqual(left.map((r) => r.name));
    expect(ROWS_STAYED.map((g) => g.name)).toEqual(stayed.map((r) => r.name));
    expect(absent).toEqual([]);
    expect(IN_APP_ORDER.map((g) => g.name)).toEqual(groupsAt(audience, verdict, 0).map((r) => r.name));
  });

  it("lays the ring out with the app's own function: a dot a viewer, a wedge a group", () => {
    const app = ringDots(wedgesOf(groupsAt(audience, verdict, 0)), { r1: 56, R: 124 });
    const mine = ringOf(IN_APP_ORDER, RESULT_RING.side);
    expect(mine.size).toBe(app.size);
    expect(mine.dotR).toBe(app.dotR);
    expect(mine.wedges.map((w) => w.dots)).toEqual(app.wedges.map((w) => w.dots));
    expect(mine.wedges.map((w) => w.dots.length)).toEqual(IN_APP_ORDER.map((g) => g.share * 10));
    /* the Audience page's ring: the app's radii, the groups largest first, each wedge its sheet's count */
    expect(AUDIENCE_RING).toEqual(APP_AUDIENCE_RING);
    const page = ringOf(BY_SHARE, AUDIENCE_RING);
    expect(page.wedges.map((w) => w.dots.length)).toEqual(BY_SHARE.map((g) => g.share * 10));
    expect(page.wedges.reduce((sum, w) => sum + w.dots.length, 0)).toBe(1000);
  });

  it("writes times and numbers the app's way", () => {
    for (const t of [0, 0.4, 0.5, 2.9, 6.5, 7, 28.6, 29, 61]) expect(timecode(t)).toBe(appTimecode(t));
    for (const v of SAMPLE.proven) {
      expect(timesLabel(v.times)).toBe(appTimes(v.times));
      expect(viewsLabel(v.views)).toBe(appViews(v.views));
    }
    for (const n of [999, 1_000, 58_200, 99_950, 100_000, 999_499, 999_500, 1_000_000, 2_300_000, 5_000_000]) expect(viewsLabel(n)).toBe(appViews(n));
  });
});

describe("the words inside the panels are the app's own", () => {
  it("the message field says what a chat's field says, with no name in it", () => {
    expect(REPLY).toBe(NEXT_PLACEHOLDER_BY_TOOL.chat);
    expect(REPLY).not.toMatch(/Attila/);
  });

  it("the Audience page and a group's sheet", () => {
    const S = AUDIENCE_STRINGS;
    /* every word the panel's page says, and no other (spec 2026-12-07-audience-ring-first): the ring, the account
       it was read from (its line by the app's own rule), the main button, then "Who they are". The example account
       has no written read, so the app draws no caption, no Ideas and no texts: neither does the panel. */
    expect(WORDS_APP).toEqual({
      ringTotal: S.ringTotal,
      ringUnit: S.ringUnit,
      yourAccount: S.yourAccount,
      source: sourceLine("own", "tiktok", "read 2 Dec", 12),
      tryVideo: S.tryVideo,
      whoTheyAre: S.whoTheyAre,
      shareOf: shareOf("your"),
      judge: S.judge,
      seen: seenIn("your"),
      all: allGroups,
    });
    expect(sheetOf(OPEN).count).toBe(groupCount(BY_SHARE[OPEN]!.share * 10));
  });

  it("the chips under an answer, and what a press sends as her turn", () => {
    const labels = (kind: Parameters<typeof followupsForKind>[0]) => followupsForKind(kind).map((f) => f.label);
    expect(CHIPS.chat).toEqual(labels("chat"));
    expect(CHIPS.remix).toEqual(labels("remix"));
    expect(CHIPS.script).toEqual(labels("script"));
    expect(CHIPS.hooks).toEqual(labels("hooks"));
    expect(HOOKS_ASK).toBe(followupsForKind("script").find((f) => f.label === "Hooks for this")!.prompt);
    expect(SCRIPT_ASK).toBe("Write the script from this hook."); // app/home/composer.tsx handleWriteScript
  });

  it("the hook pack: counted while not tested, measured once it is, by the app's own rules", () => {
    const w = packWords(SAMPLE.hooks);
    const lead = leadOf(SAMPLE.hooks.map((h) => h.score));
    expect(w).toMatchObject({ count: "5 hooks", all: "Test all 5 on your audience", best: 0, script: "Script the best" });
    expect(w.lead).toBe(leadSentence("hook", lead));
    expect(w.lead).toBe("Hook 1 leads by 12 points.");
    expect(w.pick).toBe(pickLine([{ rank: 1, why: SAMPLE.pick, text: SAMPLE.hooks[0]!.text, simulated: false }, { rank: 2, simulated: false }]));
    expect(w.pick).toBe(`Attila would post hook 1. ${SAMPLE.pick}`);
    expect(w.of(2)).toBe("Testing 2 of 5");
    expect(packWords(SAMPLE.hooks.slice(0, 1)).of(1)).toBe("Testing");
    expect(LABELS).toMatchObject({ packDone: "Would stop to watch", outOf: "out of 100", best: "Best", wouldStop: "would stop to watch" });
    expect(packWords(SAMPLE.hooks.slice(0, 3))).toMatchObject({ count: "3 hooks", all: "Test all 3 on your audience", best: 0 });
  });

  /* Owner 2026-12-08: the landing says Test where the app does. The app's cards are drawn here, as the server draws
     them, and the panels' words are read off what they draw: the pack's footer and its progress line, the script's
     and the remix card's pill. */
  it("the test words are what the app's own cards draw (pack-answer.tsx, script-answer.tsx, remix-answer.tsx)", () => {
    const drawn = (el: ReactElement) =>
      renderToStaticMarkup(el)
        .split(/<[^>]*>/)
        .map((t) => t.trim())
        .filter(Boolean);
    const w = packWords(SAMPLE.hooks);
    const row = (h: (typeof SAMPLE.hooks)[number], state: GaugeState) => ({ key: h.text, text: h.text, state });
    const untested = SAMPLE.hooks.map((h) => row(h, { kind: "empty" }));
    expect(drawn(createElement(PackAnswer, { kind: "hook", rows: untested, queue: null, onSimulateAll: () => {} }))).toContain(w.all);
    const second = SAMPLE.hooks.map((h, i) => row(h, i === 0 ? { kind: "done", value: h.score } : i === 1 ? { kind: "running" } : { kind: "waiting" }));
    expect(drawn(createElement(PackAnswer, { kind: "hook", rows: second, queue: { done: 1, total: 5 } }))).toContain(w.of(2));
    const alone = [row(SAMPLE.hooks[0]!, { kind: "running" })];
    expect(drawn(createElement(PackAnswer, { kind: "hook", rows: alone, queue: { done: 0, total: 1 } }))).toContain(packWords(SAMPLE.hooks.slice(0, 1)).of(1));
    const opener = { state: { kind: "empty" } as const, onSimulate: () => {} };
    expect(drawn(createElement(ScriptAnswer, { block: script(undefined, { openingBeatSeed: SAMPLE.remix.hook }), opener }))).toContain(LABELS.testOpening);
    const hookOf = () => ({ state: { kind: "empty" } as const, onSimulate: () => {} });
    expect(drawn(createElement(RemixAnswer, { items: [remix(SAMPLE.remix.hook)], hookOf }))).toContain(LABELS.testHook);
    // Not a word the app's text tests say any more.
    expect(JSON.stringify([LABELS, w, packWords(SAMPLE.hooks.slice(0, 1))])).not.toMatch(/Simulat/);
  });

  it("the remix card's line under the source: the multiple against their average, then the views", () => {
    expect(SOURCE_STATS).toBe("10× their average · 154K views");
    // The remix card prints the strip's line (`sourceStatsOf`), off the same video.
    const source = SAMPLE.proven[0]!;
    expect(SOURCE_STATS).toBe(sourceStatsOf(proof({ handle: source.by, multiplier: source.times, baselineLabel: "vs their average", views: source.views })));
    expect(statusWords("remix", [])).toBe("Reworking the video"); // the app's run words exist; the panel shows no wait
  });

  it("none of the invented words is left in what the panels say", () => {
    const said = JSON.stringify([WORDS_APP, LABELS, CHIPS, REPLY, SCRIPT_ASK, HOOKS_ASK, SOURCE_STATS, STEAL_APP]);
    for (const gone of ["Stays for", "Scrolls when", "usual”", "× usual", "Simulate the new opening", "Message Attila", "of every 100 viewers", "Tested again", "Remix this for me"]) {
      expect(said, gone).not.toContain(gone);
    }
  });

  it("section 1's window says what the app's Discover, video page and remix sheet say (lib/discover-next/discover-words.ts)", () => {
    const D = DISCOVER_STRINGS;
    expect(STEAL_APP.tabs).toEqual([D.tabs.videos, D.tabs.collections, D.tabs.watchlist]);
    expect(STEAL_APP.search).toBe(D.placeholders.videos);
    expect(STEAL_APP.test).toBe(D.video.test);
    expect(STEAL_APP.remix).toBe(D.video.remix);
    expect(STEAL_APP.sheet).toBe(D.remixSheet.title);
    expect(STEAL_APP.go).toBe(D.remixSheet.button);
    // the multiple's words on the video's page are the remix card's (the app writes both from one basis)
    expect(SOURCE_STATS.startsWith(`10× ${STEAL_APP.their}`)).toBe(true);
    // the groups card's last row (audience-next/groups-card.tsx: GROUPS_FIRST rows, then "All 10")
    expect(ROWS_FIRST).toBe(GROUPS_FIRST);
    expect(WORDS_APP.all(10)).toBe(allGroups(10));
  });
});
