// src/lib/tools/router/decide.ts
/**
 * The router's rules, in code (spec §3, rules 1–6; plan decisions 2–4). Pure: the route hands it the router's
 * answer and what it already knows, and gets back what happens next. Panel words are written here, by code, so
 * they hold the panel limits (header ≤ 12, a question ending "?", 2–4 options) and never come from a model.
 */
import { MAX_CARDS } from "@/lib/tools/blocks";
import type { SkillToolArgs } from "@/lib/tools/skill-dispatch";
import { certainAsk } from "./certain-ask";
import { isFieldRoute, isGeneratorRoute, TOPIC_CAP, type FieldRoute, type GeneratorRoute, type Route } from "./route-schema";

export interface CardOnScreen {
  id: string;
  line: string;
  kind: "idea" | "hook" | "script";
}

export type RouterIntent =
  | { kind: "run"; skill: GeneratorRoute; topic: string; anchor?: string; count?: number; cards?: string[] }
  | { kind: "chat"; ask: string };

export interface RouterPanel {
  question: string;
  header: string;
  options: Array<{ label: string; description: string; intent: RouterIntent }>;
  /** What text typed under "Other" means: the topic for this skill, or a new message through the router. */
  other: { kind: "topic"; skill: GeneratorRoute } | { kind: "route" };
}

export type Decision =
  | { kind: "chat" }
  /** `fallback: "certain"`: the router failed and certain-ask.ts ran the ask (the chat route logs it). */
  | { kind: "run"; skill: GeneratorRoute; args: SkillToolArgs; alsoAnswer: boolean; fallback?: "certain" }
  | { kind: "field"; action: FieldRoute; prefill?: string }
  | { kind: "ask"; panel: RouterPanel };

export interface DecideInput {
  /** The router's answer; null when the call failed or timed out. */
  route: Route | null;
  /** A skill the creator already chose: a chip, a card button, a Try again, a panel answer. Always wins. */
  armed: GeneratorRoute | null;
  /** Stage B riders that came with the armed skill: a card button's exact line, a chip's pack. */
  armedAnchor?: string;
  armedCards?: string[];
  /** The creator's message, as typed. */
  rawAsk: string;
  cards: CardOnScreen[];
  /** A TikTok or Instagram video link found in the message (canonical), or null. */
  link: string | null;
  /** The creator's niche from the profile, or null. */
  niche: string | null;
  /** The creator's previous message in this chat, for an armed run with no topic. */
  lastUserText: string | null;
  /** The old regex guess (pre-router.ts guessSkill), consulted only when `route` is null. */
  fallbackGuess: GeneratorRoute | null;
}

export const RUN_AT = 0.8;
export const ASK_AT = 0.5;
const MAX_OPTIONS = 4;
const LABEL_CAP = 40;
const DESCRIPTION_CAP = 140;
const TOPIC_IN_QUESTION_CAP = 60;

const MAKE: Record<GeneratorRoute, string> = { ideas: "Make ideas", hooks: "Make hooks", script: "Write a script" };
const NOUN: Record<GeneratorRoute, string> = { ideas: "Ideas", hooks: "Hooks", script: "A script" };
/** What one card and a pack of each skill's cards are called in a rewrite panel ("Rewrite this hook", "these 3 hooks"). */
const CARD_NOUN: Record<GeneratorRoute, string> = { ideas: "idea", hooks: "hook", script: "script" };
const PACK_NOUN: Record<GeneratorRoute, string> = { ideas: "ideas", hooks: "hooks", script: "scripts" };

type PanelOption = RouterPanel["options"][number];

/** Cut at a word boundary and add "…" when longer than `cap`. */
export function clip(text: string, cap: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= cap) return t;
  const cut = t.slice(0, cap - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > cap / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function argsFor(skill: GeneratorRoute, d: DecideInput): SkillToolArgs {
  const r = d.route;
  const card = r?.anchor ? d.cards.find((c) => c.id === r.anchor) : undefined;
  const anchor = d.armedAnchor ?? card?.line;
  // A run takes at most MAX_CARDS of a pack (the loop's sanitizeCards): cut here too, so a panel counts what will run.
  const cards = (
    d.armedCards?.length ? d.armedCards : r?.rewrite && d.cards.length > 0 ? d.cards.map((c) => c.line) : undefined
  )?.slice(0, MAX_CARDS);
  // A rewrite of the pack with no topic runs on the pack's first line: the loop refuses a generator call with no topic.
  const topic = r?.topic ?? anchor ?? (d.armed ? (d.lastUserText ?? d.rawAsk) : null) ?? cards?.[0] ?? null;
  const args: SkillToolArgs = {};
  if (topic) args.topic = topic;
  if (anchor && skill !== "ideas") args.anchor = anchor;
  if (skill === "hooks" && r?.count) args.count = r.count;
  if (cards) args.cards = cards;
  return args;
}

function runIntent(skill: GeneratorRoute, args: SkillToolArgs): RouterIntent {
  return {
    kind: "run",
    skill,
    // Same fallback as argsFor: a rewrite of the pack with no topic runs on its first line, never on "".
    topic: args.topic || args.anchor || args.cards?.[0] || "",
    ...(args.anchor ? { anchor: args.anchor } : {}),
    ...(args.count ? { count: args.count } : {}),
    ...(args.cards ? { cards: args.cards } : {}),
  };
}

function justAnswer(rawAsk: string): PanelOption {
  return { label: "Just answer", description: "Answer in the chat. Nothing runs.", intent: { kind: "chat", ask: rawAsk } };
}

function confirmPanel(skill: GeneratorRoute, args: SkillToolArgs, rawAsk: string): RouterPanel {
  // A rewrite of the pack with no topic of its own (argsFor then runs it on the pack's first line): the panel names
  // the pack, never an empty topic or that borrowed line.
  const pack = args.cards;
  if (pack?.length && !args.anchor && (!args.topic || args.topic === pack[0])) {
    const n = pack.length;
    const one = n === 1;
    return {
      question: one ? `Rewrite this ${CARD_NOUN[skill]}, or just answer?` : `Rewrite these ${n} ${PACK_NOUN[skill]}, or just answer?`,
      header: "Next step",
      options: [
        {
          label: one ? "Rewrite it" : "Rewrite them",
          description: one ? `Rewrites the ${CARD_NOUN[skill]} on screen.` : `Rewrites the ${n} on screen.`,
          intent: runIntent(skill, args),
        },
        justAnswer(rawAsk),
      ],
      other: { kind: "route" },
    };
  }
  const topic = clip(args.topic || args.anchor || "", TOPIC_IN_QUESTION_CAP);
  return {
    question: `${MAKE[skill]} about “${topic}”, or just answer?`,
    header: "Next step",
    options: [
      { label: MAKE[skill], description: clip(`Runs on “${topic}”.`, DESCRIPTION_CAP), intent: runIntent(skill, args) },
      justAnswer(rawAsk),
    ],
    other: { kind: "route" },
  };
}

/** Each line once, at most 3 cards, then "Just answer": a misrouted question is never left with only paid choices. */
function pickCardPanel(skill: GeneratorRoute, cards: CardOnScreen[], rawAsk: string): RouterPanel {
  const unique = cards.filter((c, i) => cards.findIndex((o) => o.line === c.line) === i);
  return {
    question: `${NOUN[skill]} for which one?`,
    header: "Pick one",
    options: [
      ...unique.slice(0, MAX_OPTIONS - 1).map(
        (c): PanelOption => ({
          label: clip(c.line, LABEL_CAP),
          description: clip(c.line, DESCRIPTION_CAP),
          intent: { kind: "run", skill, topic: c.line, ...(skill !== "ideas" ? { anchor: c.line } : {}) },
        }),
      ),
      justAnswer(rawAsk),
    ],
    other: { kind: "topic", skill },
  };
}

function nichePanel(skill: GeneratorRoute, niche: string, rawAsk: string): RouterPanel {
  return {
    question: `${NOUN[skill]} about what?`,
    header: "Topic",
    options: [
      { label: clip(niche, LABEL_CAP), description: "Your niche, from your profile.", intent: { kind: "run", skill, topic: niche } },
      justAnswer(rawAsk),
    ],
    other: { kind: "topic", skill },
  };
}

export function decideRoute(d: DecideInput): Decision {
  // Rule 1: a skill the creator already chose runs. The router only fills what the choice did not carry: its
  // topic and count, and its anchor and rewrite pack when no armed anchor or armed cards came with the skill.
  if (d.armed) return { kind: "run", skill: d.armed, args: argsFor(d.armed, d), alsoAnswer: false };

  const r = d.route;
  if (!r) {
    // The router failed. An ask in the one shape a question cannot take still runs (certain-ask.ts); its count rides
    // only on hooks, as a router run's does (argsFor). Never with cards on screen: "the first", "option 2" or a
    // card's own words may be the subject, and only the router can resolve that to a card.
    const certain = d.cards.length > 0 ? null : certainAsk(d.rawAsk);
    if (certain) {
      const { skill, topic, count } = certain;
      const args: SkillToolArgs = { topic, ...(count && skill === "hooks" ? { count } : {}) };
      return { kind: "run", skill, args, alsoAnswer: false, fallback: "certain" };
    }
    // The old guess may only ask, never run, on a topic held to the router's own topic cap.
    if (d.fallbackGuess) {
      return { kind: "ask", panel: confirmPanel(d.fallbackGuess, { topic: d.rawAsk.slice(0, TOPIC_CAP).trimEnd() }, d.rawAsk) };
    }
    return { kind: "chat" };
  }
  // Rule 4.
  if (r.route === "chat" || r.confidence < ASK_AT) return { kind: "chat" };
  // Plan decision 3: the heavy skills get their prefilled field (one tap, never auto-spends).
  if (isFieldRoute(r.route)) {
    const prefill =
      r.route === "remix" || r.route === "test" ? d.link : r.route === "explore" ? r.topic : null;
    return { kind: "field", action: r.route, ...(prefill ? { prefill } : {}) };
  }
  if (!isGeneratorRoute(r.route)) return { kind: "chat" };
  const skill = r.route;
  let args = argsFor(skill, d);
  let hasSubject = !!(args.topic || args.anchor || args.cards?.length);
  // One card on screen and no subject: that card is the subject.
  if (!hasSubject && d.cards.length === 1) {
    const only = d.cards[0]!;
    args = { ...args, topic: only.line, ...(skill !== "ideas" ? { anchor: only.line } : {}) };
    hasSubject = true;
  }
  const missing = !hasSubject;
  // Rule 2.
  if (!missing && r.confidence >= RUN_AT) return { kind: "run", skill, args, alsoAnswer: r.also_answer };
  // Rule 3.
  if (!missing) return { kind: "ask", panel: confirmPanel(skill, args, d.rawAsk) };
  if (d.cards.length >= 2) return { kind: "ask", panel: pickCardPanel(skill, d.cards, d.rawAsk) };
  if (d.niche) return { kind: "ask", panel: nichePanel(skill, d.niche, d.rawAsk) };
  return { kind: "chat" };
}
