// src/lib/tools/router/certain-ask.ts
/**
 * An ask so plainly a request that it may run when the router call fails or times out (Task 14). About 3.4% of the
 * old guess's fires are wrong (pre-router.ts `guessSkill`, measured in guess-pin.ts), so after a router failure it may
 * only ask; this is the much narrower shape a question cannot take, with its subject named:
 *
 *   leading:     ["/"] [count] [kind] noun ["for me"] about|for|on|around <topic>        "5 hooks about meal prep"
 *   imperative:  [please | can you ...] verb [me] [count | a | an | some] [kind] noun ... "write me 3 scripts about desk stretches"
 *
 * Anything in doubt is null, and null only means what a router failure gave before: the confirm panel or chat.
 * Pure, no I/O. The table in __tests__/certain-ask.test.ts is the spec.
 */
import { QUESTION_OPENER } from "@/lib/tools/pre-router";
import { MAX_COUNT, TOPIC_CAP, type GeneratorRoute } from "./route-schema";

export interface CertainAsk {
  skill: GeneratorRoute;
  topic: string;
  count?: number;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};
const COUNT = `\\d+|${Object.keys(NUMBER_WORDS).join("|")}`;
/** The noun, after at most one word that says what kind ("video ideas", "content ideas", "a full script"). */
const NOUN = "(?:(?:video|content|tiktok|reel|full|viral)\\s+)?(hooks?|ideas?|scripts?)";
/** "write a script for me about X": "for me" is who it is for, not the subject. */
const TAIL = "(?:for\\s+(?:me|us)\\s+)?(?:about|for|on|around)\\s+(.+)";
const LEADING = new RegExp(`^\\/?\\s*(?:(${COUNT})\\s+)?${NOUN}\\s+${TAIL}$`, "i");
const IMPERATIVE = new RegExp(
  `^(?:(?:please|pls|can you|could you|would you|will you)\\s+)?(?:please\\s+)?` +
    `(?:write|make|give|generate|create|draft)\\s+(?:me\\s+)?(?:(${COUNT})\\s+|(?:a|an|some)\\s+)?${NOUN}\\s+${TAIL}$`,
  "i",
);

/** A subject that points at something already there: a pronoun, or a card ("the second one", "the monstera one"). */
const POINTS_AT = /^(?:this|that|these|those|it|its|them|me|us)\b|^(?:the\s+)?(?:\S+\s+){1,3}one$/i;
/** A second artefact in the subject: existing work ("hooks for my script") or a second request. */
const ARTEFACT = /\b(?:hooks?|ideas?|scripts?)\b/i;
/** A question or a second ask joined on after the subject: "..., and how often should I post". */
const QUESTION_JOIN =
  /(?:[,;.]|\band\b|\balso\b|\bplus\b|\bthen\b)\s*(?:also\s+)?(?:how|what|which|why|when|who|whose|where|is|are|was|were|does|do|did|should|can|could|would|will|tell|explain)\b/i;
const LINK = /https?:\/\/|www\./i;

const SKILL: Record<string, GeneratorRoute> = { hook: "hooks", idea: "ideas", script: "script" };

export function certainAsk(text: string): CertainAsk | null {
  const t = text.trim();
  if (!t || t.includes("?") || t.includes("\n") || LINK.test(t) || QUESTION_OPENER.test(t)) return null;
  const m = LEADING.exec(t) ?? IMPERATIVE.exec(t);
  if (!m) return null;
  const [, rawCount, noun, rawTopic] = m;
  const topic = rawTopic!.replace(/\s+(?:please|pls)\W*$/i, "").replace(/[\s.!,;:]+$/, "");
  if (!topic || topic.length > TOPIC_CAP) return null;
  if (POINTS_AT.test(topic) || ARTEFACT.test(topic) || QUESTION_JOIN.test(topic)) return null;
  const skill = SKILL[noun!.toLowerCase().replace(/s$/, "")]!;
  const n = rawCount ? (NUMBER_WORDS[rawCount.toLowerCase()] ?? Number(rawCount)) : 0;
  // The router's own count cap (route-schema parseRoute): past it the count is dropped and the ask still runs.
  return { skill, topic, ...(n >= 1 && n <= MAX_COUNT ? { count: n } : {}) };
}
