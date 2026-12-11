/**
 * library-prefetch.ts — the library search a routed chat turn starts beside the router (CHAT_LIBRARY_PREFETCH,
 * Task 15; design in the sdd's question-latency-measure.md, Design §1 to §3).
 *
 * A library question used to spend a model round only to call `search_corpus`, then most of its time composing a
 * card (measured in prod: first word 18.4 s median). The search itself is cheap (one embedding and one RPC, ~1.1 s),
 * so the route starts it while the router decides, and a turn sent to chat hands the rows to the model's first round
 * (the loop's `prefetched`), which then answers in words with its proof, in one round.
 *
 * The router's `topic` cannot be the query: it is "" for chat, and it is known only after the router, which would
 * put the search in series. So the query is the creator's own words and their niche; a short follow-up ("and for
 * instagram?") names no subject, so it also takes the previous ask. A short ask that is no question ("thanks", "ok
 * cool") does not: it would bring rows that fit the last answer, and the model would use them in its reply.
 */
import { executeCorpusSearch } from "@/lib/grounding/corpus-tool";
import { retrieveCachedExamples } from "@/lib/grounding/retrieve";
import { QUESTION_OPENER } from "@/lib/tools/pre-router";

/** The query's ceiling, in characters. */
export const PREFETCH_QUERY_CAP = 300;
/** How long a turn the router sent to chat waits for the search, from the decision. Late: today's path. */
export const PREFETCH_WAIT_MS = 1000;
/** An ask under this many words is a follow-up that may not name its subject (amendment C). */
const SHORT_ASK_WORDS = 8;
/** A question mark, in the scripts creators type. */
const QUESTION_MARK = /[?？؟¿]/u;
/** How a follow-up opens when it carries the last subject on: "and for instagram", "what about reels", "for tutorials". */
const FOLLOW_UP_OPENER = /^\s*(and|what about|how about|same for|for)\b/i;

/** Reads as a question (ruling, fix round 2): a question mark, a question word first, or a follow-up's opener. */
function readsAsQuestion(ask: string): boolean {
  return QUESTION_MARK.test(ask) || QUESTION_OPENER.test(ask) || FOLLOW_UP_OPENER.test(ask);
}

const oneLine = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

/**
 * The search's query: the ask, then (for an ask under eight words that reads as a question) the previous ask in the
 * thread, then the niche, on one line, capped at 300 characters.
 */
export function prefetchQuery(parts: { ask: string; previousAsk?: string | null; niche?: string | null }): string {
  const ask = oneLine(parts.ask);
  const words = ask ? ask.split(" ").length : 0;
  const previous = words < SHORT_ASK_WORDS && readsAsQuestion(ask) ? oneLine(parts.previousAsk) : "";
  return [ask, previous, oneLine(parts.niche)].filter(Boolean).join(" ").slice(0, PREFETCH_QUERY_CAP).trimEnd();
}

/**
 * What a prefetched answer's Sources say they matched: the creator's own ask this turn, one line, capped as the query
 * is. Never the previous ask or the niche the search also used (the old look prints it as "Matched on ...").
 */
export function sourcesAsk(ask: string): string {
  return oneLine(ask).slice(0, PREFETCH_QUERY_CAP).trimEnd();
}

export type PrefetchSearch = Awaited<ReturnType<typeof executeCorpusSearch>>;

/** A search that came back: its result as the tool would hand it to the model, and how long it took. */
export interface PrefetchHit {
  query: string;
  search: PrefetchSearch;
  searchMs: number;
}

/**
 * Starts the search. Never rejects (a throw, sync or async, is null): a run, a panel or a field never reads it, and
 * it must not surface as an unhandled rejection. Row ids are left out, as on a turn with no composed card: the seeded
 * round is offered no `emit_card`.
 */
export function startLibraryPrefetch(
  query: string,
  platform: string,
  search: typeof executeCorpusSearch = executeCorpusSearch,
  retrieve: typeof retrieveCachedExamples = retrieveCachedExamples,
): Promise<PrefetchHit | null> {
  const started = Date.now();
  return (async () => {
    const res = await search({ query }, platform, 0, retrieve, { includeRowIds: false });
    return { query, search: res, searchMs: Date.now() - started };
  })().catch(() => null);
}

/** Waits for the search at most `capMs`. `late`: it was not back in time (it keeps running, unread). */
export async function waitForPrefetch(
  prefetch: Promise<PrefetchHit | null>,
  capMs: number,
): Promise<{ hit: PrefetchHit | null; late: boolean; waitedMs: number }> {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), Math.max(0, capMs));
  });
  const won = await Promise.race([prefetch, late]);
  clearTimeout(timer);
  const waitedMs = Date.now() - started;
  return won === "late" ? { hit: null, late: true, waitedMs } : { hit: won, late: false, waitedMs };
}
