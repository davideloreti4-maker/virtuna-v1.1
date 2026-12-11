// src/lib/tools/router/router.ts
/**
 * The router (spec §3): one qwen3.8-flash call, thinking off, strict json_schema, before the chat model runs.
 * The system prompt is byte-stable, a fixed prefix (QWEN-CAPABILITIES.md: no cache option), and everything per-turn
 * goes in the user message, so an implicit provider cache could hold it. None does today: every probe on 2026-12-10
 * reported 0 cached tokens. The cost is small: about 1.7k input tokens a turn, roughly $0.0003 on flash. The
 * answer is asked for as one-line JSON, which keeps the output near 40 tokens (latency). It never answers the creator.
 * Failure, a bad answer or the 2.5 s timeout return route null: decide.ts then falls back (ask or chat).
 */
import { getQwenClient, QWEN_SEED } from "@/lib/engine/qwen/client";
import { roleModel } from "@/lib/engine/qwen/roles";
import { parseRoute, ROUTE_RESPONSE_FORMAT, type GeneratorRoute, type Route } from "./route-schema";
import type { CardOnScreen } from "./decide";

export const ROUTER_TIMEOUT_MS = 2500;
const TURN_CAP = 400;
const SUMMARY_CAP = 1200;
const MESSAGE_CAP = 2000;
const CARD_LINE_CAP = 200;

export interface RouterContext {
  message: string;
  armed: GeneratorRoute | null;
  link: { platform: "tiktok" | "instagram" } | null;
  recent: Array<{ role: "user" | "assistant"; text: string }>;
  summary: string | null;
  cards: CardOnScreen[];
}

export type RouterComplete = (params: Record<string, unknown>, signal: AbortSignal) => Promise<string>;

export const ROUTER_SYSTEM = [
  "You route one message in Attila, a chat app for short-video creators (TikTok, Instagram Reels).",
  "You never answer the message. You decide what happens next and return JSON that fits the schema, on one line",
  "with no spaces or line breaks between fields, like the examples.",
  "",
  "ROUTES",
  '- "chat": a question, advice, an opinion, small talk, a question about the app, feedback, or anything that',
  "  is not a request to make one of the things below. Questions ABOUT hooks, ideas or scripts are chat:",
  '  "what makes a good hook?", "which of these hooks is best?", "why did this video work?", "should I post daily?".',
  '- "ideas": they want new content ideas, angles or concepts made.',
  '- "hooks": they want hook lines (opening lines) made or rewritten.',
  '- "script": they want a script, an outline or a full video plan written or rewritten.',
  '- "remix": they want one specific existing video rebuilt for them (usually a pasted link).',
  '- "test": they want their own finished video (filmed, uploaded or linked) tested or scored against their audience.',
  "  A hook, idea or script that exists only as text (in the message or on a card) is not a video: asking how the",
  "  audience would react to it, to check it, predict it or simulate it is chat.",
  '- "account": they want their own account read: what works on it, their strengths and weaknesses.',
  '- "explore": they want to find proven, viral or outlier videos in a niche or from a named creator.',
  "",
  "FIELDS",
  "- topic: what the content should be about, short (at most 12 words), in their words. When the message points",
  '  back ("this", "that one", "for it", "the second one"), take it from RECENT TURNS, SUMMARY or CARDS ON SCREEN.',
  '  "" when nothing gives one.',
  "- count: how many they asked for; 0 when they named no number.",
  '- anchor: the id of the card on screen the run should build on ("c2"), when the message points at one card',
  '  ("the second one", "the gym idea", "turn this hook into a script"); "" otherwise. Never write a card\'s text here.',
  "- rewrite: true when they ask to rewrite, tighten or punch up the cards already on screen, not to make new ones.",
  '- source: always "".',
  '- also_answer: true when the message ALSO asks a real question besides the request ("give me hooks about X, and',
  '  is X too saturated?"). False otherwise.',
  '- missing: what the route needs that nothing gives: "topic" (ideas, hooks or script with no subject anywhere),',
  '  "link" (remix with no video link), "video" (test with no video), "niche" (explore with no niche or creator).',
  "  [] when nothing is missing.",
  "- confidence: 0 to 1, how sure you are of the route you chose. For ideas, hooks or script: 0.9 or more for a",
  "  plain request; 0.5 to 0.75 when the message could be a request or a question. When the message is most likely",
  "  not a request, route chat.",
  "",
  "RULES",
  "- If ARMED SKILL is not none, route MUST be that skill; fill topic, count, anchor and rewrite from the context.",
  "- A message in another language is routed the same way; write topic in the message's language.",
  "- A request to make something always beats small talk around it.",
  "- When the creator only names a subject with no verb right after a turn that made cards, they want that run again",
  "  on the new subject: route to the skill that made the cards.",
  "- When they ask for hook lines, ideas or a script written out but also say to skip the cards or to just tell",
  "  them in the chat, it could be either: route that skill with confidence 0.6 to 0.7.",
  "",
  "EXAMPLES (message → answer)",
  '"5 hooks about meal prep for students" → {"route":"hooks","topic":"meal prep for students","count":5,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.97}',
  '"what makes a hook work in the first second?" → {"route":"chat","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.95}',
  '"which of these is strongest?" (cards on screen) → {"route":"chat","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.93}',
  '"turn the second one into a script" (c1, c2 on screen) → {"route":"script","topic":"","count":0,"anchor":"c2","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.94}',
  '"punch these up" (hooks on screen) → {"route":"hooks","topic":"","count":0,"anchor":"","rewrite":true,"source":"","also_answer":false,"missing":[],"confidence":0.9}',
  '"ideas for my bakery, and how often should I post?" → {"route":"ideas","topic":"my bakery","count":0,"anchor":"","rewrite":false,"source":"","also_answer":true,"missing":[],"confidence":0.9}',
  '"gib mir hooks über Krafttraining für Frauen" → {"route":"hooks","topic":"Krafttraining für Frauen","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.95}',
  '"hooks?" (nothing on screen, no recent subject) → {"route":"hooks","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":["topic"],"confidence":0.9}',
  '"can you remix this https://www.tiktok.com/@x/video/1" → {"route":"remix","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.96}',
  '"find viral skincare videos" → {"route":"explore","topic":"skincare","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.93}',
  '"why are my views down this month?" → {"route":"chat","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.8}',
  '"read my account" → {"route":"account","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.92}',
  '"maybe something about morning routines?" → {"route":"ideas","topic":"morning routines","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.6}',
  '"run this hook past my audience: \\"your landlord hopes you never see this\\"" → {"route":"chat","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.9}',
  '"no cards please, just type a few hook lines for desk stretches in here" → {"route":"hooks","topic":"desk stretches","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.65}',
  '"thanks!" → {"route":"chat","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.99}',
].join("\n");

const trim = (text: string, cap: number): string => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > cap ? `${t.slice(0, cap)}…` : t;
};

export function buildRouterUserContent(ctx: RouterContext): string {
  const recent = ctx.recent.length
    ? ctx.recent.map((t) => `${t.role}: ${trim(t.text, TURN_CAP)}`).join("\n")
    : "none";
  const cards = ctx.cards.length
    ? ctx.cards.map((c) => `${c.id} (${c.kind}): "${trim(c.line, CARD_LINE_CAP)}"`).join("\n")
    : "none";
  return [
    `ARMED SKILL: ${ctx.armed ?? "none"}`,
    `VIDEO LINK IN MESSAGE: ${ctx.link ? `yes (${ctx.link.platform})` : "no"}`,
    `SUMMARY: ${ctx.summary ? trim(ctx.summary, SUMMARY_CAP) : "none"}`,
    `RECENT TURNS: ${recent === "none" ? "none" : `\n${recent}`}`,
    `CARDS ON SCREEN: ${cards === "none" ? "none" : `\n${cards}`}`,
    `MESSAGE: ${trim(ctx.message, MESSAGE_CAP)}`,
  ].join("\n");
}

const defaultComplete: RouterComplete = async (params, signal) => {
  const res = await getQwenClient().chat.completions.create(params as never, { signal });
  return (res as { choices?: Array<{ message?: { content?: string | null } }> }).choices?.[0]?.message?.content ?? "";
};

export async function routeTurn(
  ctx: RouterContext,
  deps: { complete?: RouterComplete; timeoutMs?: number } = {},
): Promise<{ route: Route | null; ms: number; error?: string }> {
  const started = Date.now();
  const complete = deps.complete ?? defaultComplete;
  const controller = new AbortController();
  const timeoutMs = deps.timeoutMs ?? ROUTER_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      // Reject before aborting: a call that rejects synchronously on abort must not win the race with "aborted".
      reject(new Error(`router timeout after ${timeoutMs} ms`));
      controller.abort();
    }, timeoutMs);
    (timer as { unref?: () => void }).unref?.();
  });
  try {
    const raw = await Promise.race([
      complete(
        {
          model: roleModel("router"),
          messages: [
            { role: "system", content: ROUTER_SYSTEM },
            { role: "user", content: buildRouterUserContent(ctx) },
          ],
          response_format: ROUTE_RESPONSE_FORMAT,
          temperature: 0,
          seed: QWEN_SEED,
          max_tokens: 200,
          enable_thinking: false,
        },
        controller.signal,
      ),
      timeout,
    ]);
    const route = parseRoute(raw);
    return route ? { route, ms: Date.now() - started } : { route: null, ms: Date.now() - started, error: "unparseable route" };
  } catch (err) {
    return { route: null, ms: Date.now() - started, error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}
