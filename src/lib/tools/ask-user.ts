// src/lib/tools/ask-user.ts
/**
 * ask_user: the chat model's question panel (spec §4), plus the router's own panels, plus the creator's answer.
 * The model writes the questions and options; code holds the limits (1–3 questions, header ≤ 12, 2–4 options,
 * a question ending "?") and adds nothing the model did not write except the UI's "Other". An answer is resolved
 * against the STORED block: what a router option runs is never taken from the request body.
 *
 * Server-only (node:crypto): the loop and the route import it. The client takes its types from blocks.ts.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ASK_INTENT_ANCHOR_CAP,
  ASK_INTENT_TEXT_CAP,
  AskUserBlockSchema,
  CARD_LINE_CAP,
  MAX_CARDS,
  type AskAnswerProps,
  type AskPickProps,
  type AskUserBlock,
} from "@/lib/tools/blocks";
import type { RouterIntent, RouterPanel } from "@/lib/tools/router/decide";
import type { GeneratorRoute } from "@/lib/tools/router/route-schema";
import { plainDashes } from "@/lib/tools/plain-dashes";

export interface AskQuestion {
  question: string;
  header: string;
  options: Array<{ label: string; description: string }>;
  multi: boolean;
}
/** One pick: the question's index, the options picked, and the text typed under "Other". */
export type AskPick = AskPickProps;
/** An answer to one panel, as a request body carries it and a user row stores it. */
export type AskAnswer = AskAnswerProps;

export const ASK_USER_TOOL = {
  type: "function",
  function: {
    name: "ask_user",
    description:
      "Show the creator a question panel with choices they answer in one tap (the app always adds an 'Other' " +
      "field). Use it only when their answer changes what happens next and nothing you have (their profile, the " +
      "chat summary, earlier turns) already answers it. One panel per turn. Put the option you recommend first. " +
      "After calling it, stop: write nothing more this turn.",
    parameters: {
      type: "object",
      properties: {
        questions: {
          type: "array",
          minItems: 1,
          maxItems: 3,
          items: {
            type: "object",
            properties: {
              question: { type: "string", description: "A full question that stands alone and ends with '?'." },
              header: { type: "string", description: "A chip label of at most 12 characters, e.g. 'Platform'." },
              options: {
                type: "array",
                minItems: 2,
                maxItems: 4,
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string", description: "1 to 5 words." },
                    description: { type: "string", description: "One short sentence: what picking this means." },
                  },
                  required: ["label", "description"],
                },
              },
              multi: { type: "boolean", description: "True when several options can be picked together." },
            },
            required: ["question", "header", "options", "multi"],
          },
        },
      },
      required: ["questions"],
    },
  },
} as const;

const collapse = (v: string): string => v.replace(/\s+/g, " ").trim();
/**
 * One line of model-written panel copy, as the creator will read it: whitespace collapsed and no em or en dash
 * (plain-dashes.ts, the pass emit_card's fields get). Applied before every limit below, so the stored block, the live
 * panel and the replayed arguments are the same clean text.
 */
const clean = (v: unknown): string => (typeof v === "string" ? collapse(plainDashes(collapse(v))) : "");

/** The model's ask_user arguments → the panel's questions, or the one thing to fix (sent back as the tool result). */
export function parseAskUserArgs(raw: string): { ok: true; questions: AskQuestion[] } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw || "{}");
  } catch {
    return { ok: false, error: "arguments are not valid JSON" };
  }
  const qs = (parsed as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(qs) || qs.length < 1 || qs.length > 3) return { ok: false, error: "give 1 to 3 questions" };
  const questions: AskQuestion[] = [];
  for (const [i, q] of qs.entries()) {
    const question = clean((q as { question?: unknown } | null)?.question);
    const header = clean((q as { header?: unknown } | null)?.header);
    const opts = (q as { options?: unknown } | null)?.options;
    if (!question.endsWith("?") || question.length < 2 || question.length > 200) {
      return { ok: false, error: `question ${i + 1} must be a full question ending with "?"` };
    }
    if (!header || header.length > 12) return { ok: false, error: `question ${i + 1}: header must be 1 to 12 characters` };
    if (!Array.isArray(opts) || opts.length < 2 || opts.length > 4) return { ok: false, error: `question ${i + 1}: give 2 to 4 options` };
    const options = opts.map((o) => ({
      label: clean((o as { label?: unknown } | null)?.label),
      description: clean((o as { description?: unknown } | null)?.description).slice(0, 200),
    }));
    if (options.some((o) => !o.label || o.label.length > 40)) {
      return { ok: false, error: `question ${i + 1}: every option needs a short label (at most 40 characters)` };
    }
    if (new Set(options.map((o) => o.label.toLowerCase())).size !== options.length) {
      return { ok: false, error: `question ${i + 1}: option labels must differ` };
    }
    if (options.some((o) => /^other$/i.test(o.label))) {
      return { ok: false, error: `question ${i + 1}: do not add "Other", the app adds it` };
    }
    questions.push({ question, header, options, multi: (q as { multi?: unknown }).multi === true });
  }
  return { ok: true, questions };
}

export function askUserBlock(askId: string, questions: AskQuestion[], toolCallId: string): AskUserBlock {
  return AskUserBlockSchema.parse({ type: "ask-user", props: { askId, origin: "model", questions, toolCallId } });
}

/**
 * A router option's intent, fitted to the stored block's caps. decide.ts reads up to 10 cards on screen, and a rewrite
 * intent carries them all; a run takes a pack of MAX_CARDS (the loop's `sanitizeCards`), so the stored intent keeps
 * those. Without this a rewrite panel over a long pack would fail the block's own schema and lose the turn.
 */
function fitIntent(intent: RouterIntent): RouterIntent {
  if (intent.kind === "chat") return { kind: "chat", ask: intent.ask.slice(0, ASK_INTENT_TEXT_CAP) };
  const cards = intent.cards?.slice(0, MAX_CARDS).map((c) => c.slice(0, CARD_LINE_CAP));
  return {
    kind: "run",
    skill: intent.skill,
    topic: intent.topic.slice(0, ASK_INTENT_TEXT_CAP),
    ...(intent.anchor ? { anchor: intent.anchor.slice(0, ASK_INTENT_ANCHOR_CAP) } : {}),
    ...(intent.count ? { count: intent.count } : {}),
    ...(cards?.length ? { cards } : {}),
  };
}

export function routerPanelBlock(askId: string, panel: RouterPanel): AskUserBlock {
  return AskUserBlockSchema.parse({
    type: "ask-user",
    props: {
      askId,
      origin: "router",
      questions: [
        {
          question: panel.question,
          header: panel.header,
          options: panel.options.map(({ label, description }) => ({ label, description })),
          multi: false,
        },
      ],
      intents: panel.options.map((o) => fitIntent(o.intent)),
      other: panel.other,
    },
  });
}

export const newAskId = (): string => randomUUID();

/** The id check the stored block makes (blocks.ts), so an answer the route keeps is one its user row can store. */
const AskIdSchema = z.string().uuid();

/** A request body's `answer` → a well-formed answer, or null. Whether it fits a panel is `resolveAskAnswer`'s call. */
export function parseAskAnswer(raw: unknown): AskAnswer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { askId?: unknown; picks?: unknown };
  if (!AskIdSchema.safeParse(r.askId).success) return null;
  if (!Array.isArray(r.picks) || r.picks.length < 1 || r.picks.length > 3) return null;
  // One pick per question: a repeated `q` would make one question's answer two different answers.
  if (new Set(r.picks.map((p) => (p as { q?: unknown } | null)?.q)).size !== r.picks.length) return null;
  const picks: AskPick[] = [];
  for (const p of r.picks) {
    const q = (p as { q?: unknown } | null)?.q;
    const options = (p as { options?: unknown } | null)?.options;
    const other = (p as { other?: unknown } | null)?.other;
    if (typeof q !== "number" || !Number.isInteger(q) || q < 0 || q > 2) return null;
    if (
      !Array.isArray(options) ||
      options.length > 4 ||
      options.some((o) => typeof o !== "number" || !Number.isInteger(o) || o < 0 || o > 3)
    ) {
      return null;
    }
    const otherText = typeof other === "string" ? other.trim().slice(0, 500) : "";
    if (options.length === 0 && !otherText) return null;
    picks.push({ q, options: [...new Set(options as number[])], ...(otherText ? { other: otherText } : {}) });
  }
  return { askId: r.askId as string, picks };
}

/** The thread's NEWEST ask-user block, if it has this id and no later user row answers it. */
export function findOpenAsk(
  messages: ReadonlyArray<{ role: string; blocks: ReadonlyArray<{ type: string; props: unknown }> }>,
  askId: string,
): AskUserBlock | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]!;
    for (const b of msg.blocks) {
      if (msg.role === "user" && b.type === "markdown" && (b.props as { answer?: { askId?: unknown } } | null)?.answer?.askId === askId) {
        return null;
      }
      if (b.type === "ask-user") {
        const parsed = AskUserBlockSchema.safeParse(b);
        if (!parsed.success) return null;
        return parsed.data.props.askId === askId ? parsed.data : null;
      }
    }
  }
  return null;
}

export type ResolvedAnswer =
  | { kind: "model"; summary: Array<{ question: string; picked: string[]; other?: string }> }
  | { kind: "intent"; intent: RouterIntent }
  | { kind: "topic"; skill: GeneratorRoute; topic: string }
  | { kind: "route" };

/**
 * An answer, read against the STORED panel: a model panel's picks as the option labels (replayed to the model as the
 * tool result); a router panel's pick as the intent stored for that option, or typed text as a topic for the panel's
 * skill or a new message through the router. Null when the answer does not fit the panel.
 */
export function resolveAskAnswer(block: AskUserBlock, answer: AskAnswer): ResolvedAnswer | null {
  const { questions } = block.props;
  if (new Set(answer.picks.map((p) => p.q)).size !== answer.picks.length) return null;
  for (const p of answer.picks) {
    const q = questions[p.q];
    if (!q) return null;
    if (p.options.some((o) => o >= q.options.length)) return null;
    if (!q.multi && p.options.length > 1) return null;
  }
  if (block.props.origin === "model") {
    return {
      kind: "model",
      summary: answer.picks.map((p) => ({
        question: questions[p.q]!.question,
        picked: p.options.map((o) => questions[p.q]!.options[o]!.label),
        ...(p.other ? { other: p.other } : {}),
      })),
    };
  }
  const pick = answer.picks.find((p) => p.q === 0);
  if (!pick) return null;
  if (pick.options.length === 1) {
    const intent = block.props.intents?.[pick.options[0]!];
    return intent ? { kind: "intent", intent: intent as RouterIntent } : null;
  }
  if (pick.other) {
    const other = block.props.other;
    if (other?.kind === "topic") return { kind: "topic", skill: other.skill as GeneratorRoute, topic: pick.other };
    return { kind: "route" };
  }
  return null;
}
