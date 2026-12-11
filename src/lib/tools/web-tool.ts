/**
 * web-tool.ts — the chat's web tools, `web_search` and `read_page` (spec
 * `docs/superpowers/specs/2026-11-30-qwen-unlock-design.md`, U6).
 *
 * The chat loop talks to the model through chat completions with function tools, and DashScope's own web
 * tools exist only on its Responses API. So each web tool is a function tool here, and a call makes ONE
 * Responses call with the matching built-in tool (`web_search`; `web_extractor` beside it to read a page).
 * That call searches or reads, then answers in a few lines with its sources; the answer is the tool result
 * the chat model writes its reply from.
 *
 * Measured 2026-11-30 on qwen4-max with the existing key: the chat-completions flag `enable_search` did
 * nothing, while the Responses `web_search` tool found this week's shop offer (6 searches, 120 s) and
 * `web_extractor` quoted a given page correctly (20 s). INSTRUCTION caps the searches at two.
 *
 * Never throws: every failure comes back as `{ ok: false, error }`, which the model explains in plain words.
 */
import { recordQwenUsage } from "@/lib/billing/cost-ledger";
import type { QwenUsage } from "@/lib/engine/qwen/cost";
import { roleModel } from "@/lib/engine/qwen/roles";
import { createLogger } from "@/lib/logger";
import { MAX_WEB_SOURCES, MAX_WEB_SOURCE_URL, webPathKey, webSourceKey, type WebSource } from "@/lib/tools/web-sources";

const log = createLogger({ module: "tools.web" });

export const RESPONSES_URL = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/responses";
/**
 * One lookup's ceiling. Measured lookups take 9 to 20 s, so 25 s covers them with margin; two in a row (50 s)
 * plus a qwen4-max skill run (up to about 80 s) and the chat's own rounds fit well inside the chat route's 300 s.
 * Was 45 s until prod 2026-12-11: a lookup sat out the whole 45 s, was searched again, and the turn took 71 s. A
 * lookup that times out (or fails) is now the turn's last (chat-agent-loop.ts, `webFailed`).
 */
export const WEB_TIMEOUT_MS = 25_000;
/** Web calls a chat turn may make: each costs up to 25 s and tens of thousands of tokens. */
export const MAX_WEB_CALLS = 2;
/** The answer handed back to the chat model, in characters. */
export const MAX_ANSWER_CHARS = 4000;

const INSTRUCTION =
  "Answer from the web, briefly: at most two searches, at most 120 words. Then a line 'Sources:' listing " +
  "each source as title, link and date. If the web does not answer it, say so plainly; never guess a number.";

export const WEB_SEARCH_TOOL = {
  type: "function",
  function: {
    name: "web_search",
    description:
      "Look something up on the live web: a fact that changes or that you cannot know (a price, a launch, " +
      "news, what is trending this week, a creator's or a brand's latest). Not for general advice you can give " +
      "yourself, and not for writing ideas, hooks or scripts.",
    parameters: {
      type: "object",
      properties: { question: { type: "string", description: "What to find out, in one sentence." } },
      required: ["question"],
    },
  },
} as const;

export const READ_PAGE_TOOL = {
  type: "function",
  function: {
    name: "read_page",
    description: "Read one web page the creator gave a link to, and answer a question about it.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "The page's full http or https link, as the creator gave it." },
        question: { type: "string", description: "What to find out from the page." },
      },
      required: ["url"],
    },
  },
} as const;

export type WebToolName = "web_search" | "read_page";
export const WEB_TOOL_NAMES: ReadonlySet<string> = new Set<WebToolName>(["web_search", "read_page"]);

/**
 * A lookup's answer, and the links it came from (step progress spec §4.4): each cited by the answer AND
 * returned by the search. The chat model reads `answer` alone; `sources` are drawn for the creator.
 */
export type WebResult = { ok: true; answer: string; sources?: WebSource[] } | { ok: false; error: string };
/** What the chat loop calls for a web tool. Injectable, so the loop's tests never reach the web. */
export type WebRunner = (name: WebToolName, args: Record<string, unknown>) => Promise<WebResult>;

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * Thinking off, sent explicitly: qwen4-max thinks when the field is missing. Measured 2026-12-07, one
 * lookup each, same question: 10.2 s with 154 reasoning tokens as shipped, 7.7 s with none off, the
 * same answer and a cited source either way. A top-level field on the Responses API (DashScope docs).
 */
const NO_THINKING = { enable_thinking: false } as const;

/** The Responses call for one web tool call, or why it cannot be made. Pure. */
export function webRequest(name: WebToolName, args: Record<string, unknown>): { body: Record<string, unknown> } | { error: string } {
  const question = text(args.question);
  if (name === "web_search") {
    if (!question) return { error: "no question to look up" };
    return { body: { model: roleModel("web"), input: `${INSTRUCTION}\n\nQuestion: ${question}`, tools: [{ type: "web_search" }], ...NO_THINKING } };
  }
  const url = text(args.url);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { error: "that is not a full web link" };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { error: "only http and https links can be read" };
  return {
    body: {
      model: roleModel("web"),
      input: `${INSTRUCTION}\n\nRead this page: ${parsed.href}\nQuestion: ${question || "What does it say? The main points."}`,
      tools: [{ type: "web_search" }, { type: "web_extractor" }],
      ...NO_THINKING,
    },
  };
}

/** The answer's text from a Responses reply: its message items' text, joined. */
export function answerOf(reply: unknown): string {
  const output = (reply as { output?: unknown } | null)?.output;
  if (!Array.isArray(output)) return "";
  return output
    .filter((item) => (item as { type?: unknown }).type === "message")
    .flatMap((item) => ((item as { content?: unknown }).content as unknown[] | undefined) ?? [])
    .map((part) => text((part as { text?: unknown }).text))
    .filter(Boolean)
    .join("\n")
    .trim();
}

/** An http(s) address in running text; trailing punctuation is dropped after the match. */
const LINK_IN_TEXT = /https?:\/\/[^\s<>()[\]"'`]+/g;
const MARKDOWN_LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/;
const SOURCES_MARKER = /\bsources?\s*\**\s*:/gi;

const trimLink = (url: string) => url.replace(/[.,;:!?*_]+$/, "");
/** The words before a link on its line, without list marks, the Sources marker, markdown and joining punctuation. */
const titleOf = (before: string): string | undefined => {
  const t = before
    .replace(SOURCES_MARKER, "")
    .replace(/^[\s\-*•>\d.)]+/, "")
    .replace(/\*\*/g, "")
    .replace(/[\s,:;—–(-]+$/, "")
    .trim()
    .slice(0, 200);
  return t || undefined;
};

/**
 * The links the answer cites: each one on its "Sources:" lines (the instruction asks for them), or anywhere in
 * the answer when it has no such line, with the words before it on its line as its title. In order.
 */
export function citedSourcesOf(answer: string): WebSource[] {
  const markers = [...answer.matchAll(SOURCES_MARKER)];
  const last = markers[markers.length - 1];
  const section = last?.index !== undefined ? answer.slice(last.index) : answer;
  const out: WebSource[] = [];
  for (const line of section.split("\n")) {
    const md = MARKDOWN_LINK.exec(line);
    if (md) {
      const title = titleOf(md[1]!);
      out.push({ url: md[2]!, ...(title ? { title } : {}) });
      continue;
    }
    for (const match of line.matchAll(LINK_IN_TEXT)) {
      const title = titleOf(line.slice(0, match.index));
      out.push({ url: trimLink(match[0]), ...(title ? { title } : {}) });
    }
  }
  return out;
}

/**
 * The sources a reply may show (spec §4.4, measured 2026-12-07: the reply carries no structured citation, and
 * its search calls list every address they returned, most of them unused): a link the answer cites AND a search
 * call returned (or, for a page read, the page the creator gave), as the search returned it. An invented link
 * never shows; a returned page the answer did not use is not a source. Each page once, at most five.
 *
 * Matched with the query (owner ruling 2026-12-07): a cited link matches the returned address with the same
 * site, path and query; only a cited link with NO query falls back to the first returned address with its site
 * and path (a tracking tag the model dropped). Cited video BBB is never shown as returned video AAA.
 */
export function sourcesOf(reply: unknown, givenPage?: string): WebSource[] {
  const byKey = new Map<string, string>();
  const byPath = new Map<string, string>();
  const add = (url: unknown) => {
    // Longer than the block allows: never shown, never counted toward the five.
    if (typeof url !== "string" || url.trim().length > MAX_WEB_SOURCE_URL) return;
    const key = webSourceKey(url);
    const path = webPathKey(url);
    if (!key || !path) return;
    if (!byKey.has(key)) byKey.set(key, url.trim());
    if (!byPath.has(path)) byPath.set(path, url.trim());
  };
  const output = (reply as { output?: unknown } | null)?.output;
  if (Array.isArray(output)) {
    for (const item of output) {
      const listed = (item as { action?: { sources?: unknown } } | null)?.action?.sources;
      if (Array.isArray(listed)) for (const s of listed) add((s as { url?: unknown } | null)?.url);
    }
  }
  if (givenPage) add(givenPage);
  const out: WebSource[] = [];
  const seen = new Set<string>();
  for (const cited of citedSourcesOf(answerOf(reply))) {
    const key = webSourceKey(cited.url);
    const path = webPathKey(cited.url);
    if (!key || !path) continue;
    const hasQuery = key !== path; // the key is the path plus the query
    const url = byKey.get(key) ?? (hasQuery ? undefined : byPath.get(path));
    if (!url) continue;
    const chosen = webSourceKey(url)!;
    if (seen.has(chosen)) continue;
    seen.add(chosen);
    out.push({ url, ...(cited.title ? { title: cited.title } : {}) });
    if (out.length === MAX_WEB_SOURCES) break;
  }
  return out;
}

/**
 * A Responses reply's `usage` in chat-completions terms, for the usage ledger; undefined when it has none. A
 * field that is not a number is missing (the ledger then writes the call `estimated`). Cache hits
 * (`input_tokens_details.cached_tokens`) carry over as `prompt_tokens_details.cached_tokens`.
 */
function usageOf(reply: unknown): QwenUsage | undefined {
  const usage = (reply as { usage?: unknown } | null)?.usage;
  if (!usage || typeof usage !== "object") return undefined;
  const { input_tokens, output_tokens, input_tokens_details } = usage as {
    input_tokens?: unknown;
    output_tokens?: unknown;
    input_tokens_details?: { cached_tokens?: unknown } | null;
  };
  const count = (v: unknown) => (typeof v === "number" ? v : undefined);
  return {
    prompt_tokens: count(input_tokens),
    completion_tokens: count(output_tokens),
    prompt_tokens_details: { cached_tokens: count(input_tokens_details?.cached_tokens) },
  };
}

export async function runWebTool(
  name: WebToolName,
  args: Record<string, unknown>,
  deps: { fetch?: typeof fetch; apiKey?: string; timeoutMs?: number } = {},
): Promise<WebResult> {
  const request = webRequest(name, args);
  if ("error" in request) return { ok: false, error: request.error };
  // Every failure past the arguments is logged: the model turns it into a polite sentence, so without this
  // a broken key or a DashScope outage would never show in the logs. Never the question (the creator's words).
  const failed = (error: string, detail: Record<string, unknown> = {}): WebResult => {
    log.warn("web lookup failed", { tool: name, error, ...detail });
    return { ok: false, error };
  };
  const key = deps.apiKey ?? process.env.DASHSCOPE_API_KEY;
  if (!key) return failed("web lookups are not set up");
  const started = Date.now();
  try {
    const res = await (deps.fetch ?? fetch)(RESPONSES_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(deps.timeoutMs ?? WEB_TIMEOUT_MS),
    });
    if (!res.ok) return failed(`the web lookup failed (${res.status})`);
    const reply: unknown = await res.json().catch(() => null);
    // A raw fetch, not the metered client: billed whether or not it answered, so written here. Tokens only:
    // DashScope's per-search fee, if any, is not modelled.
    recordQwenUsage(roleModel("web"), usageOf(reply));
    const answer = answerOf(reply);
    if (!answer) return failed("the web lookup came back empty");
    return { ok: true, answer: answer.slice(0, MAX_ANSWER_CHARS), sources: sourcesOf(reply, name === "read_page" ? text(args.url) : undefined) };
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return failed(timedOut ? "the web lookup took too long" : "the web lookup failed", {
      cause: err instanceof Error ? err.name : "unknown",
      ms: Date.now() - started,
    });
  }
}
