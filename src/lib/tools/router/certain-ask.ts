// src/lib/tools/router/certain-ask.ts
/**
 * An ask so plainly a request that it may run when the router call fails or times out (Task 14). About 3.4% of the
 * old guess's fires are wrong (pre-router.ts `guessSkill`, measured in guess-pin.ts), so after a router failure it may
 * only ask; this is the much narrower shape a question cannot take, with one new subject named:
 *
 *   leading:     ["/"] [count] [kind] noun ["for me"] about|for|on|around <topic>        "5 hooks about meal prep"
 *   imperative:  [please | can you ...] verb [me] [count | a | an | some] [kind] noun ... "write me 3 scripts about desk stretches"
 *
 * "make" and "give" need me, a count, a/an or some ("make hooks about X shorter" is an edit). The topic is refused when
 * it is a question, advice, a placeholder, a reference to a card or a second clause (NOT_A_SUBJECT). Anything in doubt
 * is null, and null only means what a router failure gave before: the confirm panel or chat. decide.ts also skips this
 * whenever cards are on screen. Pure, no I/O. The table in __tests__/certain-ask.test.ts is the spec.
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
/** Groups: count, noun, topic. */
const LEADING = new RegExp(`^\\/?\\s*(?:(${COUNT})\\s+)?${NOUN}\\s+${TAIL}$`, "i");
/** Groups: verb, me, count, article, noun, topic. */
const IMPERATIVE = new RegExp(
  `^(?:(?:please|pls|can you|could you|would you|will you)\\s+)?(?:please\\s+)?` +
    `(write|make|give|generate|create|draft)\\s+(me\\s+)?(?:(${COUNT})\\s+|(a|an|some)\\s+)?${NOUN}\\s+${TAIL}$`,
  "i",
);

/** A question mark in any script, or a mark or face that stands for one. */
const QUESTION_MARK = /[?？؟¿‽⁇❓❔🤔]/u;
/** A newline (pasted content) or a link (a video to read): not a short ask. */
const PASTED = /[\r\n]|https?:\/\/|www\./i;

/** A topic that is not one explicit new subject. Each line is a class from the review's adversarial run. */
const NOT_A_SUBJECT: RegExp[] = [
  // Points at something already there: a pronoun, a card or list item by position.
  /^(?:this|that|these|those|it|its|them|me|us)\b/i,
  /^(?:the\s+)?(?:\S+\s+){1,3}one$/i,
  /^(?:the\s+)?(?:first|second|third|fourth|fifth|sixth|last|other|next|previous|latest)$/i,
  /^(?:#|(?:number|no\.?|option|card)\s*)?(?:\d+|one|two|three|four|five|six)$/i,
  // A placeholder: the router would ask what about.
  /^(?:today|tonight|tomorrow|this week|next week|this weekend|the weekend|now|my (?:next|last|latest) (?:video|post|reel|tiktok)|my (?:videos?|posts?|brand|business|channel|page|account|profile|niche|content)|tiktok|reels?|instagram|insta|youtube|shorts|social media)$/i,
  // A second artefact: existing work ("hooks for my script") or a second request.
  /\b(?:hooks?|ideas?|scripts?)\b/i,
  // A question or an opinion ask anywhere in it, joined or run on.
  /\b(?:how|what|which|why|whether|when|where|who|whom|whose|should|wdyt|thoughts|think|tips|advice|feedback|or|but)\b/i,
  /\b(?:is|are|was|does|do|did|can|could|would|will|am)\s+(?:i|you|it|this|that|they|we)\b/i,
  // Advice about the account, which router.ts sends to chat: "improving my retention", "getting more views".
  /\bmy\s+(?:account|reach|following|page|profile|niche|content|channel|stats)\b/i,
  /\b(?:views|followers|retention|engagement|algorithm|analytics)\b/i,
  // A second clause or instruction: "!!", "&", brackets, a dash, a new sentence, "and rank them", ", make it punchy",
  // ", short ones", ", I sell sourdough".
  /[!&()[\]—–]|\s-\s|[.;]\s/,
  /\b(?:them|those|these|ones)\b|,\s*(?:i|we|i'm|im|my|our)\b/i,
  /(?:,|\b(?:and|then|plus|also)\b)\s*(?:rank|rate|score|pick|choose|compare|sort|explain|tell|show|make|give|write|add|turn|rewrite|check|review|test|simulate|keep|use|include|avoid|limit|focus|mention|post)\b/i,
];

const SKILL: Record<string, GeneratorRoute> = { hook: "hooks", idea: "ideas", script: "script" };

function parse(t: string): { count?: string; noun: string; topic: string } | null {
  const lead = LEADING.exec(t);
  if (lead) return { count: lead[1], noun: lead[2]!, topic: lead[3]! };
  const imp = IMPERATIVE.exec(t);
  if (!imp) return null;
  const [, verb, me, count, article, noun, topic] = imp;
  // "make hooks about X shorter", "give ideas for X a score": an edit of existing work, not a request for new ones.
  if (/^(?:make|give)$/i.test(verb!) && !me && !count && !article) return null;
  return { count, noun: noun!, topic: topic! };
}

export function certainAsk(text: string): CertainAsk | null {
  const t = text.trim();
  if (!t || QUESTION_MARK.test(t) || PASTED.test(t) || QUESTION_OPENER.test(t)) return null;
  const p = parse(t);
  if (!p) return null;
  const topic = p.topic.replace(/\s+(?:please|pls)\W*$/i, "").replace(/[\s.!,;:\p{Extended_Pictographic}️]+$/u, "");
  if (!topic || topic.length > TOPIC_CAP || NOT_A_SUBJECT.some((r) => r.test(topic))) return null;
  const skill = SKILL[p.noun.toLowerCase().replace(/s$/, "")]!;
  const n = p.count ? (NUMBER_WORDS[p.count.toLowerCase()] ?? Number(p.count)) : 0;
  // The router's own count cap (route-schema parseRoute): past it the count is dropped and the ask still runs.
  return { skill, topic, ...(n >= 1 && n <= MAX_COUNT ? { count: n } : {}) };
}
