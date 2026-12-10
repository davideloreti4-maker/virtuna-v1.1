// scripts/router-eval.ts — the router's check before it ships (spec §3 bars). Real calls (qwen3.8-flash).
// Usage: node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json scripts/router-eval.ts <cases.json>...
// Prints one JSON line per case, a summary block per case file (when more than one is given), then the combined
// summary; the exit code follows the combined bars. Wrapped in main(): the package is CommonJS, so tsx refuses
// top-level await here.
import { readFileSync } from "node:fs";
import { routeTurn } from "@/lib/tools/router/router";
import { decideRoute, type Decision } from "@/lib/tools/router/decide";
import { isGeneratorRoute } from "@/lib/tools/router/route-schema";
import { guessSkill } from "@/lib/tools/pre-router";

interface EvalCase {
  id: string; message: string; armed?: "ideas" | "hooks" | "script";
  recent?: Array<{ role: "user" | "assistant"; text: string }>; summary?: string;
  cards?: Array<{ id: string; line: string; kind: "idea" | "hook" | "script" }>;
  link?: "tiktok" | "instagram"; niche?: string; expect: string; askOk?: boolean;
  /** A card id: a run or panel is right only if it builds on that card's exact line. */
  expectAnchor?: string;
}

interface Result {
  file: string; c: EvalCase; route: string | null; decision: string; skill: string | null;
  ms: number; right: boolean; paidQuestion: boolean; asked: boolean; error: boolean;
}

/** The line a decision builds on: a run's anchor, or a panel's only run option's. A pick-card panel names none. */
function decisionAnchor(d: Decision): string | null {
  if (d.kind === "run") return d.args.anchor ?? null;
  if (d.kind !== "ask") return null;
  const runs = d.panel.options.filter((o) => o.intent.kind === "run");
  const only = runs.length === 1 ? runs[0]!.intent : null;
  return only?.kind === "run" ? (only.anchor ?? null) : null;
}

/** The skill a panel would run: every run option of one panel shares it (a router route or the fallback guess). */
function panelSkill(d: Decision): string | null {
  if (d.kind !== "ask") return null;
  const run = d.panel.options.find((o) => o.intent.kind === "run")?.intent;
  return run?.kind === "run" ? run.skill : null;
}

function summarize(results: Result[]) {
  const skillCases = results.filter((r) => r.c.expect !== "chat");
  const routedRight = skillCases.filter((r) => r.right).length / Math.max(1, skillCases.length);
  const paidQuestions = results.filter((r) => r.paidQuestion).length;
  // Reported, not bars: a question that got a field or a panel instead of a chat answer; router errors.
  const questionsNotChat = results.filter((r) => r.c.expect === "chat" && r.decision !== "chat" && r.decision !== "run").length;
  const errors = results.filter((r) => r.error).length;
  const askRate = results.filter((r) => r.asked).length / Math.max(1, results.length);
  const sorted = results.map((r) => r.ms).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return {
    cases: results.length,
    skillAsksRoutedRight: `${(routedRight * 100).toFixed(1)}% (bar ≥ 95%)`,
    questionsSentToPaidRun: `${paidQuestions} (bar 0)`,
    askBackRate: `${(askRate * 100).toFixed(1)}% (bar ≤ 15%)`,
    medianMs: `${median} (bar < 1200)`,
    questionsNotChat,
    errors,
    pass: routedRight >= 0.95 && paidQuestions === 0 && askRate <= 0.15 && median < 1200,
    wrong: results.filter((r) => !r.right).map((r) => ({ id: r.c.id, expect: r.c.expect, got: r.skill ?? r.decision })),
  };
}

async function main() {
  const files = process.argv.slice(2);
  if (files.length === 0) throw new Error("give one or more case files");
  const cases = files.flatMap((file) =>
    (JSON.parse(readFileSync(file, "utf8")) as EvalCase[]).map((c) => ({ file, c })),
  );

  const results: Result[] = [];
  const queue = [...cases];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const { file, c } = next;
        const out = await routeTurn({
          message: c.message, armed: c.armed ?? null, link: c.link ? { platform: c.link } : null,
          recent: c.recent ?? [], summary: c.summary ?? null, cards: c.cards ?? [],
        });
        const guess = guessSkill(c.message);
        const d = decideRoute({
          route: out.route, armed: c.armed ?? null, rawAsk: c.message, cards: c.cards ?? [],
          link: c.link ? "https://example.invalid/video" : null, niche: c.niche ?? null,
          lastUserText: c.recent?.filter((t) => t.role === "user").at(-1)?.text ?? null,
          // As production (the chat route): the old regex guess, kept only for a generator. decideRoute reads it
          // only when the router failed, and then it may only ask.
          fallbackGuess: guess && isGeneratorRoute(guess) ? guess : null,
        });
        const skill = d.kind === "run" ? d.skill : d.kind === "field" ? d.action : null;
        const asked = d.kind === "ask";
        const paidQuestion = c.expect === "chat" && d.kind === "run";
        const anchor = decisionAnchor(d);
        const wantAnchor = c.expectAnchor ? (c.cards ?? []).find((k) => k.id === c.expectAnchor)?.line : undefined;
        if (c.expectAnchor && wantAnchor === undefined) throw new Error(`${c.id}: expectAnchor ${c.expectAnchor} is not a card`);
        const routeRight =
          c.expect === "chat"
            ? d.kind === "chat"
            : skill === c.expect || (asked && (c.askOk === true || isGeneratorRoute(c.expect)) && panelSkill(d) === c.expect);
        const right = routeRight && (wantAnchor === undefined || anchor === wantAnchor);
        results.push({ file, c, route: out.route?.route ?? null, decision: d.kind, skill, ms: out.ms, right, paidQuestion, asked, error: !!out.error });
        console.log(JSON.stringify({
          id: c.id, expect: c.expect, route: out.route?.route ?? null, conf: out.route?.confidence ?? null,
          topic: out.route?.topic ?? null, anchor: out.route?.anchor ?? null, rewrite: out.route?.rewrite ?? null,
          also_answer: out.route?.also_answer ?? null, decision: d.kind, skill,
          ...(asked ? { panelSkill: panelSkill(d), fallback: out.route === null } : {}),
          ...(c.expectAnchor ? { expectAnchor: c.expectAnchor, anchorRight: anchor === wantAnchor } : {}),
          ms: out.ms, right, error: out.error,
        }));
      }
    }),
  );

  if (files.length > 1) {
    for (const file of files) {
      console.log(JSON.stringify({ file, ...summarize(results.filter((r) => r.file === file)) }, null, 2));
    }
  }
  const summary = summarize(results);
  console.log(JSON.stringify({ file: "combined", ...summary }, null, 2));
  process.exitCode = summary.pass ? 0 : 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 2;
});
